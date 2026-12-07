-- GreenDelivery: notifications to the staff VK chat, sent by the company's VK community (bot).
-- The community key is kept in Supabase Vault under the name 'vk_group_token' (added by the owner,
-- never stored in tables). Chat and enabled events live in company_info.settings.vk_notify:
--   { "enabled": true, "peer_id": 2000000001, "events": { "order_new": true, ... } }
-- Calls go out through pg_net (asynchronous HTTP), so a VK failure never blocks a save.

do $$ begin create extension if not exists pg_net with schema extensions; exception when others then null; end $$;

create or replace function public.gd_money(n numeric) returns text
language sql immutable as $$ select replace(to_char(round(coalesce(n, 0)), 'FM999G999G999G990'), ',', ' ') || ' ₽' $$;

-- Low-level send. Returns the pg_net request id, or null when switched off or not configured.
create or replace function public.vk_send(event text, msg text, force boolean default false) returns bigint
language plpgsql security definer set search_path = public, extensions as $$
declare cfg jsonb; tok text; peer bigint; rid bigint;
begin
  select settings->'vk_notify' into cfg from company_info where id = 1;
  if cfg is null then return null; end if;
  if not force and (coalesce((cfg->>'enabled')::boolean, false) = false
                    or coalesce((cfg->'events'->>event)::boolean, true) = false) then
    return null;
  end if;
  begin
    select decrypted_secret into tok from vault.decrypted_secrets where name = 'vk_group_token' limit 1;
  exception when others then tok := null;
  end;
  if tok is null or tok = '' then return null; end if;
  peer := coalesce(nullif(cfg->>'peer_id', '')::bigint, 2000000001);
  select net.http_post(
    url := 'https://api.vk.com/method/messages.send',
    body := '{}'::jsonb,
    params := jsonb_build_object(
      'access_token', tok, 'v', '5.199', 'peer_id', peer::text,
      'random_id', (floor(random() * 2147483647))::bigint::text, 'message', left(msg, 3900),
      'disable_mentions', '1', 'dont_parse_links', '1')
  ) into rid;
  return rid;
exception when others then
  return null; -- notifications must never break the main action
end $$;
revoke all on function public.vk_send(text, text, boolean) from public, anon, authenticated;

-- Test message from Settings (permission 'settings'); returns the request id to check the answer.
create or replace function public.vk_notify_test() returns bigint
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('settings') then raise exception 'Нет прав'; end if;
  return public.vk_send('test', '✅ GreenDelivery: тестовое уведомление. Бот подключён к беседе.', true);
end $$;

-- VK's answer to a request (pg_net keeps responses for a few hours).
create or replace function public.vk_notify_result(rid bigint) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r record;
begin
  if not public.has_perm('settings') then raise exception 'Нет прав'; end if;
  select status_code, content, error_msg into r from net._http_response where id = rid;
  if not found then return jsonb_build_object('pending', true); end if;
  return jsonb_build_object('status', r.status_code, 'body', left(coalesce(r.content, ''), 500), 'error', r.error_msg);
end $$;
grant execute on function public.vk_notify_test() to authenticated;
grant execute on function public.vk_notify_result(bigint) to authenticated;

create or replace function public.gd_nick(eid uuid) returns text
language sql stable security definer set search_path = public as $$ select nickname from employees where id = eid $$;

create or replace function public.gd_crew_names(w waybills) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(string_agg(distinct e.nickname, ', '), '—')
  from employees e
  where e.id in (
    select (c->>'driver_id')::uuid from jsonb_array_elements(coalesce(w.crew, '[]'::jsonb)) c where c->>'driver_id' is not null
    union select w.driver_id where w.driver_id is not null)
$$;

-- ───────── Event triggers ─────────

create or replace function public.vk_on_order() returns trigger
language plpgsql security definer set search_path = public as $$
declare cl text; vt text;
begin
  select nickname into cl from clients where id = new.client_id;
  select icon || ' ' || name into vt from vehicle_types where id = new.vehicle_type_id;
  perform public.vk_send('order_new', format(E'📦 Новый заказ №%s\n%s → %s%s%s\nКлиент: %s · примерно %s',
    new.number, coalesce(nullif(new.from_label, ''), '?'), coalesce(nullif(new.to_label, ''), '?'),
    case when new.distance_km > 0 then format(' (≈ %s км)', round(new.distance_km)) else '' end,
    case when vt is not null then format(E'\nТранспорт: %s × %s', vt, new.vehicles) else '' end,
    coalesce(cl, '—'), public.gd_money(new.estimate)));
  return new;
end $$;
drop trigger if exists vk_on_order on public.orders;
create trigger vk_on_order after insert on public.orders for each row execute function public.vk_on_order();

create or replace function public.vk_on_waybill() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is not distinct from old.status then return new; end if;
  if new.status = 'done' then
    perform public.vk_send('waybill_done', format(E'🏁 Путевой лист №%s выполнен, нужно подтвердить\n%s → %s · %s',
      new.number, coalesce(nullif(new.from_label, ''), '?'), coalesce(nullif(new.to_label, ''), '?'), public.gd_crew_names(new)));
  elsif new.status = 'approved' then
    perform public.vk_send('waybill_approved', format(E'✅ Рейс №%s подтверждён (%s)\n%s · %s',
      new.number, coalesce(public.gd_nick(new.approved_by), '—'), public.gd_crew_names(new), public.gd_money(new.price)));
  end if;
  return new;
end $$;
drop trigger if exists vk_on_waybill on public.waybills;
create trigger vk_on_waybill after update of status on public.waybills for each row execute function public.vk_on_waybill();

create or replace function public.vk_on_review() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.vk_send('review_new', format(E'⭐ Новый отзыв: %s %s\nВодители: %s%s',
    repeat('★', new.rating), coalesce(nullif(new.author_name, ''), 'клиент'),
    coalesce(nullif(array_to_string(new.driver_names, ', '), ''), '—'),
    case when new.text <> '' then E'\n«' || left(new.text, 300) || '»' else '' end));
  return new;
end $$;
drop trigger if exists vk_on_review on public.reviews;
create trigger vk_on_review after insert on public.reviews for each row execute function public.vk_on_review();

create or replace function public.vk_on_warning() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.warnings > old.warnings then
    perform public.vk_send('warning', format('⚠️ Выговор: %s (%s/3)', new.nickname, new.warnings));
  end if;
  return new;
end $$;
drop trigger if exists vk_on_warning on public.employees;
create trigger vk_on_warning after update of warnings on public.employees for each row execute function public.vk_on_warning();

create or replace function public.vk_on_payroll() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.paid and not old.paid then
    perform public.vk_send('salary_paid', format('💰 Выдана зарплата %s: %s',
      coalesce(public.gd_nick(new.employee_id), '—'), public.gd_money(new.salary + new.bonus - new.penalty)));
  end if;
  return new;
end $$;
drop trigger if exists vk_on_payroll on public.payrolls;
create trigger vk_on_payroll after update of paid on public.payrolls for each row execute function public.vk_on_payroll();
