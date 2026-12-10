-- NEX1 update 5: staff sign up with manager approval.
-- Anyone can ask to join as staff; only a manager can approve and pick the branch.
-- Paste into Supabase > SQL Editor > Run. Safe to run more than once.

create table if not exists staff_requests(
  user_id uuid primary key references auth.users on delete cascade,
  full_name text not null check (char_length(full_name) between 2 and 80),
  phone text check (phone ~ '^[0-9]{8,15}$'),
  branch_id text references branches,          -- the branch they say they work at
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
alter table staff_requests enable row level security;
drop policy if exists "own request read" on staff_requests;
create policy "own request read" on staff_requests for select to authenticated using (user_id = auth.uid() or is_manager());
revoke all on staff_requests from anon, authenticated;
grant select on staff_requests to authenticated;

-- send or resend my request (only while not approved)
create or replace function request_staff(p_name text, p_phone text, p_branch text) returns void
language plpgsql security definer set search_path=public, extensions as $$
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  if exists(select 1 from staff where user_id = auth.uid()) then raise exception 'already staff'; end if;
  insert into staff_requests(user_id, full_name, phone, branch_id, status, created_at, decided_at)
  values (auth.uid(), trim(p_name), nullif(p_phone,''), p_branch, 'pending', now(), null)
  on conflict (user_id) do update set full_name = excluded.full_name, phone = excluded.phone, branch_id = excluded.branch_id,
    status = 'pending', created_at = now(), decided_at = null;
end $$;

-- manager: approve (with branch and role) or reject
create or replace function decide_staff(p_user uuid, p_approve boolean, p_branch text default null, p_role text default 'staff') returns void
language plpgsql security definer set search_path=public, extensions as $$
begin
  if not is_manager() then raise exception 'managers only'; end if;
  if p_role not in ('staff','manager') then raise exception 'bad role'; end if;
  if not exists(select 1 from staff_requests where user_id = p_user) then raise exception 'no request'; end if;
  if p_approve then
    insert into staff(user_id, branch_id, role) values (p_user, p_branch, p_role)
    on conflict (user_id) do update set branch_id = excluded.branch_id, role = excluded.role;
  end if;
  update staff_requests set status = case when p_approve then 'approved' else 'rejected' end, decided_at = now() where user_id = p_user;
end $$;

revoke execute on function request_staff(text,text,text), decide_staff(uuid,boolean,text,text) from public, anon;
grant execute on function request_staff(text,text,text), decide_staff(uuid,boolean,text,text) to authenticated;
