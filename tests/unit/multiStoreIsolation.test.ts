import { describe, expect, it } from 'vitest';
import {
  getShopDbName,
  LEGACY_DB_NAME,
  makeInsightCacheKey,
  type CachedInsightEntry,
  type CachedInsightMode,
  type OutboxEntry,
} from '@/lib/db';
import { processOutboxQueue, type OutboxStore, type SyncRpcExecutor } from '@/lib/sync';

function createPartitionedStore() {
  const buckets = new Map<string, Map<string, OutboxEntry>>();
  const getBucket = (shopId: string) => {
    const dbName = getShopDbName(shopId);
    let bucket = buckets.get(dbName);
    if (!bucket) {
      bucket = new Map();
      buckets.set(dbName, bucket);
    }
    return bucket;
  };

  return {
    put(entry: OutboxEntry) {
      getBucket(entry.shop_id).set(entry.id, entry);
    },
    size(shopId: string) {
      return getBucket(shopId).size;
    },
    asOutboxStore(shopId: string): OutboxStore {
      const bucket = getBucket(shopId);
      return {
        async listPending(filterShopId?: string) {
          const target = filterShopId ?? shopId;
          return [...bucket.values()].filter((e) => e.shop_id === target);
        },
        async markSyncing(id: string) {
          const cur = bucket.get(id);
          if (cur) bucket.set(id, { ...cur, status: 'syncing', attempts: cur.attempts + 1 });
        },
        async remove(id: string) {
          bucket.delete(id);
        },
        async markFailed(id: string, message: string) {
          const cur = bucket.get(id);
          if (cur) bucket.set(id, { ...cur, status: 'failed', last_error: message });
        },
      };
    },
  };
}

describe('multi-store offline isolation', () => {
  it('assigns distinct IndexedDB database names per shopId', () => {
    const dbA = getShopDbName('shop-aaaa-1111');
    const dbB = getShopDbName('shop-bbbb-2222');

    expect(dbA).toBe('kadaibook_shop-aaaa-1111');
    expect(dbB).toBe('kadaibook_shop-bbbb-2222');
    expect(dbA).not.toBe(dbB);
    expect(dbA).not.toBe(LEGACY_DB_NAME);
    expect(dbB).not.toBe(LEGACY_DB_NAME);
  });

  it('sanitizes shopIds deterministically and rejects empty shopIds', () => {
    expect(getShopDbName('  SHOP/Alpha:01  ')).toBe('kadaibook_shop_alpha_01');
    expect(() => getShopDbName('   ')).toThrow();
  });

  it('syncs Store A outbox without reading, syncing, or deleting Store B entries', async () => {
    const store = createPartitionedStore();
    store.put({
      id: 'bill-a-1',
      shop_id: 'shop-a',
      kind: 'post_bill',
      payload: { shop_id: 'shop-a', total_paise: 10000 },
      created_at: '2026-12-26T00:00:00.000Z',
      attempts: 0,
      status: 'pending',
    });
    store.put({
      id: 'bill-b-1',
      shop_id: 'shop-b',
      kind: 'post_bill',
      payload: { shop_id: 'shop-b', total_paise: 25000 },
      created_at: '2026-12-26T00:01:00.000Z',
      attempts: 0,
      status: 'pending',
    });

    const syncedIds: string[] = [];
    const executor: SyncRpcExecutor = {
      async postBill(payload) {
        syncedIds.push(String(payload.shop_id));
      },
      async recordCreditPayment() {
        // not used
      },
    };

    const resultA = await processOutboxQueue(store.asOutboxStore('shop-a'), executor, 'shop-a');
    expect(resultA).toEqual({ attempted: 1, synced: 1, failed: 0 });
    expect(syncedIds).toEqual(['shop-a']);
    expect(store.size('shop-a')).toBe(0);
    expect(store.size('shop-b')).toBe(1);
  });

  it('isolates cachedInsights keys and buckets per shop even for identical mode and range', () => {
    const mode: CachedInsightMode = 'week';
    const range = {
      aFrom: '2026-03-02',
      aTo: '2026-03-08',
      bFrom: '2026-03-09',
      bTo: '2026-03-15',
    };

    const keyA = makeInsightCacheKey('shop-a', mode, range.aFrom, range.aTo, range.bFrom, range.bTo);
    const keyB = makeInsightCacheKey('shop-b', mode, range.aFrom, range.aTo, range.bFrom, range.bTo);

    expect(keyA.range_key).toBe(keyB.range_key);
    expect(keyA.id).not.toBe(keyB.id);

    // Partitioned IndexedDB buckets keyed by getShopDbName(shopId)
    const dbs = new Map<string, Map<string, CachedInsightEntry>>();
    const legacyBucket = new Map<string, CachedInsightEntry>();
    dbs.set(LEGACY_DB_NAME, legacyBucket);

    const save = (shopId: string, payload: unknown) => {
      const dbName = getShopDbName(shopId);
      const { id, range_key } = makeInsightCacheKey(
        shopId,
        mode,
        range.aFrom,
        range.aTo,
        range.bFrom,
        range.bTo
      );
      let bucket = dbs.get(dbName);
      if (!bucket) {
        bucket = new Map();
        dbs.set(dbName, bucket);
      }
      bucket.set(id, {
        id,
        shop_id: shopId,
        mode,
        range_key,
        payload,
        cached_at: '2026-12-31T04:00:00.000Z',
      });
    };

    const read = (shopId: string) => {
      const bucket = dbs.get(getShopDbName(shopId));
      const { id } = makeInsightCacheKey(
        shopId,
        mode,
        range.aFrom,
        range.aTo,
        range.bFrom,
        range.bTo
      );
      const row = bucket?.get(id);
      if (!row || row.shop_id !== shopId) return undefined;
      return row;
    };

    save('shop-a', { net_paise: 120000 });
    save('shop-b', { net_paise: 540000 });

    expect((read('shop-a')?.payload as { net_paise: number }).net_paise).toBe(120000);
    expect((read('shop-b')?.payload as { net_paise: number }).net_paise).toBe(540000);
    expect(legacyBucket.size).toBe(0);
  });

  it('keeps offline active product reads strictly isolated per shop', () => {
    type MiniProduct = { id: string; shop_id: string; name: string; is_active: boolean };
    const buckets = new Map<string, MiniProduct[]>([
      [
        getShopDbName('shop-a'),
        [
          { id: 'pa-1', shop_id: 'shop-a', name: 'Ponni Rice', is_active: true },
          { id: 'pa-2', shop_id: 'shop-a', name: 'Archived Sugar', is_active: false },
        ],
      ],
      [
        getShopDbName('shop-b'),
        [{ id: 'pb-1', shop_id: 'shop-b', name: 'Gingelly Oil', is_active: true }],
      ],
    ]);

    const readActiveCatalog = (shopId: string) =>
      (buckets.get(getShopDbName(shopId)) ?? []).filter(
        (p) => p.shop_id === shopId && p.is_active === true
      );

    expect(readActiveCatalog('shop-a').map((p) => p.name)).toEqual(['Ponni Rice']);
    expect(readActiveCatalog('shop-b').map((p) => p.name)).toEqual(['Gingelly Oil']);
  });
});
