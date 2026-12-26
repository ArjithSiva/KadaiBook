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

class KadaiBookDB extends Dexie {
  shops!: Table<CachedShop, string>;
  products!: Table<CachedProduct, string>;
  customers!: Table<CachedCustomer, string>;
  outbox!: Table<OutboxEntry, string>;
  heldBills!: Table<HeldBillEntry, string>;

  constructor() {
    super('kadaibook-offline-v1');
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
  }
}

export const offlineDb = new KadaiBookDB();
