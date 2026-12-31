import { describe, expect, it } from 'vitest';
import {
  buildLocalOfferDraft,
  buildOfferWhatsAppUrl,
  calcDeltaPercent,
  computeBarWidths,
  matchVoiceCandidates,
  parseBillOcrDraft,
  type MatchableProduct,
} from '../../src/lib/ai';

const products: MatchableProduct[] = [
  { id: 'p-rice', name: 'Ponni Rice', name_ta: 'பொன்னி அரிசி', unit: 'kg', price_paise: 6200 },
  { id: 'p-oil', name: 'Groundnut Oil', name_ta: 'கடலை எண்ணெய்', unit: 'l', price_paise: 19000 },
  { id: 'p-dal', name: 'Toor Dal', name_ta: 'துவரம் பருப்பு', unit: 'kg', price_paise: 14500 },
  { id: 'p-soap', name: 'Bath Soap', name_ta: 'குளியல் சோப்பு', unit: 'pcs', price_paise: 4000 },
];

describe('parseBillOcrDraft', () => {
  it('validates and normalizes valid OCR JSON draft into numeric(12,3) qty and integer paise', () => {
    const draft = parseBillOcrDraft({
      supplier_name: 'Kaveri Wholesale',
      invoice_no: 'INV-902',
      items: [
        { name: 'Ponni Rice', qty: '25.5', unit: 'kg', unit_cost_paise: '5200.4' },
        { name: 'Bath Soap', qty: 10, unit: 'pcs', unit_cost_paise: 2950 },
      ],
    });

    expect(draft.supplier_name).toBe('Kaveri Wholesale');
    expect(draft.invoice_no).toBe('INV-902');
    expect(draft.items).toEqual([
      { name: 'Ponni Rice', qty: 25.5, unit: 'kg', unit_cost_paise: 5200 },
      { name: 'Bath Soap', qty: 10, unit: 'pcs', unit_cost_paise: 2950 },
    ]);
  });

  it('rejects malformed OCR payloads with negative costs or zero qty', () => {
    expect(() =>
      parseBillOcrDraft({
        items: [{ name: 'Rice', qty: 0, unit_cost_paise: 5000 }],
      })
    ).toThrow();

    expect(() =>
      parseBillOcrDraft({
        items: [{ name: 'Rice', qty: 2, unit_cost_paise: -100 }],
      })
    ).toThrow();
  });
});

describe('matchVoiceCandidates', () => {
  it('matches English and Tamil phrases with loose quantities', () => {
    const res = matchVoiceCandidates('2 ponni rice, half groundnut oil, 250g toor dal', products);
    expect(res).toHaveLength(3);
    expect(res[0]?.product.id).toBe('p-rice');
    expect(res[0]?.qty).toBe(2);
    expect(res[1]?.product.id).toBe('p-oil');
    expect(res[1]?.qty).toBe(0.5);
    expect(res[2]?.product.id).toBe('p-dal');
    expect(res[2]?.qty).toBe(0.25);

    const taRes = matchVoiceCandidates('அரை பொன்னி அரிசி மற்றும் 2 குளியல் சோப்பு', products);
    expect(taRes).toHaveLength(2);
    expect(taRes[0]?.product.id).toBe('p-rice');
    expect(taRes[0]?.qty).toBe(0.5);
    expect(taRes[1]?.product.id).toBe('p-soap');
    expect(taRes[1]?.qty).toBe(2);
  });

  it('returns empty array on blank or unrelated transcripts', () => {
    expect(matchVoiceCandidates('', products)).toEqual([]);
    expect(matchVoiceCandidates('hello world', products)).toEqual([]);
  });
});

describe('sales comparison chart math', () => {
  it('computes delta percentages and clamped bar widths cleanly', () => {
    expect(calcDeltaPercent(10000, 7500)).toBe(-25);
    expect(calcDeltaPercent(10000, 12500)).toBe(25);
    expect(calcDeltaPercent(0, 5000)).toBeNull();

    expect(computeBarWidths(5000, 10000, 10000)).toEqual({ aPct: 50, bPct: 100 });
    expect(computeBarWidths(0, 0, 0)).toEqual({ aPct: 0, bPct: 0 });
  });

  it('encodes WhatsApp offer draft URLs safely', () => {
    const url = buildOfferWhatsAppUrl('*Pongal Special*\nபொன்னி அரிசி ₹62');
    expect(url.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(url.replace('https://wa.me/?text=', ''))).toContain('பொன்னி அரிசி');
  });

  it('builds EN, TA, and Bilingual local offer drafts with strict public-field-only projection', () => {
    // Deliberately attach sensitive fields at runtime to confirm projection strips them
    const unsafeProduct = {
      id: 'p-rice',
      name: 'Ponni Rice',
      name_ta: 'பொன்னி அரிசி',
      unit: 'kg',
      price_paise: 6200,
      cost_paise: 4800,
      stock_qty: 14,
      customer_name: 'Secret Customer',
      customer_phone: '9876543210',
    };

    const enDraft = buildLocalOfferDraft({
      shop: {
        name: 'Kaveri Stores',
        slug: 'kaveri-stores',
        hours: '7 AM - 9 PM',
        address: 'Main Road, Madurai',
        public_page_on: true,
      },
      occasion: 'Pongal Special',
      language: 'en',
      products: [unsafeProduct],
      promoNote: 'Free delivery within 2 km',
      origin: 'https://kadaibook.sec24ci016.workers.dev',
    });

    expect(enDraft).toContain('Ponni Rice: ₹62/kg');
    expect(enDraft).toContain('https://kadaibook.sec24ci016.workers.dev/s/kaveri-stores');
    expect(enDraft).toContain('Free delivery within 2 km');
    expect(enDraft).not.toContain('48');
    expect(enDraft).not.toContain('cost');
    expect(enDraft).not.toContain('14');
    expect(enDraft).not.toContain('stock');
    expect(enDraft).not.toContain('Secret Customer');
    expect(enDraft).not.toContain('9876543210');

    const taDraft = buildLocalOfferDraft({
      shop: {
        name: 'காவேரி ஸ்டோர்ஸ்',
        slug: 'kaveri-stores',
        hours: '7 AM - 9 PM',
        public_page_on: false,
      },
      occasion: 'பொங்கல் சிறப்பு',
      language: 'ta',
      products: [unsafeProduct],
      origin: 'https://kadaibook.sec24ci016.workers.dev',
    });

    expect(taDraft).toContain('பொன்னி அரிசி: ₹62/kg');
    expect(taDraft).toContain('நேரம்: 7 AM - 9 PM');
    expect(taDraft).not.toContain('/s/kaveri-stores');

    const biDraft = buildLocalOfferDraft({
      shop: { name: 'Kaveri Stores', slug: 'kaveri-stores', public_page_on: false },
      occasion: 'Weekend Offer',
      language: 'bilingual',
      products: [unsafeProduct],
      origin: 'https://kadaibook.sec24ci016.workers.dev',
    });

    expect(biDraft).toContain('பொன்னி அரிசி (Ponni Rice): ₹62/kg');
    expect(biDraft).not.toContain('/s/kaveri-stores');
  });
});
