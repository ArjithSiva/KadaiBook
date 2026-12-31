import { calcDeltaPercent } from './ai';
import { formatPaise } from './money';
import { toIstDateString } from './reports';

export type InsightsMode = 'day' | 'week' | 'month' | 'custom';

export type LowDataReason = 'no_sales' | 'few_bills' | 'few_selling_days' | null;

export const MIN_BILLS_PER_PERIOD = 3;
export const MIN_SELLING_DAYS_MULTI_DAY = 2;

export interface InsightsPeriodSummary {
  from: string;
  to: string;
  gross_paise: number;
  discounts_paise: number;
  net_paise: number;
  bill_count: number;
  void_bill_count: number;
  selling_days: number;
}

export interface InsightsItemBreakdown {
  product_id: string;
  name: string;
  name_ta: string;
  unit: string;
  qty_a: number;
  rev_a_paise: number;
  qty_b: number;
  rev_b_paise: number;
  delta_paise: number;
  delta_pct: number | null;
  avg_price_a_paise: number | null;
  avg_price_b_paise: number | null;
  qty_effect_paise: number;
  price_effect_paise: number;
  has_tracked_stock: boolean;
  hit_zero_in_b: boolean;
  current_stock_qty: number;
  stockout_flagged: boolean;
  stockout_driver: boolean;
}

export interface SalesInsightsComparison {
  mode: InsightsMode;
  period_a: InsightsPeriodSummary;
  period_b: InsightsPeriodSummary;
  delta_gross_paise: number;
  delta_discounts_paise: number;
  delta_net_paise: number;
  delta_net_pct: number | null;
  delta_bill_count: number;
  reconciliation: {
    items_sum_a_paise: number;
    items_sum_b_paise: number;
    total_qty_effect_paise: number;
    total_price_effect_paise: number;
    total_item_count: number;
  };
  low_data: {
    is_low_data: boolean;
    reason: LowDataReason;
    min_bills_per_period: number;
    min_selling_days_multi_day: number;
  };
  stockout_driver_count: number;
  stockout_items: InsightsItemBreakdown[];
  items: InsightsItemBreakdown[];
}

export interface InsightsDateRangePair {
  aFrom: string;
  aTo: string;
  bFrom: string;
  bTo: string;
}

function shiftIsoDay(isoDate: string, deltaDays: number): string {
  const [yStr, mStr, dStr] = isoDate.split('-');
  const dt = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr) + deltaDays));
  return dt.toISOString().slice(0, 10);
}

/**
 * Returns matched IST date range pairs for Day / Week / Month comparisons.
 *   - day: yesterday vs today
 *   - week: prior 7 days vs last 7 days (including today)
 *   - month: previous calendar month vs current month-to-date
 */
export function getInsightsComparisonRanges(
  mode: Exclude<InsightsMode, 'custom'>,
  now: Date = new Date()
): InsightsDateRangePair {
  const today = toIstDateString(now);

  if (mode === 'day') {
    const yesterday = shiftIsoDay(today, -1);
    return {
      aFrom: yesterday,
      aTo: yesterday,
      bFrom: today,
      bTo: today,
    };
  }

  if (mode === 'week') {
    return {
      aFrom: shiftIsoDay(today, -13),
      aTo: shiftIsoDay(today, -7),
      bFrom: shiftIsoDay(today, -6),
      bTo: today,
    };
  }

  // month: previous full calendar month vs current month-to-date
  const [yStr, mStr] = today.split('-');
  const year = Number(yStr);
  const month = Number(mStr); // 1-12
  const currentMonthStart = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;

  const prevMonthEndDate = new Date(Date.UTC(year, month - 1, 0));
  const prevMonthStartDate = new Date(Date.UTC(year, month - 2, 1));

  return {
    aFrom: prevMonthStartDate.toISOString().slice(0, 10),
    aTo: prevMonthEndDate.toISOString().slice(0, 10),
    bFrom: currentMonthStart,
    bTo: today,
  };
}

