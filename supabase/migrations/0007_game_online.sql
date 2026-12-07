-- GreenDelivery: weekly in-game online imported from the game's leader panel (ЛК → Панель лидера).
-- One row per nickname per week; staff can read, 'attendance' permission imports.

create table if not exists public.game_online (
  id           uuid primary key default gen_random_uuid(),
  week_start   date not null,
  nickname     text not null,
  employee_id  uuid references public.employees(id) on delete set null,
  game_rank    text not null default '',
  minutes      int  not null default 0 check (minutes >= 0),
  last_login   date,
  imported_at  timestamptz not null default now(),
  imported_by  uuid references public.employees(id) on delete set null,
  unique (week_start, nickname)
);
create index if not exists game_online_week_idx on public.game_online (week_start desc);

alter table public.game_online enable row level security;
drop policy if exists "read" on public.game_online;
drop policy if exists "write" on public.game_online;
create policy "read"  on public.game_online for select using (public.is_staff());
create policy "write" on public.game_online for all using (public.has_perm('attendance')) with check (public.has_perm('attendance'));

grant select, insert, update, delete on public.game_online to authenticated;

do $$ begin
  alter publication supabase_realtime add table public.game_online;
exception when others then null; end $$;
