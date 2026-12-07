-- Newer Supabase projects do not auto-grant table access to the API roles.
-- Access is still limited row-by-row by the RLS policies in 0001_init.sql.
grant usage on schema public to anon, authenticated;
grant select on public.positions, public.company_info, public.services to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to anon, authenticated;
