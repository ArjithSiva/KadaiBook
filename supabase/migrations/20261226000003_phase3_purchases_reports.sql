-- KadaiBook Phase 3: Purchases, Supplier Dues, and Owner-Only Reports
-- Do NOT edit previously pushed migrations.
-- Guardrails:
--   1. Money is stored as integer/bigint paise. Quantities are numeric(12,3).
--   2. Purchases & supplier_payments are append-only ledgers (writes strictly via RPCs).
--   3. Suppliers, purchases, purchase_items, and supplier_payments are OWNER-ONLY
--      because purchase unit costs reveal cost prices.
--   4. get_shop_report checks is_shop_owner and computes totals from POSTED bills only.
--   5. Explicit GRANTs included for authenticated and service_role to avoid 42501 errors.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  phone text,
  note text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists suppliers_shop_idx on public.suppliers (shop_id);

create table if not exists public.purchases (
  id uuid primary key,
  shop_id uuid not null references public.shops(id) on delete restrict,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  invoice_no text,
  total_paise bigint not null check (total_paise >= 0),
  paid_paise bigint not null default 0 check (paid_paise >= 0 and paid_paise <= total_paise),
  status text not null default 'posted' check (status in ('posted', 'void')),
  purchased_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists purchases_shop_date_idx on public.purchases (shop_id, purchased_at desc);
create index if not exists purchases_supplier_idx on public.purchases (supplier_id);

create table if not exists public.purchase_items (
  id uuid primary key,
  purchase_id uuid not null references public.purchases(id) on delete restrict,
  shop_id uuid not null references public.shops(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  name_snapshot text not null,
  qty numeric(12,3) not null check (qty > 0),
  unit_cost_paise bigint not null check (unit_cost_paise >= 0)
);

create index if not exists purchase_items_purchase_idx on public.purchase_items (purchase_id);
create index if not exists purchase_items_shop_idx on public.purchase_items (shop_id);

create table if not exists public.supplier_payments (
  id uuid primary key,
  shop_id uuid not null references public.shops(id) on delete restrict,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  purchase_id uuid references public.purchases(id) on delete restrict,
  mode text not null check (mode in ('cash', 'upi', 'bank')),
  amount_paise bigint not null check (amount_paise > 0),
  note text,
  paid_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists supplier_payments_shop_idx on public.supplier_payments (shop_id, paid_at desc);
create index if not exists supplier_payments_supplier_idx on public.supplier_payments (supplier_id);

-- ---------------------------------------------------------------------------
-- Row Level Security (strictly OWNER ONLY)
-- ---------------------------------------------------------------------------
alter table public.suppliers enable row level security;
alter table public.purchases enable row level security;
alter table public.purchase_items enable row level security;
alter table public.supplier_payments enable row level security;

-- suppliers: owner full CRUD
drop policy if exists suppliers_owner_all on public.suppliers;
create policy suppliers_owner_all on public.suppliers
  for all using (public.is_shop_owner(shop_id))
  with check (public.is_shop_owner(shop_id));

-- Append-only purchase & payment tables: owner SELECT only; writes via RPCs only
drop policy if exists purchases_select_owner on public.purchases;
create policy purchases_select_owner on public.purchases
  for select using (public.is_shop_owner(shop_id));

drop policy if exists purchase_items_select_owner on public.purchase_items;
create policy purchase_items_select_owner on public.purchase_items
  for select using (public.is_shop_owner(shop_id));

drop policy if exists supplier_payments_select_owner on public.supplier_payments;
create policy supplier_payments_select_owner on public.supplier_payments
  for select using (public.is_shop_owner(shop_id));

revoke insert, update, delete on table
  public.purchases,
  public.purchase_items,
  public.supplier_payments
from authenticated, anon;

-- ---------------------------------------------------------------------------
-- Security-invoker view: supplier_due_summary
-- Separate aggregates avoid Cartesian multiplication between purchases & payments.
-- ---------------------------------------------------------------------------
create or replace view public.supplier_due_summary
with (security_invoker = true)
as
with purchase_totals as (
  select
    supplier_id,
    coalesce(sum(total_paise) filter (where status = 'posted'), 0)::bigint as total_purchased_paise
  from public.purchases
  group by supplier_id
),
payment_totals as (
  select
    supplier_id,
    coalesce(sum(amount_paise), 0)::bigint as total_paid_paise
  from public.supplier_payments
  group by supplier_id
)
select
  s.id as supplier_id,
  s.shop_id,
  s.name,
  s.phone,
  s.note,
  s.is_active,
  coalesce(pu.total_purchased_paise, 0)::bigint as total_purchased_paise,
  coalesce(pa.total_paid_paise, 0)::bigint as total_paid_paise,
  (coalesce(pu.total_purchased_paise, 0) - coalesce(pa.total_paid_paise, 0))::bigint as due_paise
from public.suppliers s
left join purchase_totals pu on pu.supplier_id = s.id
left join payment_totals pa on pa.supplier_id = s.id;

-- ---------------------------------------------------------------------------
-- Atomic idempotent RPC: post_purchase(payload jsonb)
-- Expected payload shape:
-- {
--   "id": "<uuid>",
--   "shop_id": "<uuid>",
--   "supplier_id": "<uuid>",
--   "invoice_no": "INV-101",
--   "purchased_at": "<iso8601>",
--   "paid_paise": 0,
--   "payment_mode": "cash" | "upi" | "bank",
--   "payment_note": "<optional>",
--   "payment_id": "<optional uuid>",
--   "items": [
--     { "id": "<uuid>", "product_id": "<uuid>", "name_snapshot": "Rice", "qty": 25, "unit_cost_paise": 5200 }
--   ]
-- }
-- ---------------------------------------------------------------------------
create or replace function public.post_purchase(payload jsonb)
returns public.purchases
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_purchase_id uuid := (payload->>'id')::uuid;
  v_shop_id uuid := (payload->>'shop_id')::uuid;
  v_supplier_id uuid := (payload->>'supplier_id')::uuid;
  v_invoice_no text := nullif(trim(coalesce(payload->>'invoice_no', '')), '');
  v_purchased_at timestamptz := coalesce((payload->>'purchased_at')::timestamptz, now());
  v_paid_paise bigint := coalesce((payload->>'paid_paise')::bigint, 0);
  v_pay_mode text := coalesce(nullif(trim(coalesce(payload->>'payment_mode', '')), ''), 'cash');
  v_pay_note text := nullif(trim(coalesce(payload->>'payment_note', '')), '');
  v_pay_id uuid := coalesce(nullif(payload->>'payment_id', '')::uuid, gen_random_uuid());
  v_existing public.purchases;
  v_purchase public.purchases;
  v_item jsonb;
  v_qty numeric(12,3);
  v_unit_cost bigint;
  v_line_total bigint;
  v_total_paise bigint := 0;
  v_product_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_shop_owner(v_shop_id) then
    raise exception 'Owner access required';
  end if;

  -- Idempotency check
  select * into v_existing from public.purchases where id = v_purchase_id;
  if found then
    if v_existing.shop_id <> v_shop_id then
      raise exception 'Purchase ID conflict across shops';
    end if;
    return v_existing;
  end if;

  if not exists (
    select 1 from public.suppliers s where s.id = v_supplier_id and s.shop_id = v_shop_id
  ) then
    raise exception 'Supplier not found in shop';
  end if;

  if jsonb_typeof(payload->'items') <> 'array' or jsonb_array_length(payload->'items') = 0 then
    raise exception 'Purchase must contain at least one item';
  end if;

  if v_paid_paise < 0 then
    raise exception 'Paid amount cannot be negative';
  end if;

  if v_paid_paise > 0 and v_pay_mode not in ('cash', 'upi', 'bank') then
    raise exception 'Invalid payment mode: %', v_pay_mode;
  end if;

  -- Validate items and calculate exact integer-paise total
  for v_item in select * from jsonb_array_elements(payload->'items')
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'qty')::numeric(12,3);
    v_unit_cost := (v_item->>'unit_cost_paise')::bigint;

    if v_qty <= 0 or v_unit_cost < 0 then
      raise exception 'Invalid purchase item qty or unit cost';
    end if;

    if not exists (
      select 1 from public.products p where p.id = v_product_id and p.shop_id = v_shop_id
    ) then
      raise exception 'Product not found in shop';
    end if;

    v_line_total := round(v_qty * v_unit_cost)::bigint;
    v_total_paise := v_total_paise + v_line_total;
  end loop;

  if v_paid_paise > v_total_paise then
    raise exception 'Paid amount (%) cannot exceed purchase total (%)', v_paid_paise, v_total_paise;
  end if;

  -- Insert purchase header
  insert into public.purchases (
    id, shop_id, supplier_id, invoice_no, total_paise, paid_paise, status, purchased_at, created_by
  )
  values (
    v_purchase_id, v_shop_id, v_supplier_id, v_invoice_no, v_total_paise, v_paid_paise, 'posted', v_purchased_at, v_user_id
  )
  returning * into v_purchase;

  -- Insert items, positive stock_moves, and update product_costs
  for v_item in select * from jsonb_array_elements(payload->'items')
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'qty')::numeric(12,3);
    v_unit_cost := (v_item->>'unit_cost_paise')::bigint;

    insert into public.purchase_items (
      id, purchase_id, shop_id, product_id, name_snapshot, qty, unit_cost_paise
    )
    values (
      coalesce(nullif(v_item->>'id', '')::uuid, gen_random_uuid()),
      v_purchase_id,
      v_shop_id,
      v_product_id,
      coalesce(v_item->>'name_snapshot', ''),
      v_qty,
      v_unit_cost
    );

    insert into public.stock_moves (
      id, shop_id, product_id, qty_change, reason, ref_id, note, created_by
    )
    values (
      gen_random_uuid(),
      v_shop_id,
      v_product_id,
      v_qty,
      'purchase',
      v_purchase_id,
      coalesce(v_invoice_no, 'Purchase'),
      v_user_id
    );

    -- Update owner-only product cost when unit_cost_paise is provided (> 0 or explicit)
    if v_unit_cost >= 0 and coalesce((v_item->>'update_cost')::boolean, true) then
      insert into public.product_costs (product_id, shop_id, cost_paise, updated_at)
      values (v_product_id, v_shop_id, v_unit_cost, now())
      on conflict (product_id) do update
      set cost_paise = excluded.cost_paise,
          updated_at = now();
    end if;
  end loop;

  -- Optional initial supplier payment
  if v_paid_paise > 0 then
    insert into public.supplier_payments (
      id, shop_id, supplier_id, purchase_id, mode, amount_paise, note, paid_at, created_by
    )
    values (
      v_pay_id,
      v_shop_id,
      v_supplier_id,
      v_purchase_id,
      v_pay_mode,
      v_paid_paise,
      coalesce(v_pay_note, 'Initial payment' || case when v_invoice_no is not null then ' (' || v_invoice_no || ')' else '' end),
      v_purchased_at,
      v_user_id
    );
  end if;

  return v_purchase;
end;
$$;

-- ---------------------------------------------------------------------------
-- Atomic idempotent RPC: record_supplier_payment(...)
-- ---------------------------------------------------------------------------
create or replace function public.record_supplier_payment(
  p_id uuid,
  p_shop_id uuid,
  p_supplier_id uuid,
  p_amount_paise bigint,
  p_mode text,
  p_purchase_id uuid default null,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_existing public.supplier_payments;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_shop_owner(p_shop_id) then
    raise exception 'Owner access required';
  end if;

  if p_amount_paise is null or p_amount_paise <= 0 then
    raise exception 'Payment amount must be greater than zero';
  end if;

  if p_mode not in ('cash', 'upi', 'bank') then
    raise exception 'Payment mode must be cash, upi, or bank';
  end if;

  if not exists (
    select 1 from public.suppliers s where s.id = p_supplier_id and s.shop_id = p_shop_id
  ) then
    raise exception 'Supplier not found in shop';
  end if;

  if p_purchase_id is not null and not exists (
    select 1 from public.purchases pu
    where pu.id = p_purchase_id and pu.shop_id = p_shop_id and pu.supplier_id = p_supplier_id
  ) then
    raise exception 'Purchase not found for supplier';
  end if;

  select * into v_existing from public.supplier_payments where id = p_id;
  if found then
    if v_existing.shop_id <> p_shop_id then
      raise exception 'Payment ID conflict across shops';
    end if;
    return jsonb_build_object(
      'id', v_existing.id,
      'supplier_id', v_existing.supplier_id,
      'purchase_id', v_existing.purchase_id,
      'mode', v_existing.mode,
      'amount_paise', v_existing.amount_paise,
      'idempotent_replay', true
    );
  end if;

  insert into public.supplier_payments (
    id, shop_id, supplier_id, purchase_id, mode, amount_paise, note, created_by
  )
  values (
    p_id,
    p_shop_id,
    p_supplier_id,
    p_purchase_id,
    p_mode,
    p_amount_paise,
    coalesce(nullif(trim(coalesce(p_note, '')), ''), 'Supplier payment (' || upper(p_mode) || ')'),
    v_user_id
  );

  return jsonb_build_object(
    'id', p_id,
    'supplier_id', p_supplier_id,
    'purchase_id', p_purchase_id,
    'mode', p_mode,
    'amount_paise', p_amount_paise,
    'idempotent_replay', false
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Owner-only report RPC: get_shop_report(p_shop_id, p_from, p_to)
-- Computes exact integer-paise totals from POSTED (non-void) bills only.
-- ---------------------------------------------------------------------------
create or replace function public.get_shop_report(
  p_shop_id uuid,
  p_from date,
  p_to date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_start timestamptz;
  v_end timestamptz;
  v_gross_sales bigint := 0;
  v_discounts bigint := 0;
  v_net_sales bigint := 0;
  v_bill_count integer := 0;
  v_void_bill_count integer := 0;
  v_cash_paise bigint := 0;
  v_upi_paise bigint := 0;
  v_credit_paise bigint := 0;
  v_top_items jsonb := '[]'::jsonb;
  v_slow_items jsonb := '[]'::jsonb;
  v_costed_revenue bigint := 0;
  v_total_cost bigint := 0;
  v_missing_cost_count integer := 0;
  v_missing_cost_items jsonb := '[]'::jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_shop_owner(p_shop_id) then
    raise exception 'Owner access required';
  end if;

  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Invalid date range';
  end if;

  v_start := (p_from::timestamp at time zone 'Asia/Kolkata');
  v_end := ((p_to + 1)::timestamp at time zone 'Asia/Kolkata');

  -- Posted bill totals & counts
  select
    coalesce(sum(subtotal_paise) filter (where status = 'posted'), 0)::bigint,
    coalesce(sum(discount_paise) filter (where status = 'posted'), 0)::bigint,
    coalesce(sum(total_paise) filter (where status = 'posted'), 0)::bigint,
    count(*) filter (where status = 'posted'),
    count(*) filter (where status = 'void')
  into
    v_gross_sales,
    v_discounts,
    v_net_sales,
    v_bill_count,
    v_void_bill_count
  from public.bills
  where shop_id = p_shop_id
    and billed_at >= v_start
    and billed_at < v_end;

  -- Payment mode breakdown from POSTED bills only
  select
    coalesce(sum(pay.amount_paise) filter (where pay.mode = 'cash'), 0)::bigint,
    coalesce(sum(pay.amount_paise) filter (where pay.mode = 'upi'), 0)::bigint,
    coalesce(sum(pay.amount_paise) filter (where pay.mode = 'credit'), 0)::bigint
  into
    v_cash_paise,
    v_upi_paise,
    v_credit_paise
  from public.payments pay
  join public.bills b on b.id = pay.bill_id
  where b.shop_id = p_shop_id
    and b.status = 'posted'
    and b.billed_at >= v_start
    and b.billed_at < v_end;

  -- Top items (by revenue & qty from posted bills)
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  into v_top_items
  from (
    select
      bi.product_id,
      coalesce(p.name, bi.name_snapshot) as name,
      coalesce(p.name_ta, '') as name_ta,
      coalesce(p.unit, bi.unit_snapshot) as unit,
      sum(bi.qty)::numeric(12,3) as qty_sold,
      sum(bi.line_total_paise)::bigint as revenue_paise,
      pc.cost_paise,
      case
        when pc.cost_paise is not null
        then (sum(bi.line_total_paise) - sum(round(bi.qty * pc.cost_paise)))::bigint
        else null
      end as profit_paise
    from public.bill_items bi
    join public.bills b on b.id = bi.bill_id
    left join public.products p on p.id = bi.product_id
    left join public.product_costs pc on pc.product_id = bi.product_id
    where b.shop_id = p_shop_id
      and b.status = 'posted'
      and b.billed_at >= v_start
      and b.billed_at < v_end
    group by bi.product_id, p.name, p.name_ta, p.unit, bi.name_snapshot, bi.unit_snapshot, pc.cost_paise
    order by sum(bi.line_total_paise) desc, sum(bi.qty) desc
    limit 20
  ) t;

  -- Slow items (active products with lowest/zero sales in range)
  select coalesce(jsonb_agg(row_to_json(s)), '[]'::jsonb)
  into v_slow_items
  from (
    select
      p.id as product_id,
      p.name,
      p.name_ta,
      p.unit,
      coalesce(sold.qty_sold, 0)::numeric(12,3) as qty_sold,
      coalesce(sold.revenue_paise, 0)::bigint as revenue_paise
    from public.products p
    left join (
      select
        bi.product_id,
        sum(bi.qty)::numeric(12,3) as qty_sold,
        sum(bi.line_total_paise)::bigint as revenue_paise
      from public.bill_items bi
      join public.bills b on b.id = bi.bill_id
      where b.shop_id = p_shop_id
        and b.status = 'posted'
        and b.billed_at >= v_start
        and b.billed_at < v_end
      group by bi.product_id
    ) sold on sold.product_id = p.id
    where p.shop_id = p_shop_id
      and p.is_active = true
    order by coalesce(sold.qty_sold, 0) asc, coalesce(sold.revenue_paise, 0) asc, p.name asc
    limit 20
  ) s;

  -- Estimated profit across posted bill items where product_costs exists
  select
    coalesce(sum(bi.line_total_paise) filter (where pc.cost_paise is not null), 0)::bigint,
    coalesce(sum(round(bi.qty * pc.cost_paise)) filter (where pc.cost_paise is not null), 0)::bigint,
    count(distinct bi.product_id) filter (where pc.cost_paise is null)
  into
    v_costed_revenue,
    v_total_cost,
    v_missing_cost_count
  from public.bill_items bi
  join public.bills b on b.id = bi.bill_id
  left join public.product_costs pc on pc.product_id = bi.product_id
  where b.shop_id = p_shop_id
    and b.status = 'posted'
    and b.billed_at >= v_start
    and b.billed_at < v_end;

  select coalesce(jsonb_agg(m.name order by m.name), '[]'::jsonb)
  into v_missing_cost_items
  from (
    select distinct coalesce(p.name, bi.name_snapshot) as name
    from public.bill_items bi
    join public.bills b on b.id = bi.bill_id
    left join public.products p on p.id = bi.product_id
    left join public.product_costs pc on pc.product_id = bi.product_id
    where b.shop_id = p_shop_id
      and b.status = 'posted'
      and b.billed_at >= v_start
      and b.billed_at < v_end
      and pc.cost_paise is null
    limit 20
  ) m;

  return jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'gross_sales_paise', v_gross_sales,
    'discounts_paise', v_discounts,
    'net_sales_paise', v_net_sales,
    'bill_count', v_bill_count,
    'void_bill_count', v_void_bill_count,
    'payment_breakdown', jsonb_build_object(
      'cash_paise', v_cash_paise,
      'upi_paise', v_upi_paise,
      'credit_paise', v_credit_paise
    ),
    'estimated_profit', jsonb_build_object(
      'profit_paise', v_costed_revenue - v_total_cost,
      'costed_revenue_paise', v_costed_revenue,
      'total_cost_paise', v_total_cost,
      'missing_cost_count', v_missing_cost_count,
      'missing_cost_items', v_missing_cost_items
    ),
    'top_items', v_top_items,
    'slow_items', v_slow_items
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Mandatory explicit GRANTs (authenticated + service_role)
-- ---------------------------------------------------------------------------
grant all on table
  public.suppliers,
  public.purchases,
  public.purchase_items,
  public.supplier_payments
to service_role;

grant select, insert, update, delete on table public.suppliers to authenticated;

grant select on table
  public.purchases,
  public.purchase_items,
  public.supplier_payments,
  public.supplier_due_summary
to authenticated;

grant select on table public.supplier_due_summary to service_role;

grant execute on function public.post_purchase(jsonb) to authenticated, service_role;
grant execute on function public.record_supplier_payment(uuid, uuid, uuid, bigint, text, uuid, text) to authenticated, service_role;
grant execute on function public.get_shop_report(uuid, date, date) to authenticated, service_role;