/**
 * Exact integer-paise quantity vs. price variance decomposition.
 *
 * Guarantees:
 *   - qty_effect_paise + price_effect_paise === delta_paise ALWAYS
 *   - When qty_a === 0 (new/returning item) or qty_b === 0 (dropped to zero),
 *     100% of delta_paise is attributed to qty_effect_paise and 0 to price_effect_paise.
 */
export function decomposeItemDelta(params: {
  qty_a: number;
  rev_a_paise: number;
  qty_b: number;
  rev_b_paise: number;
}): {
  delta_paise: number;
  delta_pct: number | null;
  avg_price_a_paise: number | null;
  avg_price_b_paise: number | null;
  qty_effect_paise: number;
  price_effect_paise: number;
} {
  const { qty_a, rev_a_paise, qty_b, rev_b_paise } = params;
  const delta_paise = rev_b_paise - rev_a_paise;
  const delta_pct = calcDeltaPercent(rev_a_paise, rev_b_paise);

  const avg_price_a_paise = qty_a > 0 ? Math.round(rev_a_paise / qty_a) : null;
  const avg_price_b_paise = qty_b > 0 ? Math.round(rev_b_paise / qty_b) : null;

  if (qty_a === 0 || qty_b === 0) {
    return {
      delta_paise,
      delta_pct,
      avg_price_a_paise,
      avg_price_b_paise,
      qty_effect_paise: delta_paise,
      price_effect_paise: 0,
    };
  }

  const avgPriceAExact = rev_a_paise / qty_a;
  const qty_effect_paise = Math.round((qty_b - qty_a) * avgPriceAExact);
  const price_effect_paise = delta_paise - qty_effect_paise;

  return {
    delta_paise,
    delta_pct,
    avg_price_a_paise,
    avg_price_b_paise,
    qty_effect_paise,
    price_effect_paise,
  };
}

/**
 * Evaluates whether there is too little data to explain sales changes reliably.
 */
export function evaluateLowData(params: {
  mode: InsightsMode;
  period_a_from: string;
  period_a_to: string;
  period_b_from: string;
  period_b_to: string;
  bill_count_a: number;
  bill_count_b: number;
  selling_days_a: number;
  selling_days_b: number;
}): {
  is_low_data: boolean;
  reason: LowDataReason;
  min_bills_per_period: number;
  min_selling_days_multi_day: number;
} {
  const isMultiDay =
    params.mode === 'week' ||
    params.mode === 'month' ||
    params.period_a_from !== params.period_a_to ||
    params.period_b_from !== params.period_b_to;

  if (params.bill_count_a === 0 && params.bill_count_b === 0) {
    return {
      is_low_data: true,
      reason: 'no_sales',
      min_bills_per_period: MIN_BILLS_PER_PERIOD,
      min_selling_days_multi_day: MIN_SELLING_DAYS_MULTI_DAY,
    };
  }

  if (
    params.bill_count_a < MIN_BILLS_PER_PERIOD ||
    params.bill_count_b < MIN_BILLS_PER_PERIOD
  ) {
    return {
      is_low_data: true,
      reason: 'few_bills',
      min_bills_per_period: MIN_BILLS_PER_PERIOD,
      min_selling_days_multi_day: MIN_SELLING_DAYS_MULTI_DAY,
    };
  }

  if (
    isMultiDay &&
    (params.selling_days_a < MIN_SELLING_DAYS_MULTI_DAY ||
      params.selling_days_b < MIN_SELLING_DAYS_MULTI_DAY)
  ) {
    return {
      is_low_data: true,
      reason: 'few_selling_days',
      min_bills_per_period: MIN_BILLS_PER_PERIOD,
      min_selling_days_multi_day: MIN_SELLING_DAYS_MULTI_DAY,
    };
  }

  return {
    is_low_data: false,
    reason: null,
    min_bills_per_period: MIN_BILLS_PER_PERIOD,
    min_selling_days_multi_day: MIN_SELLING_DAYS_MULTI_DAY,
  };
}

