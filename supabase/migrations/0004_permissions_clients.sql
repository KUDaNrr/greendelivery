-- GreenDelivery: fine-grained permissions per position, admin flag, client accounts and orders.
--
-- Permission keys:
--   staff         состав: добавлять, редактировать, увольнять, принимать заявки, выговоры
--   roles         назначать должности, выдавать «админа», настраивать права должностей
--   prices        менять цены и услуги
--   orders        работать с заказами клиентов
--   waybills      подтверждать путевые листы, назначать водителей
--   finance       смотреть и вести финансы
--   payroll       зарплатная ведомость и выплаты
--   attendance    отмечать отсутствия, править смены
--   company       редактировать страницу «О компании»
--   settings      настройки: бонусы, масштаб карты
-- An employee with is_admin = true has every permission.

alter table public.positions add column if not exists permissions text[] not null default '{}';
alter table public.employees add column if not exists is_admin boolean not null default false;

update public.positions set permissions = case name
  when 'Владелец'                then array['staff','roles','prices','orders','waybills','finance','payroll','attendance','company','settings']
  when 'Директор'                then array['staff','roles','prices','orders','waybills','finance','payroll','attendance','company','settings']
  when 'Заместитель директора'   then array['staff','prices','orders','waybills','finance','payroll','attendance','company']
  when 'Начальник автоколонны'   then array['staff','prices','orders','waybills','attendance']
  when 'Главный менеджер'        then array['prices','orders','waybills']
  when 'Начальник отдела кадров' then array['staff','attendance']
  when 'Сотрудник отдела кадров' then array['staff']
  when 'Главный бухгалтер'       then array['finance','payroll']
  when 'Бухгалтер'               then array['finance']
  when 'Старший водитель'        then array['orders']
  else permissions end;

-- ───────── Permission helpers ─────────

create or replace function public.has_perm(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select e.is_admin or p = any(pos.permissions)
    from employees e left join positions pos on pos.id = e.position_id
    where e.user_id = auth.uid() and e.link_status = 'linked' and e.status = 'active'
  ), false)
$$;

-- Old helpers now map onto permissions, so nothing that still calls them breaks.
create or replace function public.is_manager() returns boolean
language sql stable as $$ select public.has_perm('waybills') or public.has_perm('staff') or public.has_perm('finance') $$;
create or replace function public.is_leader() returns boolean
language sql stable as $$ select public.has_perm('roles') $$;

-- ───────── Guards ─────────

create or replace function public.guard_employees() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_intern uuid;
begin
  if auth.uid() is null then return new; end if;
  if current_setting('gd.bypass_guard', true) = 'on' then return new; end if;
  if public.has_perm('roles') then return new; end if;
  -- Without "roles": no admin flag changes, and a position may only be set to the intern
  -- position when hiring (empty before).
  if tg_op = 'UPDATE' and new.is_admin is distinct from old.is_admin then
    raise exception 'Назначать админов может только руководство';
  end if;
  if tg_op = 'INSERT' and new.is_admin then
    raise exception 'Назначать админов может только руководство';
  end if;
  select id into v_intern from positions order by (name = 'Стажёр') desc, sort desc limit 1;
  if (tg_op = 'INSERT' and new.position_id is not null and new.position_id <> v_intern)
     or (tg_op = 'UPDATE' and new.position_id is distinct from old.position_id
         and not (old.position_id is null and new.position_id = v_intern)) then
    raise exception 'Назначать должности может только руководство (право «Должности и права»)';
  end if;
  -- Staff managers cannot edit people who can assign roles (directors, admins).
  if tg_op = 'UPDATE' and (old.is_admin or exists (
      select 1 from positions p where p.id = old.position_id and 'roles' = any(p.permissions))) then
    raise exception 'Данные руководства может менять только руководство';
  end if;
  return new;
end $$;

