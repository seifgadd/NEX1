-- NEX1 MVP database. Paste this whole file into Supabase > SQL Editor > New query, then press Run.
-- Safe to run once on a new project.

create extension if not exists pgcrypto;

-- ---------- places ----------
create table if not exists branches(
  id text primary key,
  sector text not null check (sector in ('hosp','traffic','bank','ins','reg','other')),
  name_ar text not null, name_en text not null,
  counters int not null default 3,
  active boolean not null default true
);
create table if not exists services(
  branch_id text not null references branches on delete cascade,
  code text not null,                -- one letter: A, B, C
  name_ar text not null, name_en text not null,
  avg_min int not null default 8,    -- starting guess for minutes per person
  docs jsonb not null default '[]',  -- [["عربي","English"], ...]
  primary key(branch_id, code)
);

-- ---------- tickets (no personal data in here) ----------
create table if not exists tickets(
  id uuid primary key default gen_random_uuid(),
  branch_id text not null references branches,
  service_code text not null,
  day date not null default (now() at time zone 'Africa/Cairo')::date,
  seq int not null,                  -- order of arrival in this branch today
  num int not null,                  -- number within the service today
  label text not null,               -- e.g. A-007
  channel text not null check (channel in ('whatsapp','walkin','web')),
  status text not null default 'waiting' check (status in ('waiting','called','served','skipped','cancelled')),
  priority boolean not null default false,   -- no reason is stored, on purpose
  counter int,
  created_at timestamptz not null default now(),
  called_at timestamptz, done_at timestamptz,
  near_sent boolean not null default false,
  code text not null default upper(substr(md5(gen_random_uuid()::text),1,6)),  -- private code to cancel/follow
  unique(branch_id, day, seq)
);
create index if not exists tickets_branch_day on tickets(branch_id, day, status);

-- WhatsApp number of a ticket holder: only the server can read it
create table if not exists ticket_contacts(ticket_id uuid primary key references tickets on delete cascade, wa_id text not null);
create table if not exists wa_sessions(wa_id text primary key, state jsonb not null default '{}', updated_at timestamptz not null default now());

-- staff accounts: link a Supabase Auth user to a branch. branch_id null = every branch. role manager sees the log.
create table if not exists staff(user_id uuid primary key references auth.users on delete cascade, branch_id text references branches, role text not null default 'staff' check (role in ('staff','manager')));

