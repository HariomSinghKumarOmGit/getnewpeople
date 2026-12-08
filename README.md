# AgencyOS — AI Lead Generation, SDR & Appointment Booking CRM

AgencyOS is a full-stack Next.js TypeScript SaaS application designed for digital agencies offering **Website Development**, **Website Redesign**, **Social Media Marketing**, **SEO Services**, **AI & Business Process Automation**, and **Lead Generation**.

## Free-First + Production Cloud Architecture

AgencyOS works out of the box locally with **zero paid API keys**, and transitions seamlessly to cloud APIs as credentials are configured:

| Layer | Built-In Free / Local Mode | Production Cloud Upgrade |
| :--- | :--- | :--- |
| **Database & Auth** | Built-in Node 22 SQLite (`./data/agencyos.db`) + HMAC signed cookie auth | **Supabase** PostgreSQL (`supabase/migrations/001_initial_schema.sql`) + RLS + Auth |
| **Lead Discovery** | **OpenStreetMap Nominatim + Overpass API** (compliant public API) + **CSV Import** + **Opt-in Form** | **Google Places API (New)** |
| **Website Audit & AI** | Server-side `robots.txt`-respecting HTTP inspector + **Local Heuristic Engine** + **Ollama** (`127.0.0.1:11434`) | **Google Gemini API** (`@google/genai`, `gemini-4-hydrogen`) or **OpenAI** |
| **Outreach** | Approval-gated campaign drafts + **Gmail App Password / Free SMTP** (`nodemailer`) | **Gmail OAuth 2.0** + **Meta WhatsApp Business Cloud API** |
| **Qualification Calls** | AI Virtual Assistant simulator + Transcript extractor with retention/delete controls | **Exotel** (India TRAI/DLT/DND) & **Twilio** (Global) |
| **Calendar Booking** | Local availability slot engine + downloadable `.ics` invites | **Google Calendar OAuth 2.0** (`freeBusy` + live event creation) |

## Quick Start

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy environment configuration:
   ```bash
   cp .env.example .env.local
   ```
3. Run the development server:
   ```bash
   npm run dev
   ```
4. Open [http://localhost:3000](http://localhost:3000) and sign in with the seeded Demo Admin (`founder@agencyos.local` / `agencyos-demo-2026`) or click **Enter Demo Admin Workspace**.
5. Optional: Install & start free local AI via Ollama:
   ```bash
   ollama pull llama3.2
   ollama serve
   ```

## Database Schema & Supabase Migration

The full 23-table normalized schema (all 21 Phase 14 tables + `discovery_runs` and `background_jobs`) with foreign keys, unique deduplication indexes, and Row-Level Security (RLS) policies lives in:
- [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql)

## Testing & Verification

```bash
npm test
npm run lint
npx tsc --noEmit
npm run build
```

## Security & Compliance Built-In

- Secrets saved on `/integrations` are AES-256-GCM encrypted server-side and never returned in plaintext to client components.
- Website inspection checks `robots.txt` before fetching page HTML and separates **Verified Findings** from **Assumptions**.
- Opt-outs automatically add email/phone identifiers to `suppression_list`, switch lead stage to `Opted Out`, and block future outreach.
- Automated qualification calls require explicit `opted_in` or `callback_requested` status and DND clearance, and always disclose virtual assistant identity.
- Calendar booking enforces `prospectAgreed === true`, daily limits, buffer windows, and anti-double-booking constraints.
