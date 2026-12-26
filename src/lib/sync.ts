import { offlineDb, type OutboxEntry, type OutboxKind } from './db';
import { getSupabaseClient } from './supabase';
import type { Json } from './database.types';

/**
 * Pure, dependency-injected outbox processor so tests can verify
 * 10 offline bills sync exactly once across retries and partial failures.
 */
export interface OutboxStore {
  listPending: (shopId?: string) => Promise<OutboxEntry[]>;
  markSyncing: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  markFailed: (id: string, message: string) => Promise<void>;
}

export interface SyncRpcExecutor {
  postBill: (payload: Record<string, unknown>) => Promise<void>;
  recordCreditPayment: (payload: Record<string, unknown>) => Promise<void>;
}

export interface SyncResult {
  attempted: number;
  synced: number;
  failed: number;
}

export async function processOutboxQueue(
  store: OutboxStore,
  executor: SyncRpcExecutor,
  shopId?: string
): Promise<SyncResult> {
  const pending = await store.listPending(shopId);
  let synced = 0;
  let failed = 0;

  for (const entry of pending) {
    await store.markSyncing(entry.id);
    try {
      if (entry.kind === 'post_bill') {
        await executor.postBill(entry.payload);
      } else {
        await executor.recordCreditPayment(entry.payload);
      }
      await store.remove(entry.id);
      synced += 1;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error during sync';
      await store.markFailed(entry.id, msg);
      failed += 1;
    }
  }

  return { attempted: pending.length, synced, failed };
}

export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (err instanceof TypeError) return true;
  if (err instanceof Error) {
    return /fetch|network|offline|timeout|failed to fetch/i.test(err.message);
  }
  return false;
}

// ---------------------------------------------------------------------------
// Live Dexie-backed outbox helpers
// ---------------------------------------------------------------------------
const listeners = new Set<(count: number) => void>();

export function subscribeOutboxCount(listener: (count: number) => void): () => void {
  listeners.add(listener);
  void notifyOutboxCount();
  return () => {
    listeners.delete(listener);
  };
}

export async function getOutboxCount(shopId?: string): Promise<number> {
  if (shopId) {
    return offlineDb.outbox.where('shop_id').equals(shopId).count();
  }
  return offlineDb.outbox.count();
}

export async function notifyOutboxCount(shopId?: string): Promise<void> {
  const count = await getOutboxCount(shopId);
  for (const fn of listeners) {
    fn(count);
  }
}

export async function enqueueOutbox(
  id: string,
  shopId: string,
  kind: OutboxKind,
  payload: Record<string, unknown>
): Promise<void> {
  await offlineDb.outbox.put({
    id,
    shop_id: shopId,
    kind,
    payload,
    created_at: new Date().toISOString(),
    attempts: 0,
    status: 'pending',
  });
  await notifyOutboxCount();
}

const dexieStore: OutboxStore = {
  async listPending(shopId?: string) {
    const all = shopId
      ? await offlineDb.outbox.where('shop_id').equals(shopId).toArray()
      : await offlineDb.outbox.toArray();
    return all.sort((a, b) => a.created_at.localeCompare(b.created_at));
  },
  async markSyncing(id: string) {
    const existing = await offlineDb.outbox.get(id);
    if (!existing) return;
    await offlineDb.outbox.put({
      ...existing,
      status: 'syncing',
      attempts: existing.attempts + 1,
    });
  },
  async remove(id: string) {
    await offlineDb.outbox.delete(id);
  },
  async markFailed(id: string, message: string) {
    const existing = await offlineDb.outbox.get(id);
    if (!existing) return;
    await offlineDb.outbox.put({
      ...existing,
      status: 'failed',
      last_error: message,
    });
  },
};

const supabaseExecutor: SyncRpcExecutor = {
  async postBill(payload) {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('post_bill', {
      payload: payload as unknown as Json,
    });
    if (error) throw error;
  },
  async recordCreditPayment(payload) {
    const supabase = getSupabaseClient();
    const args = {
      p_id: String(payload.p_id),
      p_shop_id: String(payload.p_shop_id),
      p_customer_id: String(payload.p_customer_id),
      p_amount_paise: Number(payload.p_amount_paise),
      p_mode: String(payload.p_mode),
      ...(payload.p_note ? { p_note: String(payload.p_note) } : {}),
    };
    // Cast rpc name while awaiting CLI types regeneration after Phase 2 migration push.
    const { error } = await (supabase.rpc as unknown as (
      fn: string,
      params: Record<string, unknown>
    ) => Promise<{ error: Error | null }>)('record_credit_payment', args);
    if (error) throw error;
  },
};

let syncingInFlight = false;

export async function syncOutboxNow(shopId?: string): Promise<SyncResult> {
  if (syncingInFlight) return { attempted: 0, synced: 0, failed: 0 };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { attempted: 0, synced: 0, failed: 0 };
  }
  syncingInFlight = true;
  try {
    const res = await processOutboxQueue(dexieStore, supabaseExecutor, shopId);
    await notifyOutboxCount();
    return res;
  } finally {
    syncingInFlight = false;
  }
}
