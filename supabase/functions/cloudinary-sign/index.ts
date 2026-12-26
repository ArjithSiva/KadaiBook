// KadaiBook Phase 5: Signed Cloudinary Product Photo Upload Edge Function
// Secrets required:
//   - CLOUDINARY_CLOUD_NAME
//   - CLOUDINARY_API_KEY
//   - CLOUDINARY_API_SECRET
//
// Protected by JWT auth, shop membership check, and Upstash Redis rate limiting.
// Returns 503 { configured: false } cleanly if Cloudinary secrets are not configured yet.

import {
  corsHeaders,
  jsonResponse,
  notConfiguredResponse,
  requireShopAccess,
} from '../_shared/guard.ts';

async function sha1Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-1', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const cloudName = Deno.env.get('CLOUDINARY_CLOUD_NAME');
  const apiKey = Deno.env.get('CLOUDINARY_API_KEY');
  const apiSecret = Deno.env.get('CLOUDINARY_API_SECRET');

  if (!cloudName || !apiKey || !apiSecret) {
    return notConfiguredResponse('Cloudinary Photos', [
      'CLOUDINARY_CLOUD_NAME',
      'CLOUDINARY_API_KEY',
      'CLOUDINARY_API_SECRET',
    ]);
  }

  let body: { shop_id?: string };
  try {
    body = (await req.json()) as { shop_id?: string };
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }

  if (!body.shop_id) {
    return jsonResponse({ error: 'shop_id is required' }, 400);
  }

  const guard = await requireShopAccess({
    req,
    shopId: body.shop_id,
    ownerOnly: true,
    rateLimitKey: 'cloudinary-sign',
    limit: 20,
    windowSec: 60,
  });
  if (guard instanceof Response) return guard;

  const timestamp = Math.floor(Date.now() / 1000);
  const folder = `kadaibook/${body.shop_id}`;
  const toSign = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
  const signature = await sha1Hex(toSign);

  return jsonResponse({
    ok: true,
    configured: true,
    cloud_name: cloudName,
    api_key: apiKey,
    timestamp,
    folder,
    signature,
  });
});
