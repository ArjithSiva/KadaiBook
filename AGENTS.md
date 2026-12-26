# KadaiBook — AGENTS.md

Source of truth for product scope, data model, and architecture: `KADAIBOOK_PROJECT.md`.

## Stack
- **Frontend:** React 19, strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), Vite 6, Tailwind CSS v4 (`@tailwindcss/vite`), `lucide-react`.
- **UI & Motion Foundation:** `motion` (never legacy `framer-motion`), `@formkit/auto-animate`, `@base-ui/react` (use `@base-ui/react/drawer`, never `vaul`), `clsx`, `tailwind-merge` via `src/lib/utils.ts`.
- **Offline (Phase 2):** `vite-plugin-pwa` + IndexedDB via Dexie with idempotent outbox queue.
- **Backend:** Supabase (Postgres, Auth, RLS, Edge Functions). Use `sb_publishable_*` (browser) and `sb_secret_*` (Edge Functions only) — never legacy JWT `anon` / `service_role` keys. Dockerless CLI workflow (`npx supabase link` + `npx supabase db push`).
- **Deferred Services:** Cloudinary (signed uploads), Upstash Redis (rate limiting), Bhashini (Tamil/English ASR), Gemini (`gemini-3.5-flash-lite` bill OCR draft), Groq (sales explanations), Resend (owner email summary — no custom domain yet).
- **Hosting:** Cloudflare Workers Static Assets (`npm run build` → `dist/`, SPA fallback via `wrangler.jsonc` `assets.not_found_handling: "single-page-application"` — live at `https://kadaibook.sec24ci016.workers.dev`).

## Locked Design & Platform Decisions
- **Design direction:** **Concept 3 — Plum & Copper (light-first)** — **zero green, blue, teal, cyan, or emerald anywhere** (including buttons, active states, focus rings, checkboxes/toggles, icons, charts, autofill, splash, icons, and `Online`/`Synced`/`Paid` indicators).
  - **Light mode (default):** alabaster canvas `#FAF6F4`, white cards `#FFFFFF`, soft blush-stone `#F2ECE9`, warm mauve-stone hairline `#E2D7D3`, aubergine ink `#26121D`, muted mauve `#66555E`, deep plum primary/ring `#6E233F` (`#FFFFFF` ink), burnt copper-coral Pay CTA `#B85234` (`#FFFFFF` ink), deep aubergine sidebar rail `#2D1120` with coral-rose active pill `#B84758`.
  - **Matched Dark mode:** canvas `#140B10`, cards `#1E1219`, elevated `#281A22`, border `#3A2732`, text `#F6EFF2`, muted `#B5A0AA`, coral-rose primary/ring `#E27D8C` (`#1A0C14` ink), Pay CTA `#D46D4D` (`#140B10` ink), rail `#11080D` with active pill `#B84758`.
  - **Semantic statuses:** `Online`/`Synced`/`Paid` (warm copper dot + blush-cream pill), `Pending`/`Running low` (warm ochre/amber), `Offline`/`Void`/`Due`/`Error` (berry-crimson).
- **Desktop Shell Layout:** On `lg:`+, lock the outer shell to `h-dvh overflow-hidden flex` so `<aside>` stays pinned to viewport height, `<header>` stays opaque `shrink-0`, and only `<main className="min-h-0 flex-1 overflow-y-auto">` scrolls.
- **Typography:** `Manrope` (Latin & crisp numerals) + `IBM Plex Mono` (bill codes, barcodes, SKUs) + `Noto Sans Tamil` (Tamil script), `display=swap`, strict `tabular-nums` on all `₹` amounts, quantities, and totals.
- **Supabase region:** `ap-south-1` (Mumbai).
- **GST fields:** Out of scope for Phase 1 (no GSTIN, HSN, or tax-split fields).
- **Printer:** Browser `58 mm` CSS print view only (strictly black-on-white thermal layout, untouched by dark mode).
- **Email (Resend):** Deferred to Phase 3.

## Database & Security Guardrails (`KADAIBOOK_PROJECT.md` §4)
1. Store money as integer **paise** (`bigint`/`integer`). Store quantities as `numeric(12,3)`.
2. Device generates UUIDs so retried bills are idempotent (never double-counted).
3. Save a bill, its items, payments, stock moves, and credit entries atomically in one Postgres RPC: `post_bill`.
4. Stock and customer credit are **totals of append-only ledger rows**, never overwritten counters.
5. Never delete bills. Voids append reversing rows.
6. Enable RLS on every table by shop membership. `product_costs` is **owner-only** (staff cannot read cost or profit). Ledger tables accept writes only through database functions checking membership.
7. Offline bill numbers carry a device code (e.g. `A-0042`).
8. Offline sales may push stock below zero; accept the sale and flag it for the owner.
9. Public shop page (`/s/:shop-slug`) reads only through a view/function exposing public fields — never stock counts, cost, or customer data.
10. AI features fail gracefully and never calculate money or stock. Nothing AI-generated is saved or shared without user confirmation.
11. Phase 4 owner-only AI additions:
    - `compare_item_sales` SQL RPC (owner-only) is the single source of truth for both the Groq "Why did sales drop?" explanation and the lazy-loaded horizontal grouped bar chart (no heavy chart library; `md:grid-cols-2` beside Groq on desktop/tablet, stacked above on 360 px phones; `tabular-nums`, Tamil-safe labels, `<150ms` transitions).
    - Offer & festival WhatsApp post drafts (Groq via Upstash rate-limited Edge Function) never overwrite catalog prices, never include cost price/stock counts/customer data, and require an **Edit & Preview** step before `navigator.share` / `https://wa.me/?text=...`.

## UI & Performance Guardrails
- **Target:** Cheap Android phones; 3-item bill in **<15 seconds**.
- **Motion budget:** Keep all POS/billing transitions **under `150–200ms`** (`100–120ms` for tap feedback and total updates, `120–140ms` for route fades with `initial={false}` on first boot). Wrap root in `<MotionConfig reducedMotion="user">`. **Never** add Lenis or scroll-jacking.
- **Component discipline:** Verify Tailwind v4 + React 19 compatibility via `shadcn` / `context7` MCPs before adding registry items. Prefer `@base-ui/react`-backed components (`@coss`, `@base-ui/react/drawer`) to avoid duplicate headless runtimes. Keep `@react-bits` **only** on `/login` (zero bytes in `/billing`). Skip `@lucide-animated` in repeating billing/product rows.
- **Accessibility:** Touch targets ≥ 48 px, visible `:focus-visible` ring, WCAG 4.5:1+ contrast, never convey status by color alone, respect `prefers-reduced-motion`.
- **Visual restraint:** No gradient washes, no glass effects, no identical shadowed cards, no emoji as icons (`lucide-react` only).
- **Copy & i18n:** Shopkeeper-friendly labels ("Give credit", "Collect money", "Running low"). Route all UI text through `en` / `ta` translation files.

## Engineering Workflow
- All schema changes live in `supabase/migrations/*.sql`. Generate DB types from Supabase CLI.
- Commit `.env.example`, never `.env` or `.env.local`.
- Update `README.md`, `headsup.md`, and `deployment.md` with every change.

## Git Workflow
- Check `git status` before and after every phase or milestone.
- Make small, clean commits only after `npm run test:unit` and `npm run build` pass (never commit broken builds, `.env*`, or `supabase/.temp/`).
- Never run destructive Git commands (`git reset --hard`, `git push --force`) without explicit user approval.
