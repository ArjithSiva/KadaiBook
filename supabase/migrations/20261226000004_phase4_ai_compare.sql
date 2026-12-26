-- KadaiBook Phase 4: Owner-only item sales comparison RPC for AI insights & chart
-- Do NOT edit previously pushed migrations.
-- Single source of truth for both the Groq "Why did sales drop?" explanation
-- and the lightweight horizontal grouped bar chart on /reports.

create or replace function public.compare_item_sales(
  p_shop_id uuid,
  p_period_a_from date,
  p_period_a_to date,
  p_period_b_from date,
  p_period_b_to date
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
  v_a_total bigint := 0;
  v_b_total bigint := 0;
  v_a_bills integer := 0;
  v_b_bills integer := 0;
  v_items jsonb := '[]'::jsonb;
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

  -- Period A totals (posted bills only)
  select
    coalesce(sum(total_paise), 0)::bigint,
    count(*)::integer
  into v_a_total, v_a_bills
  from public.bills
  where shop_id = p_shop_id
    and status = 'posted'
    and billed_at >= v_a_start
    and billed_at < v_a_end;

  -- Period B totals (posted bills only)
  select
    coalesce(sum(total_paise), 0)::bigint,
    count(*)::integer
  into v_b_total, v_b_bills
  from public.bills
  where shop_id = p_shop_id
    and status = 'posted'
    and billed_at >= v_b_start
    and billed_at < v_b_end;

  -- Top movers across Period A vs Period B (ordered by absolute revenue delta)
  with period_a as (
    select
      bi.product_id,
      max(bi.name_snapshot) as name_snapshot,
      max(bi.unit_snapshot) as unit_snapshot,
      sum(bi.qty)::numeric(12,3) as qty_a,
      sum(bi.line_total_paise)::bigint as rev_a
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
      sum(bi.line_total_paise)::bigint as rev_b
    from public.bill_items bi
    join public.bills b on b.id = bi.bill_id
    where b.shop_id = p_shop_id
      and b.status = 'posted'
      and b.billed_at >= v_b_start
      and b.billed_at < v_b_end
    group by bi.product_id
  ),
  combined as (
    select
      coalesce(a.product_id, b.product_id) as product_id,
      coalesce(p.name, b.name_snapshot, a.name_snapshot) as name,
      coalesce(p.name_ta, '') as name_ta,
      coalesce(p.unit, b.unit_snapshot, a.unit_snapshot) as unit,
      coalesce(a.qty_a, 0)::numeric(12,3) as qty_a,
      coalesce(a.rev_a, 0)::bigint as rev_a_paise,
      coalesce(b.qty_b, 0)::numeric(12,3) as qty_b,
      coalesce(b.rev_b, 0)::bigint as rev_b_paise,
      (coalesce(b.rev_b, 0) - coalesce(a.rev_a, 0))::bigint as delta_paise,
      case
        when coalesce(a.rev_a, 0) = 0 then null
        else round(((coalesce(b.rev_b, 0) - a.rev_a)::numeric / a.rev_a::numeric) * 100, 1)
      end as delta_pct
    from period_a a
    full outer join period_b b on b.product_id = a.product_id
    left join public.products p on p.id = coalesce(a.product_id, b.product_id)
  )
  select coalesce(jsonb_agg(row_to_json(m)), '[]'::jsonb)
  into v_items
  from (
    select *
    from combined
    where rev_a_paise > 0 or rev_b_paise > 0
    order by abs(delta_paise) desc, greatest(rev_a_paise, rev_b_paise) desc
    limit 12
  ) m;

  return jsonb_build_object(
    'period_a', jsonb_build_object(
      'from', p_period_a_from,
      'to', p_period_a_to,
      'total_paise', v_a_total,
      'bill_count', v_a_bills
    ),
    'period_b', jsonb_build_object(
      'from', p_period_b_from,
      'to', p_period_b_to,
      'total_paise', v_b_total,
      'bill_count', v_b_bills
    ),
    'delta_paise', v_b_total - v_a_total,
    'delta_pct', case
      when v_a_total = 0 then null
      else round(((v_b_total - v_a_total)::numeric / v_a_total::numeric) * 100, 1)
    end,
    'items', v_items
  );
end;
$$;

grant execute on function public.compare_item_sales(uuid, date, date, date, date) to authenticated, service_role;
