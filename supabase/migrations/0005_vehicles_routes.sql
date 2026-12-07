-- GreenDelivery: vehicle types with call-out price, vehicle models (from the server wiki),
-- the company fleet (plates, VIN), multi-driver crews on waybills and map points on orders.
--
-- New permission key:
--   fleet   вести автопарк: машины компании, модели и типы транспорта

-- ───────── Vehicle types, models, fleet ─────────

create table if not exists public.vehicle_types (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  icon        text not null default '🚚',
  call_price  numeric not null default 0,       -- цена подачи одной машины этого типа
  description text not null default '',
  sort        int not null default 100,
  created_at  timestamptz not null default now()
);

create table if not exists public.vehicle_models (
  id          uuid primary key default gen_random_uuid(),
  wiki_id     int,
  name        text not null,
  type_id     uuid references public.vehicle_types(id) on delete set null,
  year        int,
  photo_url   text not null default '',
  max_speed   int,
  power       text not null default '',
  fuel        text not null default '',
  seats       int,
  price       numeric not null default 0,       -- цена в автосалоне
  sort        int not null default 100,
  created_at  timestamptz not null default now()
);

create table if not exists public.fleet (
  id          uuid primary key default gen_random_uuid(),
  model_id    uuid references public.vehicle_models(id) on delete set null,
  plate       text not null default '',
  vin         text not null default '',
  status      text not null default 'active' check (status in ('active','repair','inactive')),
  note        text not null default '',
  created_at  timestamptz not null default now()
);

-- ───────── Waybills: crew (several drivers / vehicles) and map stops ─────────

alter table public.waybills add column if not exists crew  jsonb not null default '[]';
alter table public.waybills add column if not exists stops jsonb not null default '[]';
alter table public.waybills add column if not exists call_total numeric not null default 0;
create index if not exists waybills_crew_idx on public.waybills using gin (crew);

-- Existing waybills: one crew member = the driver
update public.waybills set crew = jsonb_build_array(jsonb_build_object('driver_id', driver_id, 'vehicle_id', null, 'type_id', null))
where driver_id is not null and crew = '[]'::jsonb;

-- ───────── Orders: map points, route and wanted vehicle type ─────────

alter table public.orders add column if not exists stops jsonb not null default '[]';
alter table public.orders add column if not exists route jsonb not null default '[]';
alter table public.orders add column if not exists vehicle_type_id uuid references public.vehicle_types(id) on delete set null;
alter table public.orders add column if not exists vehicles int not null default 1 check (vehicles between 1 and 10);

-- ───────── Permissions ─────────

update public.positions set permissions = array_append(permissions, 'fleet')
where name in ('Владелец','Директор','Заместитель директора','Начальник автоколонны')
  and not ('fleet' = any(permissions));

create or replace function public.in_crew(c jsonb) returns boolean
language sql stable as $$ select c @> jsonb_build_array(jsonb_build_object('driver_id', public.me())) $$;

-- Drivers in the crew may start / finish the trip; only "waybills" changes the crew.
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
     or new.driver_id is distinct from old.driver_id
     or (new.crew is distinct from old.crew and old.created_by is distinct from public.me()) then
    raise exception 'Недостаточно прав';
  end if;
  return new;
end $$;

drop policy if exists "update" on public.waybills;
create policy "update" on public.waybills for update
  using (public.has_perm('waybills') or driver_id = public.me() or created_by = public.me() or public.in_crew(crew))
  with check (public.has_perm('waybills') or driver_id = public.me() or created_by = public.me() or public.in_crew(crew));

alter table public.vehicle_types  enable row level security;
alter table public.vehicle_models enable row level security;
alter table public.fleet          enable row level security;

-- Types and models are public (clients pick a vehicle type and see photos); the fleet is staff-only.
drop policy if exists "read"  on public.vehicle_types;
drop policy if exists "write" on public.vehicle_types;
create policy "read"  on public.vehicle_types for select using (true);
create policy "write" on public.vehicle_types for all
  using (public.has_perm('fleet') or public.has_perm('prices')) with check (public.has_perm('fleet') or public.has_perm('prices'));

