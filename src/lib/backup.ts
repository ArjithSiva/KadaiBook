import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';

export const BACKUP_SCHEMA_VERSION = 'kadaibook-backup-v1' as const;
export const DEFAULT_BACKUP_PAGE_SIZE = 1000;

export type BackupTableName =
  | 'shops'
  | 'members'
  | 'products'
  | 'product_costs'
  | 'customers'
  | 'bills'
  | 'bill_items'
  | 'payments'
  | 'stock_moves'
  | 'credit_entries'
  | 'suppliers'
  | 'purchases'
  | 'purchase_items'
  | 'supplier_payments';

export type BackupTableRows<T extends BackupTableName> =
  Database['public']['Tables'][T]['Row'];

export interface BackupOrderSpec {
  readonly column: string;
  readonly ascending: boolean;
}

export interface BackupTableSpec {
  readonly table: BackupTableName;
  readonly shopColumn: 'id' | 'shop_id';
  readonly orderBy: readonly BackupOrderSpec[];
}

/**
 * Complete list of all 14 shop-scoped tables in public schema (audited against
 * src/lib/database.types.ts). Excludes auth credentials, API keys, and secrets.
 * Note: day_closes does not exist as a table (computed via get_day_close_summary RPC).
 */
export const BACKUP_TABLE_SPECS: readonly BackupTableSpec[] = [
  { table: 'shops', shopColumn: 'id', orderBy: [{ column: 'id', ascending: true }] },
  {
    table: 'members',
    shopColumn: 'shop_id',
    orderBy: [
      { column: 'created_at', ascending: true },
      { column: 'user_id', ascending: true },
    ],
  },
  {
    table: 'products',
    shopColumn: 'shop_id',
    orderBy: [
      { column: 'created_at', ascending: true },
      { column: 'id', ascending: true },
    ],
  },
  {
    table: 'product_costs',
    shopColumn: 'shop_id',
    orderBy: [{ column: 'product_id', ascending: true }],
  },
  {
    table: 'customers',
    shopColumn: 'shop_id',
    orderBy: [
      { column: 'created_at', ascending: true },
      { column: 'id', ascending: true },
    ],
  },
  {
    table: 'bills',
    shopColumn: 'shop_id',
    orderBy: [
      { column: 'created_at', ascending: true },
      { column: 'id', ascending: true },
    ],
  },
  {
    table: 'bill_items',
    shopColumn: 'shop_id',
    orderBy: [{ column: 'id', ascending: true }],
  },
  {
    table: 'payments',
    shopColumn: 'shop_id',
    orderBy: [
      { column: 'paid_at', ascending: true },
      { column: 'id', ascending: true },
    ],
  },
  {
    table: 'stock_moves',
    shopColumn: 'shop_id',
    orderBy: [
      { column: 'created_at', ascending: true },
      { column: 'id', ascending: true },
    ],
  },
  {
    table: 'credit_entries',
    shopColumn: 'shop_id',
    orderBy: [
      { column: 'created_at', ascending: true },
      { column: 'id', ascending: true },
    ],
  },
  {
    table: 'suppliers',
    shopColumn: 'shop_id',
    orderBy: [
      { column: 'created_at', ascending: true },
      { column: 'id', ascending: true },
    ],
  },
  {
    table: 'purchases',
    shopColumn: 'shop_id',
    orderBy: [
      { column: 'created_at', ascending: true },
      { column: 'id', ascending: true },
    ],
  },
  {
    table: 'purchase_items',
    shopColumn: 'shop_id',
    orderBy: [{ column: 'id', ascending: true }],
  },
  {
    table: 'supplier_payments',
    shopColumn: 'shop_id',
    orderBy: [
      { column: 'created_at', ascending: true },
      { column: 'id', ascending: true },
    ],
  },
] as const;

export type BackupTablesData = {
  [K in BackupTableName]: BackupTableRows<K>[];
};

export type BackupRowCounts = Record<BackupTableName, number>;

export interface ShopBackupSnapshot {
  schema_version: typeof BACKUP_SCHEMA_VERSION;
  exported_at: string;
  shop_id: string;
  shop_name: string;
  row_counts: BackupRowCounts;
  tables: BackupTablesData;
}

export type BackupErrorCode = 'offline' | 'fetch_failed' | 'isolation_violation';

export class BackupError extends Error {
  readonly code: BackupErrorCode;
  readonly table: BackupTableName | undefined;

  constructor(code: BackupErrorCode, message: string, table?: BackupTableName) {
    super(message);
    this.name = 'BackupError';
    this.code = code;
    this.table = table;
  }
}

export interface BackupPageRequest {
  table: BackupTableName;
  shopColumn: 'id' | 'shop_id';
  shopId: string;
  orderBy: readonly BackupOrderSpec[];
  from: number;
  to: number;
}

export interface BackupPageResult {
  data: Record<string, unknown>[] | null;
  error: { message: string } | null;
}

export type BackupPageFetcher = (req: BackupPageRequest) => Promise<BackupPageResult>;

