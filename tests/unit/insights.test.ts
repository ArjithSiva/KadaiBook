import { describe, expect, it } from 'vitest';
import {
  answerInsightQuestion,
  computeSalesInsightsComparison,
  decomposeItemDelta,
  evaluateLowData,
  getInsightsComparisonRanges,
  INSIGHT_QUESTIONS,
  type PureInsightsBill,
  type PureInsightsProduct,
  type PureInsightsStockState,
} from '@/lib/insights';
import { computeShopReport } from '@/lib/reports';

describe('getInsightsComparisonRanges (IST)', () => {
  it('computes matched day, week, and month pairs in Asia/Kolkata', () => {
    const fixed = new Date('2026-03-15T10:00:00.000Z'); // 2026-03-15 15:30 IST

    expect(getInsightsComparisonRanges('day', fixed)).toEqual({
      aFrom: '2026-03-14',
      aTo: '2026-03-14',
      bFrom: '2026-03-15',
      bTo: '2026-03-15',
    });

    expect(getInsightsComparisonRanges('week', fixed)).toEqual({
      aFrom: '2026-03-02',
      aTo: '2026-03-08',
      bFrom: '2026-03-09',
      bTo: '2026-03-15',
    });

    expect(getInsightsComparisonRanges('month', fixed)).toEqual({
      aFrom: '2026-02-01',
      aTo: '2026-02-28',
      bFrom: '2026-03-01',
      bTo: '2026-03-15',
    });
  });

  it('handles year rollover for month comparison', () => {
    const jan = new Date('2027-01-10T05:00:00.000Z');
    expect(getInsightsComparisonRanges('month', jan)).toEqual({
      aFrom: '2026-12-01',
      aTo: '2026-12-31',
      bFrom: '2027-01-01',
      bTo: '2027-01-10',
    });
  });
});

describe('decomposeItemDelta', () => {
  it('attributes 100% of delta to qty_effect_paise when qty_a === 0 (new/returning item)', () => {
    const res = decomposeItemDelta({
      qty_a: 0,
      rev_a_paise: 0,
      qty_b: 3,
      rev_b_paise: 18000,
    });
    expect(res.delta_paise).toBe(18000);
    expect(res.delta_pct).toBeNull();
    expect(res.avg_price_a_paise).toBeNull();
    expect(res.avg_price_b_paise).toBe(6000);
    expect(res.qty_effect_paise).toBe(18000);
    expect(res.price_effect_paise).toBe(0);
    expect(res.qty_effect_paise + res.price_effect_paise).toBe(res.delta_paise);
  });

  it('attributes 100% of delta to qty_effect_paise when qty_b === 0 (dropped to zero)', () => {
    const res = decomposeItemDelta({
      qty_a: 4,
      rev_a_paise: 24000,
      qty_b: 0,
      rev_b_paise: 0,
    });
    expect(res.delta_paise).toBe(-24000);
    expect(res.delta_pct).toBe(-100);
    expect(res.avg_price_a_paise).toBe(6000);
    expect(res.avg_price_b_paise).toBeNull();
    expect(res.qty_effect_paise).toBe(-24000);
    expect(res.price_effect_paise).toBe(0);
    expect(res.qty_effect_paise + res.price_effect_paise).toBe(res.delta_paise);
  });

  it('separates qty effect and price effect accurately and preserves exact integer sum', () => {
    // Base: 10 units @ ₹100 = ₹1,000. Current: 8 units @ ₹110 = ₹880.
    // Qty effect = (8 - 10) * ₹100 = -₹200. Price effect = +₹80. Total = -₹120.
    const res = decomposeItemDelta({
      qty_a: 10,
      rev_a_paise: 100000,
      qty_b: 8,
      rev_b_paise: 88000,
    });
    expect(res.qty_effect_paise).toBe(-20000);
    expect(res.price_effect_paise).toBe(8000);
    expect(res.qty_effect_paise + res.price_effect_paise).toBe(res.delta_paise);
  });

  it('preserves exact paise sum even with fractional weights and rounding', () => {
    const res = decomposeItemDelta({
      qty_a: 1.333,
      rev_a_paise: 9999,
      qty_b: 2.125,
      rev_b_paise: 16501,
    });
    expect(res.qty_effect_paise + res.price_effect_paise).toBe(res.delta_paise);
  });
});

