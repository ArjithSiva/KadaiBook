import { describe, expect, it } from 'vitest';
import {
  BACKUP_SCHEMA_VERSION,
  BACKUP_TABLE_SPECS,
  BackupError,
  buildBackupFilename,
  buildShopBackupSnapshot,
  serializeBackupSnapshot,
  type BackupPageRequest,
  type BackupTableName,
} from '@/lib/backup';

const SHOP_A = '11111111-1111-1111-1111-111111111111';
const SHOP_B = '22222222-2222-2222-2222-222222222222';
const EXPORTED_AT = '2026-12-31T05:00:00.000Z';

function makeFixtureDb(): Record<BackupTableName, Record<string, unknown>[]> {
  const bills: Record<string, unknown>[] = [];
  for (let i = 0; i < 1250; i += 1) {
    bills.push({
      id: `bill-a-${String(i).padStart(4, '0')}`,
      shop_id: SHOP_A,
      number: `A-${String(i + 1).padStart(4, '0')}`,
      total_paise: 12345 + i,
      discount_paise: 50,
      subtotal_paise: 12395 + i,
      created_at: `2026-12-01T00:00:${String(i % 60).padStart(2, '0')}Z`,
    });
  }
  // Add a Shop B bill that must never appear in Shop A's snapshot.
  bills.push({
    id: 'bill-b-0001',
    shop_id: SHOP_B,
    number: 'B-0001',
    total_paise: 99999,
    discount_paise: 0,
    subtotal_paise: 99999,
    created_at: '2026-12-01T00:00:00Z',
  });

  return {
    shops: [
      { id: SHOP_A, name: 'Sri Lakshmi Stores', slug: 'sri-lakshmi' },
      { id: SHOP_B, name: 'Other Shop', slug: 'other-shop' },
    ],
    members: [
      { shop_id: SHOP_A, user_id: 'owner-a', role: 'owner', created_at: EXPORTED_AT },
      { shop_id: SHOP_B, user_id: 'owner-b', role: 'owner', created_at: EXPORTED_AT },
    ],
    products: [
      {
        id: 'prod-1',
        shop_id: SHOP_A,
        name: 'Ponni Rice',
        price_paise: 6250,
        created_at: EXPORTED_AT,
      },
      {
        id: 'prod-b-1',
        shop_id: SHOP_B,
        name: 'Shop B Sugar',
        price_paise: 4500,
        created_at: EXPORTED_AT,
      },
    ],
    product_costs: [
      { shop_id: SHOP_A, product_id: 'prod-1', cost_paise: 5125, updated_at: EXPORTED_AT },
    ],
    customers: [{ id: 'cust-1', shop_id: SHOP_A, name: 'Kumar', created_at: EXPORTED_AT }],
    bills,
    bill_items: [
      {
        id: 'bi-1',
        shop_id: SHOP_A,
        bill_id: 'bill-a-0000',
        product_id: 'prod-1',
        qty: 2.5,
        price_paise: 6250,
        line_total_paise: 15625,
      },
    ],
    payments: [
      {
        id: 'pay-1',
        shop_id: SHOP_A,
        bill_id: 'bill-a-0000',
        amount_paise: 12345,
        mode: 'upi',
        paid_at: EXPORTED_AT,
      },
    ],
    stock_moves: [
      {
        id: 'sm-1',
        shop_id: SHOP_A,
        product_id: 'prod-1',
        qty_change: -2.5,
        reason: 'sale',
        created_at: EXPORTED_AT,
      },
    ],
    credit_entries: [
      {
        id: 'ce-1',
        shop_id: SHOP_A,
        customer_id: 'cust-1',
        amount_paise: 5000,
        created_at: EXPORTED_AT,
      },
    ],
    suppliers: [{ id: 'sup-1', shop_id: SHOP_A, name: 'Agro Mill', created_at: EXPORTED_AT }],
    purchases: [
      {
        id: 'pur-1',
        shop_id: SHOP_A,
        supplier_id: 'sup-1',
        total_paise: 500000,
        paid_paise: 200000,
        created_at: EXPORTED_AT,
      },
    ],
    purchase_items: [
      {
        id: 'pi-1',
        shop_id: SHOP_A,
        purchase_id: 'pur-1',
        product_id: 'prod-1',
        qty: 100,
        unit_cost_paise: 5000,
      },
    ],
    supplier_payments: [
      {
        id: 'sp-1',
        shop_id: SHOP_A,
        supplier_id: 'sup-1',
        amount_paise: 200000,
        mode: 'cash',
        created_at: EXPORTED_AT,
      },
    ],
  };
}

