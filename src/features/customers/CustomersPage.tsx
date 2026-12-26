import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useAutoAnimate } from '@formkit/auto-animate/react';
import { PullToRefresh } from '@/components/PullToRefresh';
import { AlertTriangle, ChevronRight, MessageCircle, Phone, Search, UserPlus } from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { useI18n } from '@/i18n/useI18n';
import { getShopDb, migrateLegacyDbForShop, type CachedCustomer } from '@/lib/db';
import { getSupabaseClient } from '@/lib/supabase';
import { formatPaise, rupeesToPaise } from '@/lib/money';
import { buildWhatsAppDueReminderUrl } from '@/lib/whatsapp';
import { Badge } from '@/components/ui/badge';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function CustomersPage() {
  const { membership, shop } = useAuth();
  const { locale } = useI18n();
  const [listRef] = useAutoAnimate<HTMLUListElement>();

  const [customers, setCustomers] = useState<CachedCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [dueOnly, setDueOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<CachedCustomer | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [limitRupees, setLimitRupees] = useState('5000');
  const [saving, setSaving] = useState(false);

  const loadCustomers = useCallback(async () => {
    if (!membership) return;
    setLoading(true);
    try {
      if (navigator.onLine) {
        const supabase = getSupabaseClient();
        const [custRes, dueRes] = await Promise.all([
          supabase
            .from('customers')
            .select('*')
            .eq('shop_id', membership.shopId)
            .order('name', { ascending: true }),
          supabase
            .from('customer_credit_summary')
            .select('customer_id, due_paise')
            .eq('shop_id', membership.shopId),
        ]);
        if (custRes.error) throw custRes.error;
        const dueMap = new Map<string, number>();
        for (const d of dueRes.data ?? []) {
          if (d.customer_id) dueMap.set(d.customer_id, Number(d.due_paise ?? 0));
        }
        const merged: CachedCustomer[] = (custRes.data ?? []).map((c) => ({
          ...c,
          due_paise: dueMap.get(c.id) ?? 0,
        }));
        setCustomers(merged);
        await getShopDb(membership.shopId).customers.bulkPut(merged);
      } else {
        await migrateLegacyDbForShop(membership.shopId);
        const cached = await getShopDb(membership.shopId).customers
          .where('shop_id')
          .equals(membership.shopId)
          .toArray();
        setCustomers(cached.sort((a, b) => a.name.localeCompare(b.name)));
      }
    } catch (err) {
      // Fallback to isolated per-shop Dexie cache on network failure
      await migrateLegacyDbForShop(membership.shopId);
      const cached = await getShopDb(membership.shopId).customers
        .where('shop_id')
        .equals(membership.shopId)
        .toArray();
      if (cached.length > 0) {
        setCustomers(cached.sort((a, b) => a.name.localeCompare(b.name)));
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load customers');
      }
    } finally {
      setLoading(false);
    }
  }, [membership]);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (dueOnly && c.due_paise <= 0) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || (c.phone ?? '').includes(q);
    });
  }, [customers, search, dueOnly]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setPhone('');
    setLimitRupees('5000');
    setSheetOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!membership || !name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const limitPaise = Math.max(0, rupeesToPaise(limitRupees || '0'));
      const supabase = getSupabaseClient();
      if (editing) {
        const { error: updErr } = await supabase
          .from('customers')
          .update({
            name: name.trim(),
            phone: phone.trim() || null,
            credit_limit_paise: limitPaise,
          })
          .eq('id', editing.id);
        if (updErr) throw updErr;
      } else {
        const { error: insErr } = await supabase.from('customers').insert({
          shop_id: membership.shopId,
          name: name.trim(),
          phone: phone.trim() || null,
          credit_limit_paise: limitPaise,
        });
        if (insErr) throw insErr;
      }
      setSheetOpen(false);
      await loadCustomers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save customer');
    } finally {
      setSaving(false);
    }
  };

  const totalDuePaise = useMemo(
    () => customers.reduce((sum, c) => sum + Math.max(0, c.due_paise), 0),
    [customers]
  );

  return (
    <PullToRefresh onRefresh={loadCustomers}>
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="m-0 text-xl font-bold">
            {locale === 'ta' ? 'வாடிக்கையாளர்கள்' : 'Customers'}
          </h1>
          <p className="m-0 text-xs font-semibold text-kb-due tabular-nums">
            Total due: {formatPaise(totalDuePaise)}
          </p>
        </div>
        <Button onClick={openAdd}>
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          <span>{locale === 'ta' ? 'புதிய வாடிக்கையாளர்' : 'Add customer'}</span>
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-48">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              locale === 'ta' ? 'பெயர் அல்லது எண் தேடு...' : 'Search name or phone...'
            }
            className="pl-9"
          />
        </div>
        <Button
          variant={dueOnly ? 'due' : 'outline'}
          onClick={() => setDueOnly((prev) => !prev)}
        >
          <MessageCircle className="h-4 w-4" aria-hidden="true" />
          <span>{locale === 'ta' ? 'பாக்கி மட்டும்' : 'Due reminders'}</span>
        </Button>
      </div>

      {error && (
        <div role="alert" className="rounded-md border border-kb-due/40 bg-kb-due-surface p-2.5 text-xs font-semibold text-kb-due">
          {error}
        </div>
      )}

      {loading ? (
        <p className="m-0 py-8 text-center text-sm text-muted-foreground">
          Loading customers...
        </p>
      ) : filtered.length === 0 ? (
        <section className="rounded-lg border border-border bg-secondary/40 p-6 text-center">
          <p className="m-0 text-sm font-semibold">No customers yet.</p>
          <p className="m-0 mt-1 text-xs text-muted-foreground">
            Add a regular customer to track credit (kadan) and send reminders.
          </p>
        </section>
      ) : (
        <ul
          ref={listRef}
          className="m-0 list-none divide-y divide-border overflow-hidden rounded-lg border border-border bg-card p-0"
        >
          {filtered.map((c) => {
            const overLimit = c.credit_limit_paise > 0 && c.due_paise > c.credit_limit_paise;
            const nearLimit =
              !overLimit &&
              c.credit_limit_paise > 0 &&
              c.due_paise >= c.credit_limit_paise * 0.8;

            return (
              <li key={c.id} className="flex items-center justify-between gap-2 px-3.5 py-3 hover:bg-secondary/60">
                <Link
                  to={`/customers/${c.id}`}
                  className="flex min-h-12 min-w-0 flex-1 items-center justify-between gap-3 text-foreground no-underline"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold">{c.name}</span>
                      {overLimit && (
                        <Badge variant="due">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          Over limit
                        </Badge>
                      )}
                      {nearLimit && (
                        <Badge variant="warn">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          Near limit
                        </Badge>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
                      {c.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3 w-3" aria-hidden="true" />
                          {c.phone}
                        </span>
                      )}
                      <span>Limit: {formatPaise(c.credit_limit_paise)}</span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <div className="text-right">
                      <div
                        className={`text-base font-extrabold tabular-nums ${
                          c.due_paise > 0 ? 'text-kb-due' : 'text-kb-ok'
                        }`}
                      >
                        {formatPaise(c.due_paise)}
                      </div>
                      <div className="text-[10px] font-semibold uppercase text-muted-foreground">
                        {c.due_paise > 0 ? 'Due' : 'Clear'}
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  </div>
                </Link>
                {c.due_paise > 0 && (
                  <a
                    href={buildWhatsAppDueReminderUrl({
                      shopName: shop?.name ?? 'KadaiBook',
                      customerName: c.name,
                      customerPhone: c.phone,
                      duePaise: c.due_paise,
                      locale,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Send WhatsApp due reminder to ${c.name}`}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-border bg-background text-kb-ok hover:bg-kb-ok-surface"
                  >
                    <MessageCircle className="h-5 w-5" aria-hidden="true" />
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <BottomSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title={editing ? 'Edit customer' : 'Add customer'}
      >
        <form onSubmit={handleSave} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm font-semibold">
            <span>Name *</span>
            <Input required value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            <span>Phone</span>
            <Input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="98401 23456"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            <span>Credit limit (₹)</span>
            <Input
              type="number"
              min="0"
              step="1"
              value={limitRupees}
              onChange={(e) => setLimitRupees(e.target.value)}
              className="tabular-nums"
            />
          </label>
          <Button type="submit" disabled={saving} className="w-full">
            {saving ? 'Saving...' : 'Save customer'}
          </Button>
        </form>
      </BottomSheet>
    </div>
    </PullToRefresh>
  );
}