describe('evaluateLowData', () => {
  it('flags no_sales when both periods have zero bills', () => {
    const res = evaluateLowData({
      mode: 'day',
      period_a_from: '2026-03-14',
      period_a_to: '2026-03-14',
      period_b_from: '2026-03-15',
      period_b_to: '2026-03-15',
      bill_count_a: 0,
      bill_count_b: 0,
      selling_days_a: 0,
      selling_days_b: 0,
    });
    expect(res.is_low_data).toBe(true);
    expect(res.reason).toBe('no_sales');
  });

  it('flags few_bills when either period has fewer than 3 posted bills', () => {
    const res = evaluateLowData({
      mode: 'day',
      period_a_from: '2026-03-14',
      period_a_to: '2026-03-14',
      period_b_from: '2026-03-15',
      period_b_to: '2026-03-15',
      bill_count_a: 5,
      bill_count_b: 2,
      selling_days_a: 1,
      selling_days_b: 1,
    });
    expect(res.is_low_data).toBe(true);
    expect(res.reason).toBe('few_bills');
  });

  it('allows single-day comparison with >= 3 bills and 1 selling day', () => {
    const res = evaluateLowData({
      mode: 'day',
      period_a_from: '2026-03-14',
      period_a_to: '2026-03-14',
      period_b_from: '2026-03-15',
      period_b_to: '2026-03-15',
      bill_count_a: 3,
      bill_count_b: 4,
      selling_days_a: 1,
      selling_days_b: 1,
    });
    expect(res.is_low_data).toBe(false);
    expect(res.reason).toBeNull();
  });

  it('flags few_selling_days for week/month when either period has < 2 selling days', () => {
    const res = evaluateLowData({
      mode: 'week',
      period_a_from: '2026-03-02',
      period_a_to: '2026-03-08',
      period_b_from: '2026-03-09',
      period_b_to: '2026-03-15',
      bill_count_a: 4,
      bill_count_b: 5,
      selling_days_a: 3,
      selling_days_b: 1,
    });
    expect(res.is_low_data).toBe(true);
    expect(res.reason).toBe('few_selling_days');
  });
});

