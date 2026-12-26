import { describe, expect, it } from 'vitest';
import en from '../../src/i18n/en.json';
import ta from '../../src/i18n/ta.json';
import { buildWhatsAppPublicOrderUrl } from '../../src/lib/whatsapp';

function flattenKeys(obj: Record<string, unknown>, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      Object.assign(out, flattenKeys(val as Record<string, unknown>, full));
    } else {
      out[full] = String(val ?? '');
    }
  }
  return out;
}

describe('i18n en/ta parity', () => {
  it('has identical keys in en.json and ta.json with no empty values', () => {
    const enFlat = flattenKeys(en as Record<string, unknown>);
    const taFlat = flattenKeys(ta as Record<string, unknown>);

    const enKeys = Object.keys(enFlat).sort();
    const taKeys = Object.keys(taFlat).sort();

    expect(taKeys).toEqual(enKeys);

    for (const key of enKeys) {
      expect(enFlat[key]?.trim().length, `empty en key: ${key}`).toBeGreaterThan(0);
      expect(taFlat[key]?.trim().length, `empty ta key: ${key}`).toBeGreaterThan(0);
    }
  });
});

describe('buildWhatsAppPublicOrderUrl', () => {
  it('formats English and Tamil public WhatsApp orders cleanly', () => {
    const enUrl = buildWhatsAppPublicOrderUrl({
      shopName: 'Sri Lakshmi Stores',
      shopPhone: '9840123456',
      items: [
        { name: 'Ponni Rice', qty: 2, unit: 'kg', pricePaise: 6200 },
        { name: 'Soap', qty: 1, unit: 'pcs', pricePaise: 4000 },
      ],
      customerNote: 'Call before delivery',
      locale: 'en',
    });

    expect(enUrl.startsWith('https://wa.me/919840123456?text=')).toBe(true);
    const decodedEn = decodeURIComponent(enUrl.split('?text=')[1] ?? '');
    expect(decodedEn).toContain('Ponni Rice (2 kg) — ₹124');
    expect(decodedEn).toContain('Estimated Total: ₹164');
    expect(decodedEn).toContain('Call before delivery');

    const taUrl = buildWhatsAppPublicOrderUrl({
      shopName: 'ஸ்ரீ லட்சுமி',
      shopPhone: '9840123456',
      items: [{ name: 'பொன்னி அரிசி', qty: 1, unit: 'kg', pricePaise: 6200 }],
      locale: 'ta',
    });
    const decodedTa = decodeURIComponent(taUrl.split('?text=')[1] ?? '');
    expect(decodedTa).toContain('பொன்னி அரிசி (1 kg) — ₹62');
    expect(decodedTa).toContain('மதிப்பிடப்பட்ட மொத்தம்: ₹62');
  });
});
