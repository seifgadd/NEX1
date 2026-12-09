# NEX1 live MVP: setup

The marketing site and simulator are `index.html`. The real, working MVP is in `live/` and `supabase/`.

| Page | Who uses it |
|---|---|
| `live/index.html` | Citizens: pick a branch, see its live screen, take a web ticket, follow or cancel it |
| `live/staff.html` | Staff on the office PC: call next, served, no-show, priority (no reason stored), walk-in tickets |
| `live/screen.html?b=<branch>` | The hall TV |
| `live/manager.html` | Manager: today's numbers, tickets by hour, full fair-line log, chain check, CSV export |
| `supabase/functions/whatsapp` | The WhatsApp bot (Meta WhatsApp Cloud API webhook) and staff alerts |

## Steps
1. Supabase: new project. SQL Editor: run `supabase/schema.sql`.
2. Project Settings > API: copy the Project URL and the anon public key into `live/config.js`.
3. Authentication > Users: add a user for each staff member. Then in Table Editor > `staff` add a row: user_id, branch_id (empty = all branches), role (`staff` or `manager`).
4. Edge Functions: create `whatsapp`, paste `supabase/functions/whatsapp/index.ts`, turn **off** "Verify JWT", deploy.
5. Edge Functions > Secrets: `WA_TOKEN`, `WA_PHONE_ID`, `WA_VERIFY_TOKEN`, `WA_APP_SECRET`.
6. Meta app > WhatsApp > Configuration: callback URL `https://<project>.supabase.co/functions/v1/whatsapp`, verify token = `WA_VERIFY_TOKEN`, subscribe to `messages`.

Secrets never go in this repository.

## Update 3 (triage, doctor alerts, leave-home alerts, officials dashboard)
1. Supabase > SQL Editor > New query: paste all of `supabase/update-03-phases.sql`, press Run. Safe to run twice.
2. Supabase > Edge Functions > swift-processor > Code: replace everything with `supabase/functions/whatsapp/index.ts`, press Deploy.
3. New pages: `live/officials.html` (managers only: heat map, branch table, CSV).

New WhatsApp words: "ورق"/"papers" (documents), "تاني"/"rebook" (cancel and rebook at the end of the line, or book the last service again), "بعيد 30"/"away 30" (trip minutes; the bot says when to leave home). After booking, a plain number sets the trip minutes.
Staff page: Priority / Urgent buttons on each ticket (urgent is called first; no reason stored), and for hospitals a "Doctor arrived" button per clinic that alerts everyone booked.
