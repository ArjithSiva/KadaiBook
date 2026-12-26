import { describe, expect, it } from 'vitest';
import {
  computeShopReport,
  getPresetDateRange,
  type PureReportBill,
  type PureReportProduct,
} from '../../src/lib/reports';

const products: PureReportProduct[] = [
  { id: 'p-rice', name: 'Ponni Rice', name_ta: 'பொன்னி அரிசி', unit: 'kg', is_active: true, cost_paise: 5000 },
  { id: 'p-oil', name: 'Groundnut Oil', name_ta: 'கடலை எண்ணெய்', unit: 'l', is_active: true, cost_paise: 15000 },
  { id: 'p-soap', name: 'Bath Soap', name_ta: 'குளியல் சோப்பு', unit: 'pcs', is_active: true, cost_paise: null },
  { id: 'p-chalk', name: 'Chalk Box', name_ta: 'சாக்பீஸ்', unit: 'pcs', is_active: true, cost_paise: 1000 },
  { id: 'p-old', name: 'Inactive Item', name_ta: '', unit: 'pcs', is_active: false, cost_paise: 500 },
];

const bills: PureReportBill[] = [
  {
    id: 'b-1',
    status: 'posted',
    subtotal_paise: 24500,
    discount_paise: 1500,
    total_paise: 23000,
    items: [
      { product_id: 'p-rice', name_snapshot: 'Ponni Rice', unit_snapshot: 'kg', qty: 1.5, line_total_paise: 9000 },
      { product_id: 'p-oil', name_snapshot: 'Groundnut Oil', unit_snapshot: 'l', qty: 0.5, line_total_paise: 11500 },
      { product_id: 'p-soap', name_snapshot: 'Bath Soap', unit_snapshot: 'pcs', qty: 1, line_total_paise: 4000 },
    ],
    payments: [
      { mode: 'cash', amount_paise: 13000 },
      { mode: 'upi', amount_paise: 10000 },
    ],
  },
  {
    id: 'b-2',
    status: 'posted',
    subtotal_paise: 12000,
    discount_paise: 0,
    total_paise: 12000,
    items: [
      { product_id: 'p-rice', name_snapshot: 'Ponni Rice', unit_snapshot: 'kg', qty: 2, line_total_paise: 12000 },
    ],
    payments: [{ mode: 'credit', amount_paise: 12000 }],
  },
  {
    id: 'b-void',
    status: 'void',
    subtotal_paise: 50000,
    discount_paise: 5000,
    total_paise: 45000,
    items: [
      { product_id: 'p-oil', name_snapshot: 'Groundnut Oil', unit_snapshot: 'l', qty: 2, line_total_paise: 50000 },
    ],
    payments: [{ mode: 'cash', amount_paise: 45000 }],
  },
];

describe('computeShopReport', () => {
  it('matches posted bills exactly and excludes voided bills', () => {
    const report = computeShopReport({
      from: '2026-12-26',
      to: '2026-12-26',
      bills,
      products,
    });

    expect(report.bill_count).toBe(2);
    expect(report.void_bill_count).toBe(1);
    expect(report.gross_sales_paise).toBe(36500);
    expect(report.discounts_paise).toBe(1500);
    expect(report.net_sales_paise).toBe(35000);
    expect(report.net_sales_paise).toBe(report.gross_sales_paise - report.discounts_paise);
    expect(report.payment_breakdown).toEqual({
      cash_paise: 13000,
      upi_paise: 10000,
      credit_paise: 12000,
    });
    expect(
      report.payment_breakdown.cash_paise +
        report.payment_breakdown.upi_paise +
        report.payment_breakdown.credit_paise
    ).toBe(report.net_sales_paise);
  });

  it('computes integer-paise profit only for costed items and flags missing cost items', () => {
    const report = computeShopReport({
      from: '2026-12-26',
      to: '2026-12-26',
      bills,
      products,
    });

    // Costed revenue: Rice (9000 + 12000) + Oil (11500) = 32500 (Soap excluded: no cost)
    // Total cost: Rice (1.5 * 5000 + 2 * 5000 = 17500) + Oil (0.5 * 15000 = 7500) = 25000
    // Profit: 32500 - 25000 = 7500 paise (₹75.00)
    expect(report.estimated_profit.costed_revenue_paise).toBe(32500);
    expect(report.estimated_profit.total_cost_paise).toBe(25000);
    expect(report.estimated_profit.profit_paise).toBe(7500);
    expect(report.estimated_profit.missing_cost_count).toBe(1);
    expect(report.estimated_profit.missing_cost_items).toEqual(['Bath Soap']);
  });

  it('orders top items by revenue and slow items by lowest qty excluding inactive products', () => {
    const report = computeShopReport({
      from: '2026-12-26',
      to: '2026-12-26',
      bills,
      products,
    });

    expect(report.top_items.map((x) => x.product_id)).toEqual([
      'p-rice',
      'p-oil',
      'p-soap',
    ]);
    expect(report.top_items[0]?.qty_sold).toBe(3.5);
    expect(report.top_items[0]?.profit_paise).toBe(3500);
    expect(report.top_items[2]?.profit_paise).toBeNull();

    // Slow items must put zero-sale Chalk Box first and exclude inactive item
    expect(report.slow_items[0]?.product_id).toBe('p-chalk');
    expect(report.slow_items[0]?.qty_sold).toBe(0);
    expect(report.slow_items.some((x) => x.product_id === 'p-old')).toBe(false);
  });

  it('computes IST preset date ranges cleanly', () => {
    const ref = new Date('2026-12-26T06:00:00Z'); // 2026-12-26 11:30 IST
    expect(getPresetDateRange('today', ref)).toEqual({
      from: '2026-12-26',
      to: '2026-12-26',
    });
    expect(getPresetDateRange('last7', ref)).toEqual({
      from: '2026-12-20',
      to: '2026-12-26',
    });
    expect(getPresetDateRange('thisMonth', ref)).toEqual({
      from: '2026-12-01',
      to: '2026-12-26',
    });
  });
});
