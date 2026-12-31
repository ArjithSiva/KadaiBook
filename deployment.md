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

> **Current status (pre-production):** KadaiBook has no real shop data yet, so live Cloudflare R2 setup, `age` encryption keys, and restore drills are **deferred**. Current project backups rely on the **in-app owner JSON/CSV exports** (`/settings`, Phase B1). The automated R2 workflow and `scripts/verify-restore.ps1` are kept ready for optional future production use when real shops onboard.

- **Phase B1 (Active — committed & pushed on `main`):** Owner-only in-app **Download full backup (JSON)** in `/settings` (`src/lib/backup.ts`, schema `kadaibook-backup-v1`) alongside the 4 CSV exports. Exports all 14 shop-scoped tables with deterministic pagination, fail-closed offline/error abort, and zero auth credentials or secrets.
- **Phase B2 (Optional / deferred — manual trigger only):** `.github/workflows/supabase-backup.yml` has its nightly `schedule` trigger **disabled** (only `workflow_dispatch` is active) so it does not fail nightly without secrets. When real shops onboard, follow the setup checklist below and re-enable `schedule` (`30 20 * * *` UTC / `02:00 IST`).
- **Phase B3 (Optional / deferred — committed & pushed as `5f2db87`):** `scripts/verify-restore.ps1` verifies checksum, decrypts with offline `age` key, restores into a clean **non-production** Postgres DB (blocks `aylxoyvzjfjzmvumicdi` fail-closed), and asserts all 14 tables, `relrowsecurity = true`, `product_costs` policies, and ledger invariants.

### GitHub Actions Secrets required for Phase B2 (names only — never commit values)
Set these under **GitHub repo → Settings → Secrets and variables → Actions**:
- `SUPABASE_DB_URL` — Supabase **IPv4 Session Pooler** Postgres connection URI (with `?sslmode=require`)
- `BACKUP_AGE_PUBLIC_KEY` — `age` recipient public key (`age1...`) only; keep the private key strictly offline
- `R2_ENDPOINT` — Cloudflare R2 S3 API endpoint (`https://<account-id>.r2.cloudflarestorage.com`)
- `R2_BUCKET` — private Cloudflare R2 bucket name (e.g. `kadaibook-backups`)
- `R2_ACCESS_KEY_ID` — R2 API token access key scoped **only** to that bucket (Object Read & Write)
- `R2_SECRET_ACCESS_KEY` — R2 API token secret key

### One-time setup checklist (Phase B2)
1. **Create private Cloudflare R2 bucket:**
   - Keep **Public access** disabled.
   - Add a **Lifecycle rule**: delete objects with prefix `daily/` after **30 days** (keep `monthly/` longer, e.g. 365 days or manual pruning).
   - Create an R2 API Token scoped strictly to that bucket (`Object Read & Write`) and save `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, and `R2_SECRET_ACCESS_KEY` in GitHub Secrets.
2. **Generate an `age` keypair offline:**
   ```bash
   age-keygen -o kadaibook-backup.key
   ```
   - Put the printed **public key** (`age1...`) into GitHub Secret `BACKUP_AGE_PUBLIC_KEY`.
   - Store `kadaibook-backup.key` (the **private key**) in at least **two** offline/password-manager locations. Never commit or upload it to GitHub.
3. **Copy Supabase IPv4 Session Pooler URI:**
   - In **Supabase Dashboard → Connect → Session pooler**, copy the IPv4-compatible URI (GitHub-hosted `ubuntu-latest` runners use IPv4) and save it as `SUPABASE_DB_URL`.
4. **Test manually:**
   - Run **Actions → Nightly Supabase Encrypted Backup → Run workflow** and confirm both `.dump.age` and `.sha256` appear under `daily/YYYY-MM-DD/` in R2.

### Restore Runbook (Disaster Recovery & RPO / RTO)
- **Targets:**
  - **RPO (max data loss):** ≤ 24 hours on nightly R2 backup (pair with Supabase Pro daily backups / optional PITR when real shops onboard).
  - **RTO (recovery time):** < 1 hour to restore into a fresh Supabase project and re-point `VITE_SUPABASE_URL`.
- **Step-by-step restore (to a clean staging or replacement project):**
  1. Download `.dump.age` and `.sha256` from private R2 (`daily/YYYY-MM-DD/` or `monthly/YYYY-MM/`).
  2. Retrieve the offline `kadaibook-backup.key` private identity key.
  3. Run the verification drill against a **non-production** database first:
     ```powershell
     .\scripts\verify-restore.ps1 `
       -EncryptedDumpPath .\kadaibook-public-YYYY-MM-DD.dump.age `
       -ChecksumPath .\kadaibook-public-YYYY-MM-DD.dump.age.sha256 `
       -IdentityKeyPath C:\safe\kadaibook-backup.key `
       -TargetDbUrl "postgresql://postgres:postgres@127.0.0.1:5432/kadaibook_restore_drill"
     ```
  4. Recreate Auth users in the replacement Supabase project (`auth.users`). Because only the `public` schema is dumped:
     - Either create users with their **original UUIDs** via Supabase Admin API, **or**
     - Update `public.members.user_id` (and optionally `created_by` / `voided_by` audit columns) to map old Auth UUIDs → new Auth UUIDs.
  5. Re-apply any least-privilege `GRANT`s if restoring to a brand-new Supabase project, then run `npm run test:rls` against the restored project before switching traffic.
  6. Update `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` in Cloudflare Workers and redeploy if the project ref changed.

### Quarterly Restore Drill Checklist
- [ ] Download the latest `.dump.age` + `.sha256` from private R2.
- [ ] Run `scripts/verify-restore.ps1` against a clean local/staging Postgres database.
- [ ] Confirm all 14 tables exist, row counts match expectations, `relrowsecurity = true`, and both ledger invariants pass.
- [ ] Record drill date, archive date, and result in `headsup.md`.
- [ ] Confirm the offline `age` private key is still accessible in at least 2 safe locations.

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
