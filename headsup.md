# KadaiBook — Headsup

Living engineering handbook: project info, design direction, decisions, change log, and file list.

## Project info
- **Name:** KadaiBook
- **Goal:** Fast offline-capable billing, stock, and customer credit (kadan) PWA for small shops in Tamil Nadu, with a public read-only shop page at `/s/:shop-slug`.
- **Source of truth:** `KADAIBOOK_PROJECT.md`
- **Agent rules:** `AGENTS.md`
- **Current stage:** **Phase 5 Complete (All Phases Ready for Live Deploy)** — Public shop page (`/s/:shop-slug`), Cloudinary signed upload (`cloudinary-sign` + client-side resize), `en.json`/`ta.json` parity test, anonymous `get_public_shop` RLS test, unused `ShellPages.tsx` removed, and Cloudflare Pages deploy guide updated.
- **Success targets:** 3-item bill in under 15 seconds, billing works offline, zero lost or double-counted bills after sync.

## Design direction (Locked)
- **A. Counter-first:** `#0F5C46` green, `#FFFFFF` surface, `#14201B` ink, `#EEF5F1` mint surface, `#F2B705` turmeric Pay button, `#B8322A` red for dues only.
- **Typography:** `Inter` + `Noto Sans Tamil` (`display=swap`), strict `tabular-nums` for `₹` amounts, quantities, and totals.
- **Motion:** `<MotionConfig reducedMotion="user">`, POS/billing transitions strictly `<150ms` (`100ms` tap pop, `120ms` total bump), zero Lenis/scroll-jacking.

## Decisions log
| Date | Decision | Rationale |
|---|---|---|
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
- `src/pages/ShellPages.tsx` — minimal bilingual placeholder pages for POS & standalone routes
