// KadaiBook Phase 4: Voice Billing ASR Edge Function (Bhashini ULCA / Dhruva)
// Secrets required:
//   - BHASHINI_USER_ID
//   - BHASHINI_API_KEY
// Optional:
//   - BHASHINI_PIPELINE_URL (defaults to Dhruva inference compute endpoint)
//
// Available to both owner and staff. Never modifies cart or database directly.

import {
  corsHeaders,
  jsonResponse,
  notConfiguredResponse,
  requireShopAccess,
} from '../_shared/guard.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const userId = Deno.env.get('BHASHINI_USER_ID');
  const apiKey = Deno.env.get('BHASHINI_API_KEY');
  if (!userId || !apiKey) {
    return notConfiguredResponse('Bhashini Voice ASR', [
      'BHASHINI_USER_ID',
      'BHASHINI_API_KEY',
    ]);
  }

  let body: {
    shop_id?: string;
    audio_base64?: string;
    language?: 'en' | 'ta';
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }

  if (!body.shop_id || !body.audio_base64) {
    return jsonResponse({ error: 'shop_id and audio_base64 are required' }, 400);
  }

  const guard = await requireShopAccess({
    req,
    shopId: body.shop_id,
    ownerOnly: false,
    rateLimitKey: 'voice-asr',
    limit: 30,
    windowSec: 60,
  });
  if (guard instanceof Response) return guard;

  const sourceLanguage = body.language === 'ta' ? 'ta' : 'en';
  const pipelineUrl =
    Deno.env.get('BHASHINI_PIPELINE_URL') ??
    'https://dhruva-api.bhashini.gov.in/services/inference/pipeline';

  try {
    const asrRes = await fetch(pipelineUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        userID: userId,
        ulcaApiKey: apiKey,
        Authorization: apiKey,
      },
      body: JSON.stringify({
        pipelineTasks: [
          {
            taskType: 'asr',
            config: {
              language: { sourceLanguage },
              audioFormat: 'wav',
              samplingRate: 16000,
            },
          },
        ],
        inputData: {
          audio: [{ audioContent: body.audio_base64 }],
        },
      }),
    });

    if (!asrRes.ok) {
      const text = await asrRes.text();
      return jsonResponse(
        { ok: false, configured: true, error: `Bhashini ASR error: ${text.slice(0, 240)}` },
        502
      );
    }

    const asrJson = (await asrRes.json()) as {
      pipelineResponse?: Array<{
        output?: Array<{ source?: string }>;
      }>;
    };
    const transcript =
      asrJson.pipelineResponse?.[0]?.output?.[0]?.source?.trim() ?? '';

    // Return shop products so client runs deterministic fuzzy matching
    const { data: products } = await guard.supabase
      .from('products')
      .select('id, name, name_ta, unit, price_paise')
      .eq('shop_id', body.shop_id)
      .eq('is_active', true);

    return jsonResponse({
      ok: true,
      configured: true,
      language: sourceLanguage,
      transcript,
      products: products ?? [],
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        configured: true,
        error: err instanceof Error ? err.message : 'Voice ASR failed',
      },
      502
    );
  }
});