describe('full per-shop JSON backup', () => {
  it('covers all 14 shop-scoped tables with deterministic ordering', () => {
    expect(BACKUP_TABLE_SPECS).toHaveLength(14);
    const names = BACKUP_TABLE_SPECS.map((s) => s.table);
    expect(names).toContain('members');
    expect(names).toContain('product_costs');
    expect(names).toContain('stock_moves');
    expect(names).toContain('credit_entries');
    expect(names).toContain('bill_items');
    expect(names).toContain('payments');
    expect(names).toContain('purchase_items');
    expect(names).toContain('supplier_payments');
    for (const spec of BACKUP_TABLE_SPECS) {
      expect(spec.orderBy.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('paginates deterministically past 1,000 rows, filters to one shop, and preserves integer paise', async () => {
    const db = makeFixtureDb();
    const seenRequests: BackupPageRequest[] = [];

    const snapshot = await buildShopBackupSnapshot({
      shopId: SHOP_A,
      shopName: 'Sri Lakshmi Stores',
      isOnline: true,
      exportedAt: EXPORTED_AT,
      pageSize: 1000,
      fetchPage: async (req) => {
        seenRequests.push(req);
        const filtered = db[req.table].filter((row) => row[req.shopColumn] === req.shopId);
        // Sort deterministically according to req.orderBy
        const sorted = [...filtered].sort((a, b) => {
          for (const ord of req.orderBy) {
            const av = String(a[ord.column] ?? '');
            const bv = String(b[ord.column] ?? '');
            if (av !== bv) return ord.ascending ? av.localeCompare(bv) : bv.localeCompare(av);
          }
          return 0;
        });
        return { data: sorted.slice(req.from, req.to + 1), error: null };
      },
    });

    expect(snapshot.schema_version).toBe(BACKUP_SCHEMA_VERSION);
    expect(snapshot.exported_at).toBe(EXPORTED_AT);
    expect(snapshot.shop_id).toBe(SHOP_A);
    expect(snapshot.shop_name).toBe('Sri Lakshmi Stores');

    // Verify multi-page fetch happened for bills (0..999 and 1000..1999)
    const billReqs = seenRequests.filter((r) => r.table === 'bills');
    expect(billReqs).toHaveLength(2);
    expect(billReqs[0]?.from).toBe(0);
    expect(billReqs[0]?.to).toBe(999);
    expect(billReqs[1]?.from).toBe(1000);
    expect(billReqs[1]?.to).toBe(1999);

    // Verify exact row counts and zero Shop B leakage
    expect(snapshot.row_counts.bills).toBe(1250);
    expect(snapshot.tables.bills).toHaveLength(1250);
    expect(snapshot.row_counts.shops).toBe(1);
    expect(snapshot.row_counts.products).toBe(1);
    expect(snapshot.row_counts.members).toBe(1);
    expect(snapshot.tables.bills.every((b) => b.shop_id === SHOP_A)).toBe(true);
    expect(snapshot.tables.products.every((p) => p.shop_id === SHOP_A)).toBe(true);

    // Verify exact unique bill IDs (no skips or duplicates)
    const billIds = new Set(snapshot.tables.bills.map((b) => b.id));
    expect(billIds.size).toBe(1250);

    // Verify exact integer-paise fidelity after JSON round-trip
    const parsed = JSON.parse(serializeBackupSnapshot(snapshot)) as typeof snapshot;
    expect(Number.isInteger(parsed.tables.bills[0]?.total_paise)).toBe(true);
    expect(parsed.tables.bills[0]?.total_paise).toBe(12345);
    expect(parsed.tables.product_costs[0]?.cost_paise).toBe(5125);
    expect(parsed.tables.purchases[0]?.total_paise).toBe(500000);
    expect(parsed.row_counts).toEqual(snapshot.row_counts);
  });

  it('fails closed when offline', async () => {
    await expect(
      buildShopBackupSnapshot({
        shopId: SHOP_A,
        shopName: 'Sri Lakshmi Stores',
        isOnline: false,
        fetchPage: async () => ({ data: [], error: null }),
      })
    ).rejects.toMatchObject({ name: 'BackupError', code: 'offline' });
  });

  it('fails closed if any later page returns an error (never returns truncated snapshot)', async () => {
    const db = makeFixtureDb();
    let errThrown: unknown = null;

    try {
      await buildShopBackupSnapshot({
        shopId: SHOP_A,
        shopName: 'Sri Lakshmi Stores',
        isOnline: true,
        pageSize: 1000,
        fetchPage: async (req) => {
          if (req.table === 'bills' && req.from === 1000) {
            return { data: null, error: { message: 'network timeout' } };
          }
          const filtered = db[req.table].filter((row) => row[req.shopColumn] === req.shopId);
          return { data: filtered.slice(req.from, req.to + 1), error: null };
        },
      });
    } catch (err) {
      errThrown = err;
    }

    expect(errThrown).toBeInstanceOf(BackupError);
    expect((errThrown as BackupError).code).toBe('fetch_failed');
    expect((errThrown as BackupError).table).toBe('bills');
  });

  it('aborts with isolation_violation if a cross-shop row is returned', async () => {
    await expect(
      buildShopBackupSnapshot({
        shopId: SHOP_A,
        shopName: 'Sri Lakshmi Stores',
        isOnline: true,
        fetchPage: async (req) => {
          if (req.table === 'products') {
            return {
              data: [{ id: 'leak-1', shop_id: SHOP_B, name: 'Leaked' }],
              error: null,
            };
          }
          return { data: [], error: null };
        },
      })
    ).rejects.toMatchObject({
      name: 'BackupError',
      code: 'isolation_violation',
      table: 'products',
    });
  });

  it('builds clean dated backup filenames', () => {
    expect(buildBackupFilename('Sri Lakshmi', EXPORTED_AT)).toBe('sri-lakshmi-backup-2026-12-31.json');
  });
});
