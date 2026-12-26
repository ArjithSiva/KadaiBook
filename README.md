# KadaiBook

Billing, stock, and customer credit (kadan) PWA for small shops in Tamil Nadu, plus a simple public web page for each shop (`/s/:shop-slug`).

`KADAIBOOK_PROJECT.md` is the source of truth. Engineering and UI guardrails live in `AGENTS.md`.

## Current status: Phase 5 Complete (Ready for GitHub + Cloudflare Pages Deploy)

- **Design direction:** **A. Counter-first** (`#0F5C46` green, `#FFFFFF` surface, `#14201B` ink, `#EEF5F1` mint surface, `#F2B705` turmeric Pay button, `#B8322A` red for dues only).
- **Fonts:** `Inter` + `Noto Sans Tamil` (`display=swap`, strict `tabular-nums`).
- **Phase 1 (Supabase + Core POS):** Core schema, append-only ledgers, strict RLS + owner-only `product_costs`, `post_bill` / `void_bill` / `create_shop_with_owner` / `adjust_stock` RPCs, Auth (`/login`, `/setup`), Products CRUD (`/products`), fast online Billing (`/billing`), UPI QR, 58 mm print view (`/bill/:id/print`), and WhatsApp share.
- **Phase 2 (Offline PWA + Credit + Day Close):** Installable PWA (`vite-plugin-pwa`), Dexie IndexedDB cache + idempotent outbox sync, Customer Credit Ledger (`/customers`, `/customers/:id`), and Day Close (`/day-close`).
- **Phase 3 (Purchases, Reports, Barcode Scan, CSV Export, Reminders):** Owner-only Purchases & Supplier Dues (`/purchases`), Reports (`/reports`), lazy Camera Barcode Scanner, UTF-8 BOM CSV export (`/settings`), WhatsApp due reminders, and `owner-email` Resend Edge Function.
- **Phase 4 (Version 2 AI — Edge Functions Only + Mandatory Confirm Screens):** `compare_item_sales` SQL RPC, Upstash-guarded Edge Functions (`voice-asr`, `bill-ocr`, `sales-insights`, `offer-draft`), lazy-loaded `VoiceBillSheet`, `BillPhotoDraftSheet`, `SalesInsightsPanel` + horizontal grouped bar chart, and owner-only `OfferDraftPage` (`/offers`).
- **Phase 5 (Public Shop Page, Cloudinary Photos, Tamil Polish & Deploy Prep):**
  - Zero-login public catalog at `/s/:shop-slug` (`src/features/public-shop/PublicShopPage.tsx`) backed exclusively by `get_public_shop(p_slug)` with customer Order Basket & **Send order on WhatsApp**.
  - Owner-only **Public Shop Page** toggle, copyable link, and preview in `/settings`; live `/s/:shop-slug` link included in `OfferDraftPage` when enabled.
  - Optional `cloudinary-sign` Edge Function (`supabase/functions/cloudinary-sign/index.ts`) + client-side 800 px JPEG resize/compression upload on `ProductsPage`.
  - Removed unused `src/pages/ShellPages.tsx`.
  - Added `tests/unit/i18n.test.ts` (100% `en.json`/`ta.json` key parity + WhatsApp public-order formatting) and extended `tests/rls/isolation.test.ts` with anonymous `get_public_shop` isolation checks.
  - See [deployment.md](deployment.md) for exact GitHub + Cloudflare Pages & Edge Function deploy commands.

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
