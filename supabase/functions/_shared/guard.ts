// Shared auth, membership/owner gate, and Upstash Redis rate limiting
// for all KadaiBook Phase 4 AI Edge Functions.

import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export function notConfiguredResponse(serviceName: string, envNames: string[]): Response {
  return jsonResponse(
    {
      ok: false,
      configured: false,
      message: `${serviceName} is not configured yet. Set ${envNames.join(', ')} in Supabase Edge Function secrets.`,
    },
    503
  );
}

/**
 * Simple fixed-window / sliding-bucket rate limiter backed by Upstash Redis REST API.
 * Fails cleanly (returns allowed: true with warning flag) if Upstash env vars are missing
 * so developers can still test AI keys locally, or enforces strict 429 when configured.
 */
export async function checkRateLimit(params: {
  key: string;
  limit: number;
  windowSec: number;
}): Promise<{ allowed: boolean; remaining: number; configured: boolean }> {
  const url = Deno.env.get('UPSTASH_REDIS_REST_URL');
  const token = Deno.env.get('UPSTASH_REDIS_REST_TOKEN');

  if (!url || !token) {
    return { allowed: true, remaining: params.limit, configured: false };
  }

  const bucket = Math.floor(Date.now() / (params.windowSec * 1000));
  const redisKey = `kb:rl:${params.key}:${bucket}`;

  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', redisKey],
        ['EXPIRE', redisKey, params.windowSec + 5],
      ]),
    });

    if (!res.ok) {
      return { allowed: true, remaining: params.limit, configured: true };
    }

    const data = (await res.json()) as Array<{ result?: number }>;
    const count = Number(data[0]?.result ?? 1);
    const remaining = Math.max(0, params.limit - count);
    return {
      allowed: count <= params.limit,
      remaining,
      configured: true,
    };
  } catch {
    return { allowed: true, remaining: params.limit, configured: true };
  }
}

export interface GuardResult {
  supabase: SupabaseClient;
  userId: string;
  userEmail: string | null;
}

/**
 * Authenticate caller via Bearer JWT and verify shop membership (and optionally owner role).
 */
export async function requireShopAccess(params: {
  req: Request;
  shopId: string;
  ownerOnly?: boolean;
  rateLimitKey: string;
  limit?: number;
  windowSec?: number;
}): Promise<GuardResult | Response> {
  const authHeader = params.req.headers.get('Authorization');
  if (!authHeader) {
    return jsonResponse({ ok: false, error: 'Missing Authorization header' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const supabaseKey =
    Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY') ?? '';

  const supabase = createClient(supabaseUrl, supabaseKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData.user) {
    return jsonResponse({ ok: false, error: 'Unauthorized' }, 401);
  }

  const checkRpc = params.ownerOnly ? 'is_shop_owner' : 'is_shop_member';
  const { data: allowed, error: rpcErr } = await supabase.rpc(checkRpc, {
    p_shop_id: params.shopId,
  });

  if (rpcErr || !allowed) {
    return jsonResponse(
      {
        ok: false,
        error: params.ownerOnly ? 'Owner access required' : 'Not a member of this shop',
      },
      403
    );
  }

  const rl = await checkRateLimit({
    key: `${params.rateLimitKey}:${params.shopId}:${userData.user.id}`,
    limit: params.limit ?? 20,
    windowSec: params.windowSec ?? 60,
  });

  if (!rl.allowed) {
    return jsonResponse(
      {
        ok: false,
        error: 'Rate limit exceeded. Please wait a minute and try again.',
        rate_limited: true,
      },
      429
    );
  }

  return {
    supabase,
    userId: userData.user.id,
    userEmail: userData.user.email ?? null,
  };
}
