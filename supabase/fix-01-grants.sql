-- NEX1 fix 1: newer Supabase projects don't give the website read access to tables by default.
-- Paste into SQL Editor > New query > Run. Safe to run more than once.
grant usage on schema public to anon, authenticated, service_role;
grant select on branches, services to anon, authenticated;
grant select on staff to authenticated;
grant select on log to authenticated;
grant select on public_tickets to anon, authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
