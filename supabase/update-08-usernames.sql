-- NEX1 update 8: a unique username for every account (no two people can have the same one,
-- capital letters don't count: "Seif" and "seif" are the same name). People can change it later.
-- Managers can add staff by email or by @username.
-- Paste into Supabase > SQL Editor > Run. Safe to run more than once.

alter table profiles add column if not exists username text;

-- rules: 3-20 characters, English letters, numbers, _ or . ; starts with a letter; stored in small letters
alter table profiles drop constraint if exists profiles_username_format;
alter table profiles add constraint profiles_username_format
  check (username is null or (username = lower(username) and username ~ '^[a-z][a-z0-9_.]{2,19}$'));

-- the real guarantee: one username per account, case-insensitive
create unique index if not exists profiles_username_key on profiles (lower(username));

-- words nobody can take
create or replace function username_reserved(p text) returns boolean language sql immutable as $$
  select lower(p) = any (array['admin','administrator','nex1','support','help','staff','manager','root',
    'system','official','officials','api','www','mail','null','undefined','test','moderator','security'])
$$;

create or replace function profiles_check_username() returns trigger language plpgsql as $$
begin
  if new.username is not null then
    new.username := lower(trim(new.username));
    if username_reserved(new.username) then raise exception 'username reserved' using errcode = '23514'; end if;
  end if;
  return new;
end $$;
drop trigger if exists profiles_check_username on profiles;
create trigger profiles_check_username before insert or update of username on profiles
  for each row execute function profiles_check_username();

-- live "available / taken" check on the sign-up and settings forms.
-- Answers only yes/no: it never shows who owns a name.
create or replace function username_available(p_username text) returns boolean
language sql stable security definer set search_path=public, extensions as $$
  select lower(trim(p_username)) ~ '^[a-z][a-z0-9_.]{2,19}$'
     and not username_reserved(p_username)
     and not exists (select 1 from profiles where lower(username) = lower(trim(p_username))
                     and id is distinct from auth.uid())
$$;
revoke execute on function username_available(text) from public;
grant execute on function username_available(text) to anon, authenticated;

-- manager: add staff by email OR @username
create or replace function add_staff(p_email text, p_branch text default null, p_role text default 'staff') returns void
language plpgsql security definer set search_path=public, extensions as $$
declare u uuid; k text := trim(p_email);
begin
  if not is_manager() then raise exception 'managers only'; end if;
  if p_role not in ('staff','manager') then raise exception 'bad role'; end if;
  if position('@' in k) > 1 then
    select id into u from auth.users where lower(email) = lower(k) limit 1;
    if u is null then raise exception 'no account with this email'; end if;
  else
    select id into u from profiles where lower(username) = lower(ltrim(k, '@')) limit 1;
    if u is null then raise exception 'no account with this username'; end if;
  end if;
  insert into staff(user_id, branch_id, role) values (u, nullif(p_branch,''), p_role)
  on conflict (user_id) do update set branch_id = excluded.branch_id, role = excluded.role;
end $$;

-- manager: staff list now shows the username too
drop function if exists list_staff();
create function list_staff() returns table(user_id uuid, email text, full_name text, username text, branch_id text, role text)
language plpgsql security definer set search_path=public, extensions as $$
begin
  if not is_manager() then raise exception 'managers only'; end if;
  return query select s.user_id, u.email::text, p.full_name, p.username, s.branch_id, s.role
    from staff s join auth.users u on u.id = s.user_id left join profiles p on p.id = s.user_id
    order by s.role desc, u.email;
end $$;
revoke execute on function add_staff(text,text,text), list_staff() from public, anon;
grant execute on function add_staff(text,text,text), list_staff() to authenticated;
