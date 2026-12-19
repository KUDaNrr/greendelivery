-- GreenDelivery 0012:
--  1) waybill picture to the VK chat (edge function vk-waybill asks the database for the caption and the key)
--  2) announcements on the main page (+ copy to the VK chat)
--  3) warnings with reason, author and expiry (employees.warnings stays as the active count)
--  4) rules test for trainees (questions are hidden from the browser, checked by the database)

-- ───────── 1. Waybill picture to VK ─────────

-- Called by the edge function on behalf of the signed-in user: checks the right and builds the caption.
create or replace function public.vk_waybill_prepare(wid uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w waybills; cfg jsonb; cap text;
begin
  if not public.has_perm('waybills') then raise exception 'Нет прав отправлять путевые листы'; end if;
  select * into w from waybills where id = wid;
  if not found then raise exception 'Путевой лист не найден'; end if;
  select settings->'vk_notify' into cfg from company_info where id = 1;
  if cfg is null or coalesce((cfg->>'enabled')::boolean, false) = false then
    raise exception 'Уведомления в ВК выключены в настройках';
  end if;
  if w.status = 'approved' then
    cap := format(E'✅ Рейс №%s подтверждён (%s)\n%s → %s\n%s · %s', w.number, coalesce(public.gd_nick(w.approved_by), '—'),
      coalesce(nullif(w.from_label, ''), '?'), coalesce(nullif(w.to_label, ''), '?'), public.gd_crew_names(w), public.gd_money(w.price));
  else
    cap := format(E'📄 Путевой лист №%s\n%s → %s\n%s', w.number,
      coalesce(nullif(w.from_label, ''), '?'), coalesce(nullif(w.to_label, ''), '?'), public.gd_crew_names(w));
  end if;
  return jsonb_build_object('peer_id', coalesce(nullif(cfg->>'peer_id', '')::bigint, 2000000001), 'caption', cap);
end $$;
revoke all on function public.vk_waybill_prepare(uuid) from public, anon;
grant execute on function public.vk_waybill_prepare(uuid) to authenticated;

-- Only the edge function (service role) may read the community key.
create or replace function public.vk_group_token() returns text
language plpgsql security definer set search_path = public as $$
declare tok text;
begin
  select decrypted_secret into tok from vault.decrypted_secrets where name = 'vk_group_token' limit 1;
  return tok;
end $$;
revoke all on function public.vk_group_token() from public, anon, authenticated;
grant execute on function public.vk_group_token() to service_role;

-- When the picture is switched on, the text "рейс подтверждён" is replaced by the picture with the same caption.
create or replace function public.vk_on_waybill() returns trigger
language plpgsql security definer set search_path = public as $$
declare img boolean;
begin
  if new.status is not distinct from old.status then return new; end if;
  if new.status = 'done' then
    perform public.vk_send('waybill_done', format(E'🏁 Путевой лист №%s выполнен, нужно подтвердить\n%s → %s · %s',
      new.number, coalesce(nullif(new.from_label, ''), '?'), coalesce(nullif(new.to_label, ''), '?'), public.gd_crew_names(new)));
  elsif new.status = 'approved' then
    select coalesce((settings->'vk_notify'->'events'->>'waybill_image')::boolean, false) into img from company_info where id = 1;
    if not coalesce(img, false) then
      perform public.vk_send('waybill_approved', format(E'✅ Рейс №%s подтверждён (%s)\n%s · %s',
        new.number, coalesce(public.gd_nick(new.approved_by), '—'), public.gd_crew_names(new), public.gd_money(new.price)));
    end if;
  end if;
  return new;
end $$;

-- ───────── 2. Announcements ─────────

create table if not exists public.announcements (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (length(title) between 1 and 200),
  body        text not null default '' check (length(body) <= 4000),
  pinned      boolean not null default false,
  to_vk       boolean not null default true,
  created_by  uuid references public.employees(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists announcements_created_idx on public.announcements (created_at desc);

alter table public.announcements enable row level security;
drop policy if exists "read" on public.announcements;
drop policy if exists "write" on public.announcements;
create policy "read"  on public.announcements for select using (public.is_staff());
create policy "write" on public.announcements for all using (public.has_perm('company')) with check (public.has_perm('company'));
grant select, insert, update, delete on public.announcements to authenticated;

create or replace function public.vk_on_announcement() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.to_vk then
    perform public.vk_send('announcement', format(E'📢 %s%s\n— %s', new.title,
      case when new.body <> '' then E'\n\n' || left(new.body, 3000) else '' end, coalesce(public.gd_nick(new.created_by), 'Руководство')));
  end if;
  return new;
end $$;
drop trigger if exists vk_on_announcement on public.announcements;
create trigger vk_on_announcement after insert on public.announcements for each row execute function public.vk_on_announcement();

-- ───────── 3. Warnings with reasons ─────────

create table if not exists public.warnings (
  id            uuid primary key default gen_random_uuid(),
  employee_id   uuid not null references public.employees(id) on delete cascade,
  reason        text not null check (length(reason) between 1 and 500),
  issued_by     uuid references public.employees(id) on delete set null,
  issued_at     timestamptz not null default now(),
  expires_at    timestamptz,
  removed_at    timestamptz,
  removed_by    uuid references public.employees(id) on delete set null,
  remove_reason text not null default ''
);
create index if not exists warnings_employee_idx on public.warnings (employee_id, issued_at desc);

create or replace function public.active_warnings(eid uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from warnings
  where employee_id = eid and removed_at is null and (expires_at is null or expires_at > now())
$$;

-- Same protection as editing a person: admins only by admins, leadership only by leadership.
create or replace function public.guard_warnings() returns trigger
language plpgsql security definer set search_path = public as $$
declare t employees;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  select * into t from employees where id = coalesce(new.employee_id, old.employee_id);
  if t.is_admin and not public.is_admin() then raise exception 'Выговоры админу выдаёт и снимает только админ'; end if;
  if not public.has_perm('roles') and exists (select 1 from positions p where p.id = t.position_id and 'roles' = any(p.permissions)) then
    raise exception 'Выговоры руководству выдаёт и снимает только руководство';
  end if;
  if tg_op = 'INSERT' then
    new.issued_by := public.me();
    new.issued_at := now();
    new.removed_at := null;
    if public.active_warnings(new.employee_id) >= 3 then raise exception 'У сотрудника уже 3/3 выговора'; end if;
  elsif tg_op = 'UPDATE' then
    if new.removed_at is not null and old.removed_at is null then new.removed_by := public.me(); end if;
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists guard_warnings on public.warnings;
create trigger guard_warnings before insert or update or delete on public.warnings
for each row execute function public.guard_warnings();

-- Keep employees.warnings = number of active warnings (the VK "выговор" message fires from there).
create or replace function public.sync_warnings() returns trigger
language plpgsql security definer set search_path = public as $$
declare eid uuid := coalesce(new.employee_id, old.employee_id);
begin
  perform set_config('gd.bypass_guard', 'on', true);
  update employees set warnings = public.active_warnings(eid) where id = eid and warnings is distinct from public.active_warnings(eid);
  perform set_config('gd.bypass_guard', 'off', true);
  return null;
end $$;
drop trigger if exists sync_warnings on public.warnings;
create trigger sync_warnings after insert or update or delete on public.warnings
for each row execute function public.sync_warnings();

-- The VK message now carries the reason.
create or replace function public.vk_on_warning() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text;
begin
  if new.warnings > old.warnings then
    select reason into r from warnings where employee_id = new.id and removed_at is null order by issued_at desc limit 1;
    perform public.vk_send('warning', format('⚠️ Выговор: %s (%s/3)%s', new.nickname, new.warnings,
      case when r is not null then E'\nПричина: ' || r else '' end));
  end if;
  return new;
end $$;

alter table public.warnings enable row level security;
drop policy if exists "read" on public.warnings;
drop policy if exists "write" on public.warnings;
create policy "read"  on public.warnings for select using (public.has_perm('staff') or employee_id = public.me());
create policy "write" on public.warnings for all using (public.has_perm('staff')) with check (public.has_perm('staff'));
grant select, insert, update, delete on public.warnings to authenticated;

-- Carry over the old counters as warnings without a recorded reason.
insert into public.warnings (employee_id, reason, issued_at)
select e.id, 'Выдан до появления причин на сайте', now() - (g || ' seconds')::interval
from public.employees e, generate_series(1, least(e.warnings, 3)) g
where e.warnings > 0 and not exists (select 1 from public.warnings w where w.employee_id = e.id);

-- ───────── 4. Rules test ─────────

create table if not exists public.quiz (
  id          int primary key default 1 check (id = 1),
  questions   jsonb not null default '[]'::jsonb,   -- [{ "q": text, "options": [text], "correct": int }]
  pass_percent int not null default 80 check (pass_percent between 1 and 100),
  updated_at  timestamptz not null default now()
);
alter table public.quiz enable row level security;  -- no policies: only through the functions below
revoke all on public.quiz from anon, authenticated;

create table if not exists public.quiz_results (
  id          uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  score       int not null,
  total       int not null,
  passed      boolean not null,
  taken_at    timestamptz not null default now()
);
create index if not exists quiz_results_employee_idx on public.quiz_results (employee_id, taken_at desc);
alter table public.quiz_results enable row level security;
drop policy if exists "read" on public.quiz_results;
drop policy if exists "delete" on public.quiz_results;
create policy "read"   on public.quiz_results for select using (public.has_perm('staff') or public.has_perm('roles') or employee_id = public.me());
create policy "delete" on public.quiz_results for delete using (public.has_perm('staff'));
grant select, delete on public.quiz_results to authenticated;

-- Questions without the answers, for anyone on staff.
create or replace function public.quiz_get() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare qz quiz;
begin
  if not public.is_staff() then raise exception 'Только для сотрудников'; end if;
  select * into qz from quiz where id = 1;
  return jsonb_build_object('pass_percent', coalesce(qz.pass_percent, 80), 'questions', coalesce((
    select jsonb_agg(jsonb_build_object('q', x->>'q', 'options', x->'options') order by i)
    from jsonb_array_elements(qz.questions) with ordinality t(x, i)), '[]'::jsonb));
end $$;

-- Full test with answers, for whoever edits the rules page.
create or replace function public.quiz_admin_get() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare qz quiz;
begin
  if not public.has_perm('company') then raise exception 'Нет прав'; end if;
  select * into qz from quiz where id = 1;
  return jsonb_build_object('pass_percent', coalesce(qz.pass_percent, 80), 'questions', coalesce(qz.questions, '[]'::jsonb));
end $$;

create or replace function public.quiz_save(questions jsonb, pass_percent int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_perm('company') then raise exception 'Нет прав'; end if;
  if jsonb_typeof(questions) <> 'array' or jsonb_array_length(questions) > 50 then raise exception 'Неверный список вопросов'; end if;
  insert into quiz (id, questions, pass_percent, updated_at) values (1, questions, greatest(1, least(100, pass_percent)), now())
  on conflict (id) do update set questions = excluded.questions, pass_percent = excluded.pass_percent, updated_at = now();
end $$;

-- Checks the answers (array of chosen option indexes) and records the result. One try per 10 minutes.
create or replace function public.quiz_submit(answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare qz quiz; eid uuid := public.me(); total int; score int := 0; ok boolean; i int;
begin
  if eid is null then raise exception 'Только для сотрудников'; end if;
  if exists (select 1 from quiz_results where employee_id = eid and taken_at > now() - interval '10 minutes') then
    raise exception 'Пересдать тест можно через 10 минут после прошлой попытки';
  end if;
  select * into qz from quiz where id = 1;
  total := coalesce(jsonb_array_length(qz.questions), 0);
  if total = 0 then raise exception 'Тест ещё не составлен'; end if;
  for i in 0 .. total - 1 loop
    if (answers->>i) is not null and (answers->>i)::int = (qz.questions->i->>'correct')::int then score := score + 1; end if;
  end loop;
  ok := score * 100 >= qz.pass_percent * total;
  insert into quiz_results (employee_id, score, total, passed) values (eid, score, total, ok);
  return jsonb_build_object('score', score, 'total', total, 'passed', ok, 'pass_percent', qz.pass_percent);
end $$;

revoke all on function public.quiz_get(), public.quiz_admin_get(), public.quiz_save(jsonb, int), public.quiz_submit(jsonb) from public, anon;
grant execute on function public.quiz_get(), public.quiz_admin_get(), public.quiz_save(jsonb, int), public.quiz_submit(jsonb) to authenticated;

create or replace function public.vk_on_quiz() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.passed then
    perform public.vk_send('quiz_passed', format('🎓 %s сдал тест по правилам (%s/%s)', coalesce(public.gd_nick(new.employee_id), '—'), new.score, new.total));
  end if;
  return new;
end $$;
drop trigger if exists vk_on_quiz on public.quiz_results;
create trigger vk_on_quiz after insert on public.quiz_results for each row execute function public.vk_on_quiz();

-- Starter questions, based on the standard rules (leadership can change them on the "Сотрудникам" page).
insert into public.quiz (id, questions, pass_percent) values (1, $json$[
  {"q": "Что нужно оформить на каждый рейс?", "options": ["Ничего, достаточно сказать в рацию", "Путевой лист на сайте", "Скриншот в беседу"], "correct": 1},
  {"q": "Будет ли премия за рейс без путевого листа?", "options": ["Да, если рейс выполнен", "Только по решению водителя", "Нет, рейс не засчитывается"], "correct": 2},
  {"q": "Можно ли брать машину компании для личной поездки?", "options": ["Нет, только для рабочих рейсов", "Да, если вернуть до вечера", "Да, если никто не видит"], "correct": 0},
  {"q": "Что делать, если повредили машину компании?", "options": ["Ничего, починят сами", "Сразу сообщить механику или начальнику автоколонны", "Оставить машину и уйти"], "correct": 1},
  {"q": "Что нужно сделать с машиной после рейса?", "options": ["Оставить у клиента", "Вернуть на базу и заправить", "Поставить где удобно"], "correct": 1},
  {"q": "По какой цене называть стоимость клиенту?", "options": ["По прайсу компании", "Как договоримся", "Подороже, разница себе"], "correct": 0},
  {"q": "Рейс срывается. Как поступить?", "options": ["Молча не приезжать", "Заранее предупредить клиента и руководство", "Передать груз первому встречному"], "correct": 1},
  {"q": "Сколько выговоров ведут к увольнению?", "options": ["1", "5", "3"], "correct": 2}
]$json$::jsonb, 80)
on conflict (id) do nothing;

do $$ begin
  alter publication supabase_realtime add table public.announcements, public.warnings, public.quiz_results;
exception when others then null; end $$;
