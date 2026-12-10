-- NEX1 update 4: citizen accounts (sign up / log in), profile settings, ticket history,
-- and WhatsApp alerts for website bookings. Paste into Supabase > SQL Editor > Run. Safe to run more than once.
-- Booking still works without an account.

create table if not exists profiles(
  id uuid primary key references auth.users on delete cascade,
  full_name text check (char_length(full_name) <= 80),
  phone text check (phone ~ '^[0-9]{8,15}$'),          -- digits only, with country code (e.g. 2010...)
  lang text not null default 'ar' check (lang in ('ar','en')),
  wa_alerts boolean not null default true,            -- send WhatsApp alerts for website bookings
  trip_min int check (trip_min between 1 and 240),    -- usual trip time, used for the leave-home alert
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table profiles enable row level security;
drop policy if exists "own profile read" on profiles;
create policy "own profile read" on profiles for select to authenticated using (id = auth.uid());
drop policy if exists "own profile insert" on profiles;
create policy "own profile insert" on profiles for insert to authenticated with check (id = auth.uid());
drop policy if exists "own profile update" on profiles;
create policy "own profile update" on profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
revoke all on profiles from anon;
grant select, insert, update on profiles to authenticated;

-- which account booked a ticket (website bookings only)
alter table tickets add column if not exists user_id uuid references auth.users on delete set null;
create index if not exists tickets_user_idx on tickets(user_id, created_at desc);

create or replace function tickets_set_user() returns trigger language plpgsql security definer set search_path=public, extensions as $$
begin
  if new.channel = 'web' and new.user_id is null then new.user_id := auth.uid(); end if;
  return new;
end $$;
drop trigger if exists tickets_set_user on tickets;
create trigger tickets_set_user before insert on tickets for each row execute function tickets_set_user();

-- website booking by a signed-in person with a phone and WhatsApp alerts on: alerts go to their WhatsApp too
create or replace function tickets_link_wa() returns trigger language plpgsql security definer set search_path=public, extensions as $$
declare p profiles;
begin
  if new.user_id is null then return new; end if;
  select * into p from profiles where id = new.user_id;
  if p.phone is not null and p.wa_alerts then
    insert into ticket_contacts(ticket_id, wa_id, travel_min) values (new.id, p.phone, p.trip_min) on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists tickets_link_wa on tickets;
create trigger tickets_link_wa after insert on tickets for each row execute function tickets_link_wa();

-- the signed-in person's own tickets, newest first
create or replace function my_tickets() returns table(id uuid, day date, branch_id text, service_code text, label text, status text, created_at timestamptz, code text)
language sql stable security definer set search_path=public, extensions as $$
  select t.id, t.day, t.branch_id, t.service_code, t.label, t.status, t.created_at, t.code
  from tickets t where t.user_id = auth.uid() order by t.created_at desc limit 50 $$;
revoke execute on function my_tickets() from public, anon;
grant execute on function my_tickets() to authenticated;
revoke execute on function tickets_set_user(), tickets_link_wa() from public, anon, authenticated;
