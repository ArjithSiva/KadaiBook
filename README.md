# KadaiBook

Billing, stock, and customer credit (kadan) PWA for small shops in Tamil Nadu, plus a simple public web page for each shop (`/s/:shop-slug`).

`KADAIBOOK_PROJECT.md` is the source of truth. Engineering and UI guardrails live in `AGENTS.md`.

## Current status: Phase 4 Complete (Local — Push Migration & Deploy Edge Functions Before Phase 5)

- **Design direction:** **A. Counter-first** (`#0F5C46` green, `#FFFFFF` surface, `#14201B` ink, `#EEF5F1` mint surface, `#F2B705` turmeric Pay button, `#B8322A` red for dues only).
- **Fonts:** `Inter` + `Noto Sans Tamil` (`display=swap`, strict `tabular-nums`).
- **Phase 1 (Supabase + Core POS):** Core schema, append-only ledgers, strict RLS + owner-only `product_costs`, `post_bill` / `void_bill` / `create_shop_with_owner` / `adjust_stock` RPCs, Auth (`/login`, `/setup`), Products CRUD (`/products`), fast online Billing (`/billing`), UPI QR, 58 mm print view (`/bill/:id/print`), and WhatsApp share.
- **Phase 2 (Offline PWA + Credit + Day Close):**
  - Migration `supabase/migrations/20261226000002_phase2_credit_dayclose.sql` (`record_credit_payment` + `get_day_close_summary`).
  - Installable PWA (`vite-plugin-pwa` `generateSW`, `#0F5C46` manifest, SVG icons, `PwaUpdateToast`).
  - Dexie IndexedDB cache + idempotent outbox sync (`src/lib/db.ts`, `src/lib/sync.ts`), live `SyncStatusPill`, logout guardrail for unsynced items, and dynamic `import('qrcode')`.
  - Real `CustomersPage` (`/customers`), `CustomerLedgerPage` (`/customers/:id` with Collect money + offline queue + WhatsApp due reminder), and `DayClosePage` (`/day-close`).
- **Phase 3 (Purchases, Reports, Barcode Scan, CSV Export, Reminders):**
  - Migration `supabase/migrations/20261226000003_phase3_purchases_reports.sql` (`suppliers`, `purchases`, `purchase_items`, `supplier_payments`, `supplier_due_summary`, `post_purchase`, `record_supplier_payment`, owner-only `get_shop_report`, explicit `GRANT`s).
  - Owner-only **Purchases & Supplier Dues** (`/purchases`), **Reports** (`/reports`), lazy **Camera Barcode Scanner**, owner-only **UTF-8 BOM CSV Export** (`/settings`), one-tap **WhatsApp due reminders**, and `owner-email` Resend Edge Function.
- **Phase 4 (Version 2 AI — Edge Functions Only + Mandatory Confirm Screens):**
  - New migration `supabase/migrations/20261226000004_phase4_ai_compare.sql` (owner-only `compare_item_sales` SQL RPC).
  - Shared Edge Function guard (`supabase/functions/_shared/guard.ts`) with JWT auth, membership/owner check, Upstash Redis rate limiting, and graceful `503 { configured: false }` responses.
  - 4 AI Edge Functions: `voice-asr` (Bhashini), `bill-ocr` (Gemini `gemini-3.5-flash-lite` default), `sales-insights` (SQL + Groq), `offer-draft` (Groq).
  - Lazy-loaded UI (`src/features/ai/`): `VoiceBillSheet` (`/billing`), `BillPhotoDraftSheet` (`/purchases`), `SalesInsightsPanel` with horizontal grouped bar chart (`/reports`), and owner-only `OfferDraftPage` (`/offers`) with mandatory Edit & Preview before WhatsApp share.
  - Unit tests: `money.test.ts`, `sync.test.ts`, `reports.test.ts`, `csv.test.ts`, and `ai-parsers.test.ts`.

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
