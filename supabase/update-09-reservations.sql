-- NEX1 update 9: book a future date and time (reservations), check in on the day, staff sees today's reservations.
-- How it fits the live line: a reservation is a time slot, not a ticket. From 30 minutes before the slot until
-- 15 minutes after it, the person taps "Check in" and gets a real ticket that is called before walk-ins
-- (like appointment customers at a bank). Later than 15 minutes = missed; they can still take a normal ticket.
-- Paste into Supabase > SQL Editor > Run. Safe to run more than once.

-- opening hours per branch (minutes after midnight, Cairo time). Default Sun-Thu 08:00-15:00, 15-minute slots, 2 people per slot per service.
alter table branches add column if not exists open_min int not null default 480;
alter table branches add column if not exists close_min int not null default 900;
alter table branches add column if not exists slot_min int not null default 15;
alter table branches add column if not exists slot_cap int not null default 2;
alter table branches add column if not exists open_days int[] not null default '{0,1,2,3,4}'; -- 0 = Sunday

create table if not exists reservations(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  branch_id text not null,
  service_code text not null,
  slot_at timestamptz not null,
  status text not null default 'booked' check (status in ('booked','cancelled','checked_in')),
  code text not null default upper(substr(md5(gen_random_uuid()::text),1,6)),
  ticket_id uuid references tickets on delete set null,
  created_at timestamptz not null default now(),
  foreign key(branch_id, service_code) references services on delete cascade
);
create index if not exists reservations_slot_idx on reservations(branch_id, service_code, slot_at) where status <> 'cancelled';
create index if not exists reservations_user_idx on reservations(user_id, slot_at desc);
alter table reservations enable row level security;
drop policy if exists "own reservations" on reservations;
create policy "own reservations" on reservations for select to authenticated using (user_id = auth.uid());
revoke all on reservations from anon;
grant select on reservations to authenticated;

alter table tickets add column if not exists reservation_id uuid;

-- free slots for one service on one day (Cairo time). left = places still free in that slot.
create or replace function available_slots(p_branch text, p_service text, p_day date)
returns table(slot_at timestamptz, left_count int)
language plpgsql stable security definer set search_path=public, extensions as $$
declare b branches;
begin
  select * into b from branches where id = p_branch and active;
  if b.id is null then return; end if;
  if p_day < today_cairo() or p_day > today_cairo() + 14 then return; end if;
  if not (extract(dow from p_day)::int = any(b.open_days)) then return; end if;
  return query
    with s as (
      select ((p_day + make_interval(mins => m)) at time zone 'Africa/Cairo') as at
      from generate_series(b.open_min, b.close_min - b.slot_min, b.slot_min) m
    )
    select s.at, (b.slot_cap - (select count(*) from reservations r where r.branch_id = p_branch and r.service_code = p_service
                                and r.slot_at = s.at and r.status <> 'cancelled'))::int
    from s where s.at > now() + interval '30 minutes' order by s.at;
end $$;

-- book a slot (signed-in people only). Max 3 upcoming reservations, one per place per day.
create or replace function book_slot(p_branch text, p_service text, p_slot timestamptz)
returns table(id uuid, code text, slot_at timestamptz)
language plpgsql security definer set search_path=public, extensions as $$
declare r reservations; d date := (p_slot at time zone 'Africa/Cairo')::date; free int;
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  perform pg_advisory_xact_lock(hashtext('rs:'||p_branch||':'||p_service));
  select a.left_count into free from available_slots(p_branch, p_service, d) a where a.slot_at = p_slot;
  if free is null then raise exception 'slot not available'; end if;
  if free <= 0 then raise exception 'slot full'; end if;
  if (select count(*) from reservations x where x.user_id = auth.uid() and x.status = 'booked' and x.slot_at > now()) >= 3 then
    raise exception 'too many reservations'; end if;
  if exists(select 1 from reservations x where x.user_id = auth.uid() and x.status = 'booked' and x.branch_id = p_branch
            and (x.slot_at at time zone 'Africa/Cairo')::date = d) then raise exception 'already booked that day'; end if;
  insert into reservations(user_id, branch_id, service_code, slot_at) values (auth.uid(), p_branch, p_service, p_slot) returning * into r;
  return query select r.id, r.code, r.slot_at;
end $$;

