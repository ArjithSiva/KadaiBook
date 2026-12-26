import { calcLineTotalPaise } from './money';

export interface ReportTopItem {
  product_id: string;
  name: string;
  name_ta: string;
  unit: string;
  qty_sold: number;
  revenue_paise: number;
  cost_paise: number | null;
  profit_paise: number | null;
}

export interface ReportSlowItem {
  product_id: string;
  name: string;
  name_ta: string;
  unit: string;
  qty_sold: number;
  revenue_paise: number;
}

export interface ShopReport {
  from: string;
  to: string;
  gross_sales_paise: number;
  discounts_paise: number;
  net_sales_paise: number;
  bill_count: number;
  void_bill_count: number;
  payment_breakdown: {
    cash_paise: number;
    upi_paise: number;
    credit_paise: number;
  };
  estimated_profit: {
    profit_paise: number;
    costed_revenue_paise: number;
    total_cost_paise: number;
    missing_cost_count: number;
    missing_cost_items: string[];
  };
  top_items: ReportTopItem[];
  slow_items: ReportSlowItem[];
}

export type ReportPreset = 'today' | 'last7' | 'thisMonth' | 'custom';

/**
 * Format a Date as YYYY-MM-DD in Asia/Kolkata (IST).
 */
export function toIstDateString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function getPresetDateRange(
  preset: Exclude<ReportPreset, 'custom'>,
  now: Date = new Date()
): { from: string; to: string } {
  const today = toIstDateString(now);
  if (preset === 'today') {
    return { from: today, to: today };
  }

  const [yStr, mStr, dStr] = today.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);

  if (preset === 'last7') {
    const start = new Date(Date.UTC(y, m - 1, d - 6));
    return {
      from: start.toISOString().slice(0, 10),
      to: today,
    };
  }

  // thisMonth
  const firstOfMonth = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`;
  return { from: firstOfMonth, to: today };
}

export interface PureReportBill {
  id: string;
  status: 'posted' | 'void';
  subtotal_paise: number;
  discount_paise: number;
  total_paise: number;
  items: readonly {
    product_id: string;
    name_snapshot: string;
    unit_snapshot: string;
    qty: number;
    line_total_paise: number;
  }[];
  payments: readonly {
    mode: 'cash' | 'upi' | 'credit';
    amount_paise: number;
  }[];
}

export interface PureReportProduct {
  id: string;
  name: string;
  name_ta: string;
  unit: string;
  is_active: boolean;
  cost_paise: number | null;
}

/**
 * Pure reference implementation mirroring public.get_shop_report SQL RPC.
 * Excludes voided bills and computes integer-paise profit only where cost_paise is set.
 */
export function computeShopReport(params: {
  from: string;
  to: string;
  bills: readonly PureReportBill[];
  products: readonly PureReportProduct[];
}): ShopReport {
  let grossSales = 0;
  let discounts = 0;
  let netSales = 0;
  let billCount = 0;
  let voidBillCount = 0;
  let cashPaise = 0;
  let upiPaise = 0;
  let creditPaise = 0;

  let costedRevenue = 0;
  let totalCost = 0;
  const missingCostSet = new Set<string>();

  const productMap = new Map<string, PureReportProduct>();
  for (const p of params.products) {
    productMap.set(p.id, p);
  }

  const itemAgg = new Map<
    string,
    {
      product_id: string;
      name: string;
      name_ta: string;
      unit: string;
      qty_sold: number;
      revenue_paise: number;
      cost_paise: number | null;
      total_item_cost: number;
    }
  >();

  for (const bill of params.bills) {
    if (bill.status === 'void') {
      voidBillCount += 1;
      continue;
    }

    billCount += 1;
    grossSales += bill.subtotal_paise;
    discounts += bill.discount_paise;
    netSales += bill.total_paise;

    for (const pay of bill.payments) {
      if (pay.mode === 'cash') cashPaise += pay.amount_paise;
      else if (pay.mode === 'upi') upiPaise += pay.amount_paise;
      else if (pay.mode === 'credit') creditPaise += pay.amount_paise;
    }

    for (const item of bill.items) {
      const prod = productMap.get(item.product_id);
      const costPaise = prod?.cost_paise ?? null;
      const name = prod?.name ?? item.name_snapshot;
      const nameTa = prod?.name_ta ?? '';
      const unit = prod?.unit ?? item.unit_snapshot;

      const itemCost =
        costPaise !== null ? calcLineTotalPaise(costPaise, item.qty) : 0;

      if (costPaise !== null) {
        costedRevenue += item.line_total_paise;
        totalCost += itemCost;
      } else {
        missingCostSet.add(name);
      }

      const prev = itemAgg.get(item.product_id);
      if (prev) {
        prev.qty_sold = Math.round((prev.qty_sold + item.qty) * 1000) / 1000;
        prev.revenue_paise += item.line_total_paise;
        prev.total_item_cost += itemCost;
      } else {
        itemAgg.set(item.product_id, {
          product_id: item.product_id,
          name,
          name_ta: nameTa,
          unit,
          qty_sold: Math.round(item.qty * 1000) / 1000,
          revenue_paise: item.line_total_paise,
          cost_paise: costPaise,
          total_item_cost: itemCost,
        });
      }
    }
  }

  const topItems: ReportTopItem[] = [...itemAgg.values()]
    .sort((a, b) => b.revenue_paise - a.revenue_paise || b.qty_sold - a.qty_sold)
    .slice(0, 20)
    .map((x) => ({
      product_id: x.product_id,
      name: x.name,
      name_ta: x.name_ta,
      unit: x.unit,
      qty_sold: x.qty_sold,
      revenue_paise: x.revenue_paise,
      cost_paise: x.cost_paise,
      profit_paise: x.cost_paise !== null ? x.revenue_paise - x.total_item_cost : null,
    }));

  const slowItems: ReportSlowItem[] = params.products
    .filter((p) => p.is_active)
    .map((p) => {
      const sold = itemAgg.get(p.id);
      return {
        product_id: p.id,
        name: p.name,
        name_ta: p.name_ta,
        unit: p.unit,
        qty_sold: sold?.qty_sold ?? 0,
        revenue_paise: sold?.revenue_paise ?? 0,
      };
    })
    .sort(
      (a, b) =>
        a.qty_sold - b.qty_sold ||
        a.revenue_paise - b.revenue_paise ||
        a.name.localeCompare(b.name)
    )
    .slice(0, 20);

  const missingCostItems = [...missingCostSet].sort((a, b) => a.localeCompare(b)).slice(0, 20);

  return {
    from: params.from,
    to: params.to,
    gross_sales_paise: grossSales,
    discounts_paise: discounts,
    net_sales_paise: netSales,
    bill_count: billCount,
    void_bill_count: voidBillCount,
    payment_breakdown: {
      cash_paise: cashPaise,
      upi_paise: upiPaise,
      credit_paise: creditPaise,
    },
    estimated_profit: {
      profit_paise: costedRevenue - totalCost,
      costed_revenue_paise: costedRevenue,
      total_cost_paise: totalCost,
      missing_cost_count: missingCostSet.size,
      missing_cost_items: missingCostItems,
    },
    top_items: topItems,
    slow_items: slowItems,
  };
}
