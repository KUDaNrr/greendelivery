-- GreenDelivery: initial schema
-- Access levels: employee < manager < leader

create extension if not exists pgcrypto;

-- ───────────────────────── Tables ─────────────────────────

create table public.positions (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  salary      bigint not null default 0,
  access      text not null default 'employee' check (access in ('employee','manager','leader')),
  sort        int not null default 100,
  created_at  timestamptz not null default now()
);

create table public.employees (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid unique references auth.users(id) on delete set null,
  link_status  text not null default 'none' check (link_status in ('none','pending','linked')),
  nickname     text not null unique,
  full_name    text not null default '',
  position_id  uuid references public.positions(id) on delete set null,
  vk_url       text not null default '',
  vk_id        bigint,
  avatar_url   text not null default '',
  warnings     int not null default 0 check (warnings between 0 and 3),
  status       text not null default 'active' check (status in ('active','pending','fired')),
  hired_at     date not null default current_date,
  note         text not null default '',
  created_at   timestamptz not null default now()
);

create table public.company_info (
  id          int primary key default 1 check (id = 1),
  name        text not null default 'GreenDelivery',
  slogan      text not null default '',
  about       text not null default '',
  links       jsonb not null default '[]'::jsonb,   -- [{title, url}]
  settings    jsonb not null default '{}'::jsonb,   -- {km_per_px, ...}
  updated_at  timestamptz not null default now()
);

create table public.services (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  description text not null default '',
  pricing     text not null default 'fixed' check (pricing in ('fixed','dynamic')),
  price       bigint not null default 0,          -- fixed price
  base_price  bigint not null default 0,          -- dynamic: base
  per_km      numeric not null default 0,         -- dynamic: per km
  per_ton     numeric not null default 0,         -- dynamic: per ton
  min_price   bigint not null default 0,
  modifiers   jsonb not null default '[]'::jsonb, -- [{key, title, factor}]
  active      boolean not null default true,
  sort        int not null default 100,
  created_at  timestamptz not null default now()
);