/**
 * Pure reference inputs mirroring public.get_sales_insights_comparison RPC.
 */
export interface PureInsightsBill {
  id: string;
  status: 'posted' | 'void';
  billed_at: string; // ISO timestamp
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
}

export interface PureInsightsProduct {
  id: string;
  name: string;
  name_ta: string;
  unit: string;
}

export interface PureInsightsStockState {
  product_id: string;
  has_tracked_stock: boolean; // has opening / purchase / adjust move
  hit_zero_in_b: boolean; // running balance hit <= 0 during Period B
  current_stock_qty: number;
}

function roundQty(qty: number): number {
  return Math.round(qty * 1000) / 1000;
}

function summarizePeriodBills(
  from: string,
  to: string,
  bills: readonly PureInsightsBill[]
): InsightsPeriodSummary {
  let gross = 0;
  let discounts = 0;
  let net = 0;
  let billCount = 0;
  let voidCount = 0;
  const days = new Set<string>();

  for (const bill of bills) {
    if (bill.status === 'void') {
      voidCount += 1;
      continue;
    }
    gross += bill.subtotal_paise;
    discounts += bill.discount_paise;
    net += bill.total_paise;
    billCount += 1;
    days.add(toIstDateString(new Date(bill.billed_at)));
  }

  return {
    from,
    to,
    gross_paise: gross,
    discounts_paise: discounts,
    net_paise: net,
    bill_count: billCount,
    void_bill_count: voidCount,
    selling_days: days.size,
  };
}

/**
 * Pure reference implementation mirroring public.get_sales_insights_comparison SQL RPC.
 * Guarantees exact reconciliation with computeShopReport / get_shop_report.
 */
