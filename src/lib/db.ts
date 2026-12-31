import Dexie, { type Table } from 'dexie';
import type { Database } from './database.types';

export type CachedProduct = Database['public']['Tables']['products']['Row'] & {
  stock_qty: number;
};

export type CachedCustomer = Database['public']['Tables']['customers']['Row'] & {
  due_paise: number;
};

export type CachedShop = Database['public']['Tables']['shops']['Row'];

export type OutboxKind = 'post_bill' | 'record_credit_payment';

export interface OutboxEntry {
  id: string; // Same UUID as bill.id or payment.id for strict idempotency
  shop_id: string;
  kind: OutboxKind;
  payload: Record<string, unknown>;
  created_at: string;
  attempts: number;
  last_error?: string | undefined;
  status: 'pending' | 'syncing' | 'failed';
}

export interface HeldCartItem {
  id: string;
  product_id: string;
  qty: number;
}

export interface HeldBillEntry {
  id: string;
  shop_id: string;
  note: string;
  customer_id: string;
  discount_mode: 'none' | 'flat' | 'percent';
  discount_val: string;
  items: HeldCartItem[];
  total_paise: number;
  created_at: string;
}

export type CachedInsightMode = 'day' | 'week' | 'month' | 'custom';

export interface CachedInsightEntry {
  id: string; // `${shopId}:${mode}:${aFrom}:${aTo}:${bFrom}:${bTo}`
  shop_id: string;
  mode: CachedInsightMode;
  range_key: string; // `${aFrom}:${aTo}:${bFrom}:${bTo}`
  payload: unknown; // SalesInsightsComparison JSON snapshot
  cached_at: string; // ISO timestamp
}

export function makeInsightCacheKey(
  shopId: string,
  mode: CachedInsightMode,
  aFrom: string,
  aTo: string,
  bFrom: string,
  bTo: string
): { id: string; range_key: string } {
  const range_key = `${aFrom}:${aTo}:${bFrom}:${bTo}`;
  return {
    id: `${shopId}:${mode}:${range_key}`,
    range_key,
  };
}

export const LEGACY_DB_NAME = 'kadaibook-offline-v1';

/**
 * Returns the deterministic IndexedDB database name for a specific shop.
 * Guarantees Store A and Store B never share a Dexie instance on the same browser.
 */
export function getShopDbName(shopId: string): string {
  const safe = shopId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  if (!safe) {
    throw new Error('A valid shopId is required for isolated local storage.');
  }
  return `kadaibook_${safe}`;
}

export class KadaiBookDB extends Dexie {
  shops!: Table<CachedShop, string>;
  products!: Table<CachedProduct, string>;
  customers!: Table<CachedCustomer, string>;
  outbox!: Table<OutboxEntry, string>;
  heldBills!: Table<HeldBillEntry, string>;
  cachedInsights!: Table<CachedInsightEntry, string>;

  constructor(name: string = LEGACY_DB_NAME) {
    super(name);
    this.version(1).stores({
      shops: 'id, slug',
      products: 'id, shop_id, name, barcode',
      customers: 'id, shop_id, name',
      outbox: 'id, shop_id, kind, status, created_at',
    });
    // Additive v2 migration: preserves all v1 stores & outbox rows untouched.
    this.version(2).stores({
      shops: 'id, slug',
      products: 'id, shop_id, name, barcode',
      customers: 'id, shop_id, name',
      outbox: 'id, shop_id, kind, status, created_at',
      heldBills: 'id, shop_id, created_at',
    });
    // Additive v3 migration: per-shop offline insights snapshot cache.
    this.version(3).stores({
      shops: 'id, slug',
      products: 'id, shop_id, name, barcode',
      customers: 'id, shop_id, name',
      outbox: 'id, shop_id, kind, status, created_at',
      heldBills: 'id, shop_id, created_at',
      cachedInsights: 'id, shop_id, mode, cached_at',
    });
  }
}

const shopDbRegistry = new Map<string, KadaiBookDB>();
const migratedShops = new Set<string>();

/**
 * Legacy single-DB instance retained strictly for non-destructive migration reads.
 * Do not write new shop data here; always use getShopDb(shopId).
 */
export const offlineDb = new KadaiBookDB(LEGACY_DB_NAME);

