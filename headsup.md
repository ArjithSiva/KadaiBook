# KadaiBook — Headsup

Living engineering handbook: project info, design direction, decisions, change log, and file list.

## Project info
- **Name:** KadaiBook
- **Goal:** Fast offline-capable billing, stock, and customer credit (kadan) PWA for small shops in Tamil Nadu, with a public read-only shop page at `/s/:shop-slug`.
- **Source of truth:** `KADAIBOOK_PROJECT.md`
- **Agent rules:** `AGENTS.md`
- **Current stage:** **Live on Cloudflare Workers + Sales Insights Phases 1–4 Deployed & Verified** — `20261231000001_insights_breakdown.sql` pushed, `sales-insights` Edge Function deployed, `npm run test:rls` passed (1/1), unit tests, typecheck, and build green.
- **Success targets:** 3-item bill in under 15 seconds, billing works offline, zero lost or double-counted bills after sync.

## Design direction (Locked)
- **Warm Neutral Charcoal / Ivory + Orange, Amber, Copper & Coral (light-first)** — zero green, blue, teal, cyan, or emerald anywhere.
  - **Light mode (default):** ivory canvas `#FBF8F4`, white cards `#FFFFFF`, warm sand secondary `#F2ECE4`, warm stone border `#DFD5C8`, ink `#1E1B18`, muted `#635A50`, deep espresso-charcoal rail `#1C1917` with orange active pill `#EA580C`, primary/Pay CTA `#C2410C` (hover `#9A3412`).
  - **Dark mode:** neutral warm charcoal `#111110`, cards `#1B1A18`, elevated `#262421`, border `#3B3732`, text `#F7F4F0`, muted `#B5ADA3`, rail `#141312` with active pill `#F97316`, primary `#FB923C`, Pay CTA `#F97316`.
  - **Semantic statuses:** Amber Gold (profit/cash/gains), Copper Bronze (`Online`/`Synced`/split), Warm Orange (UPI/primary/net sales), Coral Crimson (credit/due/offline/drops/void/errors).
- **Typography:** `Manrope` + `IBM Plex Mono` + `Noto Sans Tamil` (`display=swap`), strict `tabular-nums` for `₹` amounts, quantities, and totals.
- **Hosting:** Cloudflare Workers Static Assets (`wrangler.jsonc`, live at `https://kadaibook.sec24ci016.workers.dev`).
- **Motion:** `<MotionConfig reducedMotion="user">`, POS/billing transitions strictly `<150–200ms` (`100ms` tap pop, `120–130ms` total bump), zero Lenis/scroll-jacking.

## Decisions log
| Date | Decision | Rationale |
|---|---|---|
| 2026-12-31 | Keep current `main` theme (Warm Charcoal / Ivory / Copper-Orange) | Avoid theme churn during Sales Insights work; stale `Plum & Copper` comment cleaned in `ReportsPage.tsx`. |
| 2026-12-31 | Sales Insights UX: Option A (`Overview` / `Insights` tab in `/reports`) | Ready-made questions, Day/Week/Month comparisons, offline-capable charts; AI only narrates exact SQL figures. |
| 2026-12-31 | Low-data threshold: `>= 3` posted bills/period, `>= 2` selling days for week/month | Prevents misleading trend claims; `rev_a === 0` returns `null` for `delta_pct`. |
| 2026-12-31 | Conservative stock-out driver rule | Flag `stockout_driver` only when `qty_b < qty_a` AND item has tracked stock moves (`opening`/`purchase`/`adjust`) AND hit `<= 0` in Period B or currently `<= 0`. |
| 2026-12-31 | Qty/Price decomposition edge cases | When `qty_a === 0` or `qty_b === 0`, 100% of delta goes to `qty_effect_paise` and `0` to `price_effect_paise`. |
| 2026-12-26 | Per-shop offline isolation (`kadaibook_${shopId}`) | Distinct Dexie IndexedDB per shop prevents cross-store leakage on shared devices. |
| 2026-12-26 | Add owner-only Phase 4 item comparison chart beside "Why did sales drop?" | Feeds exact `compare_item_sales` SQL RPC output to both Groq and a lightweight lazy-loaded horizontal grouped bar chart (`md:grid-cols-2`, stacked on 360 px phones; no heavy chart library). |
| 2026-12-26 | Add owner-only Phase 4 Offer & Festival WhatsApp post drafts | Uses Upstash rate-limited Groq Edge Function with occasion presets, 1–6 products, optional promo note (never overwrites catalog), EN/TA/Bilingual output, zero cost/stock/customer leakage, and mandatory Edit & Preview before `navigator.share` / `wa.me`. |
| 2026-12-25 | Lock Direction **A. Counter-first** | Fast, sunlight-readable counter UI; huge running total + fixed Pay button. |
| 2026-12-25 | Lock font pairing **`Inter` + `Noto Sans Tamil`** | Razor-sharp `tabular-nums` rupee figures + crisp Tamil script; pruned all unused Phase 0 fonts. |
| 2026-12-25 | Supabase region `ap-south-1` (Mumbai) | Lowest latency for Tamil Nadu shops. |
| 2026-12-25 | No GST/HSN/tax-split fields in Phase 1 | Out of scope for Phase 1. |
| 2026-12-25 | 58 mm browser print CSS only for Phase 1 | No Bluetooth/USB printer SDK complexity in Phase 1. |
| 2026-12-25 | Defer Resend, Cloudinary, Bhashini, Gemini, Groq, Upstash | No custom domain yet; product photos optional in Phase 1. |
| 2026-12-25 | Lean UI runtime: `motion`, `@formkit/auto-animate`, `@base-ui/react`, `lucide-react` | Avoid duplicate headless runtimes and legacy `framer-motion` / `vaul`; fast on cheap Android. |
| 2026-12-25 | Retire `src/preview/*` after extracting tokens | Clean slate for Shared Shell and Phase 1. |

