import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useAutoAnimate } from '@formkit/auto-animate/react';
import { PullToRefresh } from '@/components/PullToRefresh';
import {
  ArrowDownLeft,
  Banknote,
  Building2,
  Camera,
  Edit3,
  PackagePlus,
  Phone,
  Plus,
  QrCode,
  Shield,
  Trash2,
  Truck,
} from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { useI18n } from '@/i18n/useI18n';
import { getSupabaseClient } from '@/lib/supabase';
import { calcLineTotalPaise, formatPaise, normalizeQty, rupeesToPaise } from '@/lib/money';
import type { Database, Json } from '@/lib/database.types';
import { Badge } from '@/components/ui/badge';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type SupplierDueRow = Database['public']['Views']['supplier_due_summary']['Row'];
type ProductRow = Database['public']['Tables']['products']['Row'];
type PurchaseRow = Database['public']['Tables']['purchases']['Row'];
type PayMode = 'cash' | 'upi' | 'bank';

const BillPhotoDraftSheet = lazy(() =>
  import('@/features/ai/BillPhotoDraftSheet').then((m) => ({
    default: m.BillPhotoDraftSheet,
  }))
);

interface DraftPurchaseItem {
  id: string;
  productId: string;
  qty: string;
  unitCostRupees: string;
}

