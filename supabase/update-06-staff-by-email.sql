-- NEX1 update 6: managers add staff by email (no more "request access").
-- The person makes a normal account first (account page), then a manager adds their email.
-- Paste into Supabase > SQL Editor > Run. Safe to run more than once.

-- turn off the old request flow
revoke execute on function request_staff(text,text,text) from authenticated;

-- manager: add or update a staff member by email
create or replace function add_staff(p_email text, p_branch text default null, p_role text default 'staff') returns void
language plpgsql security definer set search_path=public, extensions as $$
declare u uuid;
begin
  if not is_manager() then raise exception 'managers only'; end if;
  if p_role not in ('staff','manager') then raise exception 'bad role'; end if;
  select id into u from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if u is null then raise exception 'no account with this email'; end if;
  insert into staff(user_id, branch_id, role) values (u, nullif(p_branch,''), p_role)
  on conflict (user_id) do update set branch_id = excluded.branch_id, role = excluded.role;
end $$;

-- manager: remove a staff member (not yourself)
create or replace function remove_staff(p_user uuid) returns void
language plpgsql security definer set search_path=public, extensions as $$
begin
  if not is_manager() then raise exception 'managers only'; end if;
  if p_user = auth.uid() then raise exception 'cannot remove yourself'; end if;
  delete from staff where user_id = p_user;
end $$;

-- manager: list staff with email and name
create or replace function list_staff() returns table(user_id uuid, email text, full_name text, branch_id text, role text)
language plpgsql security definer set search_path=public, extensions as $$
begin
  if not is_manager() then raise exception 'managers only'; end if;
  return query select s.user_id, u.email::text, p.full_name, s.branch_id, s.role
    from staff s join auth.users u on u.id = s.user_id left join profiles p on p.id = s.user_id
    order by s.role desc, u.email;
end $$;

revoke execute on function add_staff(text,text,text), remove_staff(uuid), list_staff() from public, anon;
grant execute on function add_staff(text,text,text), remove_staff(uuid), list_staff() to authenticated;
