# KadaiBook

Billing, stock, and customer credit (kadan) PWA for small shops in Tamil Nadu, plus a simple public web page for each shop (`/s/:shop-slug`).

`KADAIBOOK_PROJECT.md` is the source of truth. Engineering and UI guardrails live in `AGENTS.md`.

## Current status: Live on Cloudflare Workers + Sales Insights Deployed & Verified

- **Design direction:** **Warm Neutral Charcoal / Ivory + Orange, Amber, Copper & Coral** (light-first, zero green/blue/teal/cyan/emerald).
  - Light: `#FBF8F4` ivory canvas, `#FFFFFF` cards, `#1C1917` espresso rail, `#C2410C` primary/Pay CTA.
  - Dark: `#111110` neutral charcoal canvas, `#1B1A18` cards, `#141312` rail, `#F97316` Pay CTA.
- **Fonts:** `Manrope` + `IBM Plex Mono` + `Noto Sans Tamil` (`display=swap`, strict `tabular-nums`).
- **Live URL:** `https://kadaibook.sec24ci016.workers.dev` (Cloudflare Workers Static Assets via `wrangler.jsonc`).
- **Phase 1 (Supabase + Core POS):** Core schema, append-only ledgers, strict RLS + owner-only `product_costs`, `post_bill` / `void_bill` / `create_shop_with_owner` / `adjust_stock` RPCs, Auth (`/login`, `/setup`), Products CRUD (`/products`), fast online Billing (`/billing`), UPI QR, 58 mm print view (`/bill/:id/print`), and WhatsApp share.
- **Phase 2 (Offline PWA + Credit + Day Close):** Installable PWA (`vite-plugin-pwa`), per-shop isolated Dexie IndexedDB (`kadaibook_${shopId}`) + idempotent outbox sync, held bills, Customer Credit Ledger (`/customers`, `/customers/:id`), and Day Close (`/day-close`).
- **Phase 3 (Purchases, Reports, Barcode Scan, CSV Export, Reminders):** Owner-only Purchases & Supplier Dues (`/purchases`), Reports (`/reports`), lazy Camera Barcode Scanner, UTF-8 BOM CSV export (`/settings`), WhatsApp due reminders, and `owner-email` Resend Edge Function.
- **Phase 4 (Version 2 AI — Edge Functions Only + Mandatory Confirm Screens):** `compare_item_sales` SQL RPC, Upstash-guarded Edge Functions (`voice-asr`, `bill-ocr`, `sales-insights`, `offer-draft`), lazy-loaded `VoiceBillSheet`, `BillPhotoDraftSheet`, `SalesInsightsPanel` + horizontal grouped bar chart, and owner-only `OfferDraftPage` (`/offers`).
- **Phase 5 (Public Shop Page, Cloudinary Photos, Tamil Polish & Deploy):** Zero-login public catalog at `/s/:shop-slug` (`get_public_shop`), owner-only public toggle in `/settings`, `cloudinary-sign` Edge Function, `en.json`/`ta.json` key parity test, anonymous `get_public_shop` RLS test, and Cloudflare Workers deploy config.
- **Sales Insights — Phases 1–4 Deployed & Verified (Live on Supabase `aylxoyvzjfjzmvumicdi`):**
  - Phase 1: Added owner-only `get_sales_insights_comparison` SQL RPC (`supabase/migrations/20261231000001_insights_breakdown.sql`), pure reference math engine (`src/lib/insights.ts`) with exact qty/price variance decomposition (`qty_a=0`/`qty_b=0` edge cases guaranteed), `get_shop_report` reconciliation, conservative stock-out flagging, low-data guard (`>= 3` bills, `>= 2` selling days for week/month), and unit tests (`tests/unit/insights.test.ts`).
  - Phase 2: Added `Overview` / `Insights` tab switcher in `/reports` (`ReportsPage.tsx`), lazy-loaded `InsightsTab.tsx` with pure CSS horizontal grouped bar chart, Day/Week/Month presets, 5 instant offline-first deterministic ready-made questions (EN & TA), per-shop Dexie v3 `cachedInsights` snapshots with graceful partial-cache notices, optional Groq `sales-insights` narration, 100% EN/TA i18n parity, and uniform `1px` KPI card borders.
  - Phase 3: Polished `OfferDraftPage` (`/offers`) with offline per-shop Dexie catalog fallback (active products only), shop-switch state reset, pure `buildLocalOfferDraft()` with strict public-field-only projection (never exposes cost/stock/customer data), full EN/TA `offers` i18n parity, Copy + Share + `wa.me` actions, removed unused `SalesInsightsPanel.tsx`, and extended `tests/unit/ai-parsers.test.ts`.
  - Phase 4: Extended `tests/unit/multiStoreIsolation.test.ts` (`cachedInsights` per-shop isolation for identical mode/range, `LEGACY_DB_NAME` untouched, active offline catalog isolation) and `tests/rls/isolation.test.ts` (owner-only denial checks + live exact-paise reconciliation between `get_sales_insights_comparison` and `get_shop_report` with discounts & voids).
- **Backup Phase B1 (Pushed on `main`):**
  - Added owner-only full per-shop JSON backup snapshot (`src/lib/backup.ts`, `kadaibook-backup-v1`) covering all 14 shop-scoped tables with deterministic pagination (`>1,000` rows), fail-closed error/offline handling, cross-shop row assertion, exact integer-paise fidelity, and EN/TA i18n parity in `/settings` (existing 4 CSV exports untouched).
- **Backup Phase B2 (Pushed on `main`):**
  - Added hardened `.github/workflows/supabase-backup.yml` for nightly (`02:00 IST`) and manual encrypted `pg_dump` (PG 17) backups to private Cloudflare R2 via Supabase IPv4 Session Pooler (`age` encrypted + `.sha256` manifest; zero secrets in Git). See `deployment.md` for required secret names and one-time setup checklist.
- **Backup Phase B3 (Local, ready for review):**
  - Added `scripts/verify-restore.ps1` (blocks production ref `aylxoyvzjfjzmvumicdi`, verifies SHA-256, decrypts with `age`, restores to non-prod Postgres, checks all 14 tables, RLS flags, `product_costs` policies, and ledger invariants) plus the Restore Runbook and quarterly drill checklist in `deployment.md`.

## Scripts

```bash
npm run dev        # start Vite dev server
npm run typecheck  # strict TypeScript check (tsc -b --noEmit)
npm run build      # type-check and build production bundle to dist/
npm run preview    # preview production build locally
npm run test:unit  # run Vitest unit tests (money, discounts, split payments)
npm run test:rls   # run live Supabase RLS isolation tests (requires .env.local)
npm run seed:demo  # seed demo shop via Supabase secret key
```
