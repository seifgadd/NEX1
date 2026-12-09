-- NEX1 update 3: triage levels, doctor-arrived alerts, leave-home alerts, officials dashboard.
-- Paste into Supabase > SQL Editor > New query, then Run. Safe to run more than once.

-- ---------- triage: 0 normal, 1 priority, 2 urgent. No reason is ever stored. ----------
alter table tickets add column if not exists level smallint not null default 0;
do $$ begin
  alter table tickets add constraint tickets_level_ck check (level between 0 and 2);
exception when duplicate_object then null; end $$;
update tickets set level=1 where priority and level=0;

create or replace function set_level(p_ticket uuid, p_level int) returns void language plpgsql security definer set search_path=public, extensions as $$
declare t tickets;
begin
  select * into t from tickets where id=p_ticket;
  if t.id is null or not is_staff(t.branch_id) then raise exception 'staff only'; end if;
  if p_level not between 0 and 2 then raise exception 'bad level'; end if;
  update tickets set level=p_level, priority=(p_level>0) where id=p_ticket;
  insert into log(ticket_id,branch_id,day,kind,detail,actor) values(t.id,t.branch_id,t.day,'level_'||p_level,t.label,auth.uid());
end $$;

-- the old priority switch keeps working and maps to level 1
create or replace function set_priority(p_ticket uuid, p_on boolean) returns void language plpgsql security definer set search_path=public, extensions as $$
begin perform set_level(p_ticket, case when p_on then 1 else 0 end); end $$;

-- call next: urgent first, then priority, then arrival order
create or replace function call_next(p_branch text, p_counter int, p_service text default null)
returns table(id uuid, label text) language plpgsql security definer set search_path=public, extensions as $$
declare t tickets; d date := today_cairo();
begin
  if not is_staff(p_branch) then raise exception 'staff only'; end if;
  perform pg_advisory_xact_lock(hashtext('tk:'||p_branch));
  for t in update tickets x set status='served', done_at=now() where x.branch_id=p_branch and x.day=d and x.status='called' and x.counter=p_counter returning * loop
    insert into log(ticket_id,branch_id,day,kind,detail,actor) values(t.id,p_branch,d,'served',t.label,auth.uid());
  end loop;
  select * into t from tickets x where x.branch_id=p_branch and x.day=d and x.status='waiting' and (p_service is null or x.service_code=p_service)
    order by x.level desc, x.seq asc limit 1 for update;
  if t.id is null then return; end if;
  update tickets x set status='called', counter=p_counter, called_at=now() where x.id=t.id;
  insert into log(ticket_id,branch_id,day,kind,detail,actor) values(t.id,p_branch,d,'called',t.label||' counter '||p_counter,auth.uid());
  return query select t.id,t.label;
end $$;

create or replace view public_tickets as
  select id,branch_id,service_code,day,seq,num,label,channel,status,priority,counter,created_at,called_at,done_at,level
  from tickets where day=today_cairo();
grant select on public_tickets to anon, authenticated;

-- ---------- doctor arrived (hospital clinics; works for any service) ----------
create table if not exists service_status(
  branch_id text not null, service_code text not null,
  doctor_in boolean not null default false,
  changed_at timestamptz not null default now(),
  day date not null default (now() at time zone 'Africa/Cairo')::date,
  primary key(branch_id, service_code),
  foreign key(branch_id, service_code) references services on delete cascade
);
alter table service_status enable row level security;
drop policy if exists "read service status" on service_status;
create policy "read service status" on service_status for select using (true);
grant select on service_status to anon, authenticated;
grant all on service_status to service_role;

create or replace function set_doctor(p_branch text, p_service text, p_in boolean) returns void language plpgsql security definer set search_path=public, extensions as $$
begin
  if not is_staff(p_branch) then raise exception 'staff only'; end if;
  insert into service_status(branch_id,service_code,doctor_in,changed_at,day) values(p_branch,p_service,p_in,now(),today_cairo())
    on conflict (branch_id,service_code) do update set doctor_in=excluded.doctor_in, changed_at=excluded.changed_at, day=excluded.day;
  insert into log(branch_id,day,kind,detail,actor) values(p_branch,today_cairo(),case when p_in then 'doctor_in' else 'doctor_out' end,p_service,auth.uid());
end $$;

-- ---------- leave-home alert (WhatsApp): minutes from home, kept with the private contact ----------
alter table ticket_contacts add column if not exists travel_min int;
alter table ticket_contacts add column if not exists leave_sent boolean not null default false;
alter table ticket_contacts add column if not exists doc_sent boolean not null default false;

-- ---------- officials dashboard: counts and waits by branch, day and hour. Managers only. ----------
create or replace function branch_stats(p_from date, p_to date)
returns table(branch_id text, day date, hour int, issued int, served int, no_show int, cancelled int, urgent int, avg_wait numeric, avg_service numeric)
language plpgsql stable security definer set search_path=public, extensions as $$
begin
  if not is_manager() then raise exception 'managers only'; end if;
  return query
  select t.branch_id, t.day, extract(hour from t.created_at at time zone 'Africa/Cairo')::int,
    count(*)::int,
    count(*) filter (where t.status='served')::int,
    count(*) filter (where t.status='skipped')::int,
    count(*) filter (where t.status='cancelled')::int,
    count(*) filter (where t.level=2)::int,
    round((avg(extract(epoch from (t.called_at-t.created_at))/60) filter (where t.called_at is not null))::numeric,1),
    round((avg(extract(epoch from (t.done_at-t.called_at))/60) filter (where t.status='served' and t.done_at is not null and t.called_at is not null))::numeric,1)
  from tickets t where t.day between p_from and p_to
  group by 1,2,3 order by 1,2,3;
end $$;

grant execute on function set_level(uuid,int), set_doctor(text,text,boolean), branch_stats(date,date) to authenticated;
grant execute on function set_level(uuid,int), set_doctor(text,text,boolean), branch_stats(date,date), call_next(text,int,text), set_priority(uuid,boolean) to service_role;
revoke execute on function set_level(uuid,int), set_doctor(text,text,boolean), branch_stats(date,date) from anon, public;

-- ---------- pilot requests from the website form. Anyone can send one; only managers can read them. ----------
create table if not exists pilot_requests(
  id bigserial primary key,
  name text not null check (length(name) between 1 and 100),
  org text not null check (length(org) between 1 and 150),
  kind text not null check (kind in ('hosp','traffic','bank','ins','reg','other')),
  phone text not null check (length(phone) between 5 and 20),
  created_at timestamptz not null default now()
);
alter table pilot_requests enable row level security;
drop policy if exists "anyone sends a pilot request" on pilot_requests;
create policy "anyone sends a pilot request" on pilot_requests for insert to anon, authenticated with check (true);
drop policy if exists "managers read pilot requests" on pilot_requests;
create policy "managers read pilot requests" on pilot_requests for select to authenticated using (is_manager());
grant insert on pilot_requests to anon, authenticated;
grant select on pilot_requests to authenticated;
grant usage on sequence pilot_requests_id_seq to anon, authenticated;
grant all on pilot_requests to service_role;