export function PurchasesPage() {
  const { membership, isOwner } = useAuth();
  const { t, locale } = useI18n();
  const [listRef] = useAutoAnimate<HTMLUListElement>();

  const [suppliers, setSuppliers] = useState<SupplierDueRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [recentPurchases, setRecentPurchases] = useState<PurchaseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add/Edit Supplier Sheet
  const [supSheetOpen, setSupSheetOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<SupplierDueRow | null>(null);
  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supNote, setSupNote] = useState('');
  const [supSaving, setSupSaving] = useState(false);

  // Record Purchase Sheet
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [purchaseSupplierId, setPurchaseSupplierId] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [draftItems, setDraftItems] = useState<DraftPurchaseItem[]>([]);
  const [paidNowRupees, setPaidNowRupees] = useState('');
  const [payMode, setPayMode] = useState<PayMode>('cash');
  const [purchaseSaving, setPurchaseSaving] = useState(false);

  // Pay Supplier Sheet
  const [payTarget, setPayTarget] = useState<SupplierDueRow | null>(null);
  const [payAmountRupees, setPayAmountRupees] = useState('');
  const [supplierPayMode, setSupplierPayMode] = useState<PayMode>('cash');
  const [supplierPayNote, setSupplierPayNote] = useState('');
  const [paySaving, setPaySaving] = useState(false);

  // Bill photo OCR draft sheet
  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);

  const loadData = useCallback(async () => {
    if (!membership || !isOwner) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const supabase = getSupabaseClient();
      const [supRes, prodRes, purchRes] = await Promise.all([
        supabase
          .from('supplier_due_summary')
          .select('*')
          .eq('shop_id', membership.shopId)
          .order('name', { ascending: true }),
        supabase
          .from('products')
          .select('*')
          .eq('shop_id', membership.shopId)
          .eq('is_active', true)
          .order('name', { ascending: true }),
        supabase
          .from('purchases')
          .select('*')
          .eq('shop_id', membership.shopId)
          .order('purchased_at', { ascending: false })
          .limit(15),
      ]);

      if (supRes.error) throw supRes.error;
      if (prodRes.error) throw prodRes.error;
      if (purchRes.error) throw purchRes.error;

      setSuppliers(supRes.data ?? []);
      setProducts(prodRes.data ?? []);
      setRecentPurchases(purchRes.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load purchases');
    } finally {
      setLoading(false);
    }
  }, [membership, isOwner]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const totalSupplierDuePaise = useMemo(
    () => suppliers.reduce((sum, s) => sum + Math.max(0, Number(s.due_paise ?? 0)), 0),
    [suppliers]
  );

  const supplierNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of suppliers) {
      if (s.supplier_id && s.name) map.set(s.supplier_id, s.name);
    }
    return map;
  }, [suppliers]);

  const draftTotalPaise = useMemo(() => {
    let total = 0;
    for (const row of draftItems) {
      const qtyNum = Number(row.qty);
      if (!row.productId || !Number.isFinite(qtyNum) || qtyNum <= 0) continue;
      if (!row.unitCostRupees.trim()) continue;
      try {
        const unitCostPaise = rupeesToPaise(row.unitCostRupees);
        if (unitCostPaise < 0) continue;
        total += calcLineTotalPaise(unitCostPaise, qtyNum);
      } catch {
        // Ignore partial input while typing
      }
    }
    return total;
  }, [draftItems]);

  if (!isOwner) {
    return (
      <section className="mx-auto max-w-md rounded-lg border border-kb-warn/40 bg-kb-warn-surface p-5">
        <div className="flex items-center gap-2 font-bold text-kb-warn">
          <Shield className="h-5 w-5" aria-hidden="true" />
          <span>{t.roles.ownerOnlyTitle}</span>
        </div>
        <p className="m-0 mt-2 text-sm">
          {locale === 'ta'
            ? 'கொள்முதல் மற்றும் விநியோகஸ்தர் பாக்கி விவரங்கள் உரிமையாளருக்கு மட்டுமே தெரியும்.'
            : 'Purchases, unit cost prices, and supplier dues are only visible to the shop owner.'}
        </p>
      </section>
    );
  }

  const openAddSupplier = () => {
    setEditingSupplier(null);
    setSupName('');
    setSupPhone('');
    setSupNote('');
    setSupSheetOpen(true);
  };

  const openEditSupplier = (s: SupplierDueRow) => {
    setEditingSupplier(s);
    setSupName(s.name ?? '');
    setSupPhone(s.phone ?? '');
    setSupNote(s.note ?? '');
    setSupSheetOpen(true);
  };

  const handleSaveSupplier = async (e: FormEvent) => {
    e.preventDefault();
    if (!membership || !supName.trim()) return;
    setSupSaving(true);
    setError(null);
    setNotice(null);
    try {
      const supabase = getSupabaseClient();
      if (editingSupplier?.supplier_id) {
        const { error: updErr } = await supabase
          .from('suppliers')
          .update({
            name: supName.trim(),
            phone: supPhone.trim() || null,
            note: supNote.trim() || null,
          })
          .eq('id', editingSupplier.supplier_id);
        if (updErr) throw updErr;
        setNotice(locale === 'ta' ? 'விநியோகஸ்தர் புதுப்பிக்கப்பட்டார்.' : 'Supplier updated.');
      } else {
        const { error: insErr } = await supabase.from('suppliers').insert({
          shop_id: membership.shopId,
          name: supName.trim(),
          phone: supPhone.trim() || null,
          note: supNote.trim() || null,
        });
        if (insErr) throw insErr;
        setNotice(locale === 'ta' ? 'புதிய விநியோகஸ்தர் சேர்க்கப்பட்டார்.' : 'Supplier added.');
      }
      setSupSheetOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save supplier');
    } finally {
      setSupSaving(false);
    }
  };

  const openNewPurchase = (preselectSupplierId?: string) => {
    const firstProd = products[0];
    setPurchaseSupplierId(preselectSupplierId ?? suppliers[0]?.supplier_id ?? '');
    setInvoiceNo('');
    setPaidNowRupees('');
    setPayMode('cash');
    setDraftItems([
      {
        id: crypto.randomUUID(),
        productId: firstProd?.id ?? '',
        qty: '1',
        unitCostRupees: '',
      },
    ]);
    setPurchaseOpen(true);
  };

  const addDraftRow = () => {
    const firstProd = products[0];
    setDraftItems((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        productId: firstProd?.id ?? '',
        qty: '1',
        unitCostRupees: '',
      },
    ]);
  };

  const updateDraftRow = (id: string, patch: Partial<DraftPurchaseItem>) => {
    setDraftItems((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeDraftRow = (id: string) => {
    setDraftItems((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
  };

  const handlePostPurchase = async (e: FormEvent) => {
    e.preventDefault();
    if (!membership || !purchaseSupplierId) {
      setError('Select a supplier first.');
      return;
    }

    setError(null);
    setNotice(null);

    const parsedItems: {
      id: string;
      product_id: string;
      name_snapshot: string;
      qty: number;
      unit_cost_paise: number;
    }[] = [];

    for (const row of draftItems) {
      if (!row.productId) {
        setError('Select a product for every row.');
        return;
      }
      const prod = products.find((p) => p.id === row.productId);
      if (!prod) continue;
      let qty: number;
      let unitCostPaise: number;
      try {
        qty = normalizeQty(Number(row.qty));
        unitCostPaise = rupeesToPaise(row.unitCostRupees || '0');
      } catch {
        setError('Enter valid quantity and unit cost.');
        return;
      }
      if (unitCostPaise < 0) {
        setError('Unit cost cannot be negative.');
        return;
      }
      parsedItems.push({
        id: crypto.randomUUID(),
        product_id: prod.id,
        name_snapshot: prod.name,
        qty,
        unit_cost_paise: unitCostPaise,
      });
    }

    if (parsedItems.length === 0) {
      setError('Add at least one item.');
      return;
    }

    const totalPaise = parsedItems.reduce(
      (sum, item) => sum + calcLineTotalPaise(item.unit_cost_paise, item.qty),
      0
    );

    let paidPaise = 0;
    if (paidNowRupees.trim()) {
      try {
        paidPaise = rupeesToPaise(paidNowRupees);
      } catch {
        setError('Enter a valid paid amount.');
        return;
      }
    }
    if (paidPaise < 0 || paidPaise > totalPaise) {
      setError(`Paid amount must be between ₹0 and ${formatPaise(totalPaise)}.`);
      return;
    }

    const payload = {
      id: crypto.randomUUID(),
      shop_id: membership.shopId,
      supplier_id: purchaseSupplierId,
      invoice_no: invoiceNo.trim() || null,
      purchased_at: new Date().toISOString(),
      paid_paise: paidPaise,
      payment_mode: payMode,
      payment_id: crypto.randomUUID(),
      items: parsedItems,
    };

    setPurchaseSaving(true);
    try {
      const supabase = getSupabaseClient();
      const { error: rpcErr } = await supabase.rpc('post_purchase', {
        payload: payload as unknown as Json,
      });
      if (rpcErr) throw rpcErr;
      setPurchaseOpen(false);
      setNotice(
        locale === 'ta'
          ? `கொள்முதல் (${formatPaise(totalPaise)}) சேமிக்கப்பட்டது. இருப்பு புதுப்பிக்கப்பட்டது.`
          : `Purchase (${formatPaise(totalPaise)}) recorded. Stock & product costs updated.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record purchase');
    } finally {
      setPurchaseSaving(false);
    }
  };

  const handlePaySupplier = async (e: FormEvent) => {
    e.preventDefault();
    if (!membership || !payTarget?.supplier_id) return;
    setError(null);
    setNotice(null);

    let amountPaise = 0;
    try {
      amountPaise = rupeesToPaise(payAmountRupees);
    } catch {
      setError('Enter a valid rupee amount.');
      return;
    }
    if (amountPaise <= 0) {
      setError('Amount must be greater than ₹0.');
      return;
    }

    setPaySaving(true);
    try {
      const supabase = getSupabaseClient();
      const { error: rpcErr } = await supabase.rpc('record_supplier_payment', {
        p_id: crypto.randomUUID(),
        p_shop_id: membership.shopId,
        p_supplier_id: payTarget.supplier_id,
        p_amount_paise: amountPaise,
        p_mode: supplierPayMode,
        ...(supplierPayNote.trim() ? { p_note: supplierPayNote.trim() } : {}),
      });
      if (rpcErr) throw rpcErr;
      setPayTarget(null);
      setPayAmountRupees('');
      setSupplierPayNote('');
      setNotice(
        locale === 'ta'
          ? `${payTarget.name}-க்கு ${formatPaise(amountPaise)} செலுத்தப்பட்டது.`
          : `Paid ${formatPaise(amountPaise)} to ${payTarget.name}.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record supplier payment');
    } finally {
      setPaySaving(false);
    }
  };

  return (
    <PullToRefresh onRefresh={loadData}>
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="m-0 text-xl font-bold">
            {locale === 'ta' ? 'கொள்முதல் & விநியோகஸ்தர் பாக்கி' : 'Purchases & Suppliers'}
          </h1>
          <p className="m-0 text-xs font-semibold text-kb-due tabular-nums">
            {locale === 'ta' ? 'மொத்த விநியோகஸ்தர் பாக்கி: ' : 'Total supplier due: '}
            {formatPaise(totalSupplierDuePaise)}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={openAddSupplier}>
            <Truck className="h-4 w-4" aria-hidden="true" />
            <span>{locale === 'ta' ? 'விநியோகஸ்தர் சேர்' : 'Add supplier'}</span>
          </Button>
          <Button
            variant="outline"
            onClick={() => setPhotoSheetOpen(true)}
            disabled={suppliers.length === 0 || products.length === 0}
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
            <span>{locale === 'ta' ? 'பில் ஸ்கேன்' : 'Scan supplier bill'}</span>
          </Button>
          <Button
            onClick={() => openNewPurchase()}
            disabled={suppliers.length === 0 || products.length === 0}
          >
            <PackagePlus className="h-4 w-4" aria-hidden="true" />
            <span>{locale === 'ta' ? 'கொள்முதல் பதிவு' : 'Record purchase'}</span>
          </Button>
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

      {/* Supplier list with live dues */}
      {loading ? (
        <p className="m-0 py-8 text-center text-sm text-muted-foreground">
          {locale === 'ta' ? 'ஏற்றப்படுகிறது...' : 'Loading suppliers...'}
        </p>
      ) : suppliers.length === 0 ? (
        <section className="rounded-lg border border-border bg-secondary/40 p-6 text-center">
          <p className="m-0 text-sm font-semibold">
            {locale === 'ta' ? 'விநியோகஸ்தர்கள் இன்னும் சேர்க்கப்படவில்லை.' : 'No suppliers yet.'}
          </p>
          <p className="m-0 mt-1 text-xs text-muted-foreground">
            {locale === 'ta'
              ? 'கொள்முதல் மற்றும் பாக்கி கணக்கைத் தொடங்க ஒரு விநியோகஸ்தரைச் சேர்க்கவும்.'
              : 'Add a wholesale supplier to record purchase invoices and track dues.'}
          </p>
        </section>
      ) : (
        <ul
          ref={listRef}
          className="m-0 list-none divide-y divide-border overflow-hidden rounded-lg border border-border bg-card p-0"
        >
          {suppliers.map((s) => {
            const duePaise = Number(s.due_paise ?? 0);
            const purchasedPaise = Number(s.total_purchased_paise ?? 0);
            const paidPaise = Number(s.total_paid_paise ?? 0);
            return (
              <li
                key={s.supplier_id}
                className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold">{s.name}</span>
                    {duePaise > 0 ? (
                      <Badge variant="due">
                        {locale === 'ta' ? 'பாக்கி' : 'Due'}
                      </Badge>
                    ) : (
                      <Badge variant="ok">
                        {locale === 'ta' ? 'தீர்ந்தது' : 'Clear'}
                      </Badge>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
                    {s.phone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="h-3 w-3" aria-hidden="true" />
                        {s.phone}
                      </span>
                    )}
                    <span>
                      {locale === 'ta' ? 'கொள்முதல்' : 'Purchased'}: {formatPaise(purchasedPaise)}
                    </span>
                    <span>
                      {locale === 'ta' ? 'செலுத்தியது' : 'Paid'}: {formatPaise(paidPaise)}
                    </span>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <div className="mr-1 text-right">
                    <div
                      className={`text-base font-extrabold tabular-nums ${
                        duePaise > 0 ? 'text-kb-due' : 'text-kb-ok'
                      }`}
                    >
                      {formatPaise(duePaise)}
                    </div>
                    <div className="text-[10px] font-semibold uppercase text-muted-foreground">
                      {locale === 'ta' ? 'பாக்கி' : 'Due'}
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => openNewPurchase(s.supplier_id ?? undefined)}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    {locale === 'ta' ? 'பில்' : 'Purchase'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setPayTarget(s);
                      setPayAmountRupees(duePaise > 0 ? (duePaise / 100).toString() : '');
                      setSupplierPayMode('cash');
                      setSupplierPayNote('');
                    }}
                  >
                    <ArrowDownLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    {locale === 'ta' ? 'பணம் செலுத்து' : 'Pay'}
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => openEditSupplier(s)}
                    aria-label={`Edit ${s.name ?? 'supplier'}`}
                  >
                    <Edit3 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Recent purchases */}
      {recentPurchases.length > 0 && (
        <section className="overflow-hidden rounded-lg border border-border bg-card">
          <div className="border-b border-border bg-secondary/40 px-3.5 py-2 text-xs font-bold uppercase text-muted-foreground">
            {locale === 'ta' ? 'சமீபத்திய கொள்முதல் பில்கள்' : 'Recent Purchases'}
          </div>
          <ul className="m-0 list-none divide-y divide-border p-0">
            {recentPurchases.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-sm"
              >
                <div>
                  <div className="font-semibold">
                    {supplierNameMap.get(p.supplier_id) ?? 'Supplier'}
                    {p.invoice_no ? ` · #${p.invoice_no}` : ''}
                  </div>
                  <div className="text-xs text-muted-foreground tabular-nums">
                    {new Date(p.purchased_at).toLocaleDateString('en-IN')}
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="font-bold">{formatPaise(p.total_paise)}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {locale === 'ta' ? 'செலுத்தியது' : 'Paid'}: {formatPaise(p.paid_paise)}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Add / Edit Supplier Sheet */}
      <BottomSheet
        open={supSheetOpen}
        onOpenChange={setSupSheetOpen}
        title={
          editingSupplier
            ? locale === 'ta'
              ? 'விநியோகஸ்தரைத் திருத்து'
              : 'Edit supplier'
            : locale === 'ta'
              ? 'புதிய விநியோகஸ்தர்'
              : 'Add supplier'
        }
      >
        <form onSubmit={handleSaveSupplier} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm font-semibold">
            <span>{locale === 'ta' ? 'பெயர் *' : 'Supplier name *'}</span>
            <Input required value={supName} onChange={(e) => setSupName(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            <span>{locale === 'ta' ? 'தொலைபேசி' : 'Phone'}</span>
            <Input
              type="tel"
              value={supPhone}
              onChange={(e) => setSupPhone(e.target.value)}
              placeholder="98401 23456"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            <span>{locale === 'ta' ? 'குறிப்பு' : 'Note (optional)'}</span>
            <Input value={supNote} onChange={(e) => setSupNote(e.target.value)} />
          </label>
          <Button type="submit" disabled={supSaving} className="w-full">
            {supSaving
              ? locale === 'ta'
                ? 'சேமிக்கிறது...'
                : 'Saving...'
              : locale === 'ta'
                ? 'சேமி'
                : 'Save supplier'}
          </Button>
        </form>
      </BottomSheet>

      {/* Record Purchase Sheet */}
      <BottomSheet
        open={purchaseOpen}
        onOpenChange={setPurchaseOpen}
        title={locale === 'ta' ? 'கொள்முதல் பதிவு' : 'Record purchase'}
        description={
          locale === 'ta'
            ? 'இருப்பு மற்றும் கொள்முதல் விலை தானாகப் புதுப்பிக்கப்படும்.'
            : 'Adds positive stock moves and updates owner-only product cost prices atomically.'
        }
      >
        <form onSubmit={handlePostPurchase} className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm font-semibold">
              <span>{locale === 'ta' ? 'விநியோகஸ்தர் *' : 'Supplier *'}</span>
              <select
                required
                value={purchaseSupplierId}
                onChange={(e) => setPurchaseSupplierId(e.target.value)}
                className="min-h-12 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                {suppliers.map((s) => (
                  <option key={s.supplier_id} value={s.supplier_id ?? ''}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              <span>{locale === 'ta' ? 'பில் எண் (விருப்பம்)' : 'Invoice # (optional)'}</span>
              <Input
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                placeholder="INV-104"
              />
            </label>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-muted-foreground">
                {locale === 'ta' ? 'பொருட்கள்' : 'Items'}
              </span>
              <Button variant="outline" size="sm" onClick={addDraftRow}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {locale === 'ta' ? 'வரிசை சேர்' : 'Add row'}
              </Button>
            </div>

            {draftItems.map((row) => (
              <div
                key={row.id}
                className="grid grid-cols-[1fr_76px_96px_40px] items-end gap-1.5 rounded-md border border-border bg-secondary/30 p-2"
              >
                <label className="flex flex-col gap-0.5 text-[11px] font-semibold">
                  <span>{locale === 'ta' ? 'பொருள்' : 'Product'}</span>
                  <select
                    value={row.productId}
                    onChange={(e) => updateDraftRow(row.id, { productId: e.target.value })}
                    className="min-h-10 w-full rounded-md border border-input bg-background px-2 text-xs"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {locale === 'ta' && p.name_ta ? p.name_ta : p.name} ({p.unit})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-0.5 text-[11px] font-semibold">
                  <span>{locale === 'ta' ? 'அளவு' : 'Qty'}</span>
                  <Input
                    type="number"
                    step="0.001"
                    min="0.001"
                    required
                    value={row.qty}
                    onChange={(e) => updateDraftRow(row.id, { qty: e.target.value })}
                    className="min-h-10 px-2 text-xs tabular-nums"
                  />
                </label>

                <label className="flex flex-col gap-0.5 text-[11px] font-semibold">
                  <span>{locale === 'ta' ? 'விலை (₹)' : 'Cost (₹)'}</span>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={row.unitCostRupees}
                    onChange={(e) =>
                      updateDraftRow(row.id, { unitCostRupees: e.target.value })
                    }
                    className="min-h-10 px-2 text-xs tabular-nums"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => removeDraftRow(row.id)}
                  disabled={draftItems.length === 1}
                  aria-label="Remove item row"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:text-kb-due disabled:opacity-40"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between rounded-md border border-border bg-secondary/50 px-3 py-2">
            <span className="text-sm font-bold">
              {locale === 'ta' ? 'மொத்தத் தொகை' : 'Invoice total'}
            </span>
            <span className="text-lg font-extrabold tabular-nums">
              {formatPaise(draftTotalPaise)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-sm font-semibold">
              <span>{locale === 'ta' ? 'இப்போது செலுத்தியது (₹)' : 'Paid now (₹)'}</span>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={paidNowRupees}
                onChange={(e) => setPaidNowRupees(e.target.value)}
                placeholder="0"
                className="tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              <span>{locale === 'ta' ? 'முறை' : 'Mode'}</span>
              <select
                value={payMode}
                onChange={(e) => setPayMode(e.target.value as PayMode)}
                className="min-h-12 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="bank">Bank</option>
              </select>
            </label>
          </div>

          <Button type="submit" variant="pay" disabled={purchaseSaving} className="w-full">
            {purchaseSaving
              ? locale === 'ta'
                ? 'சேமிக்கிறது...'
                : 'Recording...'
              : locale === 'ta'
                ? 'கொள்முதலைச் சேமி'
                : 'Save purchase'}
          </Button>
        </form>
      </BottomSheet>

      {/* Pay Supplier Sheet */}
      <BottomSheet
        open={Boolean(payTarget)}
        onOpenChange={(open) => {
          if (!open) setPayTarget(null);
        }}
        title={
          payTarget
            ? `${locale === 'ta' ? 'பணம் செலுத்து' : 'Pay supplier'}: ${payTarget.name}`
            : 'Pay supplier'
        }
        description={
          locale === 'ta'
            ? 'விநியோகஸ்தர் பணம் செலுத்திய பதிவு append-only கணக்கில் சேரும்.'
            : 'Appends an immutable row to supplier_payments.'
        }
      >
        <form onSubmit={handlePaySupplier} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm font-semibold">
            <span>{locale === 'ta' ? 'தொகை (₹) *' : 'Amount paid (₹) *'}</span>
            <Input
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              required
              value={payAmountRupees}
              onChange={(e) => setPayAmountRupees(e.target.value)}
              className="text-lg font-bold tabular-nums"
            />
          </label>

          <div className="grid grid-cols-3 gap-2">
            <Button
              variant={supplierPayMode === 'cash' ? 'primary' : 'outline'}
              onClick={() => setSupplierPayMode('cash')}
            >
              <Banknote className="h-4 w-4" aria-hidden="true" />
              Cash
            </Button>
            <Button
              variant={supplierPayMode === 'upi' ? 'primary' : 'outline'}
              onClick={() => setSupplierPayMode('upi')}
            >
              <QrCode className="h-4 w-4" aria-hidden="true" />
              UPI
            </Button>
            <Button
              variant={supplierPayMode === 'bank' ? 'primary' : 'outline'}
              onClick={() => setSupplierPayMode('bank')}
            >
              <Building2 className="h-4 w-4" aria-hidden="true" />
              Bank
            </Button>
          </div>

          <Input
            placeholder={locale === 'ta' ? 'குறிப்பு (விருப்பம்)' : 'Note (optional)'}
            value={supplierPayNote}
            onChange={(e) => setSupplierPayNote(e.target.value)}
          />

          <Button type="submit" variant="pay" disabled={paySaving} className="w-full">
            {paySaving
              ? locale === 'ta'
                ? 'சேமிக்கிறது...'
                : 'Saving...'
              : locale === 'ta'
                ? 'பணம் செலுத்துவதை உறுதிசெய்'
                : 'Confirm payment'}
          </Button>
        </form>
      </BottomSheet>

      {photoSheetOpen && (
        <Suspense fallback={null}>
          <BillPhotoDraftSheet
            open={photoSheetOpen}
            onOpenChange={setPhotoSheetOpen}
            suppliers={suppliers}
            products={products}
            onSaved={async (msg) => {
              setNotice(msg);
              await loadData();
            }}
          />
        </Suspense>
      )}
    </div>
    </PullToRefresh>
  );
}
