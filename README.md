# LeadTrack — Smart Lead Management System

A role-based insurance sales CRM built with **React 19**, **strict TypeScript**, **Vite**, and **Supabase** (PostgreSQL + Auth + RLS + Edge Functions).

- **Roles:** Master Admin, Development Officer (DO), and Agent
- **Timezone:** Reporting, monthly targets, follow-ups, and analytics group strictly by **IST (`Asia/Kolkata`)**
- **PWA:** Installable web app (`manifest.webmanifest`, 192/512/maskable icons, static-shell-only service worker with update prompt — never caches Supabase/private API responses)
- **Branding:** Dummy data only; no third-party insurer logos

---

## 1. Prerequisites

- Node.js 20+ and npm
- A Supabase project (PostgreSQL 15+)
- Supabase CLI (`npx supabase`) for deploying Edge Functions and running migrations
- A Vercel account for production hosting (SPA rewrites configured via `vercel.json`)

---

## 2. Environment Variables & Secrets

### Frontend (`LeadTrack/.env.local`, never commit)

```env
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-project-anon-key>
```

> Never put `SUPABASE_SERVICE_ROLE_KEY` or any private secret in `VITE_*` variables or frontend code.

### Edge Function Secrets (configure in Supabase Dashboard → Edge Functions → Secrets, or via CLI)

| Secret | Required | Purpose |
| --- | --- | --- |
| `SUPABASE_URL` | Auto-provided | Supabase project URL |
| `SUPABASE_ANON_KEY` | Auto-provided | Used to verify caller JWT |
| `SUPABASE_SERVICE_ROLE_KEY` | Auto-provided | Server-side Auth Admin API (`create-do`, `create-agent`, `reset-user-password`) |
| `CRON_SECRET` | Required if deploying `follow-up-reminders` | Bearer secret checked by `follow-up-reminders` (fails closed with HTTP 500 when unset) |

---

## 3. Database Setup — Migrations in Exact Order

Run every migration file in `supabase/migrations/` **in exact order** (via Supabase SQL Editor or `npx supabase db push`):

1. `20261223_phase5_do_dashboard.sql` — Base tables (`profiles`, `products`, `lead_stages`, `leads`, `monthly_targets`, `meeting_requests`), base RLS policies, and helper functions
2. `20261223_phase6_agent_dashboard.sql` — Agent workflow tables (`follow_ups`, `lead_stage_history`, `activity_logs`) and additional `leads` columns
3. `20261223_phase7_notifications_automation.sql` — `notifications`, `notification_preferences`, `lead_assignment_history`, notification triggers, and `generate_follow_up_reminders()`
4. `20261223_phase8_invitations_auth.sql` — Auth profile guards and invitation schema
5. `20261223_phase8b_temp_passwords.sql` — `must_change_password` temporary-password workflow and guard config
6. `20261223_phase9_strict_user_permissions.sql` — Strict role permissions hardening
7. `20261224_meeting_requests_admin_support.sql` — Nullable `do_id`, `requested_to_role`, `response_reason`, `completed_at`, and meeting RLS/triggers
8. `20261226_phase1_security_hardening.sql` — `is_active_user()`, `RESTRICTIVE` active-user policies on all tables, `anon` lockdown on `products`/`lead_stages`, `emit_notification`/`wants_notification` revoke, `normalize_mobile()`, and per-DO duplicate mobile unique index
9. `20261226_phase2_data_integrity.sql` — `ON DELETE RESTRICT` + classification change lock on `lead_stages`, DO deactivation & active-owner checks, `stage_classification` derivation + `WON` validation/cleanup trigger, and trigger-only `lead_stage_history`
10. `20261226_master_admin_direct_agents.sql` — Allows Master Admin to own direct agents, blocks direct `assigned_do_id` edits, routes follow-ups/history/visits/completed DO meetings to the current owner, and adds atomic `reassign_agent_owner()` RPC
11. `20261226_phase3_features.sql` — `leads.occupation`, `leads.area`, server-controlled `leads.last_activity_at`, `lead_sources` table, `customer_visits` table, explicit `GRANT`s, activity log types, and visit support in `reassign_agent_owner()`
12. `20261226_phase5_assignment_history_trigger.sql` — Moves `lead_assignment_history` logging into `handle_lead_assignment_events()` trigger and revokes direct client `INSERT`/`UPDATE`/`DELETE`
13. `20261226_bonus_offline_idempotency.sql` — Adds `client_request_id` unique indexes `(agent_id, client_request_id)` on `leads` & `follow_ups` and atomic `sync_offline_lead()` RPC for exactly-once offline sync (`TC25`)

