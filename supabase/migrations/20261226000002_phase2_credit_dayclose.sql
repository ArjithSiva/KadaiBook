-- KadaiBook Phase 2: Atomic credit payment collection & Day Close summary RPCs
-- Do NOT edit previously pushed migrations.

-- ---------------------------------------------------------------------------
-- Atomic, idempotent credit collection RPC
-- ---------------------------------------------------------------------------
create or replace function public.record_credit_payment(
  p_id uuid,
  p_shop_id uuid,
  p_customer_id uuid,
  p_amount_paise bigint,
  p_mode text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_existing_payment public.payments;
  v_pay_mode public.payment_mode;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_shop_member(p_shop_id) then
    raise exception 'Not a member of this shop';
  end if;

  if p_amount_paise is null or p_amount_paise <= 0 then
    raise exception 'Payment amount must be greater than zero';
  end if;

  if p_mode not in ('cash', 'upi') then
    raise exception 'Credit payment mode must be cash or upi';
  end if;

  if not exists (
    select 1 from public.customers c
    where c.id = p_customer_id and c.shop_id = p_shop_id
  ) then
    raise exception 'Customer not found in shop';
  end if;

  -- Idempotency check using p_id
  select * into v_existing_payment from public.payments where id = p_id;
  if found then
    if v_existing_payment.shop_id <> p_shop_id then
      raise exception 'Payment ID conflict across shops';
    end if;
    return jsonb_build_object(
      'id', v_existing_payment.id,
      'customer_id', v_existing_payment.customer_id,
      'mode', v_existing_payment.mode,
      'amount_paise', v_existing_payment.amount_paise,
      'idempotent_replay', true
    );
  end if;

  v_pay_mode := p_mode::public.payment_mode;

  -- Positive payment row (bill_id IS NULL indicates a credit collection)
  insert into public.payments (
    id, shop_id, bill_id, customer_id, mode, amount_paise, created_by
  )
  values (
    p_id, p_shop_id, null, p_customer_id, v_pay_mode, p_amount_paise, v_user_id
  );

  -- Negative credit entry reduces customer due balance
  insert into public.credit_entries (
    id, shop_id, customer_id, amount_paise, ref_id, note, created_by
  )
  values (
    p_id,
    p_shop_id,
    p_customer_id,
    -p_amount_paise,
    p_id,
    coalesce(nullif(trim(coalesce(p_note, '')), ''), 'Payment collected (' || upper(p_mode) || ')'),
    v_user_id
  );

  return jsonb_build_object(
    'id', p_id,
    'customer_id', p_customer_id,
    'mode', p_mode,
    'amount_paise', p_amount_paise,
    'idempotent_replay', false
  );
end;
$$;

grant execute on function public.record_credit_payment(uuid, uuid, uuid, bigint, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Day Close summary RPC (integer paise totals for a given local date)
-- ---------------------------------------------------------------------------
create or replace function public.get_day_close_summary(
  p_shop_id uuid,
  p_date date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_start timestamptz := (p_date::timestamp at time zone 'Asia/Kolkata');
  v_end timestamptz := ((p_date + 1)::timestamp at time zone 'Asia/Kolkata');
  v_cash_sales bigint := 0;
  v_upi_sales bigint := 0;
  v_credit_given bigint := 0;
  v_credit_collected_cash bigint := 0;
  v_credit_collected_upi bigint := 0;
  v_bill_count integer := 0;
  v_void_count integer := 0;
  v_void_total bigint := 0;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_shop_member(p_shop_id) then
    raise exception 'Not a member of this shop';
  end if;

  -- Bill counts & voided totals
  select
    count(*) filter (where status = 'posted'),
    count(*) filter (where status = 'void'),
    coalesce(sum(total_paise) filter (where status = 'void'), 0)
  into v_bill_count, v_void_count, v_void_total
  from public.bills
  where shop_id = p_shop_id
    and billed_at >= v_start
    and billed_at < v_end;

  -- Net payments tied to bills (includes void reversing rows)
  select
    coalesce(sum(amount_paise) filter (where bill_id is not null and mode = 'cash'), 0),
    coalesce(sum(amount_paise) filter (where bill_id is not null and mode = 'upi'), 0),
    coalesce(sum(amount_paise) filter (where bill_id is not null and mode = 'credit'), 0),
    coalesce(sum(amount_paise) filter (where bill_id is null and mode = 'cash'), 0),
    coalesce(sum(amount_paise) filter (where bill_id is null and mode = 'upi'), 0)
  into
    v_cash_sales,
    v_upi_sales,
    v_credit_given,
    v_credit_collected_cash,
    v_credit_collected_upi
  from public.payments
  where shop_id = p_shop_id
    and paid_at >= v_start
    and paid_at < v_end;

  return jsonb_build_object(
    'date', p_date,
    'cash_sales_paise', v_cash_sales,
    'upi_sales_paise', v_upi_sales,
    'credit_given_paise', v_credit_given,
    'credit_collected_cash_paise', v_credit_collected_cash,
    'credit_collected_upi_paise', v_credit_collected_upi,
    'credit_collected_total_paise', v_credit_collected_cash + v_credit_collected_upi,
    'net_cash_in_drawer_paise', v_cash_sales + v_credit_collected_cash,
    'bill_count', v_bill_count,
    'void_bill_count', v_void_count,
    'void_total_paise', v_void_total
  );
end;
$$;

grant execute on function public.get_day_close_summary(uuid, date) to authenticated, service_role;
