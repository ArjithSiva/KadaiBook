/**
 * Pure integer paise math helpers for KadaiBook.
 * All monetary amounts are stored and calculated as integer paise (₹1 = 100 paise).
 * Quantities are numeric(12,3) (e.g., 0.250 kg, 0.333 kg).
 */

export type DiscountInput =
  | { type: 'none' }
  | { type: 'flat'; amountPaise: number }
  | { type: 'percent'; percent: number };

export interface PaymentSplit {
  mode: 'cash' | 'upi' | 'credit';
  amountPaise: number;
}

export function assertSafePaise(value: number, label = 'amount'): number {
  if (!Number.isInteger(value) || !Number.isSafeInteger(value)) {
    throw new Error(`${label} must be a safe integer in paise, got ${value}`);
  }
  return value;
}

/**
 * Convert a rupee string or number (e.g. "62.50" or 62.5) to integer paise.
 */
export function rupeesToPaise(input: string | number): number {
  const num = typeof input === 'number' ? input : Number(input.trim());
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid rupee amount: ${input}`);
  }
  return Math.round(num * 100);
}

/**
 * Normalize a quantity to numeric(12,3) (3 decimal places).
 */
export function normalizeQty(qty: number): number {
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error(`Quantity must be positive, got ${qty}`);
  }
  return Math.round(qty * 1000) / 1000;
}

/**
 * Calculate line total in integer paise using exact milli-unit arithmetic
 * to avoid floating-point drift on loose quantities (e.g. 0.250 kg, 0.333 kg).
 */
export function calcLineTotalPaise(pricePaise: number, qty: number): number {
  assertSafePaise(pricePaise, 'pricePaise');
  if (pricePaise < 0) {
    throw new Error(`pricePaise cannot be negative, got ${pricePaise}`);
  }
  const milliQty = Math.round(normalizeQty(qty) * 1000);
  // Half-up rounding matching Postgres round(numeric) for positive amounts.
  return Math.floor((pricePaise * milliQty + 500) / 1000);
}

/**
 * Sum line totals into a bill subtotal (integer paise).
 */
export function calcSubtotalPaise(lineTotals: readonly number[]): number {
  let sum = 0;
  for (const amount of lineTotals) {
    assertSafePaise(amount, 'lineTotalPaise');
    if (amount < 0) {
      throw new Error(`Line total cannot be negative, got ${amount}`);
    }
    sum += amount;
  }
  return assertSafePaise(sum, 'subtotalPaise');
}

/**
 * Calculate discount in integer paise, clamped to [0, subtotalPaise].
 */
export function calcDiscountPaise(
  subtotalPaise: number,
  discount: DiscountInput
): number {
  assertSafePaise(subtotalPaise, 'subtotalPaise');
  if (subtotalPaise < 0) {
    throw new Error(`subtotalPaise cannot be negative, got ${subtotalPaise}`);
  }

  if (discount.type === 'none') {
    return 0;
  }

  if (discount.type === 'flat') {
    assertSafePaise(discount.amountPaise, 'discount.amountPaise');
    if (discount.amountPaise < 0) {
      throw new Error('Flat discount cannot be negative');
    }
    return Math.min(discount.amountPaise, subtotalPaise);
  }

  if (!Number.isFinite(discount.percent) || discount.percent < 0 || discount.percent > 100) {
    throw new Error(`Percentage discount must be between 0 and 100, got ${discount.percent}`);
  }
  const raw = Math.round((subtotalPaise * discount.percent) / 100);
  return Math.min(raw, subtotalPaise);
}

/**
 * Calculate net payable bill total in integer paise.
 */
export function calcBillTotalPaise(
  subtotalPaise: number,
  discountPaise: number
): number {
  assertSafePaise(subtotalPaise, 'subtotalPaise');
  assertSafePaise(discountPaise, 'discountPaise');
  if (discountPaise < 0 || discountPaise > subtotalPaise) {
    throw new Error('Discount must be between 0 and subtotal');
  }
  return subtotalPaise - discountPaise;
}

/**
 * Validate split payments sum to the exact bill total.
 * Credit payments require a customerId.
 */
export function validateSplitPayments(
  totalPaise: number,
  payments: readonly PaymentSplit[],
  customerId: string | null
): { valid: boolean; reason?: string; sumPaise: number; creditPaise: number } {
  assertSafePaise(totalPaise, 'totalPaise');

  if (payments.length === 0) {
    return { valid: false, reason: 'At least one payment is required', sumPaise: 0, creditPaise: 0 };
  }

  let sumPaise = 0;
  let creditPaise = 0;

  for (const p of payments) {
    if (!Number.isInteger(p.amountPaise) || p.amountPaise <= 0) {
      return {
        valid: false,
        reason: 'Payment amounts must be positive integer paise',
        sumPaise,
        creditPaise,
      };
    }
    sumPaise += p.amountPaise;
    if (p.mode === 'credit') {
      creditPaise += p.amountPaise;
    }
  }

  if (sumPaise !== totalPaise) {
    return {
      valid: false,
      reason: `Payments (${formatPaise(sumPaise)}) must equal bill total (${formatPaise(totalPaise)})`,
      sumPaise,
      creditPaise,
    };
  }

  if (creditPaise > 0 && !customerId) {
    return {
      valid: false,
      reason: 'Select a customer for credit payments',
      sumPaise,
      creditPaise,
    };
  }

  return { valid: true, sumPaise, creditPaise };
}

/**
 * Format integer paise into Indian rupee string (e.g. 123450 → "₹1,234.50").
 */
export function formatPaise(paise: number, options?: { alwaysShowPaise?: boolean }): string {
  assertSafePaise(paise, 'paise');
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const rem = abs % 100;
  const formatted = new Intl.NumberFormat('en-IN').format(rupees);
  const sign = paise < 0 ? '-' : '';
  if (rem === 0 && !options?.alwaysShowPaise) {
    return `${sign}₹${formatted}`;
  }
  return `${sign}₹${formatted}.${String(rem).padStart(2, '0')}`;
}