## Change log
- **2026-12-31 — Backup Cleanup (Nightly schedule disabled until production launch):**
  - Removed active `schedule` trigger from `.github/workflows/supabase-backup.yml` (kept `workflow_dispatch` only) so it will not fail nightly while no R2/age secrets exist.
  - Marked automated Cloudflare R2 backups (Phase B2) and `scripts/verify-restore.ps1` (Phase B3) as optional/deferred for future production use; current project backups rely on the in-app owner JSON/CSV exports (Phase B1).
- **2026-12-31 — Backup Phase B3 (Restore Verification Script & Runbook, committed & pushed as `5f2db87`):**
  - Created `scripts/verify-restore.ps1` (fail-closed guard blocking `aylxoyvzjfjzmvumicdi`, SHA-256 verify, `age -d` decrypt with `finally` cleanup, `pg_restore`, 14-table existence + row counts, `relrowsecurity = true`, `product_costs` policy check, and both ledger invariants).
  - Updated `deployment.md` with step-by-step Restore Runbook (RPO ≤ 24 h, RTO < 1 h, `auth.users` / `members.user_id` remapping) and quarterly drill checklist.
- **2026-12-31 — Backup Phase B2 (Hardened & Pushed on `main`):**
  - Added `.github/workflows/supabase-backup.yml` (`workflow_dispatch` + nightly `30 20 * * *` UTC / `02:00 IST`) installing `postgresql-client-17` (PGDG) + `age`, running `pg_dump --schema=public --format=custom --no-owner --no-privileges` over Supabase IPv4 Session Pooler, failing loudly if `< 1024` bytes, encrypting with `age` public key, writing `.sha256`, uploading to private Cloudflare R2 (`daily/YYYY-MM-DD/`, plus `monthly/YYYY-MM/` on the 1st), and cleaning up temp files via `if: always()`.
  - Documented required GitHub Actions secret names (`SUPABASE_DB_URL`, `BACKUP_AGE_PUBLIC_KEY`, `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`), one-time R2/age/pooler setup checklist, and `members.user_id` restore mapping in `deployment.md`.
- **2026-12-31 — Backup Phase B1 (Owner-Only Full Per-Shop JSON Backup, pushed on `main`):**
  - Audited `src/lib/database.types.ts`: confirmed 14 shop-scoped tables (`shops`, `members`, `products`, `product_costs`, `customers`, `bills`, `bill_items`, `payments`, `stock_moves`, `credit_entries`, `suppliers`, `purchases`, `purchase_items`, `supplier_payments`); no `day_closes` table exists (computed via RPC).
  - Added `src/lib/backup.ts` (`kadaibook-backup-v1`): deterministic `.order(...)` + `.range(from, to)` pagination, fail-closed offline/error handling, cross-shop row isolation assertion, `row_counts` metadata, and exact integer-paise JSON serialization.
  - Wired owner-only **Download full backup (JSON)** button into `src/features/settings/SettingsPage.tsx` (shop-switch feedback reset, existing 4 CSV exports untouched) with EN/TA `backup` i18n namespace.
  - Added `tests/unit/backup.test.ts` (14-table audit, `>1,000` row pagination, offline/error fail-closed abort, isolation violation guard, integer-paise round-trip).
  - Planned next (Phase B2, pending approval): nightly encrypted `pg_dump` (version-matched) via Supabase IPv4 Session Pooler → private Cloudflare R2 bucket.
