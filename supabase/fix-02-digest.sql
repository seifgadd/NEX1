-- NEX1 fix 2: Supabase keeps the fingerprint tool (pgcrypto) in the "extensions" schema.
-- Paste into SQL Editor > New query > Run. Safe to run more than once.
alter function log_chain() set search_path = public, extensions;
alter function take_ticket(text,text,text,text) set search_path = public, extensions;
alter function call_next(text,int,text) set search_path = public, extensions;
alter function finish_ticket(uuid,text) set search_path = public, extensions;
alter function set_priority(uuid,boolean) set search_path = public, extensions;
alter function cancel_ticket(uuid,text) set search_path = public, extensions;
alter function verify_log(text,date) set search_path = public, extensions;
