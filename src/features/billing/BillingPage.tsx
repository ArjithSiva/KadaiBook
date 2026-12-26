import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { Link } from 'react-router';
import { useAutoAnimate } from '@formkit/auto-animate/react';
import {
  Ban,
  Banknote,
  CheckCircle2,
  MessageCircle,
  Mic,
  Minus,
  PauseCircle,
  Plus,
  Printer,
  QrCode,
  ReceiptText,
  RotateCcw,
  Scale,
  ScanBarcode,
  Search,
  Share2,
  Split,
  Trash2,
  Undo2,
  UserPlus,
  UserRound,
} from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { useI18n } from '@/i18n/useI18n';
import { getSupabaseClient } from '@/lib/supabase';
import {
  calcBillTotalPaise,
  calcDiscountPaise,
  calcLineTotalPaise,
  calcSubtotalPaise,
  formatPaise,
  rupeesToPaise,
  validateSplitPayments,
  type DiscountInput,
  type PaymentSplit,
} from '@/lib/money';
import { getDeviceCode, nextBillNumber } from '@/lib/device';
import { getShopDb, migrateLegacyDbForShop, type HeldBillEntry } from '@/lib/db';
import { enqueueOutbox, isNetworkError, syncOutboxNow } from '@/lib/sync';
import { haptics } from '@/lib/haptics';
import { sound } from '@/lib/sound';
import { useWakeLock } from '@/lib/useWakeLock';
import { shareReceipt, type ReceiptShareItem } from '@/lib/receiptShare';
import { buildWhatsAppBillUrl } from '@/lib/whatsapp';
import type { Database, Json } from '@/lib/database.types';
import { PullToRefresh } from '@/components/PullToRefresh';
import { SlidingTotal } from '@/components/SlidingTotal';
import { Badge } from '@/components/ui/badge';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { QtySheet } from './QtySheet';
import { UpiQrSheet } from './UpiQrSheet';

const BarcodeScannerSheet = lazy(() =>
  import('@/components/BarcodeScannerSheet').then((m) => ({
    default: m.BarcodeScannerSheet,
  }))
);
const VoiceBillSheet = lazy(() =>
  import('@/features/ai/VoiceBillSheet').then((m) => ({
    default: m.VoiceBillSheet,
  }))
);

type ProductRow = Database['public']['Tables']['products']['Row'];
type CustomerRow = Database['public']['Tables']['customers']['Row'];
type BillRow = Database['public']['Tables']['bills']['Row'];

interface CartItem {
  id: string;
  product: ProductRow;
  qty: number;
}

type PayChoice = 'cash' | 'upi' | 'credit' | 'split';

interface CompletedBillInfo {
  bill: BillRow;
  waUrl: string;
  items: ReceiptShareItem[];
  paymentSummary: string;
  customerPhone?: string | null | undefined;
}

interface UndoState {
  message: string;
  restore: () => void;
}

