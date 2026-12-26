import { describe, expect, it } from 'vitest';
import { getShopDbName, LEGACY_DB_NAME, type OutboxEntry } from '@/lib/db';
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
});