describe('computeSalesInsightsComparison reconciliation & stock-outs', () => {
  const products: PureInsightsProduct[] = [
    { id: 'p-rice', name: 'Ponni Rice', name_ta: 'பொன்னி அரிசி', unit: 'kg' },
    { id: 'p-oil', name: 'Groundnut Oil', name_ta: 'கடலை எண்ணெய்', unit: 'l' },
    { id: 'p-soap', name: 'Soap', name_ta: 'சோப்பு', unit: 'pcs' },
    { id: 'p-new', name: 'Jaggery', name_ta: 'வெல்லம்', unit: 'kg' },
  ];

  const billsA: PureInsightsBill[] = [
    {
      id: 'a1',
      status: 'posted',
      billed_at: '2026-03-03T06:00:00.000Z',
      subtotal_paise: 12000,
      discount_paise: 500,
      total_paise: 11500,
      items: [
        { product_id: 'p-rice', name_snapshot: 'Ponni Rice', unit_snapshot: 'kg', qty: 2, line_total_paise: 12000 },
      ],
    },
    {
      id: 'a2',
      status: 'posted',
      billed_at: '2026-03-04T06:00:00.000Z',
      subtotal_paise: 19000,
      discount_paise: 0,
      total_paise: 19000,
      items: [
        { product_id: 'p-oil', name_snapshot: 'Groundnut Oil', unit_snapshot: 'l', qty: 1, line_total_paise: 19000 },
      ],
    },
    {
      id: 'a3',
      status: 'posted',
      billed_at: '2026-03-05T06:00:00.000Z',
      subtotal_paise: 12000,
      discount_paise: 0,
      total_paise: 12000,
      items: [
        { product_id: 'p-soap', name_snapshot: 'Soap', unit_snapshot: 'pcs', qty: 3, line_total_paise: 12000 },
      ],
    },
    {
      id: 'a-void',
      status: 'void',
      billed_at: '2026-03-05T08:00:00.000Z',
      subtotal_paise: 99999,
      discount_paise: 0,
      total_paise: 99999,
      items: [
        { product_id: 'p-rice', name_snapshot: 'Ponni Rice', unit_snapshot: 'kg', qty: 10, line_total_paise: 99999 },
      ],
    },
  ];

  const billsB: PureInsightsBill[] = [
    {
      id: 'b1',
      status: 'posted',
      billed_at: '2026-03-10T06:00:00.000Z',
      subtotal_paise: 6500,
      discount_paise: 200,
      total_paise: 6300,
      items: [
        { product_id: 'p-rice', name_snapshot: 'Ponni Rice', unit_snapshot: 'kg', qty: 1, line_total_paise: 6500 },
      ],
    },
    {
      id: 'b2',
      status: 'posted',
      billed_at: '2026-03-11T06:00:00.000Z',
      subtotal_paise: 8000,
      discount_paise: 0,
      total_paise: 8000,
      items: [
        { product_id: 'p-soap', name_snapshot: 'Soap', unit_snapshot: 'pcs', qty: 2, line_total_paise: 8000 },
      ],
    },
    {
      id: 'b3',
      status: 'posted',
      billed_at: '2026-03-12T06:00:00.000Z',
      subtotal_paise: 9000,
      discount_paise: 0,
      total_paise: 9000,
      items: [
        { product_id: 'p-new', name_snapshot: 'Jaggery', unit_snapshot: 'kg', qty: 1, line_total_paise: 9000 },
      ],
    },
  ];

  const stockStates: PureInsightsStockState[] = [
    // Tracked and hit 0 during Period B with drop in qty => TRUE stockout driver
    { product_id: 'p-oil', has_tracked_stock: true, hit_zero_in_b: true, current_stock_qty: 0 },
    // Untracked shop item with negative stock and drop in qty => must NOT be flagged (avoid false positive)
    { product_id: 'p-soap', has_tracked_stock: false, hit_zero_in_b: true, current_stock_qty: -2 },
    // Tracked but currently out of stock while qty INCREASED (new item) => flagged, NOT a drop driver
    { product_id: 'p-new', has_tracked_stock: true, hit_zero_in_b: false, current_stock_qty: 0 },
    // Normal in-stock item
    { product_id: 'p-rice', has_tracked_stock: true, hit_zero_in_b: false, current_stock_qty: 12 },
  ];

  it('reconciles totals identically with computeShopReport and enforces void exclusion', () => {
    const insights = computeSalesInsightsComparison({
      mode: 'week',
      period_a_from: '2026-03-02',
      period_a_to: '2026-03-08',
      period_b_from: '2026-03-09',
      period_b_to: '2026-03-15',
      bills_a: billsA,
      bills_b: billsB,
      products,
      stock_states: stockStates,
    });

    const reportA = computeShopReport({
      from: '2026-03-02',
      to: '2026-03-08',
      bills: billsA.map((b) => ({ ...b, payments: [] })),
      products: products.map((p) => ({ ...p, is_active: true, cost_paise: null })),
    });
    const reportB = computeShopReport({
      from: '2026-03-09',
      to: '2026-03-15',
      bills: billsB.map((b) => ({ ...b, payments: [] })),
      products: products.map((p) => ({ ...p, is_active: true, cost_paise: null })),
    });

    expect(insights.period_a.gross_paise).toBe(reportA.gross_sales_paise);
    expect(insights.period_a.discounts_paise).toBe(reportA.discounts_paise);
    expect(insights.period_a.net_paise).toBe(reportA.net_sales_paise);
    expect(insights.period_a.bill_count).toBe(reportA.bill_count);
    expect(insights.period_a.void_bill_count).toBe(reportA.void_bill_count);

    expect(insights.period_b.gross_paise).toBe(reportB.gross_sales_paise);
    expect(insights.period_b.discounts_paise).toBe(reportB.discounts_paise);
    expect(insights.period_b.net_paise).toBe(reportB.net_sales_paise);
    expect(insights.period_b.bill_count).toBe(reportB.bill_count);

    expect(insights.reconciliation.items_sum_a_paise - insights.period_a.discounts_paise).toBe(
      insights.period_a.net_paise
    );
    expect(insights.reconciliation.items_sum_b_paise - insights.period_b.discounts_paise).toBe(
      insights.period_b.net_paise
    );
    expect(
      insights.reconciliation.total_qty_effect_paise +
        insights.reconciliation.total_price_effect_paise
    ).toBe(insights.reconciliation.items_sum_b_paise - insights.reconciliation.items_sum_a_paise);

    // Every single row satisfies qty_effect + price_effect === delta
    for (const item of insights.items) {
      expect(item.qty_effect_paise + item.price_effect_paise).toBe(item.delta_paise);
    }

    // Low data check: 3 bills across 3 selling days each => sufficient
    expect(insights.low_data.is_low_data).toBe(false);

    // Conservative stock-out flags
    expect(insights.stockout_driver_count).toBe(1);
    expect(insights.stockout_items.map((i) => i.product_id)).toEqual(['p-oil']);

    const soap = insights.items.find((i) => i.product_id === 'p-soap')!;
    expect(soap.stockout_flagged).toBe(false);
    expect(soap.stockout_driver).toBe(false);

    const jaggery = insights.items.find((i) => i.product_id === 'p-new')!;
    expect(jaggery.stockout_flagged).toBe(true);
    expect(jaggery.stockout_driver).toBe(false);
    expect(jaggery.qty_effect_paise).toBe(9000);
    expect(jaggery.price_effect_paise).toBe(0);
    expect(jaggery.delta_pct).toBeNull();
  });

  it('produces deterministic EN and TA answers for every ready-made question', () => {
    const insights = computeSalesInsightsComparison({
      mode: 'week',
      period_a_from: '2026-03-02',
      period_a_to: '2026-03-08',
      period_b_from: '2026-03-09',
      period_b_to: '2026-03-15',
      bills_a: billsA,
      bills_b: billsB,
      products,
      stock_states: stockStates,
    });

    for (const qId of INSIGHT_QUESTIONS) {
      const en = answerInsightQuestion(qId, insights, 'en');
      const ta = answerInsightQuestion(qId, insights, 'ta');
      expect(en.headline.length).toBeGreaterThan(0);
      expect(en.bullets.length).toBeGreaterThan(0);
      expect(ta.headline.length).toBeGreaterThan(0);
      expect(ta.bullets.length).toBeGreaterThan(0);
    }

    const stockEn = answerInsightQuestion('stockout_impact', insights, 'en');
    expect(stockEn.bullets.join(' ')).toContain('Groundnut Oil');
    expect(stockEn.bullets.join(' ')).not.toContain('Soap');
  });
});
