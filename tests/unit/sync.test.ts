import { describe, expect, it } from 'vitest';
import type { OutboxEntry } from '../../src/lib/db';
import {
  processOutboxQueue,
  type OutboxStore,
  type SyncRpcExecutor,
} from '../../src/lib/sync';

function createMemoryStore(initial: OutboxEntry[]): OutboxStore & { items: () => OutboxEntry[] } {
  const map = new Map<string, OutboxEntry>(initial.map((e) => [e.id, { ...e }]));
  return {
    async listPending(shopId?: string) {
      const vals = Array.from(map.values()).filter((e) => !shopId || e.shop_id === shopId);
      return vals.sort((a, b) => a.created_at.localeCompare(b.created_at));
    },
    async markSyncing(id) {
      const row = map.get(id);
      if (row) map.set(id, { ...row, status: 'syncing', attempts: row.attempts + 1 });
    },
    async remove(id) {
      map.delete(id);
    },
    async markFailed(id, message) {
      const row = map.get(id);
      if (row) map.set(id, { ...row, status: 'failed', last_error: message });
    },
    items: () => Array.from(map.values()),
  };
}

describe('outbox sync & 10-bill idempotency', () => {
  it('syncs 10 offline bills exactly once across partial failures and retries', async () => {
    const bills: OutboxEntry[] = Array.from({ length: 10 }, (_, idx) => ({
      id: `bill-uuid-${idx + 1}`,
      shop_id: 'shop-1',
      kind: 'post_bill',
      payload: {
        id: `bill-uuid-${idx + 1}`,
        number: `A-${String(idx + 1).padStart(4, '0')}`,
        total_paise: (idx + 1) * 1000,
      },
      created_at: new Date(2026, 11, 26, 10, idx).toISOString(),
      attempts: 0,
      status: 'pending',
    }));

    const store = createMemoryStore(bills);
    const serverBills = new Set<string>();
    const rpcCallCount = new Map<string, number>();
    let failOnceOnBill5 = true;
    let failOnceOnBill9 = true;

    const executor: SyncRpcExecutor = {
      async postBill(payload) {
        const id = String(payload.id);
        rpcCallCount.set(id, (rpcCallCount.get(id) ?? 0) + 1);

        // Simulate transient network drop on bills 5 and 9 during first sync attempt
        if (id === 'bill-uuid-5' && failOnceOnBill5) {
          failOnceOnBill5 = false;
          throw new TypeError('Failed to fetch');
        }
        if (id === 'bill-uuid-9' && failOnceOnBill9) {
          failOnceOnBill9 = false;
          throw new Error('Network timeout');
        }

        // Idempotent server insert (same UUID never double-counted)
        serverBills.add(id);
      },
      async recordCreditPayment() {
        // Not used in this test
      },
    };

    // First sync attempt: 8 succeed, 2 fail due to transient network drops
    const firstPass = await processOutboxQueue(store, executor, 'shop-1');
    expect(firstPass).toEqual({ attempted: 10, synced: 8, failed: 2 });
    expect(store.items()).toHaveLength(2);
    expect(serverBills.size).toBe(8);

    // Second sync attempt (retry after reconnect): remaining 2 succeed cleanly
    const secondPass = await processOutboxQueue(store, executor, 'shop-1');
    expect(secondPass).toEqual({ attempted: 2, synced: 2, failed: 0 });
    expect(store.items()).toHaveLength(0);
    expect(serverBills.size).toBe(10);

    // Third pass: outbox is empty, nothing re-sent
    const thirdPass = await processOutboxQueue(store, executor, 'shop-1');
    expect(thirdPass).toEqual({ attempted: 0, synced: 0, failed: 0 });

    // Every non-failed bill called exactly once; retried bills recorded once on server
    expect(rpcCallCount.get('bill-uuid-1')).toBe(1);
    expect(rpcCallCount.get('bill-uuid-5')).toBe(2);
    expect(rpcCallCount.get('bill-uuid-9')).toBe(2);
  });

  it('syncs mixed post_bill and record_credit_payment entries in chronological order', async () => {
    const order: string[] = [];
    const store = createMemoryStore([
      {
        id: 'pay-1',
        shop_id: 'shop-1',
        kind: 'record_credit_payment',
        payload: { p_id: 'pay-1' },
        created_at: '2026-12-26T10:02:00Z',
        attempts: 0,
        status: 'pending',
      },
      {
        id: 'bill-1',
        shop_id: 'shop-1',
        kind: 'post_bill',
        payload: { id: 'bill-1' },
        created_at: '2026-12-26T10:01:00Z',
        attempts: 0,
        status: 'pending',
      },
    ]);

    const executor: SyncRpcExecutor = {
      async postBill(p) {
        order.push(`bill:${String(p.id)}`);
      },
      async recordCreditPayment(p) {
        order.push(`pay:${String(p.p_id)}`);
      },
    };

    const res = await processOutboxQueue(store, executor, 'shop-1');
    expect(res).toEqual({ attempted: 2, synced: 2, failed: 0 });
    expect(order).toEqual(['bill:bill-1', 'pay:pay-1']);
  });
});
