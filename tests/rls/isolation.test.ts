/**
 * Live RLS Isolation & Atomic RPC Tests (Phase 1A).
 *
 * Requires hosted Supabase env vars:
 *   VITE_SUPABASE_URL
 *   VITE_SUPABASE_PUBLISHABLE_KEY
 *   SUPABASE_SECRET_KEY (admin setup/cleanup only)
 *
 * Skips cleanly when env vars are not set yet.
 */
import { describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../../src/lib/database.types';

const url = process.env.VITE_SUPABASE_URL;
const publishableKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;

const hasLiveEnv = Boolean(url && publishableKey && secretKey);

describe.skipIf(!hasLiveEnv)('Supabase RLS isolation & post_bill/void_bill RPCs', () => {
  it('enforces shop isolation, idempotent post_bill, staff cost denial, and void_bill reversal', async () => {
    const admin = createClient<Database>(url!, secretKey!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const suffix = crypto.randomUUID().slice(0, 8);
    const password = `Test!${suffix}99`;

    const emailA = `owner-a-${suffix}@test.kadaibook.local`;
    const emailStaffA = `staff-a-${suffix}@test.kadaibook.local`;
    const emailB = `owner-b-${suffix}@test.kadaibook.local`;

    // Create 3 test users
    const [uA, uStaffA, uB] = await Promise.all([
      admin.auth.admin.createUser({ email: emailA, password, email_confirm: true }),
      admin.auth.admin.createUser({ email: emailStaffA, password, email_confirm: true }),
      admin.auth.admin.createUser({ email: emailB, password, email_confirm: true }),
    ]);

    if (uA.error || uStaffA.error || uB.error) {
      throw new Error('Failed to create test users');
    }

    const clientA = createClient<Database>(url!, publishableKey!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const clientStaffA = createClient<Database>(url!, publishableKey!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const clientB = createClient<Database>(url!, publishableKey!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    await Promise.all([
      clientA.auth.signInWithPassword({ email: emailA, password }),
      clientStaffA.auth.signInWithPassword({ email: emailStaffA, password }),
      clientB.auth.signInWithPassword({ email: emailB, password }),
    ]);

    try {
      // Create Shop A & Shop B atomically via onboarding RPC
      const shopARes = await clientA.rpc('create_shop_with_owner', {
        p_name: `Shop A ${suffix}`,
        p_slug: `shop-a-${suffix}`,
      });
      const shopBRes = await clientB.rpc('create_shop_with_owner', {
        p_name: `Shop B ${suffix}`,
        p_slug: `shop-b-${suffix}`,
      });
      expect(shopARes.error).toBeNull();
      expect(shopBRes.error).toBeNull();

      const shopAId = shopARes.data!.id;

      // Add staff user to Shop A
      const { error: staffErr } = await clientA.from('members').insert({
        shop_id: shopAId,
        user_id: uStaffA.data.user!.id,
        role: 'staff',
      });
      expect(staffErr).toBeNull();

      // Shop A owner adds a product, cost, and opening stock (10 kg)
      const { data: prod, error: prodErr } = await clientA
        .from('products')
        .insert({
          shop_id: shopAId,
          name: 'Test Rice',
          unit: 'kg',
          price_paise: 6000,
          low_stock: 2,
        })
        .select('*')
        .single();
      expect(prodErr).toBeNull();

      const { error: costErr } = await clientA.from('product_costs').insert({
        product_id: prod!.id,
        shop_id: shopAId,
        cost_paise: 5000,
      });
      expect(costErr).toBeNull();

      const { error: stockErr } = await clientA.rpc('adjust_stock', {
        p_id: crypto.randomUUID(),
        p_shop_id: shopAId,
        p_product_id: prod!.id,
        p_qty_change: 10,
        p_reason: 'opening',
      });
      expect(stockErr).toBeNull();

      // 1. Shop A posts a bill (2.500 kg @ ₹60 = ₹150.00) and retries with same bill.id
      const billId = crypto.randomUUID();
      const payload = {
        id: billId,
        shop_id: shopAId,
        number: 'A-0001',
        device_code: 'A',
        customer_id: null,
        discount_paise: 0,
        billed_at: new Date().toISOString(),
        items: [
          {
            id: crypto.randomUUID(),
            product_id: prod!.id,
            name_snapshot: 'Test Rice',
            unit_snapshot: 'kg',
            qty: 2.5,
            price_paise: 6000,
            line_total_paise: 15000,
          },
        ],
        payments: [
          {
            id: crypto.randomUUID(),
            mode: 'cash',
            amount_paise: 15000,
          },
        ],
      };

      const post1 = await clientA.rpc('post_bill', { payload });
      expect(post1.error).toBeNull();
      const post2 = await clientA.rpc('post_bill', { payload });
      expect(post2.error).toBeNull();
      expect(post2.data!.id).toBe(billId);

      // Stock should be 7.500 (not 5.000!)
      const { data: stockAfterSale } = await clientA
        .from('product_stock_summary')
        .select('stock_qty')
        .eq('product_id', prod!.id)
        .single();
      expect(Number(stockAfterSale!.stock_qty)).toBe(7.5);

      // 2. Shop B CANNOT read Shop A's products, bills, or stock
      const bProducts = await clientB.from('products').select('*').eq('shop_id', shopAId);
      expect(bProducts.data).toEqual([]);
      const bBills = await clientB.from('bills').select('*').eq('shop_id', shopAId);
      expect(bBills.data).toEqual([]);
      const bStock = await clientB.from('stock_moves').select('*').eq('shop_id', shopAId);
      expect(bStock.data).toEqual([]);

      // 3. Staff in Shop A CAN read products, CANNOT read product_costs, CANNOT directly write ledgers
      const staffProds = await clientStaffA.from('products').select('id').eq('shop_id', shopAId);
      expect(staffProds.data?.length).toBe(1);
      const staffCosts = await clientStaffA.from('product_costs').select('*').eq('shop_id', shopAId);
      expect(staffCosts.data).toEqual([]);
      const directMove = await clientStaffA.from('stock_moves').insert({
        id: crypto.randomUUID(),
        shop_id: shopAId,
        product_id: prod!.id,
        qty_change: 99,
        reason: 'adjust',
      } as never);
      expect(directMove.error).not.toBeNull();

      // 4. void_bill restores stock to 10.000 and keeps bill row intact
      const voidRes = await clientA.rpc('void_bill', {
        p_bill_id: billId,
        p_reason: 'Customer returned item',
      });
      expect(voidRes.error).toBeNull();
      expect(voidRes.data!.status).toBe('void');

      const { data: stockAfterVoid } = await clientA
        .from('product_stock_summary')
        .select('stock_qty')
        .eq('product_id', prod!.id)
        .single();
      expect(Number(stockAfterVoid!.stock_qty)).toBe(10);

      // 5. Anonymous public shop page isolation (Phase 5)
      const anon = createClient<Database>(url!, publishableKey!, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const shopASlug = shopARes.data!.slug;

      // When public_page_on is false, anon gets null
      const offRes = await anon.rpc('get_public_shop', { p_slug: shopASlug });
      expect(offRes.error).toBeNull();
      expect(offRes.data).toBeNull();

      // Add a second public product, enable public_page_on
      const { data: pubProd } = await clientA
        .from('products')
        .insert({
          shop_id: shopAId,
          name: 'Public Oil',
          unit: 'l',
          price_paise: 18500,
          is_public: true,
        })
        .select('*')
        .single();
      await clientA
        .from('shops')
        .update({ public_page_on: true })
        .eq('id', shopAId);

      const onRes = await anon.rpc('get_public_shop', { p_slug: shopASlug });
      expect(onRes.error).toBeNull();
      const publicPayload = onRes.data as unknown as {
        products: Array<Record<string, unknown>>;
      };
      expect(publicPayload.products.length).toBe(1);
      expect(publicPayload.products[0]?.id).toBe(pubProd!.id);
      // Must NEVER expose cost, stock, or customer fields
      expect(publicPayload.products[0]).not.toHaveProperty('cost_paise');
      expect(publicPayload.products[0]).not.toHaveProperty('stock_qty');
      expect(publicPayload.products[0]).not.toHaveProperty('low_stock');

      // 6. Owner-only reports & sales insights isolation + exact reconciliation
      const todayIst = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());

      // Post a discounted bill on Shop A (1.000 kg @ ₹60 = ₹60, discount ₹5 => net ₹55)
      const discBillId = crypto.randomUUID();
      const discPost = await clientA.rpc('post_bill', {
        payload: {
          id: discBillId,
          shop_id: shopAId,
          number: 'A-0002',
          device_code: 'A',
          customer_id: null,
          discount_paise: 500,
          billed_at: new Date().toISOString(),
          items: [
            {
              id: crypto.randomUUID(),
              product_id: prod!.id,
              name_snapshot: 'Test Rice',
              unit_snapshot: 'kg',
              qty: 1,
              price_paise: 6000,
              line_total_paise: 6000,
            },
          ],
          payments: [
            {
              id: crypto.randomUUID(),
              mode: 'cash',
              amount_paise: 5500,
            },
          ],
        },
      });
      expect(discPost.error).toBeNull();

      // Shop B owner MUST be denied Shop A reports & insights
      const bReport = await clientB.rpc('get_shop_report', {
        p_shop_id: shopAId,
        p_from: todayIst,
        p_to: todayIst,
      });
      expect(bReport.error).not.toBeNull();

      const bCompare = await clientB.rpc('compare_item_sales', {
        p_shop_id: shopAId,
        p_period_a_from: todayIst,
        p_period_a_to: todayIst,
        p_period_b_from: todayIst,
        p_period_b_to: todayIst,
      });
      expect(bCompare.error).not.toBeNull();

      const bInsights = await clientB.rpc('get_sales_insights_comparison', {
        p_shop_id: shopAId,
        p_period_a_from: todayIst,
        p_period_a_to: todayIst,
        p_period_b_from: todayIst,
        p_period_b_to: todayIst,
        p_mode: 'day',
      });
      expect(bInsights.error).not.toBeNull();

      // Shop A staff MUST be denied owner-only reports & insights
      const staffReport = await clientStaffA.rpc('get_shop_report', {
        p_shop_id: shopAId,
        p_from: todayIst,
        p_to: todayIst,
      });
      expect(staffReport.error).not.toBeNull();

      const staffCompare = await clientStaffA.rpc('compare_item_sales', {
        p_shop_id: shopAId,
        p_period_a_from: todayIst,
        p_period_a_to: todayIst,
        p_period_b_from: todayIst,
        p_period_b_to: todayIst,
      });
      expect(staffCompare.error).not.toBeNull();

      const staffInsights = await clientStaffA.rpc('get_sales_insights_comparison', {
        p_shop_id: shopAId,
        p_period_a_from: todayIst,
        p_period_a_to: todayIst,
        p_period_b_from: todayIst,
        p_period_b_to: todayIst,
        p_mode: 'day',
      });
      expect(staffInsights.error).not.toBeNull();

      // Unauthenticated / anon client MUST be denied
      const anonReport = await anon.rpc('get_shop_report', {
        p_shop_id: shopAId,
        p_from: todayIst,
        p_to: todayIst,
      });
      expect(anonReport.error).not.toBeNull();

      const anonInsights = await anon.rpc('get_sales_insights_comparison', {
        p_shop_id: shopAId,
        p_period_a_from: todayIst,
        p_period_a_to: todayIst,
        p_period_b_from: todayIst,
        p_period_b_to: todayIst,
        p_mode: 'day',
      });
      expect(anonInsights.error).not.toBeNull();

      // Exact paise reconciliation on Shop A (1 posted discounted bill + 1 void bill today)
      const aReport = await clientA.rpc('get_shop_report', {
        p_shop_id: shopAId,
        p_from: todayIst,
        p_to: todayIst,
      });
      expect(aReport.error).toBeNull();

      const aInsights = await clientA.rpc('get_sales_insights_comparison', {
        p_shop_id: shopAId,
        p_period_a_from: todayIst,
        p_period_a_to: todayIst,
        p_period_b_from: todayIst,
        p_period_b_to: todayIst,
        p_mode: 'day',
      });
      expect(aInsights.error).toBeNull();

      const rep = aReport.data as unknown as {
        gross_sales_paise: number;
        discounts_paise: number;
        net_sales_paise: number;
        bill_count: number;
        void_bill_count: number;
      };
      const ins = aInsights.data as unknown as {
        period_b: {
          gross_paise: number;
          discounts_paise: number;
          net_paise: number;
          bill_count: number;
          void_bill_count: number;
        };
      };

      expect(ins.period_b.gross_paise).toBe(rep.gross_sales_paise);
      expect(ins.period_b.discounts_paise).toBe(rep.discounts_paise);
      expect(ins.period_b.net_paise).toBe(rep.net_sales_paise);
      expect(ins.period_b.bill_count).toBe(rep.bill_count);
      expect(ins.period_b.void_bill_count).toBe(rep.void_bill_count);
      expect(rep.bill_count).toBe(1);
      expect(rep.void_bill_count).toBe(1);
      expect(rep.gross_sales_paise).toBe(6000);
      expect(rep.discounts_paise).toBe(500);
      expect(rep.net_sales_paise).toBe(5500);
    } finally {
      await Promise.all([
        admin.auth.admin.deleteUser(uA.data.user!.id),
        admin.auth.admin.deleteUser(uStaffA.data.user!.id),
        admin.auth.admin.deleteUser(uB.data.user!.id),
      ]);
    }
  }, 30_000);
});
