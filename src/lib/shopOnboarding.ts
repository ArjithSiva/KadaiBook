import { getSupabaseClient } from './supabase';

export function toShopSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export interface CreateShopDetailsInput {
  name: string;
  slug?: string | undefined;
  upiId?: string | undefined;
  phone?: string | undefined;
  address?: string | undefined;
  hours?: string | undefined;
  language: 'en' | 'ta';
}

export async function createShopWithDetails(input: CreateShopDetailsInput) {
  const cleanName = input.name.trim();
  if (cleanName.length < 2) {
    throw new Error('Shop name is required.');
  }

  let cleanSlug = toShopSlug(input.slug || cleanName);
  if (cleanSlug.length < 3) {
    cleanSlug = `shop-${Date.now().toString(36).slice(-5)}`;
  }

  const supabase = getSupabaseClient();
  const { data: createdShop, error: rpcErr } = await supabase.rpc(
    'create_shop_with_owner',
    {
      p_name: cleanName,
      p_slug: cleanSlug,
      ...(input.upiId?.trim() ? { p_upi_id: input.upiId.trim() } : {}),
      p_language: input.language,
    }
  );

  if (rpcErr) throw rpcErr;

  if (
    createdShop &&
    (input.phone?.trim() || input.address?.trim() || input.hours?.trim())
  ) {
    await supabase
      .from('shops')
      .update({
        phone: input.phone?.trim() || null,
        address: input.address?.trim() || null,
        hours: input.hours?.trim() || null,
      })
      .eq('id', createdShop.id);
  }

  return createdShop;
}
