# KadaiBook: project plan (source of truth)

Billing, stock and customer credit (kadan) for small shops, plus a simple web page for each shop.

## 1. Users and problem

- **Owner:** runs a grocery, stationery or hardware shop. Tracks credit in a notebook and finds out about low stock too late.
- **Staff:** bills customers. Needs speed, not reports. Must not see cost price or profit.
- **Customer:** gets a bill and a credit reminder. Browses the shop page. No login.

**Success targets:** a 3-item bill in under 15 seconds, billing works with no internet, and no bill is lost or counted twice after sync.

## 2. Features

### Version 1 (must work)
- Login, shop setup, owner and staff roles
- Products: name (English and Tamil), unit, price, cost, stock, low-stock level, barcode, photo
- Billing: search, favourites, loose quantities (0.250 kg), discount, cash / UPI / credit, split payment
- UPI QR on screen for the exact amount (payment is confirmed by hand)
- Bill share through WhatsApp link, and 58 mm print view
- Customer credit ledger: dues, part payments, credit limit
- Offline billing with automatic sync
- Day close: cash, UPI, credit given, credit collected
- English and Tamil interface, light and dark mode

### Version 1.5
- Purchases and supplier dues
- Reports: sales, top items, slow items, profit (owner only)
- Camera barcode scanning
- CSV export of all shop data
- Reminders: WhatsApp link for customers, email summary (Resend) for the owner

### Version 2 (AI)
- Tamil or English voice billing (Bhashini), always with a confirm screen
- Supplier bill photo to purchase draft (Gemini), edited before saving
- "Why did sales drop?" (Groq explains numbers that SQL has calculated)
  - Owner-only SQL RPC (`compare_item_sales`) computes top item-level revenue (integer paise), quantity (`numeric(12,3)`), and period-over-period deltas across two date ranges from posted bills.
  - Same SQL output feeds both the Groq explanation Edge Function and a lightweight, lazy-loaded horizontal grouped bar chart (no heavy chart library; `tabular-nums`, Tamil-safe labels, `<150ms` transitions), placed beside the Groq answer on desktop/tablet (`md:grid-cols-2`) and stacked above it on 360 px phones.
- Offer & festival post drafts for WhatsApp (owner only)
  - Owner picks an occasion preset (Pongal, Deepavali, Tamil New Year, Aadi Sale, Weekend Offer, or custom), selects 1–6 products (with optional promo price/discount note that never overwrites catalog prices), and chooses **தமிழ்**, **English**, or **Bilingual**.
  - Rate-limited (Upstash Redis) Supabase Edge Function calls Groq to draft concise WhatsApp-ready copy (shop name/address/hours and optional `/s/:shop-slug` link in Phase 5) — never includes cost price, stock counts, or customer data.
  - Mandatory **Edit & Preview** screen before **Share to WhatsApp** (Web Share API `navigator.share` on Android with `https://wa.me/?text=...` fallback).

### Shop website
- Public page at `/s/shop-slug`: name, hours, address, selected products
- "Send order on WhatsApp" button
- Shows no stock counts, cost or customer data

**Not in scope:** GST return filing, a payment gateway, card machines.

## 3. Stack

| Part | Choice |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind, vite-plugin-pwa |
| Offline | IndexedDB through Dexie, with an outbox queue |
| Backend | Supabase: Postgres, Auth, Row Level Security, Edge Functions |
| Files | Cloudinary (signed uploads) |
| Rate limits | Upstash Redis on AI and upload functions |
| AI | Bhashini, Gemini, Groq (called only from Edge Functions) |
| Email | Resend |
| Hosting | Cloudflare Pages |

LiveKit and MongoDB are not used.

## 4. Data model

| Table | Main fields |
|---|---|
| shops | id, name, slug, upi_id, language, public_page_on |
| members | shop_id, user_id, role |
| products | id, shop_id, name, name_ta, unit, price_paise, barcode, image_url, low_stock, is_public |
| product_costs (owner only) | product_id, shop_id, cost_paise |
| customers | id, shop_id, name, phone, credit_limit_paise |
| bills | id, shop_id, number, device_code, customer_id, total_paise, status, created_by, billed_at |
| bill_items | bill_id, shop_id, product_id, name_snapshot, qty, price_paise |
| payments | id, shop_id, bill_id, customer_id, mode, amount_paise |
| stock_moves | id, shop_id, product_id, qty_change, reason, ref_id |
| credit_entries | id, shop_id, customer_id, amount_paise, ref_id |
| purchases, purchase_items, suppliers | added in 1.5 |

### Rules that must not be broken
1. Money is stored as integer paise. Quantity is `numeric(12,3)`.
2. The device creates UUIDs, so sending the same bill twice changes nothing.
3. A bill, its items, payments, stock and credit are saved by one database function, `post_bill`, in one transaction.
4. Stock and credit are totals of ledger rows, never a number that gets overwritten.
5. Bills are never deleted. A void adds reversing rows.
6. Every table has RLS by shop membership. Ledger tables accept writes only through database functions, which check membership themselves.
7. Offline bill numbers carry a device code (`A-0042`), so two phones cannot clash.
8. Offline sales may push stock below zero. Accept the sale and flag it for the owner.

## 5. Screens

Login, shop setup, **Billing** (home), Bill preview, Products, Customers, Customer ledger, Day close, Reports, Settings, Public shop page.

## 6. Build phases

| Phase | Delivers | Done when |
|---|---|---|
| 0 | Plan and 3 design previews | You pick a design |
| 1 | Auth, shop, products, online billing | A bill lowers stock; a second shop cannot see it |
| 2 | Offline sync, credit ledger, day close | 10 airplane-mode bills sync exactly once |
| 3 | Purchases, reports, reminders, export | Report totals match the bills |
| 4 | Voice, bill photo, sales questions | Nothing AI-made is saved without confirmation |
| 5 | Shop page, Tamil polish, deploy | Live, installable, tested on a cheap Android phone |

## 7. Accounts and environment

**Browser (safe to expose):** `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`

**Edge Function secrets:** `BHASHINI_USER_ID`, `BHASHINI_API_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GROQ_API_KEY`, `GROQ_MODEL`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `RESEND_API_KEY`, `MAIL_FROM`

Check that you have the Bhashini API key, Upstash token, Cloudinary key and secret, and Resend key. Your list did not include them. Resend also needs a verified domain to email other people.

Use Supabase's new publishable and secret keys, not the old `anon` and `service_role` keys.

## 8. Limits to state honestly

- A free Supabase project pauses after 7 idle days and has no automatic backups. Use it for the build and demo. A real shop needs a paid plan or a tested backup routine.
- Voice accuracy for Tamil item names in a noisy shop is unproven. Test it with real clips before promising it.
- The first login on a device needs internet.
- UPI QR does not tell the app that money arrived.
