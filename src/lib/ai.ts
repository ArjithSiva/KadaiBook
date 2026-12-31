import { z } from 'zod';
import { formatPaise, normalizeQty } from './money';

// ---------------------------------------------------------------------------
// 1. Supplier Bill OCR Draft (strict Zod validation & sanitization)
// ---------------------------------------------------------------------------
export const billOcrItemSchema = z.object({
  name: z.string().trim().min(1).max(160),
  qty: z.coerce.number().finite().positive().max(100000),
  unit: z.string().trim().min(1).max(24).default('pcs'),
  unit_cost_paise: z.coerce.number().finite().nonnegative().max(100_000_000),
});

export const billOcrDraftSchema = z.object({
  supplier_name: z.string().trim().max(160).nullable().optional().default(null),
  invoice_no: z.string().trim().max(80).nullable().optional().default(null),
  items: z.array(billOcrItemSchema).max(100).default([]),
});

export interface ParsedBillOcrItem {
  name: string;
  qty: number;
  unit: string;
  unit_cost_paise: number;
}

export interface ParsedBillOcrDraft {
  supplier_name: string | null;
  invoice_no: string | null;
  items: ParsedBillOcrItem[];
}

/**
 * Safely parse and normalize an untrusted OCR JSON payload from Gemini.
 * Rounds quantities to numeric(12,3) and unit costs to integer paise.
 */
export function parseBillOcrDraft(raw: unknown): ParsedBillOcrDraft {
  const parsed = billOcrDraftSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error('Could not read valid items from the supplier bill photo.');
  }

  return {
    supplier_name: parsed.data.supplier_name || null,
    invoice_no: parsed.data.invoice_no || null,
    items: parsed.data.items.map((item) => ({
      name: item.name,
      qty: normalizeQty(item.qty),
      unit: item.unit,
      unit_cost_paise: Math.round(item.unit_cost_paise),
    })),
  };
}

// ---------------------------------------------------------------------------
// 2. Voice Billing Transcript -> Deterministic Fuzzy Product/Qty Matching
// ---------------------------------------------------------------------------
export interface MatchableProduct {
  id: string;
  name: string;
  name_ta: string;
  unit: string;
  price_paise: number;
}

export interface VoiceCandidate {
  id: string;
  product: MatchableProduct;
  qty: number;
  matchedText: string;
}

const FRACTION_WORDS: Record<string, number> = {
  half: 0.5,
  quarter: 0.25,
  ara: 0.5,
  arai: 0.5,
  அரை: 0.5,
  kaal: 0.25,
  கால்: 0.25,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  ஒன்று: 1,
  ஒரு: 1,
  இரண்டு: 2,
  மூன்று: 3,
};

function extractQtyFromPhrase(phrase: string): number {
  const numMatch = phrase.match(/(\d+(?:\.\d{1,3})?)/);
  if (numMatch?.[1]) {
    const val = Number(numMatch[1]);
    if (Number.isFinite(val) && val > 0) {
      if (/(?:\d|\s)(g|gm|gram|grams|ml|கிராம்|மில்லி)\b/i.test(phrase) && val >= 50) {
        return Math.round((val / 1000) * 1000) / 1000;
      }
      return normalizeQty(val);
    }
  }

  const lower = phrase.toLowerCase();
  for (const [word, qty] of Object.entries(FRACTION_WORDS)) {
    if (lower.includes(word)) return qty;
  }

  return 1;
}

function scoreProductMatch(phrase: string, product: MatchableProduct): number {
  const p = phrase.toLowerCase();
  const en = product.name.toLowerCase().trim();
  const ta = product.name_ta.toLowerCase().trim();

  if (en && p.includes(en)) return en.length + 10;
  if (ta && p.includes(ta)) return ta.length + 10;

  const tokens = p
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  let score = 0;
  for (const tok of tokens) {
    if (en && en.includes(tok)) score += tok.length;
    if (ta && ta.includes(tok)) score += tok.length;
  }
  return score;
}

/**
 * Splits a Tamil/English voice transcript on commas / "and" / "மற்றும்"
 * and matches each phrase deterministically to the best shop product.
 * Never mutates prices or adds directly to cart without confirmation.
 */
export function matchVoiceCandidates(
  transcript: string,
  products: readonly MatchableProduct[]
): VoiceCandidate[] {
  const cleaned = transcript.trim();
  if (!cleaned || products.length === 0) return [];

  const segments = cleaned
    .split(/,|;|\band\b|\s+மற்றும்\s+|\+/gi)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const candidates: VoiceCandidate[] = [];
  for (const seg of segments) {
    let bestProduct: MatchableProduct | null = null;
    let bestScore = 0;

    for (const prod of products) {
      const score = scoreProductMatch(seg, prod);
      if (score > bestScore) {
        bestScore = score;
        bestProduct = prod;
      }
    }

    if (bestProduct && bestScore >= 3) {
      candidates.push({
        id: `${bestProduct.id}-${candidates.length}`,
        product: bestProduct,
        qty: extractQtyFromPhrase(seg),
        matchedText: seg,
      });
    }
  }

  return candidates;
}

