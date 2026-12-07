-- GreenDelivery: client reviews of completed orders. Public to read, one per order,
-- written by the client who placed it, removable by leadership (permission 'company').

create table if not exists public.reviews (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid unique references public.orders(id) on delete set null,
  client_id    uuid references public.clients(id) on delete set null,
  author_name  text not null default '',
  rating       int  not null check (rating between 1 and 5),
  text         text not null default '' check (length(text) <= 2000),
  driver_ids   uuid[] not null default '{}',
  driver_names text[] not null default '{}',
  route        text not null default '',
  created_at   timestamptz not null default now()
);
create index if not exists reviews_created_idx on public.reviews (created_at desc);

-- Fill author, drivers and route from the order itself, so the client cannot fake them.
create or replace function public.fill_review() returns trigger
language plpgsql security definer set search_path = public as $$
declare o orders; w waybills; ids uuid[];
begin
  select * into o from orders where id = new.order_id;
  if o.id is null then raise exception 'Заказ не найден'; end if;
  if auth.uid() is not null and not public.has_perm('company') then
    if o.client_id is distinct from public.my_client() then raise exception 'Можно оценить только свой заказ'; end if;
    if o.status <> 'done' then raise exception 'Оценить можно только выполненный заказ'; end if;
  end if;
  new.client_id := o.client_id;
  new.author_name := coalesce((select nickname from clients where id = o.client_id), '');
  new.route := o.from_label || ' → ' || o.to_label;
  select * into w from waybills where id = o.waybill_id;
  if w.id is not null then
    select coalesce(array_agg(distinct (c->>'driver_id')::uuid), '{}') into ids
      from jsonb_array_elements(coalesce(w.crew, '[]'::jsonb)) c where c->>'driver_id' is not null;
    if coalesce(array_length(ids, 1), 0) = 0 and w.driver_id is not null then ids := array[w.driver_id]; end if;
  end if;
  new.driver_ids := coalesce(ids, '{}');
  new.driver_names := coalesce((select array_agg(nickname order by nickname) from employees where id = any(new.driver_ids)), '{}');
  new.created_at := now();
  return new;
end $$;
drop trigger if exists fill_review on public.reviews;
create trigger fill_review before insert on public.reviews
for each row execute function public.fill_review();

alter table public.reviews enable row level security;
drop policy if exists "read" on public.reviews;
drop policy if exists "insert" on public.reviews;
drop policy if exists "delete" on public.reviews;
create policy "read"   on public.reviews for select using (true);
create policy "insert" on public.reviews for insert with check (public.my_client() is not null or public.has_perm('company'));
create policy "delete" on public.reviews for delete using (public.has_perm('company'));

grant select on public.reviews to anon, authenticated;
grant insert, delete on public.reviews to authenticated;

do $$ begin
  alter publication supabase_realtime add table public.reviews;
exception when others then null; end $$;
