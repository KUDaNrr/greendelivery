-- GreenDelivery: leadership sets a new password for an employee who forgot theirs.
-- Accounts have no real e-mail (nick@greendelivery.local), so e-mail recovery is impossible;
-- instead a director (permission "roles") or an admin sets a temporary password and tells it
-- to the employee, who then changes it in their profile.

create or replace function public.reset_employee_password(p_employee uuid, p_password text)
returns void
language plpgsql security definer set search_path = public, extensions, auth as $$
declare v_emp employees;
begin
  if not (public.is_admin() or public.has_perm('roles')) then
    raise exception 'Сбрасывать пароли может только руководство';
  end if;
  if length(coalesce(p_password, '')) < 6 then
    raise exception 'Пароль слишком короткий (минимум 6 символов)';
  end if;
  select * into v_emp from employees where id = p_employee;
  if not found or v_emp.user_id is null then
    raise exception 'У сотрудника нет аккаунта на сайте';
  end if;
  if v_emp.user_id = auth.uid() then
    raise exception 'Свой пароль меняйте в профиле';
  end if;
  if v_emp.is_admin and not public.is_admin() then
    raise exception 'Пароль админа может сбросить только админ';
  end if;
  update auth.users set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now()
  where id = v_emp.user_id;
  insert into activity_log (actor_id, employee_id, action, details)
  values (public.me(), v_emp.id, 'password_reset', v_emp.nickname);
end $$;

revoke all on function public.reset_employee_password(uuid, text) from public, anon;
grant execute on function public.reset_employee_password(uuid, text) to authenticated;

-- ───────── Self-service recovery through VK ─────────
-- "Forgot password": a 6-digit code is sent as a private message from the company community
-- to the VK page linked in the employee's card (vk_id, or the vk_url link). The employee must have
-- allowed messages from the community (wrote to it once or pressed "Разрешить сообщения").

create table if not exists public.password_codes (
  id          bigserial primary key,
  employee_id uuid not null references public.employees(id) on delete cascade,
  code_hash   text not null,
  attempts    int not null default 0,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);
alter table public.password_codes enable row level security;  -- no policies: only the functions below
revoke all on public.password_codes from anon, authenticated;

create or replace function public.request_password_code(p_nick text) returns bigint
language plpgsql security definer set search_path = public, extensions as $$
declare v_emp employees; v_tok text; v_code text; v_target text; v_param text; v_rid bigint;
begin
  select * into v_emp from employees
  where lower(nickname) = lower(trim(p_nick)) and user_id is not null and status <> 'fired' limit 1;
  if not found then raise exception 'Сотрудник с таким ником не найден или ещё не зарегистрирован на сайте'; end if;

  if v_emp.vk_id is not null then
    v_param := 'user_id'; v_target := v_emp.vk_id::text;
  else
    v_target := substring(coalesce(v_emp.vk_url, '') from '(?:vk\.com|vk\.ru)/([A-Za-z0-9_.]+)');
    if v_target ~ '^id[0-9]+$' then v_param := 'user_id'; v_target := substr(v_target, 3);
    elsif v_target is not null then v_param := 'domain';
    end if;
  end if;
  if v_target is null then
    raise exception 'В вашей карточке не указан ВК. Попросите руководство добавить ссылку или задать вам новый пароль';
  end if;

  if exists (select 1 from password_codes where employee_id = v_emp.id and created_at > now() - interval '60 seconds') then
    raise exception 'Код уже отправлен. Новый можно запросить через минуту';
  end if;
  begin
    select decrypted_secret into v_tok from vault.decrypted_secrets where name = 'vk_group_token' limit 1;
  exception when others then v_tok := null;
  end;
  if v_tok is null or v_tok = '' then
    raise exception 'Отправка кодов в ВК не настроена. Попросите руководство задать вам новый пароль';
  end if;

  v_code := lpad(((('x' || encode(gen_random_bytes(4), 'hex'))::bit(32)::bigint % 1000000))::text, 6, '0');
  delete from password_codes where employee_id = v_emp.id;
  insert into password_codes (employee_id, code_hash, expires_at)
  values (v_emp.id, crypt(v_code, gen_salt('bf')), now() + interval '10 minutes');

  select net.http_post(
    url := 'https://api.vk.com/method/messages.send',
    body := '{}'::jsonb,
    params := jsonb_build_object(
      'access_token', v_tok, 'v', '5.199', v_param, v_target,
      'random_id', (floor(random() * 2147483647))::bigint::text,
      'message', format('🔑 GreenDelivery: код для смены пароля %s. Действует 10 минут. Если это не вы, просто проигнорируйте сообщение.', v_code))
  ) into v_rid;
  return v_rid;
end $$;

-- Whether VK accepted the message: only the outcome, never the request itself.
create or replace function public.password_code_status(rid bigint) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r record; b jsonb;
begin
  select status_code, content, error_msg into r from net._http_response where id = rid;
  if not found then return jsonb_build_object('pending', true); end if;
  if r.error_msg is not null then return jsonb_build_object('error', 'network'); end if;
  begin b := r.content::jsonb; exception when others then b := '{}'::jsonb; end;
  if b ? 'error' then return jsonb_build_object('error', b->'error'->>'error_code'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- Returns null on success, or the reason as text (a raise would roll back the attempt counter).
create or replace function public.reset_password_with_code(p_nick text, p_code text, p_password text) returns text
language plpgsql security definer set search_path = public, extensions, auth as $$
declare v_emp employees; v_row password_codes;
begin
  if length(coalesce(p_password, '')) < 6 then return 'Пароль слишком короткий (минимум 6 символов)'; end if;
  select * into v_emp from employees where lower(nickname) = lower(trim(p_nick)) and user_id is not null limit 1;
  if not found then return 'Сотрудник не найден'; end if;
  select * into v_row from password_codes where employee_id = v_emp.id order by id desc limit 1 for update;
  if not found or v_row.expires_at < now() then return 'Код устарел. Запросите новый'; end if;
  if v_row.attempts >= 5 then return 'Слишком много попыток. Запросите новый код'; end if;
  if v_row.code_hash <> crypt(trim(coalesce(p_code, '')), v_row.code_hash) then
    update password_codes set attempts = attempts + 1 where id = v_row.id;
    return 'Неверный код';
  end if;
  update auth.users set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now() where id = v_emp.user_id;
  delete from password_codes where employee_id = v_emp.id;
  insert into activity_log (actor_id, employee_id, action, details) values (v_emp.id, v_emp.id, 'password_recovered', v_emp.nickname);
  return null;
end $$;

revoke all on function public.request_password_code(text) from public;
revoke all on function public.password_code_status(bigint) from public;
revoke all on function public.reset_password_with_code(text, text, text) from public;
grant execute on function public.request_password_code(text) to anon, authenticated;
grant execute on function public.password_code_status(bigint) to anon, authenticated;
grant execute on function public.reset_password_with_code(text, text, text) to anon, authenticated;
