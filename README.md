# LeadTrack — Smart Lead Management System

A React + TypeScript CRM dashboard backed directly by **Supabase** (Auth, PostgreSQL with Row Level Security, and Edge Functions). All demo accounts, seed data, and local browser data storage have been removed for a clean Supabase start.

## Tech Stack

- **React 19** + **TypeScript** (`strict`)
- **Vite 6**
- **Modular CSS** (cascade layers + CSS custom properties + Inter font)
- **Supabase** (Auth, PostgREST with RLS, Edge Functions)

## Clean Supabase Setup

1. **Create a Supabase project** at [supabase.com](https://supabase.com).
2. **Configure environment variables:**
   ```bash
   cd LeadTrack
   cp .env.example .env.local
   ```
   Fill in your project values in `.env.local`:
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
   ```
   > Never place `SUPABASE_SERVICE_ROLE_KEY` in any `VITE_*` variable.
3. **Run the database migration:**
   Open Supabase **SQL Editor** and execute [20261223_phase5_do_dashboard.sql](supabase/migrations/20261223_phase5_do_dashboard.sql).
   This creates `profiles`, `products`, `lead_stages`, `leads`, `monthly_targets`, and `meeting_requests` with strict RLS policies.
4. **Create your first Master Admin user:**
   - In Supabase Dashboard → **Authentication → Users**, create/invite your admin email & password.
   - Copy the user's UUID and insert their profile row in SQL Editor:
     ```sql
     INSERT INTO public.profiles (id, full_name, email, mobile_number, role, status)
     VALUES ('<AUTH_USER_UUID>', 'Your Name', 'you@company.com', '9999999999', 'master_admin', 'active');
     ```
5. **Deploy the Edge Function** (for creating Agent accounts server-side):
   ```bash
   supabase functions deploy create-agent
   ```
6. **Start the app:**
   ```bash
   npm install
   npm run dev
   ```

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the local Vite development server |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm run build` | Type check and build the production bundle |
| `npm run preview` | Preview the production build locally |

## Architecture Summary

- **Auth (`src/services/authService.ts`):** Uses Supabase Auth (`/auth/v1/token?grant_type=password`, `/auth/v1/logout`) and verifies role/status from `public.profiles`. Automatically clears any legacy `leadtrack_*` browser storage keys.
- **Master Admin (`src/services/adminDataService.ts`):** Reads/writes `profiles`, `products`, `lead_stages`, and `leads` directly via Supabase PostgREST (and `create-agent` Edge Function for creating agents).
- **Development Officer (`src/services/doDataService.ts`):** Manages assigned agents, IST-bounded monthly targets, meeting requests, and reports directly via Supabase.
- **Agent (`src/pages/AgentDashboardPage.tsx`):** Role-guarded dashboard shell ready for agent lead workflows.