export function BillingPage() {
  const { membership, shop } = useAuth();
  const { t, locale } = useI18n();
  const [cartListRef] = useAutoAnimate<HTMLUListElement>();
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);

  // Keep counter phone awake while billing (respects /settings toggle).
  useWakeLock(true);

  const [tab, setTab] = useState<'new' | 'recent'>('new');
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [recentBills, setRecentBills] = useState<BillRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [discountMode, setDiscountMode] = useState<'none' | 'flat' | 'percent'>('none');
  const [discountVal, setDiscountVal] = useState('');
  const [customerId, setCustomerId] = useState<string>('');
  const [payChoice, setPayChoice] = useState<PayChoice>('cash');
  const [splitCash, setSplitCash] = useState('');
  const [splitUpi, setSplitUpi] = useState('');
  const [splitCredit, setSplitCredit] = useState('');
  const [cashTenderRupees, setCashTenderRupees] = useState('');

  const [qtyTarget, setQtyTarget] = useState<CartItem | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState<CompletedBillInfo | null>(null);

  // Quick inline customer add
  const [custSheetOpen, setCustSheetOpen] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');

  // Void bill dialog
  const [voidTarget, setVoidTarget] = useState<BillRow | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voiding, setVoiding] = useState(false);

  // Stock map for subtle out-of-stock cue on favourite chips (never blocks billing)
  const [stockMap, setStockMap] = useState<Map<string, number>>(() => new Map());

  // Hold / Park bill queue (persisted in Dexie v2 heldBills)
  const [heldBills, setHeldBills] = useState<HeldBillEntry[]>([]);
  const [holdSheetOpen, setHoldSheetOpen] = useState(false);
  const [heldListOpen, setHeldListOpen] = useState(false);
  const [holdNote, setHoldNote] = useState('');

  // Undo snackbar (4s auto-dismiss) + lightweight status toast
  const [undoState, setUndoState] = useState<UndoState | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2600);
  }, []);

  const showUndo = useCallback((message: string, restore: () => void) => {
    setUndoState({ message, restore });
    if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    undoTimerRef.current = window.setTimeout(() => setUndoState(null), 4000);
  }, []);

  const loadHeldBills = useCallback(async () => {
    if (!membership) return;
    try {
      await migrateLegacyDbForShop(membership.shopId);
      const list = await getShopDb(membership.shopId).heldBills
        .where('shop_id')
        .equals(membership.shopId)
        .reverse()
        .sortBy('created_at');
      setHeldBills(list);
    } catch {
      // Ignore Dexie read errors
    }
  }, [membership]);

  useEffect(() => {
    void loadHeldBills();
  }, [loadHeldBills]);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const loadData = useCallback(async () => {
    if (!membership) return;
    setLoading(true);
    try {
      if (navigator.onLine) {
        const supabase = getSupabaseClient();
        const [prodRes, custRes, billRes, stockRes] = await Promise.all([
          supabase
            .from('products')
            .select('*')
            .eq('shop_id', membership.shopId)
            .eq('is_active', true)
            .order('is_favorite', { ascending: false })
            .order('name', { ascending: true }),
          supabase
            .from('customers')
            .select('*')
            .eq('shop_id', membership.shopId)
            .order('name', { ascending: true }),
          supabase
            .from('bills')
            .select('*')
            .eq('shop_id', membership.shopId)
            .order('billed_at', { ascending: false })
            .limit(20),
          supabase
            .from('product_stock_summary')
            .select('product_id, stock_qty')
            .eq('shop_id', membership.shopId),
        ]);
        if (prodRes.error) throw prodRes.error;
        if (custRes.error) throw custRes.error;
        if (billRes.error) throw billRes.error;
        setProducts(prodRes.data ?? []);
        setCustomers(custRes.data ?? []);
        setRecentBills(billRes.data ?? []);

        const nextStock = new Map<string, number>();
        for (const row of stockRes.data ?? []) {
          if (row.product_id) nextStock.set(row.product_id, Number(row.stock_qty ?? 0));
        }
        setStockMap(nextStock);

        // Refresh isolated per-shop offline Dexie cache silently for airplane-mode billing
        const shopDb = getShopDb(membership.shopId);
        if (prodRes.data && prodRes.data.length > 0) {
          await shopDb.products.bulkPut(
            prodRes.data.map((p) => ({ ...p, stock_qty: nextStock.get(p.id) ?? 0 }))
          );
        }
        if (custRes.data && custRes.data.length > 0) {
          await shopDb.customers.bulkPut(
            custRes.data.map((c) => ({ ...c, due_paise: 0 }))
          );
        }
      } else {
        await migrateLegacyDbForShop(membership.shopId);
        const shopDb = getShopDb(membership.shopId);
        const [cachedProds, cachedCusts] = await Promise.all([
          shopDb.products.where('shop_id').equals(membership.shopId).toArray(),
          shopDb.customers.where('shop_id').equals(membership.shopId).toArray(),
        ]);
        setProducts(cachedProds);
        setCustomers(cachedCusts);
        const offlineStock = new Map<string, number>();
        for (const p of cachedProds) offlineStock.set(p.id, Number(p.stock_qty ?? 0));
        setStockMap(offlineStock);
      }
    } catch (err) {
      // Fallback to isolated per-shop Dexie cache if offline/network dropped mid-request
      await migrateLegacyDbForShop(membership.shopId);
      const shopDb = getShopDb(membership.shopId);
      const [cachedProds, cachedCusts] = await Promise.all([
        shopDb.products.where('shop_id').equals(membership.shopId).toArray(),
        shopDb.customers.where('shop_id').equals(membership.shopId).toArray(),
      ]);
      if (cachedProds.length > 0) {
        setProducts(cachedProds);
        setCustomers(cachedCusts);
        const offlineStock = new Map<string, number>();
        for (const p of cachedProds) offlineStock.set(p.id, Number(p.stock_qty ?? 0));
        setStockMap(offlineStock);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load billing data');
      }
    } finally {
      setLoading(false);
    }
  }, [membership]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const favorites = useMemo(() => products.filter((p) => p.is_favorite).slice(0, 8), [products]);

  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.name_ta.toLowerCase().includes(q) ||
          (p.barcode ?? '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [products, search]);

  const addProduct = (product: ProductRow) => {
    haptics.tap();
    sound.beepAdd();
    setCompleted(null);
    setError(null);
    setCart((prev) => {
      const idx = prev.findIndex((x) => x.product.id === product.id);
      if (idx === -1) {
        return [...prev, { id: crypto.randomUUID(), product, qty: 1 }];
      }
      return prev.map((x, i) =>
        i === idx ? { ...x, qty: Math.round((x.qty + 1) * 1000) / 1000 } : x
      );
    });
    setSearch('');
  };

  const openQtyForProduct = (product: ProductRow) => {
    haptics.longPress();
    const existing = cart.find((x) => x.product.id === product.id);
    if (existing) {
      setQtyTarget(existing);
      return;
    }
    const created: CartItem = { id: crypto.randomUUID(), product, qty: 1 };
    setCart((prev) => [...prev, created]);
    setQtyTarget(created);
  };

  const updateCartQty = (productId: string, nextQty: number) => {
    haptics.step();
    setCart((prev) => {
      if (nextQty <= 0) {
        const removed = prev.find((x) => x.product.id === productId);
        if (removed) {
          const snapshot = prev;
          const displayName =
            locale === 'ta' && removed.product.name_ta
              ? removed.product.name_ta
              : removed.product.name;
          showUndo(
            t.screens.billing.removedItem.replace('{name}', displayName),
            () => setCart(snapshot)
          );
        }
        return prev.filter((x) => x.product.id !== productId);
      }
      return prev.map((x) =>
        x.product.id === productId
          ? { ...x, qty: Math.round(nextQty * 1000) / 1000 }
          : x
      );
    });
  };

  const handleClearCart = () => {
    if (cart.length === 0) return;
    haptics.tap();
    const snapshot = cart;
    const count = cart.length;
    setCart([]);
    showUndo(
      t.screens.billing.clearedCart.replace('{count}', String(count)),
      () => setCart(snapshot)
    );
  };

  const lineItems = useMemo(
    () =>
      cart.map((c) => ({
        ...c,
        lineTotalPaise: calcLineTotalPaise(c.product.price_paise, c.qty),
      })),
    [cart]
  );

  const subtotalPaise = useMemo(
    () => calcSubtotalPaise(lineItems.map((x) => x.lineTotalPaise)),
    [lineItems]
  );

  const discountPaise = useMemo(() => {
    if (discountMode === 'none' || !discountVal.trim()) return 0;
    try {
      const input: DiscountInput =
        discountMode === 'flat'
          ? { type: 'flat', amountPaise: rupeesToPaise(discountVal) }
          : { type: 'percent', percent: Number(discountVal) };
      return calcDiscountPaise(subtotalPaise, input);
    } catch {
      return 0;
    }
  }, [discountMode, discountVal, subtotalPaise]);

  const totalPaise = useMemo(
    () => calcBillTotalPaise(subtotalPaise, discountPaise),
    [subtotalPaise, discountPaise]
  );

  const cashTenderPaise = useMemo(() => {
    if (payChoice !== 'cash' || !cashTenderRupees.trim()) return 0;
    try {
      return rupeesToPaise(cashTenderRupees);
    } catch {
      return 0;
    }
  }, [payChoice, cashTenderRupees]);

  const cashQuickOptions = useMemo(() => {
    if (totalPaise <= 0) return [];
    const presets = [10000, 20000, 50000, 200000].filter((p) => p >= totalPaise);
    return [totalPaise, ...presets.filter((p) => p !== totalPaise)].slice(0, 4);
  }, [totalPaise]);

  const changeDuePaise = cashTenderPaise > totalPaise ? cashTenderPaise - totalPaise : 0;

  const buildPaymentsList = (): PaymentSplit[] => {
    if (payChoice === 'cash') return [{ mode: 'cash', amountPaise: totalPaise }];
    if (payChoice === 'upi') return [{ mode: 'upi', amountPaise: totalPaise }];
    if (payChoice === 'credit') return [{ mode: 'credit', amountPaise: totalPaise }];

    const splits: PaymentSplit[] = [];
    const safePaise = (s: string) => {
      if (!s.trim()) return 0;
      try {
        return rupeesToPaise(s);
      } catch {
        return -1;
      }
    };
    const c = safePaise(splitCash);
    const u = safePaise(splitUpi);
    const cr = safePaise(splitCredit);
    if (c !== 0) splits.push({ mode: 'cash', amountPaise: c });
    if (u !== 0) splits.push({ mode: 'upi', amountPaise: u });
    if (cr !== 0) splits.push({ mode: 'credit', amountPaise: cr });
    return splits;
  };

  const upiAmountPaise = useMemo(() => {
    if (payChoice === 'upi') return totalPaise;
    if (payChoice === 'split' && splitUpi.trim()) {
      try {
        return rupeesToPaise(splitUpi);
      } catch {
        return 0;
      }
    }
    return 0;
  }, [payChoice, splitUpi, totalPaise]);

  const commitBill = async () => {
    if (!membership || !shop) return;
    setError(null);
    if (lineItems.length === 0) {
      setError('Add at least one item to the bill.');
      return;
    }

    const payments = buildPaymentsList();
    const check = validateSplitPayments(totalPaise, payments, customerId || null);
    if (!check.valid) {
      setError(check.reason ?? 'Invalid payment split');
      return;
    }

    setSubmitting(true);
    try {
      const deviceCode = getDeviceCode(membership.shopId);
      const billNumber = nextBillNumber(membership.shopId, deviceCode);
      const billId = crypto.randomUUID();
      const payload = {
        id: billId,
        shop_id: membership.shopId,
        number: billNumber,
        device_code: deviceCode,
        customer_id: customerId || null,
        discount_paise: discountPaise,
        billed_at: new Date().toISOString(),
        items: lineItems.map((l) => ({
          id: crypto.randomUUID(),
          product_id: l.product.id,
          name_snapshot: l.product.name,
          unit_snapshot: l.product.unit,
          qty: l.qty,
          price_paise: l.product.price_paise,
          line_total_paise: l.lineTotalPaise,
        })),
        payments: payments.map((p) => ({
          id: crypto.randomUUID(),
          mode: p.mode,
          amount_paise: p.amountPaise,
        })),
      };

      const queueLocally = async () => {
        await enqueueOutbox(
          billId,
          membership.shopId,
          'post_bill',
          payload as unknown as Record<string, unknown>
        );
        const offlineBill: BillRow = {
          id: billId,
          shop_id: membership.shopId,
          number: billNumber,
          device_code: deviceCode,
          customer_id: customerId || null,
          subtotal_paise: subtotalPaise,
          discount_paise: discountPaise,
          total_paise: totalPaise,
          status: 'posted',
          void_reason: null,
          voided_by: null,
          voided_at: null,
          created_by: membership.shopId,
          billed_at: payload.billed_at,
          created_at: payload.billed_at,
        };
        const selectedCust = customers.find((c) => c.id === customerId);
        const paymentSummary = payments
          .map((p) => `${p.mode.toUpperCase()} ${formatPaise(p.amountPaise)}`)
          .join(', ');
        const shareItems: ReceiptShareItem[] = lineItems.map((l) => ({
          name: locale === 'ta' && l.product.name_ta ? l.product.name_ta : l.product.name,
          qty: l.qty,
          unit: l.product.unit,
          lineTotalPaise: l.lineTotalPaise,
        }));
        const waUrl = buildWhatsAppBillUrl({
          shopName: shop.name,
          billNumber,
          totalPaise,
          discountPaise,
          customerPhone: selectedCust?.phone,
          paymentSummary,
          items: shareItems,
        });
        setCompleted({
          bill: offlineBill,
          waUrl,
          items: shareItems,
          paymentSummary,
          customerPhone: selectedCust?.phone,
        });
        haptics.success();
        sound.beepPaid();
        setCart([]);
        setDiscountMode('none');
        setDiscountVal('');
        setSplitCash('');
        setSplitUpi('');
        setSplitCredit('');
        setCashTenderRupees('');
        setQrOpen(false);
      };

      if (!navigator.onLine) {
        await queueLocally();
        return;
      }

      try {
        const supabase = getSupabaseClient();
        const { data: savedBill, error: rpcErr } = await supabase.rpc('post_bill', {
          payload: payload as unknown as Json,
        });
        if (rpcErr) throw rpcErr;

        const selectedCust = customers.find((c) => c.id === customerId);
        const paymentSummary = payments
          .map((p) => `${p.mode.toUpperCase()} ${formatPaise(p.amountPaise)}`)
          .join(', ');
        const shareItems: ReceiptShareItem[] = lineItems.map((l) => ({
          name: locale === 'ta' && l.product.name_ta ? l.product.name_ta : l.product.name,
          qty: l.qty,
          unit: l.product.unit,
          lineTotalPaise: l.lineTotalPaise,
        }));
        const waUrl = buildWhatsAppBillUrl({
          shopName: shop.name,
          billNumber: savedBill.number,
          totalPaise: savedBill.total_paise,
          discountPaise: savedBill.discount_paise,
          customerPhone: selectedCust?.phone,
          paymentSummary,
          items: shareItems,
        });

        setCompleted({
          bill: savedBill,
          waUrl,
          items: shareItems,
          paymentSummary,
          customerPhone: selectedCust?.phone,
        });
        haptics.success();
        sound.beepPaid();
        setCart([]);
        setDiscountMode('none');
        setDiscountVal('');
        setSplitCash('');
        setSplitUpi('');
        setSplitCredit('');
        setCashTenderRupees('');
        setQrOpen(false);
        await loadData();
      } catch (rpcCatchErr) {
        if (isNetworkError(rpcCatchErr)) {
          await queueLocally();
          return;
        }
        throw rpcCatchErr;
      }
    } catch (err) {
      haptics.error();
      sound.beepError();
      setError(err instanceof Error ? err.message : 'Failed to post bill');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePayClick = () => {
    setError(null);
    if (lineItems.length === 0) {
      haptics.error();
      setError('Add at least one item to the bill.');
      return;
    }
    const payments = buildPaymentsList();
    const check = validateSplitPayments(totalPaise, payments, customerId || null);
    if (!check.valid) {
      haptics.error();
      setError(check.reason ?? 'Invalid payment split');
      return;
    }
    haptics.tap();
    if (upiAmountPaise > 0) {
      setQrOpen(true);
      return;
    }
    void commitBill();
  };

  // Desktop counter keyboard shortcuts: "/" focuses search, Ctrl+Enter / F12 triggers Pay.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if (e.key === '/' && !isTyping && tab === 'new') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (
        (e.key === 'F12' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) &&
        tab === 'new' &&
        lineItems.length > 0 &&
        !submitting
      ) {
        e.preventDefault();
        handlePayClick();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleAddCustomer = async (e: FormEvent) => {
    e.preventDefault();
    if (!membership || !newCustName.trim()) return;
    try {
      const supabase = getSupabaseClient();
      const { data: created, error: insErr } = await supabase
        .from('customers')
        .insert({
          shop_id: membership.shopId,
          name: newCustName.trim(),
          phone: newCustPhone.trim() || null,
        })
        .select('*')
        .single();
      if (insErr) throw insErr;
      setCustomers((prev) => [...prev, created]);
      setCustomerId(created.id);
      setNewCustName('');
      setNewCustPhone('');
      setCustSheetOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add customer');
    }
  };

  const handleConfirmVoid = async () => {
    if (!voidTarget) return;
    setVoiding(true);
    setError(null);
    try {
      const supabase = getSupabaseClient();
      const { error: voidErr } = await supabase.rpc('void_bill', {
        p_bill_id: voidTarget.id,
        p_reason: voidReason.trim() || 'Cancelled at counter',
      });
      if (voidErr) throw voidErr;
      setVoidTarget(null);
      setVoidReason('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to void bill');
    } finally {
      setVoiding(false);
    }
  };

  const handleParkCurrentBill = async (e: FormEvent) => {
    e.preventDefault();
    if (!membership || cart.length === 0) return;
    const entry: HeldBillEntry = {
      id: crypto.randomUUID(),
      shop_id: membership.shopId,
      note: holdNote.trim(),
      customer_id: customerId,
      discount_mode: discountMode,
      discount_val: discountVal,
      items: cart.map((c) => ({ id: c.id, product_id: c.product.id, qty: c.qty })),
      total_paise: totalPaise,
      created_at: new Date().toISOString(),
    };
    await getShopDb(membership.shopId).heldBills.put(entry);
    haptics.tap();
    setCart([]);
    setDiscountMode('none');
    setDiscountVal('');
    setCustomerId('');
    setCashTenderRupees('');
    setHoldNote('');
    setHoldSheetOpen(false);
    await loadHeldBills();
  };

  const handleRestoreHeldBill = async (entry: HeldBillEntry) => {
    const prodById = new Map(products.map((p) => [p.id, p]));
    const restored: CartItem[] = [];
    let skipped = 0;
    for (const item of entry.items) {
      const prod = prodById.get(item.product_id);
      if (!prod) {
        skipped += 1;
        continue;
      }
      restored.push({ id: item.id, product: prod, qty: item.qty });
    }
    setCart(restored);
    setCustomerId(entry.customer_id);
    setDiscountMode(entry.discount_mode);
    setDiscountVal(entry.discount_val);
    setTab('new');
    setHeldListOpen(false);
    if (membership) {
      await getShopDb(membership.shopId).heldBills.delete(entry.id);
    }
    await loadHeldBills();
    if (skipped > 0) {
      showToast(`${skipped} unavailable item(s) skipped.`);
    }
    haptics.tap();
  };

  const handleDeleteHeldBill = async (id: string) => {
    if (membership) {
      await getShopDb(membership.shopId).heldBills.delete(id);
    }
    await loadHeldBills();
    haptics.tap();
  };

  const handleShareCompleted = async () => {
    if (!completed || !shop) return;
    const res = await shareReceipt({
      shopName: shop.name,
      billNumber: completed.bill.number,
      billedAt: completed.bill.billed_at,
      items: completed.items,
      discountPaise: completed.bill.discount_paise,
      totalPaise: completed.bill.total_paise,
      paymentSummary: completed.paymentSummary,
      upiId: shop.upi_id,
      customerPhone: completed.customerPhone,
      locale,
    });
    if (res === 'copied') showToast(t.screens.billing.receiptCopied);
  };

  const handleShareRecentBill = async (b: BillRow) => {
    if (!shop) return;
    try {
      const supabase = getSupabaseClient();
      const [itemsRes, payRes] = await Promise.all([
        supabase.from('bill_items').select('*').eq('bill_id', b.id),
        supabase.from('payments').select('*').eq('bill_id', b.id),
      ]);
      const items: ReceiptShareItem[] = (itemsRes.data ?? []).map((i) => ({
        name: i.name_snapshot,
        qty: Number(i.qty),
        unit: i.unit_snapshot,
        lineTotalPaise: i.line_total_paise,
      }));
      const netPayments = (payRes.data ?? []).reduce<Record<string, number>>((acc, p) => {
        acc[p.mode] = (acc[p.mode] ?? 0) + p.amount_paise;
        return acc;
      }, {});
      const paymentSummary = Object.entries(netPayments)
        .filter(([, amt]) => amt !== 0)
        .map(([mode, amt]) => `${mode.toUpperCase()} ${formatPaise(amt)}`)
        .join(', ');

      const res = await shareReceipt({
        shopName: shop.name,
        billNumber: b.number,
        billedAt: b.billed_at,
        items,
        discountPaise: b.discount_paise,
        totalPaise: b.total_paise,
        paymentSummary,
        upiId: shop.upi_id,
        locale,
      });
      if (res === 'copied') showToast(t.screens.billing.receiptCopied);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load bill items');
    }
  };

  const handleRepeatBill = async (b: BillRow) => {
    try {
      const supabase = getSupabaseClient();
      const { data, error: itemsErr } = await supabase
        .from('bill_items')
        .select('product_id, qty')
        .eq('bill_id', b.id);
      if (itemsErr) throw itemsErr;

      const prodById = new Map(products.map((p) => [p.id, p]));
      const nextCart: CartItem[] = [];
      let skipped = 0;
      for (const row of data ?? []) {
        const prod = row.product_id ? prodById.get(row.product_id) : undefined;
        if (!prod) {
          skipped += 1;
          continue;
        }
        nextCart.push({
          id: crypto.randomUUID(),
          product: prod,
          qty: Number(row.qty),
        });
      }
      if (nextCart.length === 0) {
        setError(`No active products from bill #${b.number} remain in catalog.`);
        return;
      }
      setCart(nextCart);
      setCompleted(null);
      setTab('new');
      haptics.success();
      sound.beepAdd();
      showToast(
        skipped > 0
          ? t.screens.billing.repeatSkipped
              .replace('{number}', b.number)
              .replace('{skipped}', String(skipped))
          : t.screens.billing.repeatLoaded.replace('{number}', b.number)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to repeat bill');
    }
  };

  const overlayOpen =
    Boolean(qtyTarget) ||
    qrOpen ||
    custSheetOpen ||
    Boolean(voidTarget) ||
    scannerOpen ||
    voiceOpen ||
    holdSheetOpen ||
    heldListOpen;

  return (
    <PullToRefresh
      disabled={overlayOpen}
      onRefresh={async () => {
        if (navigator.onLine) {
          await syncOutboxNow(membership?.shopId);
        }
        await loadData();
      }}
    >
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-3">
      {/* Sliding pill mode switcher */}
      <div className="flex items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Billing view"
          className="inline-flex rounded-xl border border-border bg-secondary/80 p-1"
        >
          <button
            type="button"
            role="tab"
            onClick={() => {
              haptics.tap();
              setTab('new');
            }}
            aria-selected={tab === 'new'}
            className={`relative min-h-10 rounded-lg px-4 text-xs font-bold transition-colors duration-[120ms] ${
              tab === 'new'
                ? 'text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {tab === 'new' && (
              <motion.span
                layoutId="kb-billing-tab"
                transition={{ duration: 0.14, ease: 'easeOut' }}
                className="absolute inset-0 rounded-lg border border-border bg-card shadow-sm"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10">
              {locale === 'ta' ? 'புதிய பில்' : 'New bill'}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            onClick={() => {
              haptics.tap();
              setTab('recent');
            }}
            aria-selected={tab === 'recent'}
            className={`relative inline-flex min-h-10 items-center gap-1.5 rounded-lg px-4 text-xs font-bold transition-colors duration-[120ms] ${
              tab === 'recent'
                ? 'text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {tab === 'recent' && (
              <motion.span
                layoutId="kb-billing-tab"
                transition={{ duration: 0.14, ease: 'easeOut' }}
                className="absolute inset-0 rounded-lg border border-border bg-card shadow-sm"
                aria-hidden="true"
              />
            )}
            <ReceiptText className="relative z-10 h-3.5 w-3.5" aria-hidden="true" />
            <span className="relative z-10">
              {locale === 'ta' ? 'சமீபத்திய பில்கள்' : 'Recent bills'}
            </span>
          </button>
        </div>
        <div className="flex items-center gap-2">
          {heldBills.length > 0 && (
            <button
              type="button"
              onClick={() => {
                haptics.tap();
                setHeldListOpen(true);
              }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-primary/40 bg-kb-ok-surface px-3 text-xs font-bold text-primary tabular-nums transition-transform duration-[100ms] active:scale-[0.97]"
            >
              <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.screens.billing.heldCount.replace('{count}', String(heldBills.length))}</span>
            </button>
          )}
          <span className="font-mono text-xs font-semibold text-muted-foreground tabular-nums">
            Device {getDeviceCode(membership?.shopId)}
          </span>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-kb-due/40 bg-kb-due-surface p-2.5 text-xs font-semibold text-kb-due"
        >
          {error}
        </div>
      )}

      {completed && tab === 'new' && (
        <section
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-kb-ok/40 bg-kb-ok-surface p-3"
        >
          <div className="flex items-center gap-2 text-kb-ok">
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <div className="text-sm font-bold">
                Bill #{completed.bill.number} saved
              </div>
              <div className="text-xs font-semibold tabular-nums">
                {formatPaise(completed.bill.total_paise)}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to={`/bill/${completed.bill.id}/print`}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-bold text-foreground no-underline"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              Print 58 mm
            </Link>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleShareCompleted()}
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
              <span>{t.screens.billing.share}</span>
            </Button>
            <a
              href={completed.waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-bold text-foreground no-underline"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              WhatsApp
            </a>
          </div>
        </section>
      )}

      {tab === 'recent' ? (
        <section className="overflow-hidden rounded-lg border border-border bg-card">
          {recentBills.length === 0 ? (
            <p className="m-0 p-6 text-center text-sm text-muted-foreground">
              No bills posted yet.
            </p>
          ) : (
            <ul className="m-0 list-none divide-y divide-border p-0">
              {recentBills.map((b) => (
                <li
                  key={b.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="kb-selectable font-mono font-bold tabular-nums">#{b.number}</span>
                      <Badge variant={b.status === 'void' ? 'due' : 'ok'}>
                        {b.status === 'void' ? 'Void' : 'Posted'}
                      </Badge>
                    </div>
                    <div className="text-xs text-muted-foreground tabular-nums">
                      {new Date(b.billed_at).toLocaleString('en-IN')}
                      {b.void_reason ? ` · ${b.void_reason}` : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 text-base font-extrabold tabular-nums">
                      {formatPaise(b.total_paise)}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleShareRecentBill(b)}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border bg-background text-foreground transition-colors duration-[110ms] hover:border-primary/50 hover:text-primary"
                      aria-label={`${t.screens.billing.share} bill ${b.number}`}
                    >
                      <Share2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                    {b.status === 'posted' && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleRepeatBill(b)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.screens.billing.repeat}</span>
                      </Button>
                    )}
                    <Link
                      to={`/bill/${b.id}/print`}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border bg-background text-foreground"
                      aria-label={`Print bill ${b.number}`}
                    >
                      <Printer className="h-4 w-4" aria-hidden="true" />
                    </Link>
                    {b.status === 'posted' && (
                      <Button
                        variant="due"
                        size="sm"
                        onClick={() => {
                          setVoidTarget(b);
                          setVoidReason('');
                        }}
                      >
                        <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                        Void
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <div className="grid gap-3 md:grid-cols-[1.25fr_1fr]">
          {/* Left column: Search, Favourites, Cart */}
          <div className="flex flex-col gap-3">
            {/* Instant search + camera barcode scan */}
            <div className="relative flex gap-2">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  ref={searchInputRef}
                  autoComplete="off"
                  spellCheck={false}
                  enterKeyHint="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={
                    locale === 'ta'
                      ? 'பொருள் அல்லது பார்கோடு தேடு...'
                      : 'Search item (EN / தமிழ்) or barcode...'
                  }
                  className="border-primary/40 pl-9 focus-visible:border-primary"
                  aria-label="Search item"
                />
              </div>
              <Button
                variant="secondary"
                size="icon"
                onClick={() => setScannerOpen(true)}
                aria-label={locale === 'ta' ? 'பார்கோடு ஸ்கேன்' : 'Scan barcode'}
                className="rounded-xl bg-secondary/80 text-kb-pay hover:border-kb-pay/55 hover:bg-kb-ok-surface"
              >
                <ScanBarcode className="h-5 w-5" aria-hidden="true" />
              </Button>
              <Button
                variant="secondary"
                size="icon"
                onClick={() => setVoiceOpen(true)}
                aria-label={locale === 'ta' ? 'குரல் பில்லிங்' : 'Voice billing'}
                className="rounded-xl bg-secondary/80 text-primary hover:border-primary/55 hover:bg-primary/10"
              >
                <Mic className="h-5 w-5" aria-hidden="true" />
              </Button>
              {searchResults.length > 0 && (
                <ul className="absolute right-0 left-0 z-20 m-0 mt-1 list-none divide-y divide-border overflow-hidden rounded-md border border-border bg-card p-0">
                  {searchResults.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => addProduct(p)}
                        className="flex min-h-12 w-full items-center justify-between px-3 text-left text-sm hover:bg-secondary"
                      >
                        <span className="font-semibold">
                          {locale === 'ta' && p.name_ta ? p.name_ta : p.name}
                        </span>
                        <span className="font-bold tabular-nums">
                          {formatPaise(p.price_paise)}/{p.unit}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* One-tap Favourites (long-press ~450ms opens QtySheet for loose weight) */}
            {favorites.length > 0 && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Favourites">
                {favorites.map((p) => {
                  const qty = stockMap.get(p.id);
                  const isOut = qty !== undefined && qty <= 0;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        if (longPressFiredRef.current) {
                          longPressFiredRef.current = false;
                          return;
                        }
                        addProduct(p);
                      }}
                      onPointerDown={() => {
                        longPressFiredRef.current = false;
                        longPressTimerRef.current = window.setTimeout(() => {
                          longPressFiredRef.current = true;
                          openQtyForProduct(p);
                        }, 450);
                      }}
                      onPointerUp={() => {
                        if (longPressTimerRef.current !== null) {
                          window.clearTimeout(longPressTimerRef.current);
                          longPressTimerRef.current = null;
                        }
                      }}
                      onPointerLeave={() => {
                        if (longPressTimerRef.current !== null) {
                          window.clearTimeout(longPressTimerRef.current);
                          longPressTimerRef.current = null;
                        }
                      }}
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-2.5 pr-2 text-xs font-bold text-foreground shadow-[0_1px_2px_rgba(18,9,15,0.08)] transition-[transform,border-color,background-color] duration-[100ms] hover:border-primary/55 hover:bg-secondary/60 active:scale-[0.97]"
                    >
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-secondary text-primary">
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <span>{locale === 'ta' && p.name_ta ? p.name_ta : p.name}</span>
                      <span className="rounded-md border border-kb-gold/30 bg-kb-gold-surface px-1.5 py-0.5 text-[11px] font-extrabold text-kb-gold tabular-nums">
                        {formatPaise(p.price_paise)}
                      </span>
                      {isOut && (
                        <span className="rounded bg-kb-due-surface px-1.5 py-0.5 text-[10px] font-bold text-kb-due">
                          {t.screens.billing.outOfStockTag}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Compact Hold & Clear cart bar when cart has items */}
            {lineItems.length > 0 && (
              <div className="flex items-center justify-end gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    haptics.tap();
                    setHoldSheetOpen(true);
                  }}
                >
                  <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.screens.billing.hold}</span>
                </Button>
                <Button variant="ghost" size="sm" onClick={handleClearCart} className="text-kb-due hover:bg-kb-due-surface">
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.screens.billing.clearCart}</span>
                </Button>
              </div>
            )}

            {/* Cart rows */}
            <div className="overflow-hidden rounded-lg border border-border bg-card">
              {loading ? (
                <p className="m-0 p-6 text-center text-sm text-muted-foreground">
                  Loading items...
                </p>
              ) : lineItems.length === 0 ? (
                <p className="m-0 p-6 text-center text-sm text-muted-foreground">
                  {locale === 'ta'
                    ? 'பில் போட மேலே உள்ள பொருளைத் தட்டவும்.'
                    : 'Tap a favourite or search above to add items.'}
                </p>
              ) : (
                <ul ref={cartListRef} className="m-0 list-none divide-y divide-border p-0">
                  {lineItems.map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-bold">
                          {locale === 'ta' && item.product.name_ta
                            ? item.product.name_ta
                            : item.product.name}
                        </div>
                        <div className="text-xs text-muted-foreground tabular-nums">
                          {formatPaise(item.product.price_paise)} / {item.product.unit} ={' '}
                          <strong className="text-foreground">
                            {formatPaise(item.lineTotalPaise)}
                          </strong>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.product.id, item.qty - 1)}
                          aria-label={`Decrease ${item.product.name}`}
                          className="flex h-11 w-10 items-center justify-center rounded-md border border-border bg-background hover:bg-secondary"
                        >
                          {item.qty <= 1 ? (
                            <Trash2 className="h-4 w-4 text-kb-due" aria-hidden="true" />
                          ) : (
                            <Minus className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setQtyTarget(item)}
                          className="flex min-h-11 min-w-14 items-center justify-center gap-1 rounded-md border border-border bg-secondary px-2 text-xs font-bold tabular-nums"
                          aria-label={`Change quantity for ${item.product.name}`}
                        >
                          <Scale className="h-3 w-3 opacity-70" aria-hidden="true" />
                          <span>{item.qty}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.product.id, item.qty + 1)}
                          aria-label={`Increase ${item.product.name}`}
                          className="flex h-11 w-10 items-center justify-center rounded-md bg-primary text-primary-foreground"
                        >
                          <Plus className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Right column: Discount, Customer, Payment, Total + Pay */}
          <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3.5">
            {/* Customer selector + inline quick add */}
            <div className="flex flex-col gap-1">
              <label className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                Customer (required for credit)
              </label>
              <div className="flex gap-1.5">
                <Select
                  value={customerId}
                  onValueChange={setCustomerId}
                  ariaLabel="Select customer"
                  placeholder="Walk-in customer"
                  options={[
                    { value: '', label: 'Walk-in customer' },
                    ...customers.map((c) => ({ value: c.id, label: c.name })),
                  ]}
                  className="flex-1"
                />
                <Button
                  variant="secondary"
                  size="icon"
                  onClick={() => setCustSheetOpen(true)}
                  aria-label="Quick add customer"
                  className="rounded-xl bg-secondary/80 text-primary hover:border-primary/55 hover:bg-primary/10"
                >
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>

            {/* Discount (recessed segmented control with elevated active thumb) */}
            <div className="flex flex-col gap-1">
              <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                Discount
              </span>
              <div className="flex gap-1 rounded-xl border border-border bg-secondary/80 p-1">
                {(['none', 'flat', 'percent'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setDiscountMode(m)}
                    aria-pressed={discountMode === m}
                    className={`min-h-10 flex-1 rounded-lg text-xs font-bold transition-[background-color,color,box-shadow,border-color] duration-[110ms] ${
                      discountMode === m
                        ? 'border border-border bg-card text-foreground shadow-sm'
                        : 'border border-transparent text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {m === 'none' ? 'None' : m === 'flat' ? '₹ Flat' : '% Off'}
                  </button>
                ))}
              </div>
              {discountMode !== 'none' && (
                <Input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={discountVal}
                  onChange={(e) => setDiscountVal(e.target.value)}
                  placeholder={discountMode === 'flat' ? 'Discount in ₹' : 'Discount %'}
                  className="mt-1 tabular-nums"
                />
              )}
            </div>

            {/* Payment mode (2×2 distinct warm-accent tactile cards) */}
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                Payment mode
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    {
                      id: 'cash',
                      label: 'Cash',
                      Icon: Banknote,
                      activeCls: 'border-kb-gold bg-kb-gold-surface text-kb-gold ring-1 ring-kb-gold/40',
                      iconBg: 'bg-kb-gold-surface text-kb-gold border-kb-gold/30',
                      dotCls: 'border-kb-gold bg-kb-gold',
                    },
                    {
                      id: 'upi',
                      label: 'UPI',
                      Icon: QrCode,
                      activeCls: 'border-primary bg-primary/12 text-primary ring-1 ring-primary/40',
                      iconBg: 'bg-primary/12 text-primary border-primary/25',
                      dotCls: 'border-primary bg-primary',
                    },
                    {
                      id: 'credit',
                      label: 'Credit',
                      Icon: UserRound,
                      activeCls: 'border-kb-due bg-kb-due-surface text-kb-due ring-1 ring-kb-due/40',
                      iconBg: 'bg-kb-due-surface text-kb-due border-kb-due/25',
                      dotCls: 'border-kb-due bg-kb-due',
                    },
                    {
                      id: 'split',
                      label: 'Split',
                      Icon: Split,
                      activeCls: 'border-kb-bronze bg-kb-bronze-surface text-kb-bronze ring-1 ring-kb-bronze/40',
                      iconBg: 'bg-kb-bronze-surface text-kb-bronze border-kb-bronze/25',
                      dotCls: 'border-kb-bronze bg-kb-bronze',
                    },
                  ] as const
                ).map(({ id, label, Icon, activeCls, iconBg, dotCls }) => {
                  const active = payChoice === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        haptics.tap();
                        setPayChoice(id);
                      }}
                      aria-pressed={active}
                      className={`relative flex min-h-13 items-center justify-between gap-2 rounded-xl border px-3 text-xs font-bold transition-[transform,border-color,background-color,box-shadow] duration-[110ms] active:scale-[0.97] ${
                        active
                          ? `${activeCls} shadow-sm`
                          : 'border-border bg-secondary/50 text-foreground hover:border-primary/40 hover:bg-secondary/80'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${iconBg}`}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span>{label}</span>
                      </span>
                      <span
                        aria-hidden="true"
                        className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                          active ? `${dotCls} text-background` : 'border-border bg-card'
                        }`}
                      >
                        {active && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
                      </span>
                    </button>
                  );
                })}
              </div>

              {payChoice === 'cash' && totalPaise > 0 && (
                <div className="mt-1 rounded-xl border border-border bg-secondary/40 p-2.5">
                  <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
                    <span>{t.screens.billing.cashReceived}</span>
                    {changeDuePaise > 0 && (
                      <span className="font-bold text-primary tabular-nums">
                        {t.screens.billing.returnChange}: {formatPaise(changeDuePaise)}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {cashQuickOptions.map((paise) => {
                      const label = paise === totalPaise ? t.screens.billing.exactCash : `₹${Math.round(paise / 100)}`;
                      const isSelected = cashTenderPaise === paise;
                      return (
                        <button
                          key={paise}
                          type="button"
                          onClick={() => {
                            haptics.tap();
                            setCashTenderRupees(String(paise / 100));
                          }}
                          className={`min-h-9 rounded-lg border px-2.5 text-xs font-bold tabular-nums transition-colors duration-[100ms] ${
                            isSelected
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border bg-card text-foreground hover:border-primary/40'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                    <Input
                      type="number"
                      inputMode="decimal"
                      autoComplete="off"
                      min="0"
                      step="1"
                      placeholder="₹"
                      value={cashTenderRupees}
                      onChange={(e) => setCashTenderRupees(e.target.value)}
                      className="min-h-9 w-24 px-2 py-1 text-xs font-bold tabular-nums"
                      aria-label="Cash received amount"
                    />
                  </div>
                </div>
              )}

              {payChoice === 'split' && (
                <div className="mt-1 grid grid-cols-3 gap-1.5">
                  <Input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    placeholder="Cash ₹"
                    value={splitCash}
                    onChange={(e) => setSplitCash(e.target.value)}
                    className="text-xs tabular-nums"
                  />
                  <Input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    placeholder="UPI ₹"
                    value={splitUpi}
                    onChange={(e) => setSplitUpi(e.target.value)}
                    className="text-xs tabular-nums"
                  />
                  <Input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    placeholder="Credit ₹"
                    value={splitCredit}
                    onChange={(e) => setSplitCredit(e.target.value)}
                    className="text-xs tabular-nums"
                  />
                </div>
              )}
            </div>

            {/* Running Total + Pay button */}
            <div className="mt-auto border-t border-border pt-3">
              <div className="mb-1 flex justify-between text-xs text-muted-foreground tabular-nums">
                <span>Subtotal</span>
                <span>{formatPaise(subtotalPaise)}</span>
              </div>
              {discountPaise > 0 && (
                <div className="mb-1 flex justify-between text-xs text-kb-ok tabular-nums">
                  <span>Discount</span>
                  <span>-{formatPaise(discountPaise)}</span>
                </div>
              )}

              <div className="mt-2 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase text-muted-foreground">
                    Total to pay
                  </div>
                  <SlidingTotal
                    value={formatPaise(totalPaise)}
                    className="text-4xl font-extrabold leading-none text-foreground"
                  />
                </div>
                <Button
                  variant="pay"
                  disabled={submitting || lineItems.length === 0}
                  onClick={handlePayClick}
                  className="min-w-28 text-base"
                >
                  {submitting ? 'Saving...' : upiAmountPaise > 0 ? 'Show QR' : 'Pay'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Loose quantity BottomSheet */}
      <QtySheet
        open={Boolean(qtyTarget)}
        onOpenChange={(open) => {
          if (!open) setQtyTarget(null);
        }}
        productName={qtyTarget?.product.name ?? ''}
        unit={qtyTarget?.product.unit ?? 'kg'}
        initialQty={qtyTarget?.qty ?? 1}
        onApply={(qty) => {
          if (qtyTarget) updateCartQty(qtyTarget.product.id, qty);
        }}
      />

      {/* Exact-amount UPI QR BottomSheet */}
      <UpiQrSheet
        open={qrOpen}
        onOpenChange={setQrOpen}
        upiId={shop?.upi_id}
        shopName={shop?.name ?? 'KadaiBook'}
        amountPaise={upiAmountPaise}
        billNumber={`${getDeviceCode(membership?.shopId)}-next`}
        confirming={submitting}
        onConfirmReceived={() => void commitBill()}
      />

      {/* Quick inline add customer */}
      <BottomSheet
        open={custSheetOpen}
        onOpenChange={setCustSheetOpen}
        title="Add customer"
        description="Save a customer for credit bills or WhatsApp receipts."
      >
        <form onSubmit={handleAddCustomer} className="flex flex-col gap-3">
          <Input
            required
            autoComplete="off"
            placeholder="Customer name"
            value={newCustName}
            onChange={(e) => setNewCustName(e.target.value)}
          />
          <Input
            type="tel"
            inputMode="tel"
            autoComplete="off"
            placeholder="Phone number (optional)"
            value={newCustPhone}
            onChange={(e) => setNewCustPhone(e.target.value)}
          />
          <Button type="submit" className="w-full">
            Save customer
          </Button>
        </form>
      </BottomSheet>

      {/* Void bill confirmation Dialog */}
      <Dialog
        open={Boolean(voidTarget)}
        onOpenChange={(open) => {
          if (!open) setVoidTarget(null);
        }}
        title={voidTarget ? `Void bill #${voidTarget.number}?` : 'Void bill'}
        description="Bills are never deleted. Voiding appends reversing stock, payment, and credit rows."
      >
        <div className="flex flex-col gap-3">
          <Input
            placeholder="Reason (e.g. Customer returned items)"
            value={voidReason}
            onChange={(e) => setVoidReason(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setVoidTarget(null)}>
              Cancel
            </Button>
            <Button variant="due" disabled={voiding} onClick={() => void handleConfirmVoid()}>
              {voiding ? 'Voiding...' : 'Confirm Void'}
            </Button>
          </div>
        </div>
      </Dialog>

      {scannerOpen && (
        <Suspense fallback={null}>
          <BarcodeScannerSheet
            open={scannerOpen}
            onOpenChange={setScannerOpen}
            onScan={(code) => {
              const cleaned = code.trim().toLowerCase();
              const match = products.find(
                (p) => (p.barcode ?? '').trim().toLowerCase() === cleaned
              );
              if (match) {
                sound.beepScan();
                addProduct(match);
              } else {
                sound.beepError();
                setError(
                  locale === 'ta'
                    ? `பார்கோடு "${code}" கொண்ட பொருள் கிடைக்கவில்லை.`
                    : `No product found with barcode "${code}".`
                );
                setSearch(code);
              }
            }}
          />
        </Suspense>
      )}
      {voiceOpen && (
        <Suspense fallback={null}>
          <VoiceBillSheet
            open={voiceOpen}
            onOpenChange={setVoiceOpen}
            products={products}
            onConfirmAdd={(items) => {
              for (const item of items) {
                const prod = products.find((p) => p.id === item.productId);
                if (!prod) continue;
                setCart((prev) => {
                  const idx = prev.findIndex((x) => x.product.id === prod.id);
                  if (idx === -1) {
                    return [...prev, { id: crypto.randomUUID(), product: prod, qty: item.qty }];
                  }
                  return prev.map((x, i) =>
                    i === idx
                      ? { ...x, qty: Math.round((x.qty + item.qty) * 1000) / 1000 }
                      : x
                  );
                });
              }
              setCompleted(null);
            }}
          />
        </Suspense>
      )}

      {/* Hold / Park bill sheet */}
      <BottomSheet
        open={holdSheetOpen}
        onOpenChange={setHoldSheetOpen}
        title={t.screens.billing.holdTitle}
        description={t.screens.billing.holdDescription}
        closeLabel={t.actions.close}
      >
        <form onSubmit={(e) => void handleParkCurrentBill(e)} className="flex flex-col gap-3">
          <Input
            autoComplete="off"
            value={holdNote}
            onChange={(e) => setHoldNote(e.target.value)}
            placeholder={t.screens.billing.holdNotePlaceholder}
            maxLength={60}
          />
          <Button type="submit" variant="primary" className="w-full">
            <PauseCircle className="h-4 w-4" aria-hidden="true" />
            <span>{t.screens.billing.holdSave}</span>
          </Button>
        </form>
      </BottomSheet>

      {/* Held bills list sheet */}
      <BottomSheet
        open={heldListOpen}
        onOpenChange={setHeldListOpen}
        title={t.screens.billing.heldTitle}
        description={t.screens.billing.heldDescription}
        closeLabel={t.actions.close}
      >
        {heldBills.length === 0 ? (
          <p className="m-0 py-4 text-center text-sm text-muted-foreground">
            {t.screens.billing.heldEmpty}
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {heldBills.map((hb) => (
              <li
                key={hb.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-border bg-secondary/50 p-3"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-foreground">
                    {hb.note || `${hb.items.length} item(s)`}
                  </div>
                  <div className="text-xs text-muted-foreground tabular-nums">
                    {hb.items.length} item(s) · {formatPaise(hb.total_paise)} ·{' '}
                    {new Date(hb.created_at).toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    size="sm"
                    onClick={() => void handleRestoreHeldBill(hb)}
                  >
                    {t.screens.billing.restore}
                  </Button>
                  <Button
                    variant="due"
                    size="sm"
                    aria-label={t.screens.billing.delete}
                    onClick={() => void handleDeleteHeldBill(hb.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </BottomSheet>

      {/* Undo snackbar (~4s) */}
      {undoState && (
        <div
          role="status"
          className="fixed right-3 bottom-20 left-3 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl border border-primary/40 bg-card px-4 py-2.5 text-sm font-semibold text-foreground md:bottom-5"
        >
          <span className="truncate">{undoState.message}</span>
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              undoState.restore();
              setUndoState(null);
              haptics.tap();
            }}
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.screens.billing.undo}</span>
          </Button>
        </div>
      )}

      {/* Lightweight toast (e.g. receipt copied / repeat bill loaded) */}
      {toastMsg && !undoState && (
        <div
          role="status"
          className="fixed right-3 bottom-20 left-3 z-50 mx-auto max-w-md rounded-xl border border-border bg-card px-4 py-2.5 text-center text-xs font-semibold text-foreground md:bottom-5"
        >
          {toastMsg}
        </div>
      )}
    </div>
    </PullToRefresh>
  );
}