- **2026-12-31 — Sales Insights Release (Supabase Migration, Edge Function & Live RLS Verified):**
  - Pushed `supabase/migrations/20261231000001_insights_breakdown.sql` (`public.get_sales_insights_comparison`) to production project `aylxoyvzjfjzmvumicdi`.
  - Deployed updated `supabase/functions/sales-insights/index.ts` Edge Function to production.
  - Verified live `npm run test:rls` (`tests/rls/isolation.test.ts` 1/1 passed) against production.
  - Ready for `main` commit & push to trigger Cloudflare Workers Static Assets deploy (`https://kadaibook.sec24ci016.workers.dev`).
- **2026-12-31 — Sales Insights Phase 4 (Offline & Live RLS Isolation Verification):**
  - Extended `tests/unit/multiStoreIsolation.test.ts` to verify per-shop `cachedInsights` key/bucket isolation for identical `mode` and `range_key`, confirm `LEGACY_DB_NAME` is untouched, and verify active offline catalog isolation per shop.
  - Extended `tests/rls/isolation.test.ts` with Shop B owner denial, Shop A staff denial, and unauthenticated/anon denial for `get_shop_report`, `compare_item_sales`, and `get_sales_insights_comparison`, plus live exact-paise reconciliation (discounted bill + void bill in same IST day).
  - Updated `README.md`, `headsup.md`, and `deployment.md` with release verification checklist (no DB push, deploy, commit, or push run).
- **2026-12-31 — Sales Insights Phase 3 (Post Drafts Offline Catalog, Isolation & i18n Polish):**
  - Extracted pure `buildLocalOfferDraft()` in `src/lib/ai.ts` with strict public-field-only projection (never reads or emits cost price, stock counts, margins, or customer data).
  - Updated `src/features/ai/OfferDraftPage.tsx` with per-shop offline Dexie catalog fallback (active products only), state reset on `shopId` switch, offline-first local drafting, Copy/Share/`wa.me` actions, and zero hardcoded English copy.
  - Added complete `offers` i18n namespace with 100% parity in `src/i18n/en.json` and `src/i18n/ta.json`.
  - Removed unused `src/features/ai/SalesInsightsPanel.tsx`.
  - Extended `tests/unit/ai-parsers.test.ts` covering EN/TA/Bilingual drafts, `public_page_on` true/false, and sensitive-field exclusion.
- **2026-12-31 — Sales Insights Phase 2 (Insights Tab, Offline Snapshots & Deterministic Q&A):**
  - Added additive Dexie `version(3)` `cachedInsights` table inside per-shop `getShopDb(shopId)` (`src/lib/db.ts`) with `saveCachedInsight`, `getCachedInsight`, and `listCachedInsightsForShop`.
  - Added pure offline-first deterministic Q&A engine `answerInsightQuestion` (`src/lib/insights.ts`) for all 5 ready-made questions in EN & TA.
  - Updated `supabase/functions/sales-insights/index.ts` to call `get_sales_insights_comparison` so optional online AI narration uses exact qty/price/discount/stock-out/low-data figures.
  - Added lazy-loaded `src/features/reports/InsightsTab.tsx` (pure CSS horizontal grouped bar chart, Day/Week/Month presets, low-data banner, partial-cache offline notice, optional Groq button, link to `/offers`).
  - Added `Overview` / `Insights` segmented tab switcher in `src/features/reports/ReportsPage.tsx` and swapped the 4 KPI card `border-t-2` strips to uniform `1px` borders.
  - Added `insights` i18n namespace with 100% key parity in `src/i18n/en.json` and `src/i18n/ta.json`.
  - Extended `tests/unit/insights.test.ts` with EN/TA deterministic Q&A tests.
