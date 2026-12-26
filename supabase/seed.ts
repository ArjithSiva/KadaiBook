/**
 * Demo shop seed script for KadaiBook (Phase 1A).
 * Run with Node 22+/26+ after setting env vars:
 *   VITE_SUPABASE_URL=...
 *   SUPABASE_SECRET_KEY=... (sb_secret_... — NEVER expose in browser)
 *   DEMO_OWNER_EMAIL=owner@demo.kadaibook.local
 *   DEMO_OWNER_PASSWORD=...
 */

import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/lib/database.types.ts';

const url = process.env.VITE_SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;
const ownerEmail = process.env.DEMO_OWNER_EMAIL ?? 'owner@demo.kadaibook.local';
const ownerPassword = process.env.DEMO_OWNER_PASSWORD ?? 'KadaiDemo!2026';

if (!url || !secretKey) {
  console.error('Set VITE_SUPABASE_URL and SUPABASE_SECRET_KEY before running seed.');
  process.exit(1);
}

const admin = createClient<Database>(url, secretKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const DEMO_PRODUCTS = [
  {
    name: 'Ponni Boiled Rice',
    name_ta: 'பொன்னி புழுங்கல் அரிசி',
    unit: 'kg',
    price_paise: 6200,
    cost_paise: 5400,
    opening_qty: 50,
    low_stock: 10,
    is_favorite: true,
    is_public: true,
  },
  {
    name: 'Toor Dal (First)',
    name_ta: 'துவரம் பருப்பு',
    unit: 'kg',
    price_paise: 14800,
    cost_paise: 13000,
    opening_qty: 20,
    low_stock: 5,
    is_favorite: true,
    is_public: true,
  },
  {
    name: 'Groundnut Oil',
    name_ta: 'கடலை எண்ணெய்',
    unit: 'L',
    price_paise: 24500,
    cost_paise: 21500,
    opening_qty: 15,
    low_stock: 4,
    is_favorite: true,
    is_public: true,
  },
  {
    name: 'Bath Soap (100 g)',
    name_ta: 'குளியல் சோப்பு',
    unit: 'pc',
    price_paise: 3600,
    cost_paise: 2900,
    opening_qty: 30,
    low_stock: 6,
    is_favorite: false,
    is_public: true,
  },
  {
    name: 'Ruled Notebook (192 p)',
    name_ta: 'கோடு போட்ட நோட்டு',
    unit: 'pc',
    price_paise: 6500,
    cost_paise: 4800,
    opening_qty: 12,
    low_stock: 5,
    is_favorite: false,
    is_public: true,
  },
] as const;

async function main() {
  // 1. Find or create demo owner user (idempotent even if already created on an earlier run)
  const { data: usersData, error: listErr } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  if (listErr) throw listErr;

  let owner = usersData.users.find(
    (u) => u.email?.toLowerCase() === ownerEmail.toLowerCase()
  );
  if (owner) {
    console.log(`Using existing demo owner user: ${ownerEmail} (${owner.id})`);
  } else {
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: ownerEmail,
      password: ownerPassword,
      email_confirm: true,
    });
    if (createErr) throw createErr;
    owner = created.user;
    console.log(`Created demo owner user: ${ownerEmail}`);
  }

  // 2. Find or create demo shop
  const slug = 'sri-lakshmi-stores';
  const { data: existingShop } = await admin
    .from('shops')
    .select('*')
    .eq('slug', slug)
    .maybeSingle();

  let shopId: string;
  if (existingShop) {
    shopId = existingShop.id;
    console.log(`Using existing demo shop: ${existingShop.name} (${shopId})`);
  } else {
    const { data: newShop, error: shopErr } = await admin
      .from('shops')
      .insert({
        name: 'Sri Lakshmi Stores',
        slug,
        upi_id: 'srilakshmi@upi',
        phone: '9840123456',
        address: '12 South Car Street, Madurai',
        hours: '7:00 AM – 9:30 PM',
        language: 'en',
        public_page_on: true,
      })
      .select('*')
      .single();
    if (shopErr) throw shopErr;
    shopId = newShop.id;
    console.log(`Created demo shop: ${newShop.name} (${shopId})`);
  }

  const { error: memErr } = await admin.from('members').upsert({
    shop_id: shopId,
    user_id: owner.id,
    role: 'owner',
  });
  if (memErr) throw memErr;

  // 3. Seed products, owner-only costs, and opening stock ledger moves
  for (const item of DEMO_PRODUCTS) {
    const { data: existingProduct } = await admin
      .from('products')
      .select('id')
      .eq('shop_id', shopId)
      .eq('name', item.name)
      .maybeSingle();

    if (existingProduct) {
      continue;
    }

    const { data: prod, error: prodErr } = await admin
      .from('products')
      .insert({
        shop_id: shopId,
        name: item.name,
        name_ta: item.name_ta,
        unit: item.unit,
        price_paise: item.price_paise,
        low_stock: item.low_stock,
        is_favorite: item.is_favorite,
        is_public: item.is_public,
      })
      .select('id')
      .single();
    if (prodErr) throw prodErr;

    const { error: costErr } = await admin.from('product_costs').upsert({
      product_id: prod.id,
      shop_id: shopId,
      cost_paise: item.cost_paise,
    });
    if (costErr) throw costErr;

    const { error: stockErr } = await admin.from('stock_moves').insert({
      id: crypto.randomUUID(),
      shop_id: shopId,
      product_id: prod.id,
      qty_change: item.opening_qty,
      reason: 'opening',
      note: 'Demo seed opening stock',
      created_by: owner.id,
    } as never);
    if (stockErr) throw stockErr;

    console.log(`Seeded product: ${item.name} (${item.opening_qty} ${item.unit})`);
  }

  // 4. Seed one demo customer
  const { data: existingCust } = await admin
    .from('customers')
    .select('id')
    .eq('shop_id', shopId)
    .eq('name', 'Murugan K.')
    .maybeSingle();

  if (!existingCust) {
    const { error: custErr } = await admin.from('customers').insert({
      shop_id: shopId,
      name: 'Murugan K.',
      phone: '9840123456',
      credit_limit_paise: 500000, // ₹5,000
    });
    if (custErr) throw custErr;
    console.log('Seeded customer: Murugan K.');
  }

  console.log('Demo seed complete.');
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