-- ---------- fair-line log: every event, chained by fingerprints ----------
create table if not exists log(
  id bigserial primary key,
  ticket_id uuid, branch_id text not null, day date not null,
  kind text not null, detail text not null default '',
  at timestamptz not null default now(),
  actor uuid,
  prev_hash text, hash text
);
create or replace function log_chain() returns trigger language plpgsql set search_path=public, extensions as $$
begin
  perform pg_advisory_xact_lock(hashtext('log:'||new.branch_id));
  select hash into new.prev_hash from log where branch_id=new.branch_id and day=new.day order by id desc limit 1;
  new.prev_hash := coalesce(new.prev_hash,'0');
  new.hash := encode(digest(concat_ws('|',new.prev_hash,new.ticket_id::text,new.kind,new.detail,to_char(new.at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US')),'sha256'),'hex');
  return new;
end $$;
drop trigger if exists log_chain on log;
create trigger log_chain before insert on log for each row execute function log_chain();

-- ---------- helpers ----------
create or replace function today_cairo() returns date language sql stable as $$ select (now() at time zone 'Africa/Cairo')::date $$;
create or replace function is_staff(b text) returns boolean language sql stable security definer set search_path=public, extensions as $$
  select exists(select 1 from staff where user_id=auth.uid() and (branch_id is null or branch_id=b)) $$;
create or replace function is_manager() returns boolean language sql stable security definer set search_path=public, extensions as $$
  select exists(select 1 from staff where user_id=auth.uid() and role='manager') $$;

-- take a ticket. web: anyone. walkin: staff of the branch. whatsapp: only the server (service role).
create or replace function take_ticket(p_branch text, p_service text, p_channel text, p_wa text default null)
returns table(id uuid, label text, code text, ahead int) language plpgsql security definer set search_path=public, extensions as $$
declare t tickets; d date := today_cairo();
begin
  if p_channel='whatsapp' and coalesce(auth.role(),'')<>'service_role' then raise exception 'not allowed'; end if;
  if p_channel='walkin' and not is_staff(p_branch) then raise exception 'staff only'; end if;
  if p_channel not in ('web','walkin','whatsapp') then raise exception 'bad channel'; end if;
  if not exists(select 1 from services s join branches b on b.id=s.branch_id where s.branch_id=p_branch and s.code=p_service and b.active) then raise exception 'unknown service'; end if;
  perform pg_advisory_xact_lock(hashtext('tk:'||p_branch));
  insert into tickets(branch_id,service_code,day,seq,num,label,channel)
  select p_branch,p_service,d,
         coalesce((select max(x.seq) from tickets x where x.branch_id=p_branch and x.day=d),0)+1,
         n, p_service||'-'||lpad(n::text,3,'0'), p_channel
  from (select coalesce((select max(x.num) from tickets x where x.branch_id=p_branch and x.day=d and x.service_code=p_service),0)+1 as n) q
  returning * into t;
  if p_wa is not null then insert into ticket_contacts values(t.id,p_wa); end if;
  insert into log(ticket_id,branch_id,day,kind,detail,actor) values(t.id,p_branch,d,'issued',t.label||' '||p_channel,auth.uid());
  return query select t.id,t.label,t.code,(select count(*)::int from tickets x where x.branch_id=p_branch and x.day=d and x.status='waiting' and x.seq<t.seq);
end $$;

-- staff: finish the person at this counter and call the next one (priority first, then arrival order)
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
    order by x.priority desc, x.seq asc limit 1 for update;
  if t.id is null then return; end if;
  update tickets x set status='called', counter=p_counter, called_at=now() where x.id=t.id;
  insert into log(ticket_id,branch_id,day,kind,detail,actor) values(t.id,p_branch,d,'called',t.label||' counter '||p_counter,auth.uid());
  return query select t.id,t.label;
end $$;

-- staff: mark served or no-show (skipped)
create or replace function finish_ticket(p_ticket uuid, p_status text) returns void language plpgsql security definer set search_path=public, extensions as $$
declare t tickets;
begin
  select * into t from tickets where id=p_ticket;
  if t.id is null or not is_staff(t.branch_id) then raise exception 'staff only'; end if;
  if p_status not in ('served','skipped') then raise exception 'bad status'; end if;
  update tickets set status=p_status, done_at=now() where id=p_ticket;
  insert into log(ticket_id,branch_id,day,kind,detail,actor) values(t.id,t.branch_id,t.day,p_status,t.label,auth.uid());
end $$;

-- staff: priority on/off. The reason is never stored (protects medical privacy); the change itself is logged.
create or replace function set_priority(p_ticket uuid, p_on boolean) returns void language plpgsql security definer set search_path=public, extensions as $$
declare t tickets;
begin
  select * into t from tickets where id=p_ticket;
  if t.id is null or not is_staff(t.branch_id) then raise exception 'staff only'; end if;
  update tickets set priority=p_on where id=p_ticket;
  insert into log(ticket_id,branch_id,day,kind,detail,actor) values(t.id,t.branch_id,t.day,case when p_on then 'priority_on' else 'priority_off' end,t.label,auth.uid());
end $$;

-- citizen: cancel with the private code
create or replace function cancel_ticket(p_ticket uuid, p_code text) returns void language plpgsql security definer set search_path=public, extensions as $$
declare t tickets;
begin
  select * into t from tickets where id=p_ticket and code=upper(p_code) and status='waiting';
  if t.id is null then raise exception 'not found'; end if;
  update tickets set status='cancelled', done_at=now() where id=t.id;
  insert into log(ticket_id,branch_id,day,kind,detail) values(t.id,t.branch_id,t.day,'cancelled',t.label);
end $$;

-- citizen: find a ticket by its code (to follow it from another phone)
create or replace function find_ticket(p_code text) returns table(id uuid, branch_id text, label text) language sql stable security definer set search_path=public, extensions as $$
  select id,branch_id,label from tickets where code=upper(p_code) and day=today_cairo() and status in ('waiting','called') $$;

-- manager: check the chain. Returns the first broken log id, or null when intact.
create or replace function verify_log(p_branch text, p_day date) returns bigint language plpgsql stable security definer set search_path=public, extensions as $$
declare r log; prev text := '0'; h text;
begin
  if not is_manager() and not is_staff(p_branch) then raise exception 'staff only'; end if;
  for r in select * from log where branch_id=p_branch and day=p_day order by id loop
    h := encode(digest(concat_ws('|',prev,r.ticket_id::text,r.kind,r.detail,to_char(r.at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US')),'sha256'),'hex');
    if r.prev_hash<>prev or r.hash<>h then return r.id; end if;
    prev := r.hash;
  end loop;
  return null;
end $$;

-- ---------- what the public may read ----------
create or replace view public_tickets as
  select id,branch_id,service_code,day,seq,num,label,channel,status,priority,counter,created_at,called_at,done_at
  from tickets where day=today_cairo();

alter table branches enable row level security;
alter table services enable row level security;
alter table tickets enable row level security;
alter table ticket_contacts enable row level security;
alter table wa_sessions enable row level security;
alter table staff enable row level security;
alter table log enable row level security;
drop policy if exists "read branches" on branches; create policy "read branches" on branches for select using (true);
drop policy if exists "read services" on services; create policy "read services" on services for select using (true);
drop policy if exists "staff read own row" on staff; create policy "staff read own row" on staff for select using (user_id=auth.uid());
drop policy if exists "managers read log" on log; create policy "managers read log" on log for select using (is_manager() or is_staff(branch_id));
revoke all on tickets, ticket_contacts, wa_sessions, log from anon, authenticated;
grant select on log to authenticated;
grant usage on schema public to anon, authenticated, service_role;
grant select on branches, services to anon, authenticated;
grant select on staff to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
grant select on public_tickets to anon, authenticated;
revoke execute on function take_ticket(text,text,text,text) from public;
grant execute on function take_ticket(text,text,text,text) to anon, authenticated, service_role;
grant execute on function call_next(text,int,text), finish_ticket(uuid,text), set_priority(uuid,boolean), verify_log(text,date) to authenticated;
grant execute on function cancel_ticket(uuid,text), find_ticket(text) to anon, authenticated;

-- ---------- sample places (edit or replace with the real pilot branches) ----------
insert into branches values
 ('h1','hosp','مستشفى عام – المعادي: العيادات الخارجية','General hospital – Maadi: outpatient clinics',3,true),
 ('t1','traffic','وحدة مرور – مدينة نصر','Traffic unit – Nasr City',4,true),
 ('b1','bank','بنك – فرع الدقي','Bank – Dokki branch',4,true),
 ('i1','ins','تأمينات ومعاشات – شبرا','Social insurance & pensions – Shubra',3,true),
 ('r1','reg','شهر عقاري – الدقي','Real estate registry – Dokki',3,true)
on conflict do nothing;
insert into services values
 ('h1','A','عيادة باطنة','Internal medicine clinic',8,'[["بطاقة الرقم القومي","National ID card"],["تذكرة الكشف","Clinic visit ticket"],["تحاليل أو أشعة سابقة","Previous tests or scans"]]'),
 ('h1','B','عيادة عظام','Orthopaedic clinic',10,'[["بطاقة الرقم القومي","National ID card"],["أشعة سابقة","Previous X-rays"]]'),
 ('h1','C','عيادة أطفال','Paediatrics clinic',9,'[["شهادة ميلاد الطفل","Child birth certificate"],["كارت التطعيمات","Vaccination card"]]'),
 ('t1','A','تجديد رخصة قيادة','Renew driving licence',8,'[["الرخصة القديمة","Old licence"],["بطاقة الرقم القومي وصورة","National ID and a copy"],["شهادة الكشف الطبي","Medical test certificate"]]'),
 ('t1','B','تجديد رخصة سيارة','Renew car licence',10,'[["رخصة السيارة","Car licence"],["شهادة الفحص الفني","Technical inspection"],["وثيقة التأمين الإجباري","Compulsory insurance"]]'),
 ('b1','A','الشباك (سحب وإيداع)','Teller (cash)',4,'[["بطاقة الرقم القومي","National ID card"]]'),
 ('b1','B','خدمة العملاء','Customer service',9,'[["بطاقة الرقم القومي","National ID card"],["رقم الحساب أو الكارت","Account number or card"]]'),
 ('i1','A','صرف معاش','Pension payment',6,'[["بطاقة الرقم القومي","National ID card"],["كارت المعاش","Pension card"]]'),
 ('i1','B','برنت تأمينات','Insurance statement',5,'[["بطاقة الرقم القومي","National ID card"]]'),
 ('r1','A','عمل توكيل','Power of attorney',9,'[["بطاقة الموكل","ID of the person giving the power"],["بيانات الوكيل","Agent details"]]'),
 ('r1','B','توثيق عقد','Notarize a contract',12,'[["بطاقات الأطراف","IDs of all parties"],["أصل العقد","Original contract"]]')
on conflict do nothing;
