-- KadaiBook Phase 1A: Least-privilege table, view, and function GRANTs
-- Fixes Postgres 42501 permission denied errors while preserving all RLS and
-- append-only ledger guardrails from KADAIBOOK_PROJECT.md §4.
-- Do NOT edit 20261225000001_phase1_core.sql (already pushed).

-- ---------------------------------------------------------------------------
-- Schema usage
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- service_role (seed script, automated tests, and Edge Functions with sb_secret_...)
-- ---------------------------------------------------------------------------
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- ---------------------------------------------------------------------------
-- authenticated: strictly governed by existing RLS policies
-- ---------------------------------------------------------------------------
-- Non-ledger tables
grant select, insert, update, delete on table
  public.shops,
  public.members,
  public.products,
  public.product_costs,
  public.customers
to authenticated;

-- Append-only ledger & bill tables: SELECT only; direct writes remain revoked
grant select on table
  public.bills,
  public.bill_items,
  public.payments,
  public.stock_moves,
  public.credit_entries
to authenticated;

revoke insert, update, delete on table
  public.bills,
  public.bill_items,
  public.payments,
  public.stock_moves,
  public.credit_entries
from authenticated, anon;

-- Security-invoker views
grant select on table
  public.product_stock_summary,
  public.customer_credit_summary
to authenticated;

-- Helper predicates used by RLS policies
grant execute on function public.is_shop_member(uuid) to authenticated;
grant execute on function public.is_shop_owner(uuid) to authenticated;

-- Application RPCs
grant execute on function public.create_shop_with_owner(text, text, text, text) to authenticated;
grant execute on function public.adjust_stock(uuid, uuid, uuid, numeric, public.stock_reason, text) to authenticated;
grant execute on function public.post_bill(jsonb) to authenticated;
grant execute on function public.void_bill(uuid, text) to authenticated;

-- Public shop page reader (never exposes stock counts, cost, or customer data)
grant execute on function public.get_public_shop(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Ensure future objects created in public remain accessible to service_role
-- ---------------------------------------------------------------------------
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
