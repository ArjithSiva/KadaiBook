// KadaiBook Phase 3: Owner Summary Email Edge Function (Resend)
// Secrets required (set in Supabase Dashboard / CLI):
//   - RESEND_API_KEY
//   - MAIL_FROM (verified domain sender, e.g. "KadaiBook <reports@yourdomain.com>")
//
// Graceful behavior: if RESEND_API_KEY or MAIL_FROM is not configured yet, returns
// HTTP 503 JSON { configured: false, message: "..." } instead of crashing.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function formatPaise(paise: number): string {
  const abs = Math.abs(Math.trunc(paise));
  const rupees = Math.floor(abs / 100);
  const rem = abs % 100;
  const sign = paise < 0 ? '-' : '';
  return `${sign}₹${rupees.toLocaleString('en-IN')}.${String(rem).padStart(2, '0')}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const resendApiKey = Deno.env.get('RESEND_API_KEY');
  const mailFrom = Deno.env.get('MAIL_FROM');

  if (!resendApiKey || !mailFrom) {
    return new Response(
      JSON.stringify({
        ok: false,
        configured: false,
        message:
          'Resend is not configured yet. Add RESEND_API_KEY and MAIL_FROM (verified domain) to Supabase Edge Function secrets to enable owner email summaries.',
      }),
      {
        status: 503,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const supabaseAnon = Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY') ?? '';

  const supabase = createClient(supabaseUrl, supabaseAnon, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData.user?.email) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  let body: { shop_id?: string; from?: string; to?: string };
  try {
    body = (await req.json()) as { shop_id?: string; from?: string; to?: string };
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON body' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  if (!body.shop_id || !body.from || !body.to) {
    return new Response(JSON.stringify({ error: 'shop_id, from, and to are required' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  // Verify owner role via RLS/RPC
  const { data: isOwnerData } = await supabase.rpc('is_shop_owner', {
    p_shop_id: body.shop_id,
  });
  if (!isOwnerData) {
    return new Response(JSON.stringify({ error: 'Owner access required' }), {
      status: 403,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const [shopRes, reportRes, lowStockRes] = await Promise.all([
    supabase.from('shops').select('name').eq('id', body.shop_id).single(),
    supabase.rpc('get_shop_report', {
      p_shop_id: body.shop_id,
      p_from: body.from,
      p_to: body.to,
    }),
    supabase
      .from('product_stock_summary')
      .select('name, stock_qty, unit')
      .eq('shop_id', body.shop_id)
      .eq('is_low_stock', true)
      .limit(15),
  ]);

  if (reportRes.error) {
    return new Response(JSON.stringify({ error: reportRes.error.message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const shopName = shopRes.data?.name ?? 'KadaiBook Shop';
  const report = reportRes.data as {
    net_sales_paise: number;
    gross_sales_paise: number;
    discounts_paise: number;
    bill_count: number;
    estimated_profit: { profit_paise: number; missing_cost_count: number };
    payment_breakdown: { cash_paise: number; upi_paise: number; credit_paise: number };
  };

  const lowStockList = (lowStockRes.data ?? [])
    .map((p) => `<li>${p.name}: ${p.stock_qty} ${p.unit}</li>`)
    .join('');

  const html = `
    <div style="font-family: system-ui, sans-serif; color: #14201B; max-width: 520px;">
      <h2 style="color: #0F5C46; margin-bottom: 4px;">${shopName} — Summary</h2>
      <p style="margin-top: 0; color: #4A5A53;">Period: ${body.from} to ${body.to}</p>
      <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
        <tr><td style="padding: 6px 0; border-bottom: 1px solid #E5EAE7;"><strong>Net Sales</strong></td><td style="text-align: right; font-weight: bold;">${formatPaise(report.net_sales_paise)}</td></tr>
        <tr><td style="padding: 6px 0; border-bottom: 1px solid #E5EAE7;">Bills posted</td><td style="text-align: right;">${report.bill_count}</td></tr>
        <tr><td style="padding: 6px 0; border-bottom: 1px solid #E5EAE7;">Discounts</td><td style="text-align: right;">${formatPaise(report.discounts_paise)}</td></tr>
        <tr><td style="padding: 6px 0; border-bottom: 1px solid #E5EAE7;">Cash / UPI / Credit</td><td style="text-align: right;">${formatPaise(report.payment_breakdown.cash_paise)} / ${formatPaise(report.payment_breakdown.upi_paise)} / ${formatPaise(report.payment_breakdown.credit_paise)}</td></tr>
        <tr><td style="padding: 6px 0;"><strong>Estimated Profit</strong></td><td style="text-align: right; font-weight: bold;">${formatPaise(report.estimated_profit.profit_paise)}</td></tr>
      </table>
      ${
        report.estimated_profit.missing_cost_count > 0
          ? `<p style="font-size: 12px; color: #8A6100;">Note: ${report.estimated_profit.missing_cost_count} sold item(s) are missing a cost price.</p>`
          : ''
      }
      ${
        lowStockList
          ? `<h3 style="font-size: 14px; margin-bottom: 4px;">Running low / negative stock</h3><ul style="font-size: 13px; padding-left: 18px;">${lowStockList}</ul>`
          : '<p style="font-size: 13px; color: #0F5C46;">All tracked items are above low-stock levels.</p>'
      }
    </div>
  `;

  const resendRes = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: mailFrom,
      to: [userData.user.email],
      subject: `${shopName}: Sales summary (${body.from} to ${body.to})`,
      html,
    }),
  });

  if (!resendRes.ok) {
    const errText = await resendRes.text();
    return new Response(
      JSON.stringify({ ok: false, configured: true, error: `Resend error: ${errText}` }),
      {
        status: 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }

  return new Response(JSON.stringify({ ok: true, configured: true }), {
    status: 200,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
});
