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

class KadaiBookDB extends Dexie {
  shops!: Table<CachedShop, string>;
  products!: Table<CachedProduct, string>;
  customers!: Table<CachedCustomer, string>;
  outbox!: Table<OutboxEntry, string>;

  constructor() {
    super('kadaibook-offline-v1');
    this.version(1).stores({
      shops: 'id, slug',
      products: 'id, shop_id, name, barcode',
      customers: 'id, shop_id, name',
      outbox: 'id, shop_id, kind, status, created_at',
    });
  }
}

export const offlineDb = new KadaiBookDB();