export interface BuildShopBackupOptions {
  shopId: string;
  shopName: string;
  fetchPage: BackupPageFetcher;
  pageSize?: number;
  isOnline?: boolean;
  exportedAt?: string;
}

/**
 * Fetch every row of a single shop-scoped table using deterministic pagination.
 * Fails closed on any page error or cross-shop row mismatch.
 */
async function fetchAllTableRows(
  spec: BackupTableSpec,
  shopId: string,
  fetchPage: BackupPageFetcher,
  pageSize: number
): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  let from = 0;

  while (true) {
    const to = from + pageSize - 1;
    const { data, error } = await fetchPage({
      table: spec.table,
      shopColumn: spec.shopColumn,
      shopId,
      orderBy: spec.orderBy,
      from,
      to,
    });

    if (error) {
      throw new BackupError(
        'fetch_failed',
        `Failed to fetch ${spec.table} (${from}..${to}): ${error.message}`,
        spec.table
      );
    }

    if (!data) {
      throw new BackupError(
        'fetch_failed',
        `Empty response while fetching ${spec.table} (${from}..${to})`,
        spec.table
      );
    }

    // Defense-in-depth: abort if any returned row does not match the requested shopId.
    for (const row of data) {
      const ownerId = row[spec.shopColumn];
      if (ownerId !== shopId) {
        throw new BackupError(
          'isolation_violation',
          `Cross-shop row detected in ${spec.table}`,
          spec.table
        );
      }
    }

    rows.push(...data);

    if (data.length < pageSize) {
      break;
    }

    from += pageSize;
  }

  return rows;
}

/**
 * Build a complete, fail-closed, single-shop JSON backup snapshot.
 * If offline or if any table/page fetch fails, throws BackupError instead of
 * returning a truncated snapshot.
 */
export async function buildShopBackupSnapshot(
  options: BuildShopBackupOptions
): Promise<ShopBackupSnapshot> {
  const isOnline =
    options.isOnline ?? (typeof navigator === 'undefined' ? true : navigator.onLine);
  if (!isOnline) {
    throw new BackupError('offline', 'Cannot export full backup while offline.');
  }

  const pageSize = Math.max(1, Math.trunc(options.pageSize ?? DEFAULT_BACKUP_PAGE_SIZE));
  const exportedAt = options.exportedAt ?? new Date().toISOString();

  const tables = {} as Record<BackupTableName, Record<string, unknown>[]>;
  const rowCounts = {} as BackupRowCounts;

  for (const spec of BACKUP_TABLE_SPECS) {
    const tableRows = await fetchAllTableRows(spec, options.shopId, options.fetchPage, pageSize);
    tables[spec.table] = tableRows;
    rowCounts[spec.table] = tableRows.length;
  }

  return {
    schema_version: BACKUP_SCHEMA_VERSION,
    exported_at: exportedAt,
    shop_id: options.shopId,
    shop_name: options.shopName,
    row_counts: rowCounts,
    tables: tables as unknown as BackupTablesData,
  };
}

/**
 * Export a complete single-shop backup directly via the authenticated Supabase client.
 */
export async function exportShopBackup(
  supabase: SupabaseClient<Database>,
  shopId: string,
  shopName: string,
  options?: { pageSize?: number; isOnline?: boolean; exportedAt?: string }
): Promise<ShopBackupSnapshot> {
  const fetchPage: BackupPageFetcher = async (req) => {
    type DynamicFilterBuilder = {
      eq(column: string, value: string): DynamicFilterBuilder;
      order(column: string, options: { ascending: boolean }): DynamicFilterBuilder;
      range(
        from: number,
        to: number
      ): Promise<{ data: Record<string, unknown>[] | null; error: { message: string } | null }>;
    };

    const tableClient = (
      supabase as unknown as {
        from(table: string): { select(columns: string): DynamicFilterBuilder };
      }
    ).from(req.table);

    let query = tableClient.select('*').eq(req.shopColumn, req.shopId);

    for (const order of req.orderBy) {
      query = query.order(order.column, { ascending: order.ascending });
    }

    const { data, error } = await query.range(req.from, req.to);
    return {
      data: data ?? null,
      error: error ? { message: error.message } : null,
    };
  };

  return buildShopBackupSnapshot({
    shopId,
    shopName,
    fetchPage,
    ...(options?.pageSize !== undefined ? { pageSize: options.pageSize } : {}),
    ...(options?.isOnline !== undefined ? { isOnline: options.isOnline } : {}),
    ...(options?.exportedAt !== undefined ? { exportedAt: options.exportedAt } : {}),
  });
}

export function serializeBackupSnapshot(snapshot: ShopBackupSnapshot): string {
  return JSON.stringify(snapshot, null, 2);
}

export function buildBackupFilename(shopSlug: string, exportedAtIso: string): string {
  const dateTag = exportedAtIso.slice(0, 10);
  const safeSlug = shopSlug.trim().toLowerCase().replace(/[^a-z0-9-_]+/g, '-') || 'shop';
  return `${safeSlug}-backup-${dateTag}.json`;
}

export function downloadJson(filename: string, jsonContent: string): void {
  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename.endsWith('.json') ? filename : `${filename}.json`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