---

## 4. Create the First Master Admin

1. In **Supabase Dashboard → Authentication → Users → Add user**, create your Master Admin user (email + strong password, **Auto Confirm User** checked).
2. Copy the newly created user's UUID from Auth Users.
3. Run the following SQL in **Supabase SQL Editor** (replace the placeholders):

```sql
INSERT INTO public.profiles (
  id,
  full_name,
  email,
  mobile_number,
  role,
  assigned_do_id,
  status,
  must_change_password
) VALUES (
  '<AUTH_USER_UUID>',
  'Master Admin',
  '<admin@example.com>',
  '9000000000',
  'master_admin',
  NULL,
  'active',
  false
)
ON CONFLICT (id) DO UPDATE
SET role = 'master_admin',
    assigned_do_id = NULL,
    status = 'active';
```

4. Log in to LeadTrack with that account. From **Manage DOs** you can create Development Officers, and from **Manage Agents** (or as a DO) you can create Agents with temporary passwords.

---

## 5. Seed Dummy Data (Required for Fresh Demo/Test Setup)

`supabase/seed.sql` is **idempotent** (safe to run multiple times), **deletes nothing**, and contains **zero passwords or secret keys**.

- Run it once after migrations to populate reference tables (`lead_stages`, `lead_sources`, `products`).
- After you create at least one active Agent (assigned to a DO or Master Admin), run `supabase/seed.sql` again to populate dummy leads (fresh OPEN, 20-day stale OPEN, WON, LOST), a sample customer visit, a follow-up, a pending meeting request, and a monthly target.

---

## 6. Deploy Edge Functions

Log in and link your project once:

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
```

Deploy the required Edge Functions:

```bash
npx supabase functions deploy create-do
npx supabase functions deploy create-agent
npx supabase functions deploy reset-user-password
```

Optional scheduled reminder function (requires `CRON_SECRET` to be set first):

```bash
npx supabase secrets set CRON_SECRET=<strong-random-secret>
npx supabase functions deploy follow-up-reminders
```

> `resend-do-invite` and `resend-invitation` are legacy functions from the removed invitation flow and do not need to be deployed.

---

## 7. Local Development & Production Build

```bash
cd LeadTrack
npm install
npm run dev       # Local dev server (http://localhost:5173)
npm run build     # Type-check (tsc --noEmit) + Vite production build into dist/
npm run preview   # Preview production build locally (enables service worker testing)
```

---

## 8. PWA Notes

- Manifest: `public/manifest.webmanifest`
- Icons: `public/icons/icon-192.png`, `public/icons/icon-512.png`, `public/icons/icon-512-maskable.png`
- Service worker: `public/sw.js` (registered in production builds only)
  - Caches **only** static app-shell assets (`/`, `/index.html`, `/assets/*`, `/icons/*`, `/manifest.webmanifest`, `/favicon.svg`).
  - Explicitly bypasses all non-GET requests, cross-origin requests, `Authorization`-bearing requests, and all Supabase/API paths (`/rest/`, `/auth/`, `/functions/`, `/storage/`, `/realtime/`, `/api/`, `*.supabase.co`).
- Safe updates: `src/components/PwaUpdateBanner.tsx` prompts the user with **Update Now** when a new service worker is waiting and only activates/reloads after user confirmation.

---

## 9. Deploying to Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2F<YOUR_ORG>%2F<YOUR_REPO>&root-directory=LeadTrack&env=VITE_SUPABASE_URL,VITE_SUPABASE_ANON_KEY&envDescription=Supabase%20project%20URL%20and%20public%20anon%20key)

*(One-click deploy button — replace `<YOUR_ORG>/<YOUR_REPO>` with your GitHub repo URL. Status: **NOT TESTED** until deployed.)*

`LeadTrack/vercel.json` configures SPA rewrites so deep links like `/admin/dos`, `/do/meetings`, `/agent/leads`, and `/analytics` resolve to `index.html`:

```json
{
  "rewrites": [
    { "source": "/(.*)", "destination": "/index.html" }
  ]
}
```

Steps:
1. Push the repository to GitHub (confirm `.env.local` is ignored and not committed).
2. Import the project in Vercel with Root Directory set to `LeadTrack`, Build Command `npm run build`, and Output Directory `dist`.
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel Environment Variables.
4. Deploy and verify login, role dashboards, deep-link reloads, and PWA installability.