drop policy if exists "read"  on public.vehicle_models;
drop policy if exists "write" on public.vehicle_models;
create policy "read"  on public.vehicle_models for select using (true);
create policy "write" on public.vehicle_models for all using (public.has_perm('fleet')) with check (public.has_perm('fleet'));

drop policy if exists "read"  on public.fleet;
drop policy if exists "write" on public.fleet;
create policy "read"  on public.fleet for select using (public.is_staff());
create policy "write" on public.fleet for all using (public.has_perm('fleet')) with check (public.has_perm('fleet'));

grant select on public.vehicle_types, public.vehicle_models to anon, authenticated;
grant insert, update, delete on public.vehicle_types, public.vehicle_models to authenticated;
grant select, insert, update, delete on public.fleet to authenticated;
grant execute on function public.in_crew(jsonb) to authenticated;

-- ───────── Seed: types and the models picked from the wiki (https://wiki.greentech-rp.com/pages/vehicles.html) ─────────

insert into public.vehicle_types (id, name, icon, call_price, description, sort)
select * from (values
  ('11111111-0000-4000-8000-000000000001'::uuid, 'Фура',            '🚛', 25000, 'Седельный тягач с полуприцепом: крупные и тяжёлые грузы, межгород', 1),
  ('11111111-0000-4000-8000-000000000002'::uuid, 'Грузовик',        '🚚', 15000, 'Бортовой или тентованный грузовик средней грузоподъёмности', 2),
  ('11111111-0000-4000-8000-000000000003'::uuid, 'Газель',          '🛻',  7000, 'Малотоннажный грузовик для города', 3),
  ('11111111-0000-4000-8000-000000000004'::uuid, 'Грузовой фургон', '🚐',  8000, 'Закрытый фургон: посылки, мебель, переезды', 4),
  ('11111111-0000-4000-8000-000000000005'::uuid, 'Прочее',          '🚗',  5000, 'Другой транспорт', 5)
) v(id, name, icon, call_price, description, sort)
where not exists (select 1 from public.vehicle_types);

insert into public.vehicle_models (wiki_id, name, type_id, year, photo_url, max_speed, power, fuel, seats, price, sort)
select v.wiki_id, v.name, t.id, v.year, 'https://wiki.greentech-rp.com/images/vehicles/' || v.wiki_id || '.png',
       v.max_speed, v.power, v.fuel, v.seats, v.price, v.sort
from (values
  (514,  'Volvo FH 750',    'Фура',            2018, 110, '345/469', 'ДТ',    2, 8500000, 1),
  (403,  'Kamaz',           'Фура',            2021, 101, '295/455', 'ДТ',    2, 7500000, 2),
  (515,  'Renault Premium', 'Фура',            2008, 101, '331/450', 'ДТ',    2, 6500000, 3),
  (3819, 'Scania R620',     'Грузовик',        2012, 141, '206/280', 'ДТ',    2, 8500000, 4),
  (3817, 'Gazon Next',      'Грузовик',        2022, 129, '112/152', 'ДТ',    2, 3500000, 5),
  (3818, 'MAN TGL',         'Грузовой фургон', 2022, 138, '149/190', 'ДТ',    2, 7000000, 6),
  (440,  'FIAT Ducato',     'Грузовой фургон', 2012, 136, '88/120',  'ДТ',    null, 1100000, 7),
  (482,  'Volkswagen T5',   'Грузовой фургон', 2014, 137, '103/140', 'ДТ',    null, 1500000, 8),
  (3821, 'Gazel Next',      'Газель',          2018, 119, '79/107',  'АИ-95', 2, 1800000, 9),
  (3820, 'Газель Бизнес',   'Газель',          2015, 119, '88/120',  'ДТ',    2, 1500000, 10),
  (609,  'ГАЗель',          'Газель',          2010, 102, '88/120',  'ДТ',    2, 1100000, 11)
) v(wiki_id, name, type_name, year, max_speed, power, fuel, seats, price, sort)
join public.vehicle_types t on t.name = v.type_name
where not exists (select 1 from public.vehicle_models);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.vehicle_types; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.vehicle_models; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.fleet; exception when duplicate_object then null; end;
  end if;
end $$;