- **2026-12-31 — Sales Insights Phase 1 (Queries, Decomposition Engine & Docs Sync):**
  - Added `supabase/migrations/20261231000001_insights_breakdown.sql` with owner-only `get_sales_insights_comparison` RPC (NOT pushed yet): exact `get_shop_report` reconciliation (`gross_paise`, `discounts_paise`, `net_paise`, `bill_count`, `void_bill_count`), exact qty/price variance decomposition (`qty_a=0`/`qty_b=0` edge cases guaranteed), low-data guard (`>= 3` bills, `>= 2` selling days for week/month), and conservative stock-out flagging from `stock_moves`.
  - Added pure reference implementation `src/lib/insights.ts` and updated `src/lib/database.types.ts` with `get_sales_insights_comparison` typing.
  - Added `tests/unit/insights.test.ts` covering IST Day/Week/Month ranges, decomposition invariants, low-data thresholds, anti-false-positive stock-outs, and exact reconciliation with `computeShopReport`.
  - Cleaned stale `Plum & Copper` comment in `src/features/reports/ReportsPage.tsx`.
  - Synced `README.md`, `headsup.md`, and `deployment.md` with current `main` (Warm Neutral Charcoal / Ivory / Copper-Orange, `Manrope` + `IBM Plex Mono` + `Noto Sans Tamil`, Cloudflare Workers Static Assets, per-shop Dexie isolation).
- **2026-12-26 — Phase 5 (Public Shop Page, Cloudinary Photos, i18n Parity, Deploy Prep):**
  - Built zero-login mobile-first `PublicShopPage` (`/s/:shop-slug`) backed exclusively by `get_public_shop(p_slug)` with Order Basket and **Send order on WhatsApp** (`buildWhatsAppPublicOrderUrl`).
  - Added owner-only **Public Shop Page** toggle, copyable `/s/:shop-slug` URL, and preview link in `SettingsPage`, and wired the live link into `OfferDraftPage` fallback drafts when enabled.
  - Added rate-limited `supabase/functions/cloudinary-sign/index.ts` (graceful `503 { configured: false }`) and client-side max-800 px JPEG resize/compress photo upload + thumbnails in `ProductsPage`.
  - Removed unused `src/pages/ShellPages.tsx`.
  - Added `tests/unit/i18n.test.ts` (exact EN/TA key parity + public WhatsApp order formatting) and extended `tests/rls/isolation.test.ts` with anonymous `get_public_shop` isolation checks.
  - Updated `deployment.md` and `README.md` with GitHub + Cloudflare Pages and Edge Function deploy steps.
- **2026-12-26 — Phase 4 (Version 2 AI — Edge Functions, Sales Chart, Offer Drafts):**
  - Added `supabase/migrations/20261226000004_phase4_ai_compare.sql` with owner-only `compare_item_sales` SQL RPC + explicit `GRANT EXECUTE`.
  - Created `supabase/functions/_shared/guard.ts` (JWT auth, shop membership/owner check, Upstash Redis rate limiting, graceful `503 { configured: false }`).
  - Created 4 Edge Functions: `voice-asr` (Bhashini), `bill-ocr` (Gemini `gemini-3.5-flash-lite` default), `sales-insights` (SQL + Groq), `offer-draft` (Groq).
  - Added pure testable AI helpers/parsers in `src/lib/ai.ts` (`parseBillOcrDraft`, `matchVoiceCandidates`, `calcDeltaPercent`, `computeBarWidths`, `FESTIVAL_PRESETS`, `buildOfferWhatsAppUrl`).
  - Built lazy-loaded `src/features/ai/` components: `VoiceBillSheet` (wired into `/billing`), `BillPhotoDraftSheet` (wired into `/purchases`), `SalesInsightsPanel` with horizontal grouped bar chart (wired into `/reports`, `md:grid-cols-2`), and owner-only `OfferDraftPage` (`/offers`, reachable via `PosShell`).
  - Added `tests/unit/ai-parsers.test.ts`.
