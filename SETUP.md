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
