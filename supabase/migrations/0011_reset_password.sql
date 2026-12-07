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