export function computeSalesInsightsComparison(params: {
  mode: InsightsMode;
  period_a_from: string;
  period_a_to: string;
  period_b_from: string;
  period_b_to: string;
  bills_a: readonly PureInsightsBill[];
  bills_b: readonly PureInsightsBill[];
  products: readonly PureInsightsProduct[];
  stock_states?: readonly PureInsightsStockState[];
}): SalesInsightsComparison {
  const periodA = summarizePeriodBills(
    params.period_a_from,
    params.period_a_to,
    params.bills_a
  );
  const periodB = summarizePeriodBills(
    params.period_b_from,
    params.period_b_to,
    params.bills_b
  );

  const productMap = new Map<string, PureInsightsProduct>();
  for (const p of params.products) productMap.set(p.id, p);

  const stockMap = new Map<string, PureInsightsStockState>();
  for (const s of params.stock_states ?? []) stockMap.set(s.product_id, s);

  const agg = new Map<
    string,
    {
      product_id: string;
      name: string;
      name_ta: string;
      unit: string;
      qty_a: number;
      rev_a_paise: number;
      qty_b: number;
      rev_b_paise: number;
    }
  >();

  const accumulate = (
    bills: readonly PureInsightsBill[],
    bucket: 'a' | 'b'
  ) => {
    for (const bill of bills) {
      if (bill.status === 'void') continue;
      for (const item of bill.items) {
        const prod = productMap.get(item.product_id);
        let cur = agg.get(item.product_id);
        if (!cur) {
          cur = {
            product_id: item.product_id,
            name: prod?.name ?? item.name_snapshot,
            name_ta: prod?.name_ta ?? '',
            unit: prod?.unit ?? item.unit_snapshot,
            qty_a: 0,
            rev_a_paise: 0,
            qty_b: 0,
            rev_b_paise: 0,
          };
          agg.set(item.product_id, cur);
        }
        if (bucket === 'a') {
          cur.qty_a = roundQty(cur.qty_a + item.qty);
          cur.rev_a_paise += item.line_total_paise;
        } else {
          cur.qty_b = roundQty(cur.qty_b + item.qty);
          cur.rev_b_paise += item.line_total_paise;
        }
      }
    }
  };

  accumulate(params.bills_a, 'a');
  accumulate(params.bills_b, 'b');

  let itemsSumA = 0;
  let itemsSumB = 0;
  let totalQtyEffect = 0;
  let totalPriceEffect = 0;

  const allItems: InsightsItemBreakdown[] = [];

  for (const row of agg.values()) {
    if (
      row.rev_a_paise === 0 &&
      row.rev_b_paise === 0 &&
      row.qty_a === 0 &&
      row.qty_b === 0
    ) {
      continue;
    }

    const dec = decomposeItemDelta({
      qty_a: row.qty_a,
      rev_a_paise: row.rev_a_paise,
      qty_b: row.qty_b,
      rev_b_paise: row.rev_b_paise,
    });

    const st = stockMap.get(row.product_id);
    const hasTrackedStock = st?.has_tracked_stock ?? false;
    const hitZeroInB = st?.hit_zero_in_b ?? false;
    const currentStockQty = st?.current_stock_qty ?? 0;

    // Conservative anti-false-positive stock-out rules
    const stockoutFlagged =
      hasTrackedStock && (hitZeroInB || currentStockQty <= 0);
    const stockoutDriver = row.qty_b < row.qty_a && stockoutFlagged;

    itemsSumA += row.rev_a_paise;
    itemsSumB += row.rev_b_paise;
    totalQtyEffect += dec.qty_effect_paise;
    totalPriceEffect += dec.price_effect_paise;

    allItems.push({
      product_id: row.product_id,
      name: row.name,
      name_ta: row.name_ta,
      unit: row.unit,
      qty_a: row.qty_a,
      rev_a_paise: row.rev_a_paise,
      qty_b: row.qty_b,
      rev_b_paise: row.rev_b_paise,
      delta_paise: dec.delta_paise,
      delta_pct: dec.delta_pct,
      avg_price_a_paise: dec.avg_price_a_paise,
      avg_price_b_paise: dec.avg_price_b_paise,
      qty_effect_paise: dec.qty_effect_paise,
      price_effect_paise: dec.price_effect_paise,
      has_tracked_stock: hasTrackedStock,
      hit_zero_in_b: hitZeroInB,
      current_stock_qty: currentStockQty,
      stockout_flagged: stockoutFlagged,
      stockout_driver: stockoutDriver,
    });
  }

  allItems.sort(
    (x, y) =>
      Math.abs(y.delta_paise) - Math.abs(x.delta_paise) ||
      Math.max(y.rev_a_paise, y.rev_b_paise) - Math.max(x.rev_a_paise, x.rev_b_paise) ||
      x.name.localeCompare(y.name)
  );

  const stockoutItems = allItems
    .filter((i) => i.stockout_driver)
    .sort((x, y) => x.delta_paise - y.delta_paise || x.name.localeCompare(y.name))
    .slice(0, 15);

  const lowData = evaluateLowData({
    mode: params.mode,
    period_a_from: params.period_a_from,
    period_a_to: params.period_a_to,
    period_b_from: params.period_b_from,
    period_b_to: params.period_b_to,
    bill_count_a: periodA.bill_count,
    bill_count_b: periodB.bill_count,
    selling_days_a: periodA.selling_days,
    selling_days_b: periodB.selling_days,
  });

  return {
    mode: params.mode,
    period_a: periodA,
    period_b: periodB,
    delta_gross_paise: periodB.gross_paise - periodA.gross_paise,
    delta_discounts_paise: periodB.discounts_paise - periodA.discounts_paise,
    delta_net_paise: periodB.net_paise - periodA.net_paise,
    delta_net_pct: calcDeltaPercent(periodA.net_paise, periodB.net_paise),
    delta_bill_count: periodB.bill_count - periodA.bill_count,
    reconciliation: {
      items_sum_a_paise: itemsSumA,
      items_sum_b_paise: itemsSumB,
      total_qty_effect_paise: totalQtyEffect,
      total_price_effect_paise: totalPriceEffect,
      total_item_count: allItems.length,
    },
    low_data: lowData,
    stockout_driver_count: stockoutItems.length,
    stockout_items: stockoutItems,
    items: allItems.slice(0, 25),
  };
}

