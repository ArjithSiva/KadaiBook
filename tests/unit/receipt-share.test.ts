import { describe, expect, it } from 'vitest';
import {
  buildReceiptWhatsAppUrl,
  formatReceiptMessage,
} from '../../src/lib/receiptShare';

describe('receiptShare', () => {
  it('formats an English itemized receipt with discount, payment mode, and UPI ID', () => {
    const msg = formatReceiptMessage({
      shopName: 'Sri Lakshmi Stores',
      billNumber: 'A-0042',
      items: [
        { name: 'Ponni Rice', qty: 2, unit: 'kg', lineTotalPaise: 12400 },
        { name: 'Toor Dal', qty: 1, unit: 'kg', lineTotalPaise: 14500 },
      ],
      discountPaise: 900,
      totalPaise: 26000,
      paymentSummary: 'UPI ₹260.00',
      upiId: 'srilakshmi@upi',
      locale: 'en',
    });

    expect(msg).toContain('*Sri Lakshmi Stores*');
    expect(msg).toContain('Bill #A-0042');
    expect(msg).toContain('Ponni Rice (2 kg) — ₹124');
    expect(msg).toContain('Discount: -₹9');
    expect(msg).toContain('*Total: ₹260*');
    expect(msg).toContain('Paid: UPI ₹260.00');
    expect(msg).toContain('UPI: srilakshmi@upi');
  });

  it('formats a Tamil itemized receipt', () => {
    const msg = formatReceiptMessage({
      shopName: 'ஸ்ரீ லட்சுமி ஸ்டோர்ஸ்',
      billNumber: 'A-0043',
      items: [{ name: 'பொன்னி அரிசி', qty: 1, unit: 'kg', lineTotalPaise: 6200 }],
      totalPaise: 6200,
      paymentSummary: 'CASH ₹62.00',
      locale: 'ta',
    });

    expect(msg).toContain('பில் #A-0043');
    expect(msg).toContain('*மொத்தம்: ₹62*');
    expect(msg).toContain('செலுத்தியது: CASH ₹62.00');
    expect(msg).toContain('நன்றி! மீண்டும் வருக.');
  });

  it('builds a WhatsApp wa.me URL with normalized Indian phone number', () => {
    const url = buildReceiptWhatsAppUrl({
      shopName: 'Kadai',
      billNumber: 'A-0001',
      items: [{ name: 'Tea', qty: 1, unit: 'pcs', lineTotalPaise: 1000 }],
      totalPaise: 1000,
      customerPhone: '98401 23456',
      locale: 'en',
    });

    expect(url.startsWith('https://wa.me/919840123456?text=')).toBe(true);
    expect(decodeURIComponent(url)).toContain('Bill #A-0001');
  });
});
