-- NEX1 update 7: booking on the website needs an account.
-- The WhatsApp bot is not affected (it books with the server key).
-- Paste into Supabase > SQL Editor > Run. Safe to run more than once.
revoke execute on function take_ticket(text,text,text,text) from anon, public;
grant execute on function take_ticket(text,text,text,text) to authenticated, service_role;
