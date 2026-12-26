-- KadaiBook Phase 1A Core Schema
-- Rules enforced (KADAIBOOK_PROJECT.md §4):
--   1. Money is integer/bigint paise. Quantities are numeric(12,3).
--   2. Client-generated UUIDs make retried bills idempotent.
--   3. post_bill saves bill, items, payments, stock_moves, and credit_entries atomically.
--   4. Stock and customer credit are totals of append-only ledger rows.
--   5. Bills are never deleted; void_bill appends reversing rows.
--   6. RLS enabled on every table by shop membership; product_costs is owner-only.
--      Ledger tables reject direct client writes (RPCs only).
--   7. Offline bill numbers carry a device_code unique per shop.
--   8. Offline sales may push stock below zero; sale is accepted and flagged.
-- No GST / HSN / tax-split fields in Phase 1.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enum types
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'shop_role') then
    create type public.shop_role as enum ('owner', 'staff');
  end if;
  if not exists (select 1 from pg_type where typname = 'bill_status') then
    create type public.bill_status as enum ('posted', 'void');
  end if;
  if not exists (select 1 from pg_type where typname = 'payment_mode') then
    create type public.payment_mode as enum ('cash', 'upi', 'credit');
  end if;
  if not exists (select 1 from pg_type where typname = 'stock_reason') then
    create type public.stock_reason as enum ('opening', 'purchase', 'sale', 'void', 'adjust');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$'),
  upi_id text,
  phone text,
  address text,
  hours text,
  language text not null default 'en' check (language in ('en', 'ta')),
  public_page_on boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  shop_id uuid not null references public.shops(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.shop_role not null,
  created_at timestamptz not null default now(),
  primary key (shop_id, user_id)
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  name_ta text not null default '',
  unit text not null default 'pc' check (char_length(trim(unit)) > 0),
  price_paise bigint not null check (price_paise >= 0),
  barcode text,
  image_url text,
  low_stock numeric(12,3) not null default 0 check (low_stock >= 0),
  is_public boolean not null default false,
  is_favorite boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists products_shop_idx on public.products (shop_id);
create unique index if not exists products_shop_barcode_idx
  on public.products (shop_id, barcode)
  where barcode is not null and trim(barcode) <> '';

-- Owner-only table: staff can never read or write cost or profit.
create table if not exists public.product_costs (
  product_id uuid primary key references public.products(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  cost_paise bigint not null check (cost_paise >= 0),
  updated_at timestamptz not null default now()
);

create index if not exists product_costs_shop_idx on public.product_costs (shop_id);

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  phone text,
  credit_limit_paise bigint not null default 0 check (credit_limit_paise >= 0),
  created_at timestamptz not null default now()
);

create index if not exists customers_shop_idx on public.customers (shop_id);

-- Append-only billing & ledger tables (writes strictly via RPCs)
create table if not exists public.bills (
  id uuid primary key,
  shop_id uuid not null references public.shops(id) on delete restrict,
  number text not null check (char_length(trim(number)) > 0),
  device_code text not null check (char_length(trim(device_code)) between 1 and 8),
  customer_id uuid references public.customers(id) on delete restrict,
  subtotal_paise bigint not null check (subtotal_paise >= 0),
  discount_paise bigint not null default 0 check (discount_paise >= 0),
  total_paise bigint not null check (total_paise >= 0),
  status public.bill_status not null default 'posted',
  void_reason text,
  voided_by uuid references auth.users(id),
  voided_at timestamptz,
  created_by uuid not null references auth.users(id),
  billed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check (total_paise = subtotal_paise - discount_paise),
  unique (shop_id, device_code, number)
);

create index if not exists bills_shop_billed_idx on public.bills (shop_id, billed_at desc);

create table if not exists public.bill_items (
  id uuid primary key,
  bill_id uuid not null references public.bills(id) on delete restrict,
  shop_id uuid not null references public.shops(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  name_snapshot text not null,
  unit_snapshot text not null default 'pc',
  qty numeric(12,3) not null check (qty > 0),
  price_paise bigint not null check (price_paise >= 0),
  line_total_paise bigint not null check (line_total_paise >= 0)
);

create index if not exists bill_items_bill_idx on public.bill_items (bill_id);
create index if not exists bill_items_shop_idx on public.bill_items (shop_id);

create table if not exists public.payments (
  id uuid primary key,
  shop_id uuid not null references public.shops(id) on delete restrict,
  bill_id uuid references public.bills(id) on delete restrict,
  customer_id uuid references public.customers(id) on delete restrict,
  mode public.payment_mode not null,
  amount_paise bigint not null check (amount_paise <> 0),
  created_by uuid not null references auth.users(id),
  paid_at timestamptz not null default now()
);

create index if not exists payments_shop_paid_idx on public.payments (shop_id, paid_at desc);
create index if not exists payments_bill_idx on public.payments (bill_id);

create table if not exists public.stock_moves (
  id uuid primary key,
  shop_id uuid not null references public.shops(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  qty_change numeric(12,3) not null check (qty_change <> 0),
  reason public.stock_reason not null,
  ref_id uuid,
  note text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists stock_moves_shop_product_idx on public.stock_moves (shop_id, product_id);
create index if not exists stock_moves_ref_idx on public.stock_moves (ref_id);

create table if not exists public.credit_entries (
  id uuid primary key,
  shop_id uuid not null references public.shops(id) on delete restrict,
  customer_id uuid not null references public.customers(id) on delete restrict,
  amount_paise bigint not null check (amount_paise <> 0),
  ref_id uuid,
  note text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists credit_entries_shop_customer_idx on public.credit_entries (shop_id, customer_id);
create index if not exists credit_entries_ref_idx on public.credit_entries (ref_id);

-- ---------------------------------------------------------------------------
-- Membership helper functions (SECURITY DEFINER to avoid recursive RLS)
-- ---------------------------------------------------------------------------
create or replace function public.is_shop_member(p_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.members m
    where m.shop_id = p_shop_id
      and m.user_id = auth.uid()
  );
$$;

create or replace function public.is_shop_owner(p_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.members m
    where m.shop_id = p_shop_id
      and m.user_id = auth.uid()
      and m.role = 'owner'
  );
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security (strict shop isolation + owner-only costs + append-only)
-- ---------------------------------------------------------------------------
alter table public.shops enable row level security;
alter table public.members enable row level security;
alter table public.products enable row level security;
alter table public.product_costs enable row level security;
alter table public.customers enable row level security;
alter table public.bills enable row level security;
alter table public.bill_items enable row level security;
alter table public.payments enable row level security;
alter table public.stock_moves enable row level security;
alter table public.credit_entries enable row level security;

-- shops
drop policy if exists shops_select on public.shops;
create policy shops_select on public.shops
  for select using (public.is_shop_member(id));

drop policy if exists shops_update on public.shops;
create policy shops_update on public.shops
  for update using (public.is_shop_owner(id))
  with check (public.is_shop_owner(id));

-- members (direct inserts blocked; created via create_shop_with_owner or owner invite)
drop policy if exists members_select on public.members;
create policy members_select on public.members
  for select using (public.is_shop_member(shop_id));

drop policy if exists members_insert_owner on public.members;
create policy members_insert_owner on public.members
  for insert with check (public.is_shop_owner(shop_id));

drop policy if exists members_update_owner on public.members;
create policy members_update_owner on public.members
  for update using (public.is_shop_owner(shop_id))
  with check (public.is_shop_owner(shop_id));

drop policy if exists members_delete_owner on public.members;
create policy members_delete_owner on public.members
  for delete using (public.is_shop_owner(shop_id));

-- products
drop policy if exists products_select on public.products;
create policy products_select on public.products
  for select using (public.is_shop_member(shop_id));

drop policy if exists products_insert_owner on public.products;
create policy products_insert_owner on public.products
  for insert with check (public.is_shop_owner(shop_id));

drop policy if exists products_update_owner on public.products;
create policy products_update_owner on public.products
  for update using (public.is_shop_owner(shop_id))
  with check (public.is_shop_owner(shop_id));

drop policy if exists products_delete_owner on public.products;
create policy products_delete_owner on public.products
  for delete using (public.is_shop_owner(shop_id));

-- product_costs (strictly OWNER ONLY)
drop policy if exists product_costs_owner_all on public.product_costs;
create policy product_costs_owner_all on public.product_costs
  for all using (public.is_shop_owner(shop_id))
  with check (public.is_shop_owner(shop_id));

-- customers
drop policy if exists customers_select on public.customers;
create policy customers_select on public.customers
  for select using (public.is_shop_member(shop_id));

drop policy if exists customers_insert on public.customers;
create policy customers_insert on public.customers
  for insert with check (public.is_shop_member(shop_id));

drop policy if exists customers_update on public.customers;
create policy customers_update on public.customers
  for update using (public.is_shop_member(shop_id))
  with check (public.is_shop_member(shop_id));

-- Append-only ledger & bill tables: SELECT only for shop members.
-- NO INSERT / UPDATE / DELETE policies => direct client writes are denied by RLS.
drop policy if exists bills_select on public.bills;
create policy bills_select on public.bills
  for select using (public.is_shop_member(shop_id));

drop policy if exists bill_items_select on public.bill_items;
create policy bill_items_select on public.bill_items
  for select using (public.is_shop_member(shop_id));

drop policy if exists payments_select on public.payments;
create policy payments_select on public.payments
  for select using (public.is_shop_member(shop_id));

drop policy if exists stock_moves_select on public.stock_moves;
create policy stock_moves_select on public.stock_moves
  for select using (public.is_shop_member(shop_id));

drop policy if exists credit_entries_select on public.credit_entries;
create policy credit_entries_select on public.credit_entries
  for select using (public.is_shop_member(shop_id));

-- Extra defense in depth: revoke direct DML privileges from authenticated/anon
revoke insert, update, delete on public.bills from authenticated, anon;
revoke insert, update, delete on public.bill_items from authenticated, anon;
revoke insert, update, delete on public.payments from authenticated, anon;
revoke insert, update, delete on public.stock_moves from authenticated, anon;
revoke insert, update, delete on public.credit_entries from authenticated, anon;

-- ---------------------------------------------------------------------------
-- Security-invoker views for computed stock, customer credit, and public shop
-- ---------------------------------------------------------------------------
create or replace view public.product_stock_summary
with (security_invoker = true)
as
select
  p.id as product_id,
  p.shop_id,
  p.name,
  p.name_ta,
  p.unit,
  p.price_paise,
  p.low_stock,
  coalesce(sum(sm.qty_change), 0)::numeric(12,3) as stock_qty,
  (coalesce(sum(sm.qty_change), 0) < 0) as is_negative_stock,
  (coalesce(sum(sm.qty_change), 0) <= p.low_stock) as is_low_stock
from public.products p
left join public.stock_moves sm on sm.product_id = p.id
group by p.id;

create or replace view public.customer_credit_summary
with (security_invoker = true)
as
select
  c.id as customer_id,
  c.shop_id,
  c.name,
  c.phone,
  c.credit_limit_paise,
  coalesce(sum(ce.amount_paise), 0)::bigint as due_paise
from public.customers c
left join public.credit_entries ce on ce.customer_id = c.id
group by c.id;

-- Public shop page reader: never exposes stock counts, cost, or customer data.
create or replace function public.get_public_shop(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'name', s.name,
    'slug', s.slug,
    'phone', s.phone,
    'address', s.address,
    'hours', s.hours,
    'language', s.language,
    'products', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', p.id,
            'name', p.name,
            'name_ta', p.name_ta,
            'unit', p.unit,
            'price_paise', p.price_paise,
            'image_url', p.image_url
          )
          order by p.name
        )
        from public.products p
        where p.shop_id = s.id
          and p.is_public = true
          and p.is_active = true
      ),
      '[]'::jsonb
    )
  )
  from public.shops s
  where s.slug = p_slug
    and s.public_page_on = true;
$$;

grant execute on function public.get_public_shop(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Onboarding RPC: create shop + owner atomically
-- ---------------------------------------------------------------------------
create or replace function public.create_shop_with_owner(
  p_name text,
  p_slug text,
  p_upi_id text default null,
  p_language text default 'en'
)
returns public.shops
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_shop public.shops;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_language not in ('en', 'ta') then
    raise exception 'Invalid language: %', p_language;
  end if;

  insert into public.shops (name, slug, upi_id, language)
  values (trim(p_name), lower(trim(p_slug)), nullif(trim(coalesce(p_upi_id, '')), ''), p_language)
  returning * into v_shop;

  insert into public.members (shop_id, user_id, role)
  values (v_shop.id, v_user_id, 'owner');

  return v_shop;
end;
$$;

grant execute on function public.create_shop_with_owner(text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Stock adjustment RPC (owner only; append-only)
-- ---------------------------------------------------------------------------
create or replace function public.adjust_stock(
  p_id uuid,
  p_shop_id uuid,
  p_product_id uuid,
  p_qty_change numeric(12,3),
  p_reason public.stock_reason,
  p_note text default null
)
returns public.stock_moves
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.stock_moves;
  v_row public.stock_moves;
begin
  if not public.is_shop_owner(p_shop_id) then
    raise exception 'Owner access required';
  end if;

  select * into v_existing from public.stock_moves where id = p_id;
  if found then
    return v_existing;
  end if;

  if not exists (
    select 1 from public.products p where p.id = p_product_id and p.shop_id = p_shop_id
  ) then
    raise exception 'Product not found in shop';
  end if;

  insert into public.stock_moves (id, shop_id, product_id, qty_change, reason, note, created_by)
  values (p_id, p_shop_id, p_product_id, p_qty_change, p_reason, p_note, auth.uid())
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.adjust_stock(uuid, uuid, uuid, numeric, public.stock_reason, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Atomic idempotent billing RPC: post_bill(payload jsonb)
-- ---------------------------------------------------------------------------
-- Expected payload shape:
-- {
--   "id": "<uuid>",
--   "shop_id": "<uuid>",
--   "number": "A-0042",
--   "device_code": "A",
--   "customer_id": "<uuid|null>",
--   "discount_paise": 0,
--   "billed_at": "<iso8601>",
--   "items": [
--     { "id": "<uuid>", "product_id": "<uuid>", "name_snapshot": "Rice", "unit_snapshot": "kg", "qty": 0.250, "price_paise": 6200, "line_total_paise": 1550 }
--   ],
--   "payments": [
--     { "id": "<uuid>", "mode": "cash" | "upi" | "credit", "amount_paise": 1550 }
--   ]
-- }
create or replace function public.post_bill(payload jsonb)
returns public.bills
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_bill_id uuid := (payload->>'id')::uuid;
  v_shop_id uuid := (payload->>'shop_id')::uuid;
  v_number text := trim(coalesce(payload->>'number', ''));
  v_device_code text := upper(trim(coalesce(payload->>'device_code', 'A')));
  v_customer_id uuid := nullif(payload->>'customer_id', '')::uuid;
  v_discount_paise bigint := coalesce((payload->>'discount_paise')::bigint, 0);
  v_billed_at timestamptz := coalesce((payload->>'billed_at')::timestamptz, now());
  v_existing public.bills;
  v_bill public.bills;
  v_subtotal bigint := 0;
  v_total bigint := 0;
  v_payments_sum bigint := 0;
  v_credit_sum bigint := 0;
  v_item jsonb;
  v_payment jsonb;
  v_qty numeric(12,3);
  v_price bigint;
  v_line_total bigint;
  v_expected_line bigint;
  v_pay_mode public.payment_mode;
  v_pay_amount bigint;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_shop_member(v_shop_id) then
    raise exception 'Not a member of this shop';
  end if;

  -- Idempotency check: if bill.id already exists in this shop, return it cleanly.
  select * into v_existing from public.bills where id = v_bill_id;
  if found then
    if v_existing.shop_id <> v_shop_id then
      raise exception 'Bill ID conflict across shops';
    end if;
    return v_existing;
  end if;

  if v_number = '' then
    raise exception 'Bill number is required';
  end if;

  if v_discount_paise < 0 then
    raise exception 'Discount cannot be negative';
  end if;

  if jsonb_typeof(payload->'items') <> 'array' or jsonb_array_length(payload->'items') = 0 then
    raise exception 'Bill must contain at least one item';
  end if;

  if jsonb_typeof(payload->'payments') <> 'array' or jsonb_array_length(payload->'payments') = 0 then
    raise exception 'Bill must contain at least one payment';
  end if;

  if v_customer_id is not null then
    if not exists (select 1 from public.customers c where c.id = v_customer_id and c.shop_id = v_shop_id) then
      raise exception 'Customer not found in shop';
    end if;
  end if;

  -- Validate items and calculate authoritative subtotal in integer paise.
  for v_item in select * from jsonb_array_elements(payload->'items')
  loop
    v_qty := (v_item->>'qty')::numeric(12,3);
    v_price := (v_item->>'price_paise')::bigint;
    v_line_total := (v_item->>'line_total_paise')::bigint;

    if v_qty <= 0 or v_price < 0 then
      raise exception 'Invalid item qty or price';
    end if;

    v_expected_line := round(v_qty * v_price)::bigint;
    if v_line_total <> v_expected_line then
      raise exception 'Line total mismatch: expected %, got %', v_expected_line, v_line_total;
    end if;

    if not exists (
      select 1 from public.products p
      where p.id = (v_item->>'product_id')::uuid and p.shop_id = v_shop_id
    ) then
      raise exception 'Product not found in shop';
    end if;

    v_subtotal := v_subtotal + v_expected_line;
  end loop;

  if v_discount_paise > v_subtotal then
    raise exception 'Discount cannot exceed subtotal';
  end if;

  v_total := v_subtotal - v_discount_paise;

  -- Validate payments sum equals net total.
  for v_payment in select * from jsonb_array_elements(payload->'payments')
  loop
    v_pay_mode := (v_payment->>'mode')::public.payment_mode;
    v_pay_amount := (v_payment->>'amount_paise')::bigint;
    if v_pay_amount <= 0 then
      raise exception 'Payment amount must be positive';
    end if;
    v_payments_sum := v_payments_sum + v_pay_amount;
    if v_pay_mode = 'credit' then
      v_credit_sum := v_credit_sum + v_pay_amount;
    end if;
  end loop;

  if v_payments_sum <> v_total then
    raise exception 'Payments total (%) does not equal bill total (%)', v_payments_sum, v_total;
  end if;

  if v_credit_sum > 0 and v_customer_id is null then
    raise exception 'Customer is required for credit bills';
  end if;

  -- Insert bill header
  insert into public.bills (
    id, shop_id, number, device_code, customer_id,
    subtotal_paise, discount_paise, total_paise, status,
    created_by, billed_at
  )
  values (
    v_bill_id, v_shop_id, v_number, v_device_code, v_customer_id,
    v_subtotal, v_discount_paise, v_total, 'posted',
    v_user_id, v_billed_at
  )
  returning * into v_bill;

  -- Insert items + negative stock moves (allows stock < 0 per offline rule)
  for v_item in select * from jsonb_array_elements(payload->'items')
  loop
    insert into public.bill_items (
      id, bill_id, shop_id, product_id, name_snapshot, unit_snapshot, qty, price_paise, line_total_paise
    )
    values (
      (v_item->>'id')::uuid,
      v_bill_id,
      v_shop_id,
      (v_item->>'product_id')::uuid,
      coalesce(v_item->>'name_snapshot', ''),
      coalesce(v_item->>'unit_snapshot', 'pc'),
      (v_item->>'qty')::numeric(12,3),
      (v_item->>'price_paise')::bigint,
      (v_item->>'line_total_paise')::bigint
    );

    insert into public.stock_moves (
      id, shop_id, product_id, qty_change, reason, ref_id, note, created_by
    )
    values (
      gen_random_uuid(),
      v_shop_id,
      (v_item->>'product_id')::uuid,
      -((v_item->>'qty')::numeric(12,3)),
      'sale',
      v_bill_id,
      v_number,
      v_user_id
    );
  end loop;

  -- Insert payments + credit entry if credit > 0
  for v_payment in select * from jsonb_array_elements(payload->'payments')
  loop
    v_pay_mode := (v_payment->>'mode')::public.payment_mode;
    v_pay_amount := (v_payment->>'amount_paise')::bigint;

    insert into public.payments (
      id, shop_id, bill_id, customer_id, mode, amount_paise, created_by, paid_at
    )
    values (
      (v_payment->>'id')::uuid,
      v_shop_id,
      v_bill_id,
      v_customer_id,
      v_pay_mode,
      v_pay_amount,
      v_user_id,
      v_billed_at
    );

    if v_pay_mode = 'credit' then
      insert into public.credit_entries (
        id, shop_id, customer_id, amount_paise, ref_id, note, created_by
      )
      values (
        gen_random_uuid(),
        v_shop_id,
        v_customer_id,
        v_pay_amount,
        v_bill_id,
        'Bill ' || v_number,
        v_user_id
      );
    end if;
  end loop;

  return v_bill;
end;
$$;

grant execute on function public.post_bill(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Atomic idempotent void RPC: void_bill(p_bill_id, p_reason)
-- ---------------------------------------------------------------------------
-- Never deletes rows. Appends reversing rows to stock_moves, payments, and credit_entries.
create or replace function public.void_bill(
  p_bill_id uuid,
  p_reason text default 'Voided'
)
returns public.bills
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_bill public.bills;
  v_item record;
  v_pay record;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select * into v_bill from public.bills where id = p_bill_id for update;
  if not found then
    raise exception 'Bill not found';
  end if;

  if not public.is_shop_member(v_bill.shop_id) then
    raise exception 'Not a member of this shop';
  end if;

  -- Idempotent: if already voided, return cleanly.
  if v_bill.status = 'void' then
    return v_bill;
  end if;

  update public.bills
  set status = 'void',
      void_reason = trim(coalesce(p_reason, 'Voided')),
      voided_by = v_user_id,
      voided_at = now()
  where id = p_bill_id
  returning * into v_bill;

  -- Reverse stock moves
  for v_item in select * from public.bill_items where bill_id = p_bill_id
  loop
    insert into public.stock_moves (
      id, shop_id, product_id, qty_change, reason, ref_id, note, created_by
    )
    values (
      gen_random_uuid(),
      v_bill.shop_id,
      v_item.product_id,
      v_item.qty,
      'void',
      p_bill_id,
      'Void ' || v_bill.number,
      v_user_id
    );
  end loop;

  -- Reverse payments + credit entries
  for v_pay in select * from public.payments where bill_id = p_bill_id
  loop
    insert into public.payments (
      id, shop_id, bill_id, customer_id, mode, amount_paise, created_by
    )
    values (
      gen_random_uuid(),
      v_bill.shop_id,
      p_bill_id,
      v_pay.customer_id,
      v_pay.mode,
      -v_pay.amount_paise,
      v_user_id
    );

    if v_pay.mode = 'credit' and v_pay.customer_id is not null then
      insert into public.credit_entries (
        id, shop_id, customer_id, amount_paise, ref_id, note, created_by
      )
      values (
        gen_random_uuid(),
        v_bill.shop_id,
        v_pay.customer_id,
        -v_pay.amount_paise,
        p_bill_id,
        'Void ' || v_bill.number,
        v_user_id
      );
    end if;
  end loop;

  return v_bill;
end;
$$;

grant execute on function public.void_bill(uuid, text) to authenticated;