// ---------------------------------------------------------------------------
// Deterministic Offline-First Ready-Made Question Answers (EN & TA)
// ---------------------------------------------------------------------------
export type InsightQuestionId =
  | 'why_changed'
  | 'biggest_drops'
  | 'stockout_impact'
  | 'qty_vs_price'
  | 'top_gainers';

export const INSIGHT_QUESTIONS: readonly InsightQuestionId[] = [
  'why_changed',
  'biggest_drops',
  'stockout_impact',
  'qty_vs_price',
  'top_gainers',
] as const;

export interface InsightAnswer {
  headline: string;
  bullets: string[];
}

function itemDisplayName(item: InsightsItemBreakdown, locale: 'en' | 'ta'): string {
  return locale === 'ta' && item.name_ta ? item.name_ta : item.name;
}

function signedPaise(paise: number): string {
  return `${paise >= 0 ? '+' : ''}${formatPaise(paise)}`;
}

/**
 * Generates instant, strictly deterministic EN/TA answers from exact
 * SQL RPC or cached snapshot numbers. Works 100% offline with zero AI.
 */
export function answerInsightQuestion(
  questionId: InsightQuestionId,
  c: SalesInsightsComparison,
  locale: 'en' | 'ta'
): InsightAnswer {
  const pctSuffix = c.delta_net_pct !== null ? ` (${c.delta_net_pct >= 0 ? '+' : ''}${c.delta_net_pct}%)` : '';
  const drops = [...c.items]
    .filter((i) => i.delta_paise < 0)
    .sort((a, b) => a.delta_paise - b.delta_paise);
  const gains = [...c.items]
    .filter((i) => i.delta_paise > 0)
    .sort((a, b) => b.delta_paise - a.delta_paise);

  if (questionId === 'why_changed') {
    if (c.low_data.is_low_data) {
      return locale === 'ta'
        ? {
            headline: `இந்தக் காலத்திற்கு போதுமான தரவு இல்லை (A: ${c.period_a.bill_count} பில், B: ${c.period_b.bill_count} பில்).`,
            bullets: [
              `நிகர விற்பனை: ${formatPaise(c.period_a.net_paise)} → ${formatPaise(c.period_b.net_paise)} (${signedPaise(c.delta_net_paise)}${pctSuffix}).`,
              `குறைந்தது ஒவ்வொரு காலத்திலும் ${c.low_data.min_bills_per_period} பில்கள் இருந்தால் நம்பகமான மாற்றத்தைக் காட்டலாம்.`,
            ],
          }
        : {
            headline: `Too little data for a confident trend (A: ${c.period_a.bill_count} bills, B: ${c.period_b.bill_count} bills).`,
            bullets: [
              `Net sales: ${formatPaise(c.period_a.net_paise)} → ${formatPaise(c.period_b.net_paise)} (${signedPaise(c.delta_net_paise)}${pctSuffix}).`,
              `We need at least ${c.low_data.min_bills_per_period} posted bills per period to explain changes reliably.`,
            ],
          };
    }

    const dirTa = c.delta_net_paise >= 0 ? 'உயர்ந்துள்ளது' : 'குறைந்துள்ளது';
    const dirEn = c.delta_net_paise >= 0 ? 'rose' : 'dropped';
    const bullets: string[] = [];

    if (locale === 'ta') {
      bullets.push(
        `நிகர விற்பனை: ${formatPaise(c.period_a.net_paise)} → ${formatPaise(c.period_b.net_paise)} (${c.period_a.bill_count} → ${c.period_b.bill_count} பில்கள்).`
      );
      bullets.push(
        `அளவு மாற்றம்: ${signedPaise(c.reconciliation.total_qty_effect_paise)} · விலை மாற்றம்: ${signedPaise(c.reconciliation.total_price_effect_paise)}.`
      );
      if (c.delta_discounts_paise !== 0) {
        bullets.push(
          `தள்ளுபடி மாற்றம்: ${signedPaise(c.delta_discounts_paise)} (${formatPaise(c.period_a.discounts_paise)} → ${formatPaise(c.period_b.discounts_paise)}).`
        );
      }
      if (c.stockout_driver_count > 0) {
        bullets.push(
          `${c.stockout_driver_count} பொருட்களில் இருப்பு தீர்ந்ததால் விற்பனை குறைந்திருக்கலாம்.`
        );
      }
      return {
        headline: `நிகர விற்பனை ${signedPaise(c.delta_net_paise)}${pctSuffix} ${dirTa}.`,
        bullets,
      };
    }

    bullets.push(
      `Net sales: ${formatPaise(c.period_a.net_paise)} → ${formatPaise(c.period_b.net_paise)} (${c.period_a.bill_count} → ${c.period_b.bill_count} bills).`
    );
    bullets.push(
      `Quantity effect: ${signedPaise(c.reconciliation.total_qty_effect_paise)} · Price effect: ${signedPaise(c.reconciliation.total_price_effect_paise)}.`
    );
    if (c.delta_discounts_paise !== 0) {
      bullets.push(
        `Discounts changed by ${signedPaise(c.delta_discounts_paise)} (${formatPaise(c.period_a.discounts_paise)} → ${formatPaise(c.period_b.discounts_paise)}).`
      );
    }
    if (c.stockout_driver_count > 0) {
      bullets.push(
        `${c.stockout_driver_count} dropping item(s) hit zero/negative tracked stock during this period.`
      );
    }
    return {
      headline: `Net sales ${dirEn} by ${signedPaise(c.delta_net_paise)}${pctSuffix}.`,
      bullets,
    };
  }

  if (questionId === 'biggest_drops') {
    if (drops.length === 0) {
      return locale === 'ta'
        ? {
            headline: 'குறைந்த விற்பனை பொருட்கள் எதுவும் இல்லை.',
            bullets: ['ஒப்பிடப்பட்ட காலத்தில் எந்தப் பொருளும் முந்தைய காலத்தைவிடக் குறையவில்லை.'],
          }
        : {
            headline: 'No items dropped in this comparison.',
            bullets: ['Every sold item stayed flat or grew compared to Period A.'],
          };
    }

    const topDrops = drops.slice(0, 5);
    return {
      headline:
        locale === 'ta'
          ? `அதிகம் குறைந்த ${topDrops.length} பொருட்கள்`
          : `Top ${topDrops.length} dropping item(s)`,
      bullets: topDrops.map((item) => {
        const name = itemDisplayName(item, locale);
        const soNote = item.stockout_driver
          ? locale === 'ta'
            ? ' · இருப்பு தீர்ந்தது'
            : ' · stock-out'
          : '';
        return `${name}: ${signedPaise(item.delta_paise)} (${Number(item.qty_a)} → ${Number(item.qty_b)} ${item.unit})${soNote}`;
      }),
    };
  }

  if (questionId === 'stockout_impact') {
    if (c.stockout_items.length === 0) {
      return locale === 'ta'
        ? {
            headline: 'இருப்பு தீர்ந்ததால் விற்பனை குறைந்த பொருட்கள் கண்டறியப்படவில்லை.',
            bullets: [
              'தொடக்க இருப்பு/கொள்முதல் பதிவு செய்த பொருட்களில் விற்பனை குறைந்தபோது இருப்பு பூஜ்ஜியமாக மாறவில்லை.',
            ],
          }
        : {
            headline: 'No tracked stock-out drops detected.',
            bullets: [
              'Only items with tracked restocks (opening/purchase/adjust) that fell to ≤ 0 during Period B with lower sales are flagged.',
            ],
          };
    }

    return {
      headline:
        locale === 'ta'
          ? `${c.stockout_items.length} பொருட்கள் இருப்பு தீர்ந்ததால் பாதிக்கப்பட்டுள்ளன`
          : `${c.stockout_items.length} item(s) dropped alongside tracked stock-outs`,
      bullets: c.stockout_items.slice(0, 5).map((item) => {
        const name = itemDisplayName(item, locale);
        return locale === 'ta'
          ? `${name}: ${signedPaise(item.delta_paise)} (${Number(item.qty_a)} → ${Number(item.qty_b)} ${item.unit}, தற்போதைய இருப்பு: ${Number(item.current_stock_qty)} ${item.unit})`
          : `${name}: ${signedPaise(item.delta_paise)} (${Number(item.qty_a)} → ${Number(item.qty_b)} ${item.unit}, current stock: ${Number(item.current_stock_qty)} ${item.unit})`;
      }),
    };
  }

  if (questionId === 'qty_vs_price') {
    const qtyEff = c.reconciliation.total_qty_effect_paise;
    const priceEff = c.reconciliation.total_price_effect_paise;
    const driverIsQty = Math.abs(qtyEff) >= Math.abs(priceEff);
    const itemsTotalDelta = c.reconciliation.items_sum_b_paise - c.reconciliation.items_sum_a_paise;

    if (locale === 'ta') {
      return {
        headline: driverIsQty
          ? `முக்கிய காரணம்: அளவு மாற்றம் (${signedPaise(qtyEff)})`
          : `முக்கிய காரணம்: விலை மாற்றம் (${signedPaise(priceEff)})`,
        bullets: [
          `பொருட்கள் மொத்த மாற்றம் (தள்ளுபடிக்கு முன்): ${signedPaise(itemsTotalDelta)}.`,
          `அளவு விளைவு: ${signedPaise(qtyEff)} · விலை விளைவு: ${signedPaise(priceEff)}.`,
          `புதிய/முழுவதும் நின்ற பொருட்களின் முழு மாற்றமும் அளவு விளைவில் சேர்க்கப்படுகிறது.`,
        ],
      };
    }

    return {
      headline: driverIsQty
        ? `Main driver: Quantity shift (${signedPaise(qtyEff)})`
        : `Main driver: Price shift (${signedPaise(priceEff)})`,
      bullets: [
        `Gross item sales change (before bill discounts): ${signedPaise(itemsTotalDelta)}.`,
        `Quantity effect: ${signedPaise(qtyEff)} · Price effect: ${signedPaise(priceEff)}.`,
        `New/returning items and items dropping to zero are attributed 100% to quantity effect.`,
      ],
    };
  }

  // top_gainers
  if (gains.length === 0) {
    return locale === 'ta'
      ? {
          headline: 'உயர்ந்த விற்பனை பொருட்கள் எதுவும் இல்லை.',
          bullets: ['ஒப்பிடப்பட்ட காலத்தில் எந்தப் பொருளும் முந்தைய காலத்தைவிடக் கூடவில்லை.'],
        }
      : {
          headline: 'No items grew in this comparison.',
          bullets: ['No sold items exceeded Period A revenue in Period B.'],
        };
  }

  const topGains = gains.slice(0, 5);
  return {
    headline:
      locale === 'ta'
        ? `அதிகம் உயர்ந்த ${topGains.length} பொருட்கள்`
        : `Top ${topGains.length} growing item(s)`,
    bullets: topGains.map((item) => {
      const name = itemDisplayName(item, locale);
      const pct = item.delta_pct !== null ? ` (+${item.delta_pct}%)` : '';
      return `${name}: ${signedPaise(item.delta_paise)}${pct} (${Number(item.qty_a)} → ${Number(item.qty_b)} ${item.unit})`;
    }),
  };
}