create table public.bonus_rules (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  kind        text not null check (kind in ('per_waybill','per_km','percent_of_price')),
  value       numeric not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.waybills (
  id           uuid primary key default gen_random_uuid(),
  number       bigserial unique,
  cargo        text not null default '',
  client       text not null default '',
  service_id   uuid references public.services(id) on delete set null,
  from_label   text not null default '',
  to_label     text not null default '',
  route        jsonb not null default '[]'::jsonb,   -- [[x,y], ...] in map pixels
  distance_km  numeric not null default 0,
  weight_t     numeric not null default 0,
  modifiers    jsonb not null default '[]'::jsonb,   -- selected modifier keys
  price        bigint not null default 0,
  vehicle      text not null default '',
  driver_id    uuid references public.employees(id) on delete set null,
  status       text not null default 'planned'
               check (status in ('planned','in_progress','done','approved','cancelled')),
  bonus        bigint not null default 0,
  notes        text not null default '',
  created_by   uuid references public.employees(id) on delete set null,
  created_at   timestamptz not null default now(),
  started_at   timestamptz,
  finished_at  timestamptz,
  approved_at  timestamptz,
  approved_by  uuid references public.employees(id) on delete set null
);

create table public.transactions (
  id          uuid primary key default gen_random_uuid(),
  date        date not null default current_date,
  kind        text not null check (kind in ('income','expense')),
  category    text not null default '',
  amount      bigint not null check (amount >= 0),
  comment     text not null default '',
  employee_id uuid references public.employees(id) on delete set null,
  waybill_id  uuid references public.waybills(id) on delete set null,
  payroll_id  uuid,
  created_by  uuid references public.employees(id) on delete set null,
  created_at  timestamptz not null default now()
);

create table public.payrolls (
  id          uuid primary key default gen_random_uuid(),
  period      text not null check (period ~ '^\d{4}-\d{2}$'),
  employee_id uuid not null references public.employees(id) on delete cascade,
  salary      bigint not null default 0,
  bonus       bigint not null default 0,
  penalty     bigint not null default 0,
  paid        boolean not null default false,
  paid_at     timestamptz,
  paid_by     uuid references public.employees(id) on delete set null,
  created_at  timestamptz not null default now(),
  unique (period, employee_id)
);

create table public.shifts (
  id          uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  started_at  timestamptz not null default now(),
  ended_at    timestamptz,
  note        text not null default ''
);

create table public.absences (
  id          uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  date        date not null default current_date,
  kind        text not null default 'unexcused' check (kind in ('excused','unexcused','vacation')),
  reason      text not null default '',
  created_by  uuid references public.employees(id) on delete set null,
  created_at  timestamptz not null default now()
);

create table public.activity_log (
  id          uuid primary key default gen_random_uuid(),
  at          timestamptz not null default now(),
  actor_id    uuid references public.employees(id) on delete set null,
  employee_id uuid references public.employees(id) on delete set null,
  action      text not null,
  details     text not null default ''
);

create index on public.waybills (driver_id);
create index on public.waybills (status);
create index on public.transactions (date);
create index on public.shifts (employee_id, started_at);
create index on public.absences (employee_id, date);
create index on public.activity_log (at desc);

-- ───────────────────────── Helpers ─────────────────────────

create or replace function public.me() returns uuid
language sql stable security definer set search_path = public as $$
  select e.id from employees e
  where e.user_id = auth.uid() and e.link_status = 'linked' and e.status = 'active'
$$;

create or replace function public.my_access() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((
    select p.access from employees e join positions p on p.id = e.position_id
    where e.user_id = auth.uid() and e.link_status = 'linked' and e.status = 'active'
  ), case when public.me() is not null then 'employee' else 'none' end)
$$;

create or replace function public.access_rank(a text) returns int
language sql immutable as $$
  select case a when 'leader' then 3 when 'manager' then 2 when 'employee' then 1 else 0 end
$$;

create or replace function public.is_staff() returns boolean
language sql stable as $$ select public.access_rank(public.my_access()) >= 1 $$;

create or replace function public.is_manager() returns boolean
language sql stable as $$ select public.access_rank(public.my_access()) >= 2 $$;

create or replace function public.is_leader() returns boolean
language sql stable as $$ select public.access_rank(public.my_access()) >= 3 $$;

-- Self-registration after VK login.
-- * If nobody has claimed a leader account yet, the first registrant becomes the owner.
-- * If the nickname matches an imported (unclaimed) employee, request a link.
-- * Otherwise create a pending candidate.
create or replace function public.register_self(p_nickname text, p_full_name text, p_vk_url text)
returns public.employees
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_row employees;
  v_bootstrap boolean;
  v_owner uuid;
  v_meta jsonb;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select * into v_row from employees where user_id = v_uid;
  if found then return v_row; end if;

  select raw_user_meta_data into v_meta from auth.users where id = v_uid;
  perform set_config('gd.bypass_guard', 'on', true);
  -- Password accounts are created per nickname: the account's nickname wins.
  if coalesce(v_meta->>'nickname', '') <> '' then p_nickname := v_meta->>'nickname'; end if;

  v_bootstrap := not exists (
    select 1 from employees e join positions p on p.id = e.position_id
    where e.link_status = 'linked' and p.access = 'leader'
  );

  select * into v_row from employees
  where lower(nickname) = lower(trim(p_nickname)) and user_id is null
  for update;

  if found then
    update employees set
      user_id = v_uid,
      link_status = case when v_bootstrap then 'linked' else 'pending' end,
      full_name = case when full_name = '' then coalesce(p_full_name, '') else full_name end,
      vk_url = case when coalesce(p_vk_url,'') <> '' then p_vk_url else vk_url end,
      vk_id = coalesce((v_meta->>'vk_id')::bigint, vk_id),
      avatar_url = coalesce(v_meta->>'avatar_url', avatar_url)
    where id = v_row.id
    returning * into v_row;
  else
    if exists (select 1 from employees where lower(nickname) = lower(trim(p_nickname))) then
      raise exception 'Этот ник уже привязан к другому аккаунту';
    end if;
    insert into employees (user_id, link_status, nickname, full_name, vk_url, vk_id, avatar_url, status)
    values (v_uid,
            case when v_bootstrap then 'linked' else 'pending' end,
            trim(p_nickname), coalesce(p_full_name,''), coalesce(p_vk_url,''),
            (v_meta->>'vk_id')::bigint, coalesce(v_meta->>'avatar_url',''),
            case when v_bootstrap then 'active' else 'pending' end)
    returning * into v_row;
  end if;

  if v_bootstrap then
    select id into v_owner from positions where access = 'leader' order by sort limit 1;
    update employees set position_id = coalesce(
        (select p.id from positions p where p.id = v_row.position_id and p.access = 'leader'), v_owner),
      status = 'active'
    where id = v_row.id returning * into v_row;
  end if;

  insert into activity_log (actor_id, employee_id, action, details)
  values (v_row.id, v_row.id, 'register', v_row.nickname);
  perform set_config('gd.bypass_guard', 'off', true);
  return v_row;
end $$;

-- ───────────────────────── Guards ─────────────────────────

-- Only leaders may promote to / edit leader positions.
create or replace function public.guard_employees() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_new text; v_old text;
begin
  if auth.uid() is null then return new; end if;  -- service role / migrations
  if current_setting('gd.bypass_guard', true) = 'on' then return new; end if;  -- register_self
  if public.is_leader() then return new; end if;
  select access into v_new from positions where id = new.position_id;
  if tg_op = 'UPDATE' then
    select access into v_old from positions where id = old.position_id;
  end if;
  if v_new = 'leader' or v_old = 'leader' then
    raise exception 'Только руководство может менять руководящие должности';
  end if;
  return new;
end $$;
create trigger guard_employees before insert or update on public.employees
for each row execute function public.guard_employees();

-- Drivers can move their own waybill along, but only managers set bonus/approve.
create or replace function public.guard_waybills() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_manager() then return new; end if;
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
create trigger guard_waybills before insert or update on public.waybills
for each row execute function public.guard_waybills();

-- ───────────────────────── RLS ─────────────────────────

alter table public.positions     enable row level security;
alter table public.employees     enable row level security;
alter table public.company_info  enable row level security;
alter table public.services      enable row level security;
alter table public.bonus_rules   enable row level security;
alter table public.waybills      enable row level security;
alter table public.transactions  enable row level security;
alter table public.payrolls      enable row level security;
alter table public.shifts        enable row level security;
alter table public.absences      enable row level security;
alter table public.activity_log  enable row level security;

-- Public pages: company info, prices, positions
create policy "read" on public.company_info for select using (true);
create policy "write" on public.company_info for all using (public.is_leader()) with check (public.is_leader());

create policy "read" on public.services for select using (active or public.is_manager());
create policy "write" on public.services for all using (public.is_manager()) with check (public.is_manager());

create policy "read" on public.positions for select using (true);
create policy "write" on public.positions for all using (public.is_leader()) with check (public.is_leader());

create policy "read" on public.bonus_rules for select using (public.is_staff());
create policy "write" on public.bonus_rules for all using (public.is_leader()) with check (public.is_leader());

-- Employees: staff see the roster; anyone signed in sees their own row
create policy "read" on public.employees for select
  using (public.is_staff() or user_id = auth.uid());
create policy "insert" on public.employees for insert with check (public.is_manager());
create policy "update" on public.employees for update using (public.is_manager()) with check (public.is_manager());
create policy "delete" on public.employees for delete using (public.is_leader());

-- Waybills
create policy "read" on public.waybills for select using (public.is_staff());
create policy "insert" on public.waybills for insert with check (public.is_staff());
create policy "update" on public.waybills for update
  using (public.is_manager() or driver_id = public.me() or created_by = public.me())
  with check (public.is_manager() or driver_id = public.me() or created_by = public.me());
create policy "delete" on public.waybills for delete using (public.is_manager());

-- Finances: managers only
create policy "all" on public.transactions for all using (public.is_manager()) with check (public.is_manager());

-- Payroll: own rows or managers
create policy "read" on public.payrolls for select using (public.is_manager() or employee_id = public.me());
create policy "write" on public.payrolls for all using (public.is_manager()) with check (public.is_manager());

-- Shifts: staff see all; you open/close your own; managers edit any
create policy "read" on public.shifts for select using (public.is_staff());
create policy "insert" on public.shifts for insert with check (employee_id = public.me() or public.is_manager());
create policy "update" on public.shifts for update
  using (employee_id = public.me() or public.is_manager())
  with check (employee_id = public.me() or public.is_manager());
create policy "delete" on public.shifts for delete using (public.is_manager());

create policy "read" on public.absences for select using (public.is_staff());
create policy "write" on public.absences for all using (public.is_manager()) with check (public.is_manager());

create policy "read" on public.activity_log for select using (public.is_staff());
create policy "insert" on public.activity_log for insert with check (public.is_staff() and actor_id = public.me());

grant execute on function public.register_self(text,text,text) to authenticated;

-- ───────────────────────── Realtime ─────────────────────────

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.positions, public.employees, public.company_info, public.services,
      public.bonus_rules, public.waybills, public.transactions, public.payrolls,
      public.shifts, public.absences, public.activity_log;
  end if;
end $$;

-- ───────────────────────── Public leadership list (for the "About" page) ─────────────────────────
create view public.public_leadership as
  select e.id, e.nickname, e.full_name, e.vk_url, e.vk_id, e.avatar_url, p.name as position, p.sort
  from public.employees e join public.positions p on p.id = e.position_id
  where e.status = 'active' and p.access in ('leader','manager');
grant select on public.public_leadership to anon, authenticated;
