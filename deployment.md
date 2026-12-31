# KadaiBook — Deployment Guide

## Environments
- **Local dev:** Vite dev server connected to a **hosted Supabase dev project** in **`ap-south-1` (Mumbai)** (no Docker required).
- **Production hosting:** Cloudflare Workers Static Assets (`https://kadaibook.sec24ci016.workers.dev`, static Vite build in `dist/`).
- **Backend:** Supabase (Postgres migrations, Auth, RLS, Edge Functions).

## 1. Supabase (Hosted, Dockerless CLI workflow)

1. Create a hosted Supabase project in **`ap-south-1` (Mumbai)**.
2. Copy your **Project URL** and **Publishable key (`sb_publishable_...`)** into a local `.env.local` file (never commit `.env` or `.env.local`):
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```
3. Do **not** use legacy JWT `anon` or `service_role` keys in client code.
4. Link the CLI and push SQL migrations from `supabase/migrations/` (Phase 1+):
   ```bash
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase db push
   ```
5. Generate strict TypeScript database types (Phase 1+):
   ```bash
   npx supabase gen types typescript --linked > src/lib/database.types.ts
   ```

## 2. Deferred Edge Function secrets (Phases 3–4)

Set these in Supabase Dashboard (or `npx supabase secrets set KEY=VALUE`). Never expose them in browser `.env`:

- `BHASHINI_USER_ID`, `BHASHINI_API_KEY` (Phase 4)
- `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash-lite` (Phase 4)
- `GROQ_API_KEY`, `GROQ_MODEL` (Phase 4 — verify active model at `console.groq.com/docs/models`)
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (optional product photos deferred past Phase 1)
- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` (Phase 4 rate limits)
- `RESEND_API_KEY`, `MAIL_FROM` (Phase 3 — custom domain not yet available)

## 3. GitHub + Cloudflare Workers Static Assets Deployment

1. Create an empty GitHub repository and push your local `main` branch:
   ```powershell
   git remote add origin https://github.com/<your-username>/kadaibook.git
   git push -u origin main
   ```
2. In **Cloudflare Dashboard → Workers & Pages → Create → Workers**, connect the `kadaibook` repository:
   - **Worker name:** `kadaibook` (matches `wrangler.jsonc`)
   - **Build command:** `npm run build`
   - **Deploy config:** `wrangler.jsonc` serves `./dist` with `"not_found_handling": "single-page-application"` so direct loads/refreshes of `/s/:shop-slug` and app routes return `index.html` (do **not** add `public/_redirects` with `/* /index.html 200`, which triggers error `100324` on Workers Static Assets).
   - **Live URL:** `https://kadaibook.sec24ci016.workers.dev`
3. Add **Environment variables** (Build / Production):
   - `VITE_SUPABASE_URL` = `https://YOUR_PROJECT_REF.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = `sb_publishable_...`
4. Deploy! Every subsequent `git push origin main` triggers an automatic build and deploy.

## 4. Phase 4, 5 & Insights SQL/Edge Function Commands (PowerShell)

Completed release steps (verified 2026-12-31 against `aylxoyvzjfjzmvumicdi`):
1. `npx supabase db push --remote --yes` — **done**, applied `supabase/migrations/20261231000001_insights_breakdown.sql` (`public.get_sales_insights_comparison`).
2. `npx supabase functions deploy sales-insights --yes` — **done**, deployed updated `supabase/functions/sales-insights/index.ts`.
3. `npm run test:rls` — **passed** (`tests/rls/isolation.test.ts` 1/1) against production.
4. Commit & push `main` — triggers Cloudflare Workers Static Assets deploy (`https://kadaibook.sec24ci016.workers.dev`). **Verified live** for commit `3574a96` (`index-DHgtBxgV.js`, `index-C9jrLSnu.css`, `OfferDraftPage-BcHE7x9H.js`, `ReportsPage-DOCQL0Jo.js`, `InsightsTab-C6zevcUz.js` HTTP `200`, precached in `sw.js`).

## 5. Backups & Pre-Launch Safety (Option C — Hybrid)

- **Phase B1 (Done locally, awaiting review):** Owner-only in-app **Download full backup (JSON)** in `/settings` (`src/lib/backup.ts`, schema `kadaibook-backup-v1`). Exports all 14 shop-scoped tables with deterministic pagination, fail-closed offline/error abort, and zero auth credentials or secrets.
- **Phase B2 (Planned — pending approval):** Automated nightly encrypted `pg_dump` (matching server Postgres major version) over **Supabase IPv4 Session Pooler** stored in a private **Cloudflare R2** bucket (`age` encrypted; credentials stored strictly in GitHub Actions Secrets, never in Git).
- **Phase B3 (Planned):** Restore verification drill into blank Postgres checking row counts, ledger sums, `relrowsecurity = true`, and cross-shop isolation.

Note: `OfferDraftPage` (`/offers`) works offline via per-shop Dexie catalog + local `buildLocalOfferDraft()` (optional Groq `offer-draft` Edge Function unchanged).

```powershell
npx supabase functions deploy voice-asr
npx supabase functions deploy bill-ocr
npx supabase functions deploy sales-insights
npx supabase functions deploy offer-draft
npx supabase functions deploy cloudinary-sign
npx supabase functions deploy owner-email
```

Set only the secrets you have ready (missing secrets return graceful `503 { configured: false }` notices in the UI):

```powershell
npx supabase secrets set `
  GEMINI_API_KEY="..." `
  GEMINI_MODEL="gemini-3.5-flash-lite" `
  GROQ_API_KEY="..." `
  BHASHINI_USER_ID="..." `
  BHASHINI_API_KEY="..." `
  UPSTASH_REDIS_REST_URL="..." `
  UPSTASH_REDIS_REST_TOKEN="..." `
  CLOUDINARY_CLOUD_NAME="..." `
  CLOUDINARY_API_KEY="..." `
  CLOUDINARY_API_SECRET="..." `
  RESEND_API_KEY="..." `
  MAIL_FROM="KadaiBook <reports@yourdomain.com>"
```

## 5. Honest operational limits
- Free-tier Supabase projects pause after 7 idle days and have no automatic backups. Use free tier for build/demo; move real shops to a paid plan or scheduled verified backups.
- First login on a new device requires internet.
- UPI QR displays the exact amount for manual confirmation; it does not auto-verify payment arrival.
- Voice recognition accuracy for Tamil grocery terms in noisy shops must be tested with real audio clips before promising it to shopkeepers.
