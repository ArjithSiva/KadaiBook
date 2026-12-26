// KadaiBook Phase 4: Offer & Festival WhatsApp Post Drafts Edge Function (Groq)
// Secrets required:
//   - GROQ_API_KEY
// Optional:
//   - GROQ_MODEL (defaults to llama-3.3-70b-versatile)
//
// Strictly OWNER ONLY. Never exposes cost price, stock counts, or customer data.
// Never modifies catalog prices. Returns a draft for mandatory Edit & Preview before sharing.

import {
  corsHeaders,
  jsonResponse,
  notConfiguredResponse,
  requireShopAccess,
} from '../_shared/guard.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const groqKey = Deno.env.get('GROQ_API_KEY');
  const model = Deno.env.get('GROQ_MODEL') ?? 'llama-3.3-70b-versatile';
  if (!groqKey) {
    return notConfiguredResponse('Groq Offer Drafts', ['GROQ_API_KEY']);
  }

  let body: {
    shop_id?: string;
    occasion?: string;
    language?: 'ta' | 'en' | 'bilingual';
    promo_note?: string;
    items?: Array<{ product_id: string; promo_price?: string }>;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }

  if (!body.shop_id || !body.occasion || !Array.isArray(body.items) || body.items.length === 0) {
    return jsonResponse(
      { error: 'shop_id, occasion, and 1-6 selected items are required' },
      400
    );
  }

  if (body.items.length > 6) {
    return jsonResponse({ error: 'Select at most 6 products per offer post' }, 400);
  }

  const guard = await requireShopAccess({
    req,
    shopId: body.shop_id,
    ownerOnly: true,
    rateLimitKey: 'offer-draft',
    limit: 20,
    windowSec: 60,
  });
  if (guard instanceof Response) return guard;

  const productIds = body.items.map((x) => x.product_id);
  const [shopRes, prodRes] = await Promise.all([
    guard.supabase
      .from('shops')
      .select('name, slug, address, hours, phone, public_page_on')
      .eq('id', body.shop_id)
      .single(),
    guard.supabase
      .from('products')
      .select('id, name, name_ta, unit, price_paise')
      .eq('shop_id', body.shop_id)
      .in('id', productIds),
  ]);

  if (shopRes.error || prodRes.error) {
    return jsonResponse({ error: 'Could not load shop or products' }, 400);
  }

  const promoMap = new Map(body.items.map((x) => [x.product_id, x.promo_price ?? '']));
  const safeProducts = (prodRes.data ?? []).map((p) => ({
    name: p.name,
    name_ta: p.name_ta,
    unit: p.unit,
    catalog_price_inr: (p.price_paise / 100).toFixed(2),
    optional_promo_note: promoMap.get(p.id) || undefined,
  }));

  const shop = shopRes.data;
  const langRule =
    body.language === 'ta'
      ? 'Write the WhatsApp post in warm, natural Tamil (தமிழ்).'
      : body.language === 'en'
        ? 'Write the WhatsApp post in warm, crisp English.'
        : 'Write a short bilingual Tamil + English WhatsApp post.';

  const systemPrompt = [
    'You write concise, friendly WhatsApp promotional messages for a local neighborhood shop in Tamil Nadu.',
    'Use ONLY the public shop details and selected products provided.',
    'Never mention cost price, profit margins, stock counts, or customer names.',
    'Keep formatting WhatsApp-ready (*bold* headings, short bullet list, <= 160 words).',
    langRule,
  ].join(' ');

  try {
    const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${groqKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: JSON.stringify({
              occasion: body.occasion,
              promo_note: body.promo_note || undefined,
              shop: {
                name: shop.name,
                address: shop.address,
                hours: shop.hours,
                phone: shop.phone,
                public_slug: shop.public_page_on ? shop.slug : undefined,
              },
              products: safeProducts,
            }),
          },
        ],
        max_tokens: 450,
      }),
    });

    if (!groqRes.ok) {
      const text = await groqRes.text();
      return jsonResponse(
        { ok: false, configured: true, error: `Groq error: ${text.slice(0, 240)}` },
        502
      );
    }

    const groqJson = (await groqRes.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const draft = groqJson.choices?.[0]?.message?.content?.trim() ?? '';

    return jsonResponse({
      ok: true,
      configured: true,
      model,
      draft,
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        configured: true,
        error: err instanceof Error ? err.message : 'Offer draft failed',
      },
      502
    );
  }
});
