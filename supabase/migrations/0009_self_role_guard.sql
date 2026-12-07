-- GreenDelivery: only admins may change their own position, admin flags, or touch admins.
-- Before this, anyone with the "roles" permission (a director) could change their own position,
-- grant themselves admin, or edit/delete an admin.

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from employees
    where user_id = auth.uid() and is_admin and link_status = 'linked' and status = 'active')
$$;

create or replace function public.guard_employees() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_intern uuid;
begin
  if auth.uid() is null then return new; end if;
  if current_setting('gd.bypass_guard', true) = 'on' then return new; end if;

  if not public.is_admin() then
    if (tg_op = 'UPDATE' and new.is_admin is distinct from old.is_admin) or (tg_op = 'INSERT' and new.is_admin) then
      raise exception 'Назначать и снимать админов может только админ';
    end if;
    if tg_op = 'UPDATE' and old.is_admin then
      raise exception 'Данные админа может менять только админ';
    end if;
    if tg_op = 'UPDATE' and old.user_id = auth.uid()
       and (new.position_id is distinct from old.position_id or new.status is distinct from old.status) then
      raise exception 'Свою должность и статус может менять только админ';
    end if;
  end if;

  if public.has_perm('roles') then return new; end if;
  -- Without "roles": a position may only be set to the intern position when hiring (empty before).
  select id into v_intern from positions order by (name = 'Стажёр') desc, sort desc limit 1;
  if (tg_op = 'INSERT' and new.position_id is not null and new.position_id <> v_intern)
     or (tg_op = 'UPDATE' and new.position_id is distinct from old.position_id
         and not (old.position_id is null and new.position_id = v_intern)) then
    raise exception 'Назначать должности может только руководство (право «Должности и права»)';
  end if;
  -- Staff managers cannot edit people who can assign roles (directors).
  if tg_op = 'UPDATE' and exists (
      select 1 from positions p where p.id = old.position_id and 'roles' = any(p.permissions)) then
    raise exception 'Данные руководства может менять только руководство';
  end if;
  return new;
end $$;

-- Deleting: non-admins cannot delete themselves or an admin.
create or replace function public.guard_employees_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin() then return old; end if;
  if old.is_admin then raise exception 'Удалить админа может только админ'; end if;
  if old.user_id = auth.uid() then raise exception 'Нельзя удалить самого себя'; end if;
  return old;
end $$;

drop trigger if exists guard_employees_delete on public.employees;
create trigger guard_employees_delete before delete on public.employees
for each row execute function public.guard_employees_delete();