/**
 * Returns the isolated Dexie database instance for the given shopId.
 * Each store gets its own IndexedDB database (`kadaibook_${shopId}`).
 */
export function getShopDb(shopId: string): KadaiBookDB {
  const dbName = getShopDbName(shopId);
  let instance = shopDbRegistry.get(dbName);
  if (!instance) {
    instance = new KadaiBookDB(dbName);
    shopDbRegistry.set(dbName, instance);
  }
  return instance;
}

/**
 * Non-destructively copies any legacy rows matching `shopId` from `kadaibook-offline-v1`
 * into the isolated `kadaibook_${shopId}` database. Never deletes legacy records so
 * other stores on the same browser keep their data untouched.
 */
export async function migrateLegacyDbForShop(shopId: string): Promise<void> {
  if (!shopId || migratedShops.has(shopId)) return;
  if (typeof indexedDB === 'undefined') return;
  migratedShops.add(shopId);

  try {
    const target = getShopDb(shopId);
    const [legacyProducts, legacyCustomers, legacyOutbox, legacyHeld, legacyShop] =
      await Promise.all([
        offlineDb.products.where('shop_id').equals(shopId).toArray(),
        offlineDb.customers.where('shop_id').equals(shopId).toArray(),
        offlineDb.outbox.where('shop_id').equals(shopId).toArray(),
        offlineDb.heldBills.where('shop_id').equals(shopId).toArray(),
        offlineDb.shops.get(shopId),
      ]);

    const tasks: Promise<unknown>[] = [];
    if (legacyShop) {
      tasks.push(target.shops.put(legacyShop));
    }
    if (legacyProducts.length > 0) {
      tasks.push(
        target.products.bulkPut(legacyProducts).catch(() => {
          // Ignore if rows already exist in target
        })
      );
    }
    if (legacyCustomers.length > 0) {
      tasks.push(
        target.customers.bulkPut(legacyCustomers).catch(() => {
          // Ignore if rows already exist in target
        })
      );
    }
    if (legacyOutbox.length > 0) {
      // Only migrate rows not yet present in target so we never overwrite newer sync status.
      const existingIds = new Set(await target.outbox.toCollection().primaryKeys());
      const missing = legacyOutbox.filter((row) => !existingIds.has(row.id));
      if (missing.length > 0) {
        tasks.push(target.outbox.bulkPut(missing));
      }
    }
    if (legacyHeld.length > 0) {
      const existingHeldIds = new Set(await target.heldBills.toCollection().primaryKeys());
      const missingHeld = legacyHeld.filter((row) => !existingHeldIds.has(row.id));
      if (missingHeld.length > 0) {
        tasks.push(target.heldBills.bulkPut(missingHeld));
      }
    }
    await Promise.all(tasks);
  } catch {
    // Legacy DB may not exist on fresh browsers — safe to ignore.
  }
}

export async function saveCachedInsight(
  shopId: string,
  mode: CachedInsightMode,
  aFrom: string,
  aTo: string,
  bFrom: string,
  bTo: string,
  payload: unknown
): Promise<CachedInsightEntry> {
  const db = getShopDb(shopId);
  const { id, range_key } = makeInsightCacheKey(shopId, mode, aFrom, aTo, bFrom, bTo);
  const entry: CachedInsightEntry = {
    id,
    shop_id: shopId,
    mode,
    range_key,
    payload,
    cached_at: new Date().toISOString(),
  };
  await db.cachedInsights.put(entry);
  return entry;
}

export async function getCachedInsight(
  shopId: string,
  mode: CachedInsightMode,
  aFrom: string,
  aTo: string,
  bFrom: string,
  bTo: string
): Promise<CachedInsightEntry | undefined> {
  const db = getShopDb(shopId);
  const { id } = makeInsightCacheKey(shopId, mode, aFrom, aTo, bFrom, bTo);
  const row = await db.cachedInsights.get(id);
  if (!row || row.shop_id !== shopId) return undefined;
  return row;
}

export async function listCachedInsightsForShop(
  shopId: string
): Promise<CachedInsightEntry[]> {
  const db = getShopDb(shopId);
  const rows = await db.cachedInsights.where('shop_id').equals(shopId).toArray();
  return rows.sort((a, b) => b.cached_at.localeCompare(a.cached_at));
}