-- move a reservation to another time (same place and service)
create or replace function reschedule_reservation(p_id uuid, p_slot timestamptz)
returns table(id uuid, code text, slot_at timestamptz)
language plpgsql security definer set search_path=public, extensions as $$
declare r reservations; free int;
begin
  select * into r from reservations x where x.id = p_id and x.user_id = auth.uid() and x.status = 'booked' for update;
  if r.id is null then raise exception 'reservation not found'; end if;
  perform pg_advisory_xact_lock(hashtext('rs:'||r.branch_id||':'||r.service_code));
  select a.left_count into free from available_slots(r.branch_id, r.service_code, (p_slot at time zone 'Africa/Cairo')::date) a where a.slot_at = p_slot;
  if free is null then raise exception 'slot not available'; end if;
  if free <= 0 then raise exception 'slot full'; end if;
  update reservations x set slot_at = p_slot where x.id = r.id returning * into r;
  return query select r.id, r.code, r.slot_at;
end $$;

create or replace function cancel_reservation(p_id uuid) returns void
language plpgsql security definer set search_path=public, extensions as $$
begin
  update reservations set status = 'cancelled' where id = p_id and user_id = auth.uid() and status = 'booked';
  if not found then raise exception 'reservation not found'; end if;
end $$;

-- on the day: turn the reservation into a real ticket that is called before walk-ins
create or replace function check_in(p_id uuid)
returns table(id uuid, label text, code text, ahead int)
language plpgsql security definer set search_path=public, extensions as $$
declare r reservations; t record;
begin
  select * into r from reservations x where x.id = p_id and x.user_id = auth.uid() for update;
  if r.id is null or r.status = 'cancelled' then raise exception 'reservation not found'; end if;
  if r.status = 'checked_in' then
    return query select k.id, k.label, k.code, 0 from tickets k where k.id = r.ticket_id; return; end if;
  if now() < r.slot_at - interval '30 minutes' then raise exception 'check-in not open yet'; end if;
  if now() > r.slot_at + interval '15 minutes' then raise exception 'reservation missed'; end if;
  select * into t from take_ticket(r.branch_id, r.service_code, 'web');
  update tickets k set level = greatest(k.level, 1), priority = true, reservation_id = r.id where k.id = t.id;
  update reservations x set status = 'checked_in', ticket_id = t.id where x.id = r.id;
  insert into log(ticket_id,branch_id,day,kind,detail,actor) values(t.id, r.branch_id, today_cairo(), 'checked_in', t.label||' reservation '||to_char(r.slot_at at time zone 'Africa/Cairo','HH24:MI'), auth.uid());
  return query select t.id, t.label, t.code,
    (select count(*)::int from tickets k where k.branch_id = r.branch_id and k.day = today_cairo() and k.status = 'waiting' and k.level >= 1 and k.seq < (select seq from tickets where tickets.id = t.id));
end $$;

-- the signed-in person's reservations (upcoming and past). status 'missed' = booked but the time passed.
create or replace function my_reservations()
returns table(id uuid, branch_id text, service_code text, slot_at timestamptz, status text, code text, ticket_id uuid, created_at timestamptz)
language sql stable security definer set search_path=public, extensions as $$
  select r.id, r.branch_id, r.service_code, r.slot_at,
         case when r.status = 'booked' and r.slot_at + interval '15 minutes' < now() then 'missed' else r.status end,
         r.code, r.ticket_id, r.created_at
  from reservations r where r.user_id = auth.uid() order by r.slot_at desc limit 50 $$;

-- staff: today's reservations at their branch (no personal data, just times and codes)
create or replace function branch_reservations(p_branch text)
returns table(slot_at timestamptz, service_code text, status text, label text)
language plpgsql stable security definer set search_path=public, extensions as $$
begin
  if not is_staff(p_branch) then raise exception 'staff only'; end if;
  return query select r.slot_at, r.service_code,
    case when r.status = 'booked' and r.slot_at + interval '15 minutes' < now() then 'missed' else r.status end,
    k.label
  from reservations r left join tickets k on k.id = r.ticket_id
  where r.branch_id = p_branch and (r.slot_at at time zone 'Africa/Cairo')::date = today_cairo() and r.status <> 'cancelled'
  order by r.slot_at;
end $$;

revoke execute on function available_slots(text,text,date) from public;
grant execute on function available_slots(text,text,date) to anon, authenticated;
revoke execute on function book_slot(text,text,timestamptz), reschedule_reservation(uuid,timestamptz), cancel_reservation(uuid), check_in(uuid), my_reservations(), branch_reservations(text) from public, anon;
grant execute on function book_slot(text,text,timestamptz), reschedule_reservation(uuid,timestamptz), cancel_reservation(uuid), check_in(uuid), my_reservations(), branch_reservations(text) to authenticated;
