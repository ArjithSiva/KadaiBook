// KadaiBook Phase 4: Supplier Bill Photo OCR Draft Edge Function (Gemini)
// Secrets required:
//   - GEMINI_API_KEY
// Optional:
//   - GEMINI_MODEL (defaults to gemini-3.5-flash-lite)
//
// Strictly OWNER ONLY. Returns a structured draft for user editing — never writes to DB.

import {
  corsHeaders,
  jsonResponse,
  notConfiguredResponse,
  requireShopAccess,
} from '../_shared/guard.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const geminiKey = Deno.env.get('GEMINI_API_KEY');
  const model = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite';
  if (!geminiKey) {
    return notConfiguredResponse('Gemini Bill OCR', ['GEMINI_API_KEY']);
  }

  let body: {
    shop_id?: string;
    image_base64?: string;
    mime_type?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }

  if (!body.shop_id || !body.image_base64) {
    return jsonResponse({ error: 'shop_id and image_base64 are required' }, 400);
  }

  const guard = await requireShopAccess({
    req,
    shopId: body.shop_id,
    ownerOnly: true,
    rateLimitKey: 'bill-ocr',
    limit: 15,
    windowSec: 60,
  });
  if (guard instanceof Response) return guard;

  const mimeType = body.mime_type || 'image/jpeg';

  const prompt = [
    'You are reading a wholesale supplier purchase invoice photo from a small retail shop in India.',
    'Extract a JSON object with these exact keys:',
    '{',
    '  "supplier_name": string | null,',
    '  "invoice_no": string | null,',
    '  "items": [',
    '    { "name": string, "qty": number, "unit": string, "unit_cost_paise": integer }',
    '  ]',
    '}',
    'Rules:',
    '- Convert every currency price from rupees to integer paise (₹52.50 => 5250).',
    '- If a line item only has a line total and qty, divide total paise by qty and round to nearest integer paise.',
    '- Do NOT include GST/tax split fields or hallucinate items that are illegible.',
    '- Return JSON only.',
  ].join('\n');

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(geminiKey)}`;

    const gemRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType,
                  data: body.image_base64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!gemRes.ok) {
      const text = await gemRes.text();
      return jsonResponse(
        { ok: false, configured: true, error: `Gemini error: ${text.slice(0, 240)}` },
        502
      );
    }

    const gemJson = (await gemRes.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>;
        };
      }>;
    };

    const rawText = gemJson.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
    let parsed: unknown = {};
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return jsonResponse(
        { ok: false, configured: true, error: 'Model returned invalid JSON draft.' },
        422
      );
    }

    return jsonResponse({
      ok: true,
      configured: true,
      model,
      draft: parsed,
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        configured: true,
        error: err instanceof Error ? err.message : 'Bill OCR failed',
      },
      502
    );
  }
});