- **2026-12-26 — Phase 3 (Purchases, Reports, Barcode Scanner, CSV Export, Reminders):**
  - Added `supabase/migrations/20261226000003_phase3_purchases_reports.sql` with owner-only `suppliers`, `purchases`, `purchase_items`, `supplier_payments`, security-invoker `supplier_due_summary`, atomic idempotent `post_purchase` and `record_supplier_payment`, owner-only `get_shop_report`, and explicit `GRANT`s for `authenticated` and `service_role`.
  - Updated `src/lib/database.types.ts` and bilingual i18n (`src/i18n/en.json`, `src/i18n/ta.json`).
  - Added pure helpers `src/lib/reports.ts` (`computeShopReport`, IST preset ranges), `src/lib/csv.ts` (UTF-8 BOM + RFC-4180 escaping), and `buildWhatsAppDueReminderUrl` in `src/lib/whatsapp.ts`.
  - Built lazy-loaded owner-only `PurchasesPage` (`/purchases`), wired into `PosShell` (`More` drawer + left rail) and `App.tsx`.
  - Replaced `/reports` placeholder with lazy-loaded owner-only `ReportsPage` (date presets, KPI cards, payment mode breakdown, Top/Slow items, missing-cost flags, graceful Resend email trigger).
  - Created `supabase/functions/owner-email/index.ts` calling Resend (returns HTTP 503 `{ configured: false }` cleanly when `RESEND_API_KEY`/`MAIL_FROM` are absent).
  - Added lazy-loaded `BarcodeScannerSheet` (`BarcodeDetector` + manual fallback, automatic track cleanup) wired into Billing and Products.
  - Added owner-only UTF-8 BOM CSV export section in `SettingsPage` and one-tap WhatsApp due reminders + `Due reminders` filter in `CustomersPage`.
  - Added `tests/unit/reports.test.ts` and `tests/unit/csv.test.ts` (all 15 unit tests passing; `tsc -b && vite build` green).
- **2026-12-26 — Phase 2 (Offline PWA, Credit Ledger, Day Close, Sync Tests):**
  - Added `supabase/migrations/20261226000002_phase2_credit_dayclose.sql` with atomic idempotent `record_credit_payment` and `get_day_close_summary` RPCs + explicit `GRANT EXECUTE`.
  - Installed `dexie`, `workbox-window`, and `vite-plugin-pwa`; configured `VitePWA` (`generateSW`, manifest `#0F5C46`, SVG icons in `public/icons/`) and `manualChunks` (`supabase`, `motion`, `base-ui`) in `vite.config.ts`.
  - Added `PwaUpdateToast` (`useRegisterSW`), `src/lib/db.ts` (Dexie cache + outbox), and `src/lib/sync.ts` (testable idempotent outbox engine).
  - Updated `SyncStatusPill` (live pending counts + auto-sync on `online` + manual tap retry), `BillingPage` (offline cache + outbox queueing), `UpiQrSheet` (dynamic `import('qrcode')`), and `SettingsPage` (logout guardrail Dialog for unsynced items).
  - Built real `CustomersPage`, `CustomerLedgerPage` (Collect money + offline outbox + WhatsApp reminder), and `DayClosePage`.
  - Added `tests/unit/sync.test.ts` (10-bill idempotency across retries) and expanded `tests/unit/money.test.ts`.
- **2026-12-26 — Phase 1B (Auth, Products, Online Billing, UPI QR, Print & Share):**
  - Added `30_000` ms timeout to `tests/rls/isolation.test.ts`.
  - Installed `qrcode` (+ `@types/qrcode`) for zero-API client-side UPI QR generation.
  - Added `src/lib/device.ts`, `src/lib/upi.ts`, `src/lib/whatsapp.ts`.
  - Built real Auth & Membership (`AuthContext`, `AuthGuard`, `LoginPage`, `SetupPage`, `SettingsPage`), replacing the shell dev role stub in `PosShell` and `ReportsPage`.
  - Built `ProductsPage` (full CRUD, owner-only `product_costs`, live `product_stock_summary` low/negative flags, owner `adjust_stock` sheet).
  - Built `BillingPage` (EN/TA/barcode search, Favourites chips, `useAutoAnimate` cart, `QtySheet` loose weights, flat/`%` discounts, inline customer add, Cash/UPI/Credit/Split validation, `UpiQrSheet` with manual confirm, atomic `post_bill`, Recent Bills + `void_bill` dialog).
  - Built `BillPrintPage` (58 mm thermal receipt print CSS + WhatsApp `wa.me` share).
  - Lazy-loaded `Products`, `Settings`, `Reports`, `BillPrint`, and `PublicShop` routes in `src/App.tsx`.
