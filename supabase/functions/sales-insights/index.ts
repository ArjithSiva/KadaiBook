// KadaiBook Phase 4: "Why did sales drop?" Edge Function (Groq)
// Secrets required:
//   - GROQ_API_KEY
// Optional:
//   - GROQ_MODEL (defaults to llama-3.3-70b-versatile)
//
// Strictly OWNER ONLY. Calls compare_item_sales SQL RPC FIRST and passes exact
// integer-paise totals to Groq so the LLM never invents numbers.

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
    return notConfiguredResponse('Groq Sales Insights', ['GROQ_API_KEY']);
  }

  let body: {
    shop_id?: string;
    period_a_from?: string;
    period_a_to?: string;
    period_b_from?: string;
    period_b_to?: string;
    mode?: 'day' | 'week' | 'month' | 'custom';
    language?: 'en' | 'ta';
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }

  if (
    !body.shop_id ||
    !body.period_a_from ||
    !body.period_a_to ||
    !body.period_b_from ||
    !body.period_b_to
  ) {
    return jsonResponse({ error: 'shop_id and both date ranges are required' }, 400);
  }

  const guard = await requireShopAccess({
    req,
    shopId: body.shop_id,
    ownerOnly: true,
    rateLimitKey: 'sales-insights',
    limit: 20,
    windowSec: 60,
  });
  if (guard instanceof Response) return guard;

  // Single source of truth: SQL RPC computes exact numbers (reconciles with get_shop_report)
  const { data: comparison, error: cmpErr } = await guard.supabase.rpc(
    'get_sales_insights_comparison',
    {
      p_shop_id: body.shop_id,
      p_period_a_from: body.period_a_from,
      p_period_a_to: body.period_a_to,
      p_period_b_from: body.period_b_from,
      p_period_b_to: body.period_b_to,
      p_mode: body.mode ?? 'week',
    }
  );

  if (cmpErr) {
    return jsonResponse({ ok: false, error: cmpErr.message }, 400);
  }

  const langInstruction =
    body.language === 'ta'
      ? 'Respond in clear, simple Tamil (தமிழ்) suitable for a small shopkeeper.'
      : 'Respond in clear, simple English suitable for a small shopkeeper.';

  const systemPrompt = [
    'You are a practical retail assistant for a small shopkeeper in Tamil Nadu.',
    'Explain why sales went up or down using ONLY the exact SQL numbers provided in the user message.',
    'Never invent numbers, percentages, or reasons not supported by the qty_effect_paise, price_effect_paise, discounts_paise, low_data, or stockout_items fields.',
    'If low_data.is_low_data is true, explicitly state there is too little data for a confident trend.',
    'Convert paise to rupees (÷ 100) carefully when citing amounts (e.g. 12550 paise = ₹125.50).',
    'Keep the answer concise: 3-4 short bullet points plus 1 practical next step.',
    langInstruction,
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
            content: `SQL comparison JSON (posted bills only, money in paise):\n${JSON.stringify(
              comparison
            )}`,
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
    const explanation = groqJson.choices?.[0]?.message?.content?.trim() ?? '';

    return jsonResponse({
      ok: true,
      configured: true,
      model,
      comparison,
      explanation,
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        configured: true,
        error: err instanceof Error ? err.message : 'Sales insights failed',
      },
      502
    );
  }
});
