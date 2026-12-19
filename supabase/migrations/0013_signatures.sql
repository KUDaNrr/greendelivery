-- GreenDelivery 0013: signatures and the company seal on waybills.
--  * Every employee keeps their own signature picture (drawn or uploaded on the "Сотрудникам" page).
--  * The company seal is company_info.settings.seal (edited with the "Страница компании" right).
--  * A driver signs a waybill with sign_waybill(); the list of who signed is waybills.driver_signs.
--    The dispatcher's and approver's signatures come from created_by / approved_by, the seal goes with approval.

create table if not exists public.signatures (
  id          uuid primary key default gen_random_uuid(),
  employee_id uuid not null unique references public.employees(id) on delete cascade,
  image       text not null check (image like 'data:image/%' and length(image) <= 400000),
  updated_at  timestamptz not null default now()
);
alter table public.signatures enable row level security;
drop policy if exists "read" on public.signatures;
drop policy if exists "write" on public.signatures;
create policy "read"  on public.signatures for select using (public.is_staff());
create policy "write" on public.signatures for all using (employee_id = public.me()) with check (employee_id = public.me());
grant select, insert, update, delete on public.signatures to authenticated;

alter table public.waybills add column if not exists driver_signs jsonb not null default '[]'::jsonb;  -- [{ "id": uuid, "at": timestamptz }]

-- Only sign_waybill() may add a driver's signature; leadership (right "waybills") may clear the list.
create or replace function public.guard_driver_signs() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.driver_signs is distinct from old.driver_signs
     and coalesce(current_setting('gd.signing', true), '') <> 'on'
     and not (public.has_perm('waybills') and new.driver_signs = '[]'::jsonb) then
    raise exception 'Подпись водителя ставится только кнопкой «Подписать»';
  end if;
  return new;
end $$;
drop trigger if exists guard_driver_signs on public.waybills;
create trigger guard_driver_signs before update of driver_signs on public.waybills
for each row execute function public.guard_driver_signs();

-- Same as in 0005, plus the signing pass-through.
create or replace function public.guard_waybills() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- sign_waybill() only appends to driver_signs; a driver may sign even an approved waybill
  if coalesce(current_setting('gd.signing', true), '') = 'on' then return new; end if;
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

create or replace function public.sign_waybill(wid uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w waybills; eid uuid := public.me();
begin
  if eid is null then raise exception 'Только для сотрудников'; end if;
  select * into w from waybills where id = wid for update;
  if not found then raise exception 'Путевой лист не найден'; end if;
  if w.status = 'cancelled' then raise exception 'Путевой лист отменён'; end if;
  if not exists (select 1 from jsonb_array_elements(coalesce(w.crew, '[]'::jsonb)) c where (c->>'driver_id')::uuid = eid)
     and w.driver_id is distinct from eid then
    raise exception 'Подписать может только водитель из этого путевого листа';
  end if;
  if not exists (select 1 from signatures where employee_id = eid) then
    raise exception 'Сначала загрузите свою подпись на странице «Сотрудникам»';
  end if;
  if exists (select 1 from jsonb_array_elements(w.driver_signs) s where (s->>'id')::uuid = eid) then return w.driver_signs; end if;
  perform set_config('gd.signing', 'on', true);
  update waybills set driver_signs = driver_signs || jsonb_build_array(jsonb_build_object('id', eid, 'at', now()))
  where id = wid returning driver_signs into w.driver_signs;
  perform set_config('gd.signing', 'off', true);
  return w.driver_signs;
end $$;
revoke all on function public.sign_waybill(uuid) from public, anon;
grant execute on function public.sign_waybill(uuid) to authenticated;

do $$ begin
  alter publication supabase_realtime add table public.signatures;
exception when others then null; end $$;