- **2026-12-26 — Phase 1A grants fix (`42501`):**
  - Added `supabase/migrations/20261226000001_phase1_grants.sql` with least-privilege `GRANT`s for `service_role`, `authenticated`, and `anon` without modifying the already-pushed `20261225000001_phase1_core.sql`.
  - Kept append-only ledger tables (`bills`, `bill_items`, `payments`, `stock_moves`, `credit_entries`) strictly `SELECT`-only for `authenticated` with `INSERT, UPDATE, DELETE` revoked from `authenticated` and `anon`.
  - Updated `supabase/seed.ts` to look up existing demo owner user case-insensitively with `perPage: 1000` and log reuse cleanly.
- **2026-12-26 — Planning docs update (Phase 4 owner-only AI features):**
  - Updated `KADAIBOOK_PROJECT.md`, `AGENTS.md`, `README.md`, and `headsup.md` with two owner-only Phase 4 features: (1) `compare_item_sales` SQL RPC + lazy-loaded horizontal grouped bar chart beside Groq "Why did sales drop?", and (2) Offer & Festival WhatsApp post drafts via Upstash rate-limited Groq Edge Function with mandatory Edit & Preview. No code, migrations, or packages modified.
- **2026-12-25 — Phase 1A (Local schema, math, seed & tests):**
  - Installed `@supabase/supabase-js`, `zod`, and `vitest`.
  - Created `supabase/migrations/20261225000001_phase1_core.sql` with all 10 Phase 1 tables (no GST fields), strict RLS, owner-only `product_costs`, append-only ledger enforcement (`REVOKE` + no DML policies), `create_shop_with_owner`, `adjust_stock`, atomic idempotent `post_bill`, `void_bill`, `product_stock_summary`, `customer_credit_summary`, and `get_public_shop`.
  - Added `src/lib/supabase.ts` (`sb_publishable_*` only), `src/lib/database.types.ts`, and `src/lib/money.ts` (integer paise math, `numeric(12,3)` rounding, discounts, split-payment validator, `en-IN` formatter).
  - Added `supabase/seed.ts` (demo shop: rice, toor dal, groundnut oil, soap, notebooks).
  - Added `tests/unit/money.test.ts` and `tests/rls/isolation.test.ts`.
- **2026-12-25 — Shared Shell:**
  - Installed `react-router` v7.
  - Verified `@base-ui/react` v1.10.0 (`./drawer`, `./dialog`) and Tailwind v4 compatibility via `shadcn` and `context7` MCPs.
  - Added zero-dependency bilingual i18n (`src/i18n/en.json`, `src/i18n/ta.json`, `src/i18n/useI18n.tsx`) persisting to `localStorage` and updating `<html lang>`.
  - Added `src/lib/theme.tsx` (`light | dark | system`) synced with `data-theme` and `color-scheme`, and updated `src/index.css` overrides.
  - Added `src/lib/role.tsx` (`owner | staff` shell stub context gating owner-only `Reports`).
  - Added Base UI primitives: `Button`, `Input`, `Badge`, `BottomSheet` (`@base-ui/react/drawer`), `Dialog` (`@base-ui/react/dialog`), and `SyncStatusPill`.
  - Built responsive `PosShell` (fixed mobile bottom nav + `More` BottomSheet, desktop left rail, slim header with sync pill, language & theme toggles) and wired all POS + standalone routes in `src/App.tsx`.
- **2026-12-25 — Foundation:**
  - Created `AGENTS.md` with locked stack, Phase 0 decisions, DB/RLS rules, and `<150ms` mobile PWA guardrails.
  - Added `@` path alias in `vite.config.ts` and `tsconfig.json`.
  - Created `components.json` for Tailwind v4 with merged registries (`@animate-ui`, `@motion-primitives`, `@coss`, `@kibo-ui`, `@react-bits`).
  - Installed `motion`, `@formkit/auto-animate`, `@base-ui/react`, `clsx`, `tailwind-merge`.
  - Created `src/lib/utils.ts` (`cn` helper).
  - Extracted Direction A semantic tokens into `src/index.css` (`@theme inline` + `light-dark()` + `prefers-color-scheme` fallback + `58mm` `@media print` base rule).
  - Tightened `kb-tap-pop` to `100ms` and `kb-total-bump` to `120ms`.
  - Pruned unused fonts from `index.html`; kept `Inter` + `Noto Sans Tamil`.
  - Wrapped `src/App.tsx` in `<MotionConfig reducedMotion="user">`.
  - Removed retired `src/preview/*`.
