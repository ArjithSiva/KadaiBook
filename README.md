# KadaiBook

Billing, stock, and customer credit (kadan) PWA for small shops in Tamil Nadu, plus a simple public web page for each shop (`/s/:shop-slug`).

`KADAIBOOK_PROJECT.md` is the source of truth. Engineering and UI guardrails live in `AGENTS.md`.

## Current status: Phase 3 Complete (Local — Push Migration Before Phase 4)

- **Design direction:** **A. Counter-first** (`#0F5C46` green, `#FFFFFF` surface, `#14201B` ink, `#EEF5F1` mint surface, `#F2B705` turmeric Pay button, `#B8322A` red for dues only).
- **Fonts:** `Inter` + `Noto Sans Tamil` (`display=swap`, strict `tabular-nums`).
- **Phase 1 (Supabase + Core POS):** Core schema, append-only ledgers, strict RLS + owner-only `product_costs`, `post_bill` / `void_bill` / `create_shop_with_owner` / `adjust_stock` RPCs, Auth (`/login`, `/setup`), Products CRUD (`/products`), fast online Billing (`/billing`), UPI QR, 58 mm print view (`/bill/:id/print`), and WhatsApp share.
- **Phase 2 (Offline PWA + Credit + Day Close):**
  - Migration `supabase/migrations/20261226000002_phase2_credit_dayclose.sql` (`record_credit_payment` + `get_day_close_summary`).
  - Installable PWA (`vite-plugin-pwa` `generateSW`, `#0F5C46` manifest, SVG icons, `PwaUpdateToast`).
  - Dexie IndexedDB cache + idempotent outbox sync (`src/lib/db.ts`, `src/lib/sync.ts`), live `SyncStatusPill`, logout guardrail for unsynced items, and dynamic `import('qrcode')`.
  - Real `CustomersPage` (`/customers`), `CustomerLedgerPage` (`/customers/:id` with Collect money + offline queue + WhatsApp due reminder), and `DayClosePage` (`/day-close`).
- **Phase 3 (Purchases, Reports, Barcode Scan, CSV Export, Reminders):**
  - New migration `supabase/migrations/20261226000003_phase3_purchases_reports.sql` (`suppliers`, `purchases`, `purchase_items`, `supplier_payments`, `supplier_due_summary`, `post_purchase`, `record_supplier_payment`, owner-only `get_shop_report`, explicit `GRANT`s).
  - Owner-only **Purchases & Supplier Dues** (`/purchases`, lazy-loaded).
  - Owner-only **Reports** (`/reports`, lazy-loaded, Today / Last 7 Days / This Month / Custom range, KPI cards, payment breakdown, Top/Slow items, missing-cost flags, graceful Resend email summary trigger).
  - Lazy-loaded **Camera Barcode Scanner** (`src/components/BarcodeScannerSheet.tsx`) wired into Billing & Products using native `BarcodeDetector` + manual entry fallback (zero bytes on initial Billing boot).
  - Owner-only **UTF-8 BOM CSV Export** in `/settings` (Products, Bills, Customers & Dues, Purchases & Suppliers) for Excel Tamil compatibility.
  - One-tap **WhatsApp due reminders** on `/customers` (with Due filter) and `/customers/:id`, plus `supabase/functions/owner-email/index.ts` (Resend, graceful setup notice if `RESEND_API_KEY`/`MAIL_FROM` not configured).
  - Unit tests: `tests/unit/money.test.ts`, `tests/unit/sync.test.ts`, `tests/unit/reports.test.ts`, and `tests/unit/csv.test.ts` (15 passing tests).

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
