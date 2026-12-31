-- KadaiBook Phase 1 (Insights): Owner-only sales change breakdown RPC
-- Do NOT edit previously pushed migrations.
-- Do NOT run db push until approved.
--
-- Reconciles exactly with public.get_shop_report:
--   gross_paise (subtotal_paise) - discounts_paise = net_paise (total_paise)
--   items_sum_paise (sum of bill_items.line_total_paise) = gross_paise
--
-- Decomposes each item's revenue delta into exact integer paise:
--   - qty_a = 0 or qty_b = 0  => 100% qty_effect_paise, 0 price_effect_paise
--   - qty_a > 0 and qty_b > 0 => qty_effect_paise = round((qty_b - qty_a) * (rev_a / qty_a))
--                                price_effect_paise = delta_paise - qty_effect_paise
--   Invariant: qty_effect_paise + price_effect_paise = delta_paise for every item.
--
-- Flags stock-out drivers conservatively (avoids false positives when restocks
-- aren't logged): only flags stockout_driver = true when qty_b < qty_a AND the
-- product has tracked stock moves (opening/purchase/adjust) AND either hit <= 0
-- during Period B or currently has stock <= 0.

create or replace function public.get_sales_insights_comparison(
  p_shop_id uuid,
  p_period_a_from date,
  p_period_a_to date,
  p_period_b_from date,
  p_period_b_to date,
  p_mode text default 'week'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_a_start timestamptz;
  v_a_end timestamptz;
  v_b_start timestamptz;
  v_b_end timestamptz;

  v_a_gross bigint := 0;
  v_a_discounts bigint := 0;
  v_a_net bigint := 0;
  v_a_bills integer := 0;
  v_a_voids integer := 0;
  v_a_selling_days integer := 0;

  v_b_gross bigint := 0;
  v_b_discounts bigint := 0;
  v_b_net bigint := 0;
  v_b_bills integer := 0;
  v_b_voids integer := 0;
  v_b_selling_days integer := 0;

  v_is_multi_day boolean := false;
  v_low_data boolean := false;
  v_low_data_reason text := null;

  v_items jsonb := '[]'::jsonb;
  v_stockout_items jsonb := '[]'::jsonb;
  v_items_sum_a bigint := 0;
  v_items_sum_b bigint := 0;
  v_total_qty_effect bigint := 0;
  v_total_price_effect bigint := 0;
  v_total_item_count integer := 0;
  v_stockout_driver_count integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_shop_owner(p_shop_id) then
    raise exception 'Owner access required';
  end if;

  if p_period_a_from is null or p_period_a_to is null or p_period_a_to < p_period_a_from then
    raise exception 'Invalid Period A date range';
  end if;

  if p_period_b_from is null or p_period_b_to is null or p_period_b_to < p_period_b_from then
    raise exception 'Invalid Period B date range';
  end if;

  v_a_start := (p_period_a_from::timestamp at time zone 'Asia/Kolkata');
  v_a_end := ((p_period_a_to + 1)::timestamp at time zone 'Asia/Kolkata');
  v_b_start := (p_period_b_from::timestamp at time zone 'Asia/Kolkata');
  v_b_end := ((p_period_b_to + 1)::timestamp at time zone 'Asia/Kolkata');

  -- Period A header totals (reconciles exactly with get_shop_report)
  select
    coalesce(sum(subtotal_paise) filter (where status = 'posted'), 0)::bigint,
    coalesce(sum(discount_paise) filter (where status = 'posted'), 0)::bigint,
    coalesce(sum(total_paise) filter (where status = 'posted'), 0)::bigint,
    count(*) filter (where status = 'posted')::integer,
    count(*) filter (where status = 'void')::integer,
    count(distinct (billed_at at time zone 'Asia/Kolkata')::date) filter (where status = 'posted')::integer
  into
    v_a_gross,
    v_a_discounts,
    v_a_net,
    v_a_bills,
    v_a_voids,
    v_a_selling_days
  from public.bills
  where shop_id = p_shop_id
    and billed_at >= v_a_start
    and billed_at < v_a_end;

  -- Period B header totals (reconciles exactly with get_shop_report)
  select
    coalesce(sum(subtotal_paise) filter (where status = 'posted'), 0)::bigint,
    coalesce(sum(discount_paise) filter (where status = 'posted'), 0)::bigint,
    coalesce(sum(total_paise) filter (where status = 'posted'), 0)::bigint,
    count(*) filter (where status = 'posted')::integer,
    count(*) filter (where status = 'void')::integer,
    count(distinct (billed_at at time zone 'Asia/Kolkata')::date) filter (where status = 'posted')::integer
  into
    v_b_gross,
    v_b_discounts,
    v_b_net,
    v_b_bills,
    v_b_voids,
    v_b_selling_days
  from public.bills
  where shop_id = p_shop_id
    and billed_at >= v_b_start
    and billed_at < v_b_end;

  -- Low-data guard (>= 3 posted bills each period; >= 2 selling days for week/month)
  v_is_multi_day := (
    p_mode in ('week', 'month')
    or (p_period_a_to - p_period_a_from) > 0
    or (p_period_b_to - p_period_b_from) > 0
  );

  if v_a_bills = 0 and v_b_bills = 0 then
    v_low_data := true;
    v_low_data_reason := 'no_sales';
  elsif v_a_bills < 3 or v_b_bills < 3 then
    v_low_data := true;
    v_low_data_reason := 'few_bills';
  elsif v_is_multi_day and (v_a_selling_days < 2 or v_b_selling_days < 2) then
    v_low_data := true;
    v_low_data_reason := 'few_selling_days';
  end if;

  -- Item-level breakdown, exact qty/price decomposition, and conservative stock-out flags
  with period_a as (
    select
      bi.product_id,
      max(bi.name_snapshot) as name_snapshot,
      max(bi.unit_snapshot) as unit_snapshot,
      sum(bi.qty)::numeric(12,3) as qty_a,
      sum(bi.line_total_paise)::bigint as rev_a_paise
    from public.bill_items bi
    join public.bills b on b.id = bi.bill_id
    where b.shop_id = p_shop_id
      and b.status = 'posted'
      and b.billed_at >= v_a_start
      and b.billed_at < v_a_end
    group by bi.product_id
  ),
  period_b as (
    select
      bi.product_id,
      max(bi.name_snapshot) as name_snapshot,
      max(bi.unit_snapshot) as unit_snapshot,
      sum(bi.qty)::numeric(12,3) as qty_b,
      sum(bi.line_total_paise)::bigint as rev_b_paise
    from public.bill_items bi
    join public.bills b on b.id = bi.bill_id
    where b.shop_id = p_shop_id
      and b.status = 'posted'
      and b.billed_at >= v_b_start
      and b.billed_at < v_b_end
    group by bi.product_id
  ),
  stock_ledger as (
    select
      sm.product_id,
      sm.created_at,
      sm.reason,
      sum(sm.qty_change) over (
        partition by sm.product_id
        order by sm.created_at asc, sm.id asc
        rows between unbounded preceding and current row
      ) as running_balance
    from public.stock_moves sm
    where sm.shop_id = p_shop_id
  ),
  stock_flags as (
    select
      sl.product_id,
      bool_or(sl.reason in ('opening', 'purchase', 'adjust')) as has_tracked_stock,
      bool_or(
        sl.created_at >= v_b_start
        and sl.created_at < v_b_end
        and sl.running_balance <= 0
      ) as hit_zero_in_b
    from stock_ledger sl
    group by sl.product_id
  ),
  stock_current as (
    select
      pss.product_id,
      coalesce(pss.stock_qty, 0)::numeric(12,3) as current_stock_qty
    from public.product_stock_summary pss
    where pss.shop_id = p_shop_id
  ),
  combined_raw as (
    select
      coalesce(a.product_id, b.product_id) as product_id,
      coalesce(p.name, b.name_snapshot, a.name_snapshot) as name,
      coalesce(p.name_ta, '') as name_ta,
      coalesce(p.unit, b.unit_snapshot, a.unit_snapshot) as unit,
      coalesce(a.qty_a, 0)::numeric(12,3) as qty_a,
      coalesce(a.rev_a_paise, 0)::bigint as rev_a_paise,
      coalesce(b.qty_b, 0)::numeric(12,3) as qty_b,
      coalesce(b.rev_b_paise, 0)::bigint as rev_b_paise,
      (coalesce(b.rev_b_paise, 0) - coalesce(a.rev_a_paise, 0))::bigint as delta_paise,
      coalesce(sf.has_tracked_stock, false) as has_tracked_stock,
      coalesce(sf.hit_zero_in_b, false) as hit_zero_in_b,
      coalesce(sc.current_stock_qty, 0)::numeric(12,3) as current_stock_qty
    from period_a a
    full outer join period_b b on b.product_id = a.product_id
    left join public.products p on p.id = coalesce(a.product_id, b.product_id)
    left join stock_flags sf on sf.product_id = coalesce(a.product_id, b.product_id)
    left join stock_current sc on sc.product_id = coalesce(a.product_id, b.product_id)
    where coalesce(a.rev_a_paise, 0) > 0
       or coalesce(b.rev_b_paise, 0) > 0
       or coalesce(a.qty_a, 0) > 0
       or coalesce(b.qty_b, 0) > 0
  ),
  decomposed as (
    select
      r.product_id,
      r.name,
      r.name_ta,
      r.unit,
      r.qty_a,
      r.rev_a_paise,
      r.qty_b,
      r.rev_b_paise,
      r.delta_paise,
      case
        when r.rev_a_paise = 0 then null
        else round(((r.rev_b_paise - r.rev_a_paise)::numeric / r.rev_a_paise::numeric) * 100, 1)
      end as delta_pct,
      case when r.qty_a > 0 then round(r.rev_a_paise::numeric / r.qty_a)::bigint else null end as avg_price_a_paise,
      case when r.qty_b > 0 then round(r.rev_b_paise::numeric / r.qty_b)::bigint else null end as avg_price_b_paise,
      -- Explicit edge cases: qty_a = 0 or qty_b = 0 => 100% qty effect, 0 price effect
      case
        when r.qty_a = 0 or r.qty_b = 0 then r.delta_paise
        else round((r.qty_b - r.qty_a) * (r.rev_a_paise::numeric / r.qty_a))::bigint
      end as qty_effect_paise,
      case
        when r.qty_a = 0 or r.qty_b = 0 then 0::bigint
        else (
          r.delta_paise - round((r.qty_b - r.qty_a) * (r.rev_a_paise::numeric / r.qty_a))::bigint
        )::bigint
      end as price_effect_paise,
      r.has_tracked_stock,
      r.hit_zero_in_b,
      r.current_stock_qty,
      (r.has_tracked_stock and (r.hit_zero_in_b or r.current_stock_qty <= 0)) as stockout_flagged,
      (r.qty_b < r.qty_a and r.has_tracked_stock and (r.hit_zero_in_b or r.current_stock_qty <= 0)) as stockout_driver
    from combined_raw r
  )
  select
    coalesce(sum(d.rev_a_paise), 0)::bigint,
    coalesce(sum(d.rev_b_paise), 0)::bigint,
    coalesce(sum(d.qty_effect_paise), 0)::bigint,
    coalesce(sum(d.price_effect_paise), 0)::bigint,
    count(*)::integer,
    count(*) filter (where d.stockout_driver)::integer,
    coalesce(
      (select jsonb_agg(row_to_json(top_rows))
       from (
         select * from decomposed
         order by abs(delta_paise) desc, greatest(rev_a_paise, rev_b_paise) desc, name asc
         limit 25
       ) top_rows),
      '[]'::jsonb
    ),
    coalesce(
      (select jsonb_agg(row_to_json(so_rows))
       from (
         select * from decomposed
         where stockout_driver = true
         order by delta_paise asc, name asc
         limit 15
       ) so_rows),
      '[]'::jsonb
    )
  into
    v_items_sum_a,
    v_items_sum_b,
    v_total_qty_effect,
    v_total_price_effect,
    v_total_item_count,
    v_stockout_driver_count,
    v_items,
    v_stockout_items
  from decomposed d;

  return jsonb_build_object(
    'mode', case when p_mode in ('day', 'week', 'month', 'custom') then p_mode else 'custom' end,
    'period_a', jsonb_build_object(
      'from', p_period_a_from,
      'to', p_period_a_to,
      'gross_paise', v_a_gross,
      'discounts_paise', v_a_discounts,
      'net_paise', v_a_net,
      'bill_count', v_a_bills,
      'void_bill_count', v_a_voids,
      'selling_days', v_a_selling_days
    ),
    'period_b', jsonb_build_object(
      'from', p_period_b_from,
      'to', p_period_b_to,
      'gross_paise', v_b_gross,
      'discounts_paise', v_b_discounts,
      'net_paise', v_b_net,
      'bill_count', v_b_bills,
      'void_bill_count', v_b_voids,
      'selling_days', v_b_selling_days
    ),
    'delta_gross_paise', v_b_gross - v_a_gross,
    'delta_discounts_paise', v_b_discounts - v_a_discounts,
    'delta_net_paise', v_b_net - v_a_net,
    'delta_net_pct', case
      when v_a_net = 0 then null
      else round(((v_b_net - v_a_net)::numeric / v_a_net::numeric) * 100, 1)
    end,
    'delta_bill_count', v_b_bills - v_a_bills,
    'reconciliation', jsonb_build_object(
      'items_sum_a_paise', v_items_sum_a,
      'items_sum_b_paise', v_items_sum_b,
      'total_qty_effect_paise', v_total_qty_effect,
      'total_price_effect_paise', v_total_price_effect,
      'total_item_count', v_total_item_count
    ),
    'low_data', jsonb_build_object(
      'is_low_data', v_low_data,
      'reason', v_low_data_reason,
      'min_bills_per_period', 3,
      'min_selling_days_multi_day', 2
    ),
    'stockout_driver_count', v_stockout_driver_count,
    'stockout_items', v_stockout_items,
    'items', v_items
  );
end;
$$;

grant execute on function public.get_sales_insights_comparison(uuid, date, date, date, date, text)
  to authenticated, service_role;
