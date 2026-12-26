import { describe, expect, it } from 'vitest';
import {
  calcBillTotalPaise,
  calcDiscountPaise,
  calcLineTotalPaise,
  calcSubtotalPaise,
  formatPaise,
  normalizeQty,
  rupeesToPaise,
  validateSplitPayments,
} from '../../src/lib/money';

describe('money helpers (integer paise)', () => {
  it('converts rupees to exact integer paise', () => {
    expect(rupeesToPaise(62)).toBe(6200);
    expect(rupeesToPaise('148.50')).toBe(14850);
    expect(rupeesToPaise('19.99')).toBe(1999);
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30);
  });

  it('calculates loose quantities without floating-point drift', () => {
    // 0.250 kg of ₹148.00/kg toor dal = ₹37.00
    expect(calcLineTotalPaise(14800, 0.25)).toBe(3700);
    // 0.333 kg of ₹100.00/kg = 3330 paise (₹33.30)
    expect(calcLineTotalPaise(10000, 0.333)).toBe(3330);
    // Half-up rounding: 0.333 * 1001 = 333.333 → 333 paise
    expect(calcLineTotalPaise(1001, 0.333)).toBe(333);
    // 0.500 kg of ₹62.55/kg = 3127.5 → 3128 paise (half-up)
    expect(calcLineTotalPaise(6255, 0.5)).toBe(3128);
    expect(normalizeQty(0.2504)).toBe(0.25);
  });

  it('calculates subtotal, flat discount, percentage discount, and bill total', () => {
    const subtotal = calcSubtotalPaise([
      calcLineTotalPaise(6200, 2), // ₹124.00
      calcLineTotalPaise(14800, 0.25), // ₹37.00
      calcLineTotalPaise(3600, 3), // ₹108.00
    ]);
    expect(subtotal).toBe(26900); // ₹269.00

    expect(calcDiscountPaise(subtotal, { type: 'none' })).toBe(0);
    expect(calcDiscountPaise(subtotal, { type: 'flat', amountPaise: 900 })).toBe(900);
    // Clamps flat discount to subtotal
    expect(calcDiscountPaise(subtotal, { type: 'flat', amountPaise: 99999 })).toBe(26900);
    // 10% of 26900 = 2690
    expect(calcDiscountPaise(subtotal, { type: 'percent', percent: 10 })).toBe(2690);
    expect(calcBillTotalPaise(subtotal, 900)).toBe(26000);
  });

  it('validates split payments and enforces customer on credit', () => {
    const total = 26000;

    // Exact cash + UPI split
    expect(
      validateSplitPayments(
        total,
        [
          { mode: 'cash', amountPaise: 10000 },
          { mode: 'upi', amountPaise: 16000 },
        ],
        null
      )
    ).toEqual({ valid: true, sumPaise: 26000, creditPaise: 0 });

    // Credit without customer is rejected
    const noCust = validateSplitPayments(
      total,
      [
        { mode: 'cash', amountPaise: 6000 },
        { mode: 'credit', amountPaise: 20000 },
      ],
      null
    );
    expect(noCust.valid).toBe(false);

    // Credit with customer passes
    expect(
      validateSplitPayments(
        total,
        [
          { mode: 'cash', amountPaise: 6000 },
          { mode: 'credit', amountPaise: 20000 },
        ],
        'cust-uuid-1'
      )
    ).toEqual({ valid: true, sumPaise: 26000, creditPaise: 20000 });

    // Mismatched sum rejected
    const mismatch = validateSplitPayments(
      total,
      [{ mode: 'cash', amountPaise: 25999 }],
      null
    );
    expect(mismatch.valid).toBe(false);
  });

  it('formats paise with Indian rupee grouping', () => {
    expect(formatPaise(0)).toBe('₹0');
    expect(formatPaise(0, { alwaysShowPaise: true })).toBe('₹0.00');
    expect(formatPaise(234500)).toBe('₹2,345');
    expect(formatPaise(12345650)).toBe('₹1,23,456.50');
    expect(formatPaise(-50000)).toBe('-₹500');
  });

  it('handles zero-discount, 100%-discount, and negative-discount/split edge cases', () => {
    expect(calcDiscountPaise(0, { type: 'percent', percent: 50 })).toBe(0);
    expect(calcDiscountPaise(5000, { type: 'percent', percent: 100 })).toBe(5000);
    expect(calcBillTotalPaise(5000, 5000)).toBe(0);
    expect(() => calcDiscountPaise(5000, { type: 'percent', percent: 105 })).toThrow();
    expect(() => calcDiscountPaise(5000, { type: 'flat', amountPaise: -10 })).toThrow();
    expect(validateSplitPayments(5000, [], null).valid).toBe(false);
    expect(validateSplitPayments(5000, [{ mode: 'cash', amountPaise: -100 }], null).valid).toBe(false);
  });
});