create or replace function public.guard_waybills() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.has_perm('waybills') then return new; end if;
  if tg_op = 'INSERT' then
    if new.status not in ('planned','in_progress') or new.bonus <> 0 then
      raise exception 'Недостаточно прав';
    end if;
    new.created_by := public.me();
    return new;
  end if;
  if old.status in ('approved','cancelled') then
    raise exception 'Путевой лист закрыт';
  end if;
  if new.status = 'approved' or new.bonus <> old.bonus or new.approved_by is distinct from old.approved_by
     or new.driver_id is distinct from old.driver_id then
    raise exception 'Недостаточно прав';
  end if;
  return new;
end $$;

-- Anonymous (client) sessions must not register as employees.
create or replace function public.is_anon_user() returns boolean
language sql stable as $$ select coalesce((auth.jwt()->>'is_anonymous')::boolean, false) $$;

-- ───────── Clients and orders ─────────

create table if not exists public.clients (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null unique default auth.uid() references auth.users(id) on delete cascade,
  nickname    text not null,
  full_name   text not null default '',
  vk_url      text not null default '',
  created_at  timestamptz not null default now()
);

create table if not exists public.orders (
  id           uuid primary key default gen_random_uuid(),
  number       bigserial unique,
  client_id    uuid not null references public.clients(id) on delete cascade,
  service_id   uuid references public.services(id) on delete set null,
  cargo        text not null default '',
  from_label   text not null default '',
  to_label     text not null default '',
  weight_t     numeric not null default 0,
  distance_km  numeric not null default 0,
  modifiers    jsonb not null default '[]'::jsonb,
  estimate     bigint not null default 0,
  desired_time text not null default '',
  comment      text not null default '',
  status       text not null default 'new'
               check (status in ('new','accepted','in_progress','done','rejected','cancelled')),
  staff_note   text not null default '',
  assigned_to  uuid references public.employees(id) on delete set null,
  waybill_id   uuid references public.waybills(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists orders_client_idx on public.orders (client_id);
create index if not exists orders_status_idx on public.orders (status);

create or replace function public.my_client() returns uuid
language sql stable security definer set search_path = public as $$
  select id from clients where user_id = auth.uid()
$$;

-- Clients may only cancel their own new orders; staff fields are theirs to set.
create or replace function public.guard_orders() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.has_perm('orders') or current_setting('gd.bypass_guard', true) = 'on' then
    new.updated_at := now(); return new;
  end if;
  if tg_op = 'INSERT' then
    new.status := 'new'; new.staff_note := ''; new.assigned_to := null; new.waybill_id := null;
    return new;
  end if;
  if old.status <> 'new' or new.status not in ('new','cancelled')
     or new.staff_note is distinct from old.staff_note or new.assigned_to is distinct from old.assigned_to
     or new.waybill_id is distinct from old.waybill_id or new.estimate <> old.estimate then
    raise exception 'Заказ уже в работе, изменить его может только компания';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists guard_orders on public.orders;
create trigger guard_orders before insert or update on public.orders
for each row execute function public.guard_orders();

-- A linked order follows its waybill: in progress when the driver leaves, done when approved.
create or replace function public.sync_order_from_waybill() returns trigger
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  v := case new.status when 'in_progress' then 'in_progress' when 'done' then 'in_progress'
                       when 'approved' then 'done' else null end;
  if v is null or new.status is not distinct from old.status then return new; end if;
  perform set_config('gd.bypass_guard', 'on', true);
  update orders set status = v where waybill_id = new.id and status not in ('cancelled','rejected','done');
  perform set_config('gd.bypass_guard', 'off', true);
  return new;
end $$;
drop trigger if exists sync_order_from_waybill on public.waybills;
create trigger sync_order_from_waybill after update of status on public.waybills
for each row execute function public.sync_order_from_waybill();

alter table public.clients enable row level security;
alter table public.orders  enable row level security;

-- ───────── Policies (recreated on top of permissions) ─────────

do $$ declare r record; begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public' loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

create policy "read"  on public.company_info for select using (true);
create policy "write" on public.company_info for all using (public.has_perm('company')) with check (public.has_perm('company'));

create policy "read"  on public.services for select using (active or public.has_perm('prices'));
create policy "write" on public.services for all using (public.has_perm('prices')) with check (public.has_perm('prices'));

create policy "read"  on public.positions for select using (true);
create policy "write" on public.positions for all using (public.has_perm('roles')) with check (public.has_perm('roles'));

create policy "read"  on public.bonus_rules for select using (public.is_staff());
create policy "write" on public.bonus_rules for all using (public.has_perm('settings')) with check (public.has_perm('settings'));

create policy "read"   on public.employees for select using (public.is_staff() or user_id = auth.uid());
create policy "insert" on public.employees for insert with check (public.has_perm('staff') or public.has_perm('roles'));
create policy "update" on public.employees for update
  using (public.has_perm('staff') or public.has_perm('roles')) with check (public.has_perm('staff') or public.has_perm('roles'));
create policy "delete" on public.employees for delete using (public.has_perm('roles') or (public.has_perm('staff') and status = 'pending'));

create policy "read"   on public.waybills for select using (public.is_staff());
create policy "insert" on public.waybills for insert with check (public.is_staff());
create policy "update" on public.waybills for update
  using (public.has_perm('waybills') or driver_id = public.me() or created_by = public.me())
  with check (public.has_perm('waybills') or driver_id = public.me() or created_by = public.me());
create policy "delete" on public.waybills for delete using (public.has_perm('waybills'));

-- Transactions: finance people; approving a waybill (waybills) and paying salaries (payroll) also write here.
create policy "read"  on public.transactions for select using (public.has_perm('finance'));
create policy "write" on public.transactions for insert
  with check (public.has_perm('finance') or public.has_perm('waybills') or public.has_perm('payroll'));
create policy "edit"  on public.transactions for update using (public.has_perm('finance')) with check (public.has_perm('finance'));
create policy "del"   on public.transactions for delete using (public.has_perm('finance'));

create policy "read"  on public.payrolls for select using (public.has_perm('payroll') or employee_id = public.me());
create policy "write" on public.payrolls for all using (public.has_perm('payroll')) with check (public.has_perm('payroll'));

create policy "read"   on public.shifts for select using (public.is_staff());
create policy "insert" on public.shifts for insert with check (employee_id = public.me() or public.has_perm('attendance'));
create policy "update" on public.shifts for update
  using (employee_id = public.me() or public.has_perm('attendance'))
  with check (employee_id = public.me() or public.has_perm('attendance'));
create policy "delete" on public.shifts for delete using (public.has_perm('attendance'));

create policy "read"  on public.absences for select using (public.is_staff());
create policy "write" on public.absences for all using (public.has_perm('attendance')) with check (public.has_perm('attendance'));

create policy "read"   on public.activity_log for select using (public.is_staff());
create policy "insert" on public.activity_log for insert with check (public.is_staff() and actor_id = public.me());

create policy "read"   on public.clients for select using (user_id = auth.uid() or public.is_staff());
create policy "insert" on public.clients for insert with check (user_id = auth.uid());
create policy "update" on public.clients for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "read"   on public.orders for select using (client_id = public.my_client() or public.is_staff());
create policy "insert" on public.orders for insert with check (client_id = public.my_client());
create policy "update" on public.orders for update
  using (client_id = public.my_client() or public.has_perm('orders'))
  with check (client_id = public.my_client() or public.has_perm('orders'));
create policy "delete" on public.orders for delete using (public.has_perm('orders'));

-- register_self: refuse anonymous (client) sessions
create or replace function public.register_self_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.user_id is not distinct from old.user_id then return new; end if;
  if public.is_anon_user() then raise exception 'Клиентский вход не может стать сотрудником'; end if;
  return new;
end $$;
drop trigger if exists register_self_guard on public.employees;
create trigger register_self_guard before insert or update of user_id on public.employees
for each row execute function public.register_self_guard();

-- Leadership list: positions that can manage something visible to clients
create or replace view public.public_leadership as
  select e.id, e.nickname, e.full_name, e.vk_url, e.vk_id, e.avatar_url, p.name as position, p.sort
  from public.employees e join public.positions p on p.id = e.position_id
  where e.status = 'active' and p.access in ('leader','manager');
grant select on public.public_leadership to anon, authenticated;

grant select, insert, update, delete on public.clients, public.orders to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to anon, authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.clients, public.orders;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
