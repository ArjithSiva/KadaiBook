import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { PullToRefresh } from '@/components/PullToRefresh';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Banknote,
  MessageCircle,
  Phone,
  QrCode,
} from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { getShopDb, migrateLegacyDbForShop, type CachedCustomer } from '@/lib/db';
import { enqueueOutbox, isNetworkError } from '@/lib/sync';
import { getSupabaseClient } from '@/lib/supabase';
import { formatPaise, rupeesToPaise } from '@/lib/money';
import { buildWhatsAppDueReminderUrl } from '@/lib/whatsapp';
import { useI18n } from '@/i18n/useI18n';
import type { Database } from '@/lib/database.types';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type CreditEntryRow = Database['public']['Tables']['credit_entries']['Row'];

export function CustomerLedgerPage() {
  const { id } = useParams();
  const { membership, shop } = useAuth();
  const { locale } = useI18n();

  const [customer, setCustomer] = useState<CachedCustomer | null>(null);
  const [entries, setEntries] = useState<CreditEntryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Collect payment sheet
  const [sheetOpen, setSheetOpen] = useState(false);
  const [amountRupees, setAmountRupees] = useState('');
  const [mode, setMode] = useState<'cash' | 'upi'>('cash');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const loadLedger = useCallback(async () => {
    if (!membership || !id) return;
    setLoading(true);
    setError(null);
    try {
      if (navigator.onLine) {
        const supabase = getSupabaseClient();
        const [custRes, dueRes, entryRes] = await Promise.all([
          supabase.from('customers').select('*').eq('id', id).single(),
          supabase
            .from('customer_credit_summary')
            .select('due_paise')
            .eq('customer_id', id)
            .maybeSingle(),
          supabase
            .from('credit_entries')
            .select('*')
            .eq('customer_id', id)
            .order('created_at', { ascending: true }),
        ]);
        if (custRes.error) throw custRes.error;
        const merged: CachedCustomer = {
          ...custRes.data,
          due_paise: Number(dueRes.data?.due_paise ?? 0),
        };
        setCustomer(merged);
        await getShopDb(membership.shopId).customers.put(merged);
        setEntries(entryRes.data ?? []);
      } else {
        await migrateLegacyDbForShop(membership.shopId);
        const cached = await getShopDb(membership.shopId).customers.get(id);
        setCustomer(cached ?? null);
      }
    } catch (err) {
      await migrateLegacyDbForShop(membership.shopId);
      const cached = await getShopDb(membership.shopId).customers.get(id);
      if (cached) {
        setCustomer(cached);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load ledger');
      }
    } finally {
      setLoading(false);
    }
  }, [membership, id]);

  useEffect(() => {
    void loadLedger();
  }, [loadLedger]);

  const handleCollectPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!membership || !customer) return;
    setError(null);
    setNotice(null);

    let amountPaise = 0;
    try {
      amountPaise = rupeesToPaise(amountRupees);
    } catch {
      setError('Enter a valid rupee amount.');
      return;
    }
    if (amountPaise <= 0) {
      setError('Amount must be greater than ₹0.');
      return;
    }

    const paymentId = crypto.randomUUID();
    const payload = {
      p_id: paymentId,
      p_shop_id: membership.shopId,
      p_customer_id: customer.id,
      p_amount_paise: amountPaise,
      p_mode: mode,
      p_note: note.trim() || `Collected (${mode.toUpperCase()})`,
    };

    setSaving(true);
    try {
      if (!navigator.onLine) {
        await enqueueOutbox(paymentId, membership.shopId, 'record_credit_payment', payload);
        const nextDue = customer.due_paise - amountPaise;
        await getShopDb(membership.shopId).customers.put({ ...customer, due_paise: nextDue });
        setCustomer({ ...customer, due_paise: nextDue });
        setNotice(`Offline: ${formatPaise(amountPaise)} queued to sync.`);
      } else {
        try {
          const supabase = getSupabaseClient();
          const { error: rpcErr } = await (supabase.rpc as unknown as (
            fn: string,
            params: Record<string, unknown>
          ) => Promise<{ error: Error | null }>)('record_credit_payment', payload);
          if (rpcErr) throw rpcErr;
          setNotice(`Collected ${formatPaise(amountPaise)} (${mode.toUpperCase()}).`);
          await loadLedger();
        } catch (err) {
          if (isNetworkError(err)) {
            await enqueueOutbox(paymentId, membership.shopId, 'record_credit_payment', payload);
            const nextDue = customer.due_paise - amountPaise;
            await getShopDb(membership.shopId).customers.put({ ...customer, due_paise: nextDue });
            setCustomer({ ...customer, due_paise: nextDue });
            setNotice(`Offline: ${formatPaise(amountPaise)} queued to sync.`);
          } else {
            throw err;
          }
        }
      }
      setAmountRupees('');
      setNote('');
      setSheetOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to collect money');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <p className="py-8 text-center text-sm text-muted-foreground">Loading ledger...</p>;
  }

  if (!customer) {
    return (
      <div className="mx-auto max-w-md p-4">
        <p className="font-semibold text-kb-due">{error ?? 'Customer not found'}</p>
        <Link to="/customers" className="text-sm font-semibold text-primary underline">
          Back to Customers
        </Link>
      </div>
    );
  }

  const waUrl = buildWhatsAppDueReminderUrl({
    shopName: shop?.name ?? 'our shop',
    customerName: customer.name,
    customerPhone: customer.phone,
    duePaise: customer.due_paise,
    locale,
  });

  let runningBalance = 0;
  const rowsWithBalance = entries.map((e) => {
    runningBalance += e.amount_paise;
    return { ...e, balancePaise: runningBalance };
  });

  return (
    <PullToRefresh onRefresh={loadLedger}>
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-3">
      <div className="flex items-center gap-2">
        <Link
          to="/customers"
          className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border bg-card text-foreground"
          aria-label="Back to customers"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </Link>
        <div className="min-w-0">
          <h1 className="m-0 truncate text-xl font-bold">{customer.name}</h1>
          {customer.phone && (
            <div className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
              <Phone className="h-3 w-3" aria-hidden="true" />
              <span>{customer.phone}</span>
            </div>
          )}
        </div>
      </div>

      {notice && (
        <div role="status" className="rounded-md border border-kb-ok/30 bg-kb-ok-surface p-2.5 text-xs font-semibold text-kb-ok">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-md border border-kb-due/40 bg-kb-due-surface p-2.5 text-xs font-semibold text-kb-due">
          {error}
        </div>
      )}

      {/* Balance card & actions */}
      <section className="rounded-lg border border-border bg-secondary/50 p-4">
        <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Balance due
        </div>
        <div
          className={`mt-0.5 text-4xl font-extrabold tabular-nums ${
            customer.due_paise > 0 ? 'text-kb-due' : 'text-kb-ok'
          }`}
        >
          {formatPaise(customer.due_paise)}
        </div>
        <div className="mt-1 text-xs text-muted-foreground tabular-nums">
          Credit limit: {formatPaise(customer.credit_limit_paise)}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={() => setSheetOpen(true)}>
            <ArrowDownLeft className="h-4 w-4" aria-hidden="true" />
            <span>Collect money</span>
          </Button>
          {customer.due_paise > 0 && (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-12 items-center gap-2 rounded-md border border-border bg-background px-4 text-sm font-semibold text-foreground no-underline hover:bg-secondary"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              <span>WhatsApp reminder</span>
            </a>
          )}
        </div>
      </section>

      {/* Chronological ledger */}
      <section className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs font-bold uppercase text-muted-foreground">
              <th className="px-3 py-2.5">Date</th>
              <th className="px-3 py-2.5">Entry</th>
              <th className="px-3 py-2.5 text-right">Amount</th>
              <th className="px-3 py-2.5 text-right">Balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rowsWithBalance.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-3 py-6 text-center text-xs text-muted-foreground">
                  No ledger entries yet. Credit bills and payments will appear here.
                </td>
              </tr>
            ) : (
              rowsWithBalance.map((row) => {
                const isCredit = row.amount_paise > 0;
                return (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs text-muted-foreground tabular-nums">
                      {new Date(row.created_at).toLocaleDateString('en-IN')}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        {isCredit ? (
                          <ArrowUpRight className="h-3.5 w-3.5 text-kb-due" aria-hidden="true" />
                        ) : (
                          <ArrowDownLeft className="h-3.5 w-3.5 text-kb-ok" aria-hidden="true" />
                        )}
                        {row.note ?? (isCredit ? 'Credit given' : 'Payment collected')}
                      </span>
                    </td>
                    <td
                      className={`whitespace-nowrap px-3 py-2.5 text-right font-bold tabular-nums ${
                        isCredit ? 'text-kb-due' : 'text-kb-ok'
                      }`}
                    >
                      {isCredit ? '+' : ''}
                      {formatPaise(row.amount_paise)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums">
                      {formatPaise(row.balancePaise)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </section>

      <BottomSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title="Collect money"
        description="Works offline too — queued safely if internet is unavailable."
      >
        <form onSubmit={handleCollectPayment} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm font-semibold">
            <span>Amount received (₹) *</span>
            <Input
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              required
              value={amountRupees}
              onChange={(e) => setAmountRupees(e.target.value)}
              className="text-lg font-bold tabular-nums"
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant={mode === 'cash' ? 'primary' : 'outline'}
              onClick={() => setMode('cash')}
            >
              <Banknote className="h-4 w-4" aria-hidden="true" />
              Cash
            </Button>
            <Button
              variant={mode === 'upi' ? 'primary' : 'outline'}
              onClick={() => setMode('upi')}
            >
              <QrCode className="h-4 w-4" aria-hidden="true" />
              UPI
            </Button>
          </div>
          <Input
            placeholder="Note (optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <Button type="submit" variant="pay" disabled={saving} className="w-full">
            {saving ? 'Saving...' : 'Confirm collection'}
          </Button>
        </form>
      </BottomSheet>
    </div>
    </PullToRefresh>
  );
}