// ---------------------------------------------------------------------------
// 3. Sales Comparison Math & Chart Scaling (matches compare_item_sales RPC)
// ---------------------------------------------------------------------------
export interface SalesCompareItem {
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
}

export interface SalesComparison {
  period_a: { from: string; to: string; total_paise: number; bill_count: number };
  period_b: { from: string; to: string; total_paise: number; bill_count: number };
  delta_paise: number;
  delta_pct: number | null;
  items: SalesCompareItem[];
}

export function calcDeltaPercent(basePaise: number, currentPaise: number): number | null {
  if (basePaise === 0) return null;
  return Math.round(((currentPaise - basePaise) / basePaise) * 1000) / 10;
}

export function computeBarWidths(
  revAPaise: number,
  revBPaise: number,
  maxPaise: number
): { aPct: number; bPct: number } {
  const denom = maxPaise > 0 ? maxPaise : 1;
  return {
    aPct: Math.min(100, Math.max(0, Math.round((revAPaise / denom) * 1000) / 10)),
    bPct: Math.min(100, Math.max(0, Math.round((revBPaise / denom) * 1000) / 10)),
  };
}

// ---------------------------------------------------------------------------
// 4. Offer & Festival WhatsApp Post Presets
// ---------------------------------------------------------------------------
export const FESTIVAL_PRESETS = [
  { id: 'pongal', en: 'Pongal Special', ta: 'பொங்கல் சிறப்பு' },
  { id: 'deepavali', en: 'Deepavali Offer', ta: 'தீபாவளி சலுகை' },
  { id: 'tamil_new_year', en: 'Tamil New Year', ta: 'தமிழ் புத்தாண்டு' },
  { id: 'aadi_sale', en: 'Aadi Sale', ta: 'ஆடி தள்ளுபடி' },
  { id: 'weekend', en: 'Weekend Offer', ta: 'வார இறுதி சலுகை' },
  { id: 'custom', en: 'Custom Occasion', ta: 'தனிப்பயன்' },
] as const;

export function buildOfferWhatsAppUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text.trim())}`;
}

export interface OfferDraftPublicShop {
  name: string;
  slug?: string | null;
  hours?: string | null;
  address?: string | null;
  public_page_on?: boolean | null;
}

export interface OfferDraftPublicProduct {
  id: string;
  name: string;
  name_ta: string;
  unit: string;
  price_paise: number;
}

/**
 * Pure local offer draft builder with strict public-field-only projection.
 * Accepts/projects only shop name, hours, address, public slug (when enabled),
 * and product name/unit/selling price. Never reads or emits cost price,
 * stock counts, profit margins, or customer data.
 */
export function buildLocalOfferDraft(params: {
  shop: OfferDraftPublicShop;
  occasion: string;
  language: 'ta' | 'en' | 'bilingual';
  products: readonly OfferDraftPublicProduct[];
  promoNote?: string | undefined;
  origin?: string | undefined;
}): string {
  const shopName = params.shop.name.trim() || 'KadaiBook Shop';
  const occasion = params.occasion.trim() || 'Special Offer';
  const promo = params.promoNote?.trim() ?? '';

  const lines: string[] = [`*${shopName} — ${occasion}*`, ''];

  for (const raw of params.products) {
    // Explicit public-field projection
    const nameEn = raw.name.trim();
    const nameTa = raw.name_ta.trim();
    const unit = raw.unit.trim();
    const priceText = formatPaise(raw.price_paise);

    if (params.language === 'ta') {
      lines.push(`• ${nameTa || nameEn}: ${priceText}/${unit}`);
    } else if (params.language === 'bilingual' && nameTa && nameTa !== nameEn) {
      lines.push(`• ${nameTa} (${nameEn}): ${priceText}/${unit}`);
    } else {
      lines.push(`• ${nameEn}: ${priceText}/${unit}`);
    }
  }

  if (promo) {
    lines.push('', promo);
  }

  if (params.shop.hours?.trim()) {
    const hoursLabel = params.language === 'ta' ? 'நேரம்' : 'Hours';
    lines.push('', `${hoursLabel}: ${params.shop.hours.trim()}`);
  }

  if (params.shop.address?.trim()) {
    lines.push(params.shop.address.trim());
  }

  if (
    params.shop.public_page_on === true &&
    params.shop.slug?.trim() &&
    params.origin?.trim()
  ) {
    const cleanOrigin = params.origin.trim().replace(/\/$/, '');
    const orderLabel = params.language === 'ta' ? 'ஆர்டர்' : 'Order';
    lines.push('', `${orderLabel}: ${cleanOrigin}/s/${params.shop.slug.trim()}`);
  }

  return lines.join('\n');
}