- **2026-12-25 — Phase 0:**
  - Checked current docs, built interactive `/design-preview` (A/B/C), created initial docs and `.env.example`.

## File list
- `KADAIBOOK_PROJECT.md` — source of truth project plan
- `AGENTS.md` — agent & architecture guardrails
- `README.md` — project overview and quick start
- `headsup.md` — living project notes, decisions, change log, file list
- `deployment.md` — Supabase, Cloudflare Pages, and Edge Function secret deployment notes
- `.env.example` — environment variable template (no real secrets)
- `.gitignore` — ignores `.env`, `node_modules`, `dist`, `.supabase`
- `components.json` — Tailwind v4 shadcn config + merged registries
- `package.json` — dependencies and scripts
- `tsconfig.json` — strict TypeScript configuration with `@/*` path alias
- `vite.config.ts` — Vite + React + Tailwind v4 config with `@` alias
- `index.html` — HTML shell loading `Inter` + `Noto Sans Tamil` only
- `public/_redirects` — Cloudflare Pages SPA fallback rule
- `src/index.css` — Direction A tokens (`@theme inline` + light/dark semantic variables), `<150ms` keyframes, `58mm` print rule
- `src/lib/utils.ts` — `cn()` class merge helper
- `src/main.tsx` — React entry point
- `src/App.tsx` — root router wrapped in `MotionConfig`, `ThemeProvider`, `I18nProvider`, `RoleProvider`
- `src/i18n/en.json` — English UI translations
- `src/i18n/ta.json` — Tamil UI translations
- `src/i18n/useI18n.tsx` — bilingual i18n context (`localStorage` + `<html lang>`)
- `src/lib/theme.tsx` — `light | dark | system` theme context (`data-theme` + `color-scheme`)
- `src/lib/role.tsx` — `owner | staff` role context stub
- `src/components/ui/button.tsx` — accessible button primitive (`min-h-12`, `<150ms`)
- `src/components/ui/input.tsx` — accessible input primitive (`min-h-12`)
- `src/components/ui/badge.tsx` — status badge primitive
- `src/components/ui/bottom-sheet.tsx` — `@base-ui/react/drawer` bottom sheet (`120ms`, 48 px close button)
- `src/components/ui/dialog.tsx` — `@base-ui/react/dialog` modal dialog (`120ms`, 48 px close button)
- `src/components/SyncStatusPill.tsx` — online/offline/pending status indicator
- `src/components/PosShell.tsx` — responsive mobile bottom nav + desktop left rail shell
- `supabase/migrations/20261231000001_insights_breakdown.sql` — owner-only `get_sales_insights_comparison` RPC (deployed to `aylxoyvzjfjzmvumicdi`)
- `src/lib/insights.ts` — pure IST comparison ranges, qty/price decomposition, low-data guard, stock-out rules, report reconciliation, and deterministic EN/TA Q&A builders
- `src/features/reports/InsightsTab.tsx` — lazy-loaded Insights tab with offline snapshots, ready-made EN/TA questions, pure CSS bar chart, and optional AI button
- `src/lib/db.ts` — per-shop isolated Dexie IndexedDB (`kadaibook_${shopId}`) with `shops`, `products`, `customers`, `outbox`, `heldBills`
- `src/lib/reports.ts` — pure `computeShopReport` reference implementation and IST presets
- `tests/unit/insights.test.ts` — unit tests for Sales Insights math, edge cases, low-data, stock-outs, and reconciliation
- `tests/unit/multiStoreIsolation.test.ts` — per-shop IndexedDB naming and outbox isolation tests
- `tests/rls/isolation.test.ts` — live Supabase RLS isolation tests (`post_bill`, `void_bill`, `product_costs`, `get_public_shop`)
- `src/lib/backup.ts` — owner-only paginated, fail-closed per-shop JSON backup engine (`kadaibook-backup-v1`, all 14 tables)
- `tests/unit/backup.test.ts` — unit tests for backup pagination, fail-closed abort, paise fidelity, and single-shop isolation
- `.github/workflows/supabase-backup.yml` — manual `workflow_dispatch` encrypted `pg_dump` (PG 17) → private Cloudflare R2 workflow (nightly schedule disabled / deferred until production launch)
- `scripts/verify-restore.ps1` — fail-closed restore verification drill script (optional / deferred until production launch)
- `wrangler.jsonc` — Cloudflare Workers Static Assets SPA config
