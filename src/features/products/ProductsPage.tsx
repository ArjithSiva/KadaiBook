import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { useAutoAnimate } from '@formkit/auto-animate/react';
import { PullToRefresh } from '@/components/PullToRefresh';
import {
  AlertTriangle,
  Edit3,
  Globe,
  ImagePlus,
  PackagePlus,
  ScanBarcode,
  Search,
  Star,
  TrendingDown,
} from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { useI18n } from '@/i18n/useI18n';
import { getSupabaseClient } from '@/lib/supabase';
import { formatPaise, rupeesToPaise } from '@/lib/money';
import type { Database } from '@/lib/database.types';
import { Badge } from '@/components/ui/badge';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';

type ProductRow = Database['public']['Tables']['products']['Row'];
type StockRow = Database['public']['Views']['product_stock_summary']['Row'];
type StockReason = Database['public']['Enums']['stock_reason'];

const UNITS = ['pcs', 'kg', 'g', 'l', 'ml', 'pack'] as const;

const BarcodeScannerSheet = lazy(() =>
  import('@/components/BarcodeScannerSheet').then((m) => ({
    default: m.BarcodeScannerSheet,
  }))
);

interface ProductWithMeta extends ProductRow {
  stockQty: number;
  isLowStock: boolean;
  isNegativeStock: boolean;
  costPaise?: number | undefined;
}

export function ProductsPage() {
  const { membership, isOwner } = useAuth();
  const { locale } = useI18n();
  const [listRef] = useAutoAnimate<HTMLUListElement>();

  const [items, setItems] = useState<ProductWithMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Add / edit sheet state
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [nameTa, setNameTa] = useState('');
  const [unit, setUnit] = useState<string>('pcs');
  const [priceRupees, setPriceRupees] = useState('');
  const [costRupees, setCostRupees] = useState('');
  const [lowStock, setLowStock] = useState('5');
  const [barcode, setBarcode] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageNotice, setImageNotice] = useState<string | null>(null);
  const [isFavorite, setIsFavorite] = useState(false);
  const [isPublic, setIsPublic] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  // Stock adjustment sheet state (owner only)
  const [adjustProduct, setAdjustProduct] = useState<ProductWithMeta | null>(null);
  const [adjustQty, setAdjustQty] = useState('');
  const [adjustReason, setAdjustReason] = useState<StockReason>('purchase');
  const [adjustNote, setAdjustNote] = useState('');
  const [adjustSaving, setAdjustSaving] = useState(false);

  const loadProducts = useCallback(async () => {
    if (!membership) return;
    setLoading(true);
    setError(null);
    try {
      const supabase = getSupabaseClient();
      const [prodRes, stockRes] = await Promise.all([
        supabase
          .from('products')
          .select('*')
          .eq('shop_id', membership.shopId)
          .order('name', { ascending: true }),
        supabase
          .from('product_stock_summary')
          .select('*')
          .eq('shop_id', membership.shopId),
      ]);

      if (prodRes.error) throw prodRes.error;
      if (stockRes.error) throw stockRes.error;

      const stockMap = new Map<string, StockRow>();
      for (const s of stockRes.data ?? []) {
        if (s.product_id) stockMap.set(s.product_id, s);
      }

      // Strictly only query product_costs for owners
      const costMap = new Map<string, number>();
      if (isOwner) {
        const costRes = await supabase
          .from('product_costs')
          .select('product_id, cost_paise')
          .eq('shop_id', membership.shopId);
        if (!costRes.error) {
          for (const c of costRes.data ?? []) {
            costMap.set(c.product_id, c.cost_paise);
          }
        }
      }

      const merged: ProductWithMeta[] = (prodRes.data ?? []).map((p) => {
        const stock = stockMap.get(p.id);
        return {
          ...p,
          stockQty: Number(stock?.stock_qty ?? 0),
          isLowStock: Boolean(stock?.is_low_stock),
          isNegativeStock: Boolean(stock?.is_negative_stock),
          costPaise: isOwner ? costMap.get(p.id) : undefined,
        };
      });
      setItems(merged);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load products');
    } finally {
      setLoading(false);
    }
  }, [membership, isOwner]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.name_ta.toLowerCase().includes(q) ||
        (p.barcode ?? '').toLowerCase().includes(q)
    );
  }, [items, search]);

  const openCreate = () => {
    setEditingId(null);
    setName('');
    setNameTa('');
    setUnit('pcs');
    setPriceRupees('');
    setCostRupees('');
    setLowStock('5');
    setBarcode('');
    setImageUrl('');
    setImageNotice(null);
    setIsFavorite(false);
    setIsPublic(false);
    setSheetOpen(true);
  };

  const openEdit = (p: ProductWithMeta) => {
    setEditingId(p.id);
    setName(p.name);
    setNameTa(p.name_ta);
    setUnit(p.unit);
    setPriceRupees((p.price_paise / 100).toString());
    setCostRupees(p.costPaise !== undefined ? (p.costPaise / 100).toString() : '');
    setLowStock(String(p.low_stock));
    setBarcode(p.barcode ?? '');
    setImageUrl(p.image_url ?? '');
    setImageNotice(null);
    setIsFavorite(p.is_favorite);
    setIsPublic(p.is_public);
    setSheetOpen(true);
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !membership) return;
    setUploadingImage(true);
    setImageNotice(null);
    try {
      // Compress/resize client-side to max 800px JPEG for budget Android phones
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 800 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.8)
      );
      if (!blob) throw new Error('Could not process image.');

      const supabase = getSupabaseClient();
      const { data: signData, error: signErr } = await supabase.functions.invoke(
        'cloudinary-sign',
        { body: { shop_id: membership.shopId } }
      );
      if (signErr) {
        setImageNotice(
          'Cloudinary photos are not configured yet (set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET).'
        );
        return;
      }

      const sign = signData as {
        configured?: boolean;
        message?: string;
        cloud_name?: string;
        api_key?: string;
        timestamp?: number;
        folder?: string;
        signature?: string;
      } | null;

      if (!sign || sign.configured === false || !sign.cloud_name || !sign.signature) {
        setImageNotice(sign?.message ?? 'Cloudinary photos are not configured yet.');
        return;
      }

      const form = new FormData();
      form.append('file', blob, 'product.jpg');
      form.append('api_key', sign.api_key ?? '');
      form.append('timestamp', String(sign.timestamp ?? ''));
      form.append('folder', sign.folder ?? '');
      form.append('signature', sign.signature);

      const uploadRes = await fetch(
        `https://api.cloudinary.com/v1_1/${sign.cloud_name}/image/upload`,
        { method: 'POST', body: form }
      );
      if (!uploadRes.ok) throw new Error('Cloudinary upload failed');
      const uploaded = (await uploadRes.json()) as { secure_url?: string };
      if (uploaded.secure_url) {
        setImageUrl(uploaded.secure_url);
        setImageNotice('Photo uploaded and ready to save.');
      }
    } catch (err) {
      setImageNotice(err instanceof Error ? err.message : 'Photo upload failed');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!membership || !isOwner) return;
    setSaving(true);
    setError(null);
    try {
      const pricePaise = rupeesToPaise(priceRupees || '0');
      const lowStockNum = Math.max(0, Number(lowStock) || 0);
      const supabase = getSupabaseClient();

      let productId = editingId;

      if (editingId) {
        const { error: updErr } = await supabase
          .from('products')
          .update({
            name: name.trim(),
            name_ta: nameTa.trim(),
            unit,
            price_paise: pricePaise,
            low_stock: lowStockNum,
            barcode: barcode.trim() || null,
            image_url: imageUrl.trim() || null,
            is_favorite: isFavorite,
            is_public: isPublic,
          })
          .eq('id', editingId);
        if (updErr) throw updErr;
      } else {
        const { data: inserted, error: insErr } = await supabase
          .from('products')
          .insert({
            shop_id: membership.shopId,
            name: name.trim(),
            name_ta: nameTa.trim(),
            unit,
            price_paise: pricePaise,
            low_stock: lowStockNum,
            barcode: barcode.trim() || null,
            image_url: imageUrl.trim() || null,
            is_favorite: isFavorite,
            is_public: isPublic,
          })
          .select('id')
          .single();
        if (insErr) throw insErr;
        productId = inserted.id;
      }

      if (productId && costRupees.trim() !== '') {
        const costPaise = rupeesToPaise(costRupees);
        const { error: costErr } = await supabase.from('product_costs').upsert({
          product_id: productId,
          shop_id: membership.shopId,
          cost_paise: costPaise,
        });
        if (costErr) throw costErr;
      }

      setSheetOpen(false);
      await loadProducts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save product');
    } finally {
      setSaving(false);
    }
  };

  const handleAdjustStock = async (e: FormEvent) => {
    e.preventDefault();
    if (!membership || !isOwner || !adjustProduct) return;
    const qty = Number(adjustQty);
    if (!Number.isFinite(qty) || qty === 0) return;

    setAdjustSaving(true);
    setError(null);
    try {
      const supabase = getSupabaseClient();
      const { error: rpcErr } = await supabase.rpc('adjust_stock', {
        p_id: crypto.randomUUID(),
        p_shop_id: membership.shopId,
        p_product_id: adjustProduct.id,
        p_qty_change: qty,
        p_reason: adjustReason,
        ...(adjustNote.trim() ? { p_note: adjustNote.trim() } : {}),
      });
      if (rpcErr) throw rpcErr;
      setAdjustProduct(null);
      setAdjustQty('');
      setAdjustNote('');
      await loadProducts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stock adjustment failed');
    } finally {
      setAdjustSaving(false);
    }
  };

  return (
    <PullToRefresh onRefresh={loadProducts}>
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="m-0 text-xl font-bold">
          {locale === 'ta' ? 'பொருட்கள்' : 'Products'}
        </h1>
        {isOwner && (
          <Button onClick={openCreate}>
            <PackagePlus className="h-4 w-4" aria-hidden="true" />
            <span>{locale === 'ta' ? 'புதிய பொருள்' : 'Add product'}</span>
          </Button>
        )}
      </div>

      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={
            locale === 'ta'
              ? 'பொருள் பெயர் அல்லது பார்கோடு தேடு...'
              : 'Search EN/TA name or barcode...'
          }
          className="pl-9"
          aria-label="Search products"
        />
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-kb-due/40 bg-kb-due-surface p-2.5 text-xs font-semibold text-kb-due"
        >
          {error}
        </div>
      )}

      {loading ? (
        <p className="m-0 py-8 text-center text-sm text-muted-foreground">
          Loading products...
        </p>
      ) : filtered.length === 0 ? (
        <section className="rounded-lg border border-border bg-secondary/40 p-6 text-center">
          <p className="m-0 text-sm font-semibold">No products found.</p>
          {isOwner && (
            <p className="m-0 mt-1 text-xs text-muted-foreground">
              Tap &ldquo;Add product&rdquo; to start your shop catalog.
            </p>
          )}
        </section>
      ) : (
        <ul
          ref={listRef}
          className="m-0 list-none divide-y divide-border overflow-hidden rounded-lg border border-border bg-card p-0"
        >
          {filtered.map((p) => (
            <li
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3"
            >
              {p.image_url && (
                <img
                  src={p.image_url}
                  alt={locale === 'ta' && p.name_ta ? p.name_ta : p.name}
                  loading="lazy"
                  className="h-12 w-12 shrink-0 rounded-md border border-border object-cover"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold">
                    {locale === 'ta' && p.name_ta ? p.name_ta : p.name}
                  </span>
                  {p.is_favorite && (
                    <Star
                      className="h-3.5 w-3.5 text-kb-pay"
                      fill="currentColor"
                      aria-label="Favourite"
                    />
                  )}
                  {p.is_public && (
                    <Globe
                      className="h-3.5 w-3.5 text-muted-foreground"
                      aria-label="Shown on public page"
                    />
                  )}
                </div>

                <div className="text-xs text-muted-foreground">
                  {locale === 'ta' ? p.name : p.name_ta || null}
                  {p.barcode ? ` · #${p.barcode}` : ''}
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="font-semibold tabular-nums">
                    Stock: {p.stockQty} {p.unit}
                  </span>
                  {p.isNegativeStock ? (
                    <Badge variant="due">
                      <TrendingDown className="h-3 w-3" aria-hidden="true" />
                      Negative stock
                    </Badge>
                  ) : p.isLowStock ? (
                    <Badge variant="warn">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      Running low
                    </Badge>
                  ) : null}
                  {isOwner && p.costPaise !== undefined && (
                    <span className="text-muted-foreground tabular-nums">
                      · Cost {formatPaise(p.costPaise)}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <div className="text-right">
                  <div className="text-base font-extrabold tabular-nums">
                    {formatPaise(p.price_paise)}
                  </div>
                  <div className="text-[11px] text-muted-foreground">/{p.unit}</div>
                </div>

                {isOwner && (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setAdjustProduct(p);
                        setAdjustQty('');
                        setAdjustReason('purchase');
                        setAdjustNote('');
                      }}
                    >
                      Stock
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => openEdit(p)}
                      aria-label={`Edit ${p.name}`}
                    >
                      <Edit3 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Add / Edit Product BottomSheet (Owner only) */}
      <BottomSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title={editingId ? 'Edit product' : 'Add product'}
        description="Selling price is stored in integer paise. Cost price is owner-only."
      >
        <form onSubmit={handleSave} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm font-semibold">
            <span>English name *</span>
            <Input required value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            <span>Tamil name (தமிழ்)</span>
            <Input value={nameTa} onChange={(e) => setNameTa(e.target.value)} />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-sm font-semibold">
              <span>Selling price (₹) *</span>
              <Input
                type="number"
                step="0.01"
                min="0"
                required
                value={priceRupees}
                onChange={(e) => setPriceRupees(e.target.value)}
                className="tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              <span>Unit *</span>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="min-h-12 w-full rounded-md border border-input bg-background px-3 py-2 text-base"
              >
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-sm font-semibold">
              <span>Cost price (₹, owner only)</span>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={costRupees}
                onChange={(e) => setCostRupees(e.target.value)}
                className="tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              <span>Low-stock level</span>
              <Input
                type="number"
                step="0.001"
                min="0"
                value={lowStock}
                onChange={(e) => setLowStock(e.target.value)}
                className="tabular-nums"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1 text-sm font-semibold">
            <span>Barcode (optional)</span>
            <div className="flex gap-2">
              <Input
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                className="flex-1 tabular-nums"
              />
              <Button
                variant="outline"
                size="icon"
                onClick={() => setScannerOpen(true)}
                aria-label="Scan barcode"
              >
                <ScanBarcode className="h-5 w-5" aria-hidden="true" />
              </Button>
            </div>
          </label>

          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">Product photo (optional)</span>
            <div className="flex items-center gap-2">
              {imageUrl && (
                <img
                  src={imageUrl}
                  alt="Preview"
                  className="h-12 w-12 shrink-0 rounded-md border border-border object-cover"
                />
              )}
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border bg-secondary px-3 text-xs font-semibold text-foreground">
                <ImagePlus className="h-4 w-4" aria-hidden="true" />
                <span>{uploadingImage ? 'Uploading...' : imageUrl ? 'Change photo' : 'Upload photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => void handleImageUpload(e)}
                  disabled={uploadingImage}
                />
              </label>
            </div>
            {imageNotice && (
              <p className="m-0 text-[11px] font-medium text-muted-foreground">{imageNotice}</p>
            )}
          </div>

          <div className="flex flex-wrap gap-4 py-1 text-sm font-semibold">
            <div className="flex min-h-10 items-center gap-2.5">
              <Switch
                id="product-favorite-switch"
                checked={isFavorite}
                onCheckedChange={setIsFavorite}
                aria-label="Favourite (quick tap)"
              />
              <label htmlFor="product-favorite-switch" className="cursor-pointer">
                Favourite (quick tap)
              </label>
            </div>
            <div className="flex min-h-10 items-center gap-2.5">
              <Switch
                id="product-public-switch"
                checked={isPublic}
                onCheckedChange={setIsPublic}
                aria-label="Show on public page"
              />
              <label htmlFor="product-public-switch" className="cursor-pointer">
                Show on public page
              </label>
            </div>
          </div>

          <Button type="submit" disabled={saving} className="w-full">
            {saving ? 'Saving...' : editingId ? 'Save changes' : 'Add product'}
          </Button>
        </form>
      </BottomSheet>

      {/* Stock Adjustment BottomSheet (Owner only) */}
      <BottomSheet
        open={Boolean(adjustProduct)}
        onOpenChange={(open) => {
          if (!open) setAdjustProduct(null);
        }}
        title={adjustProduct ? `Adjust stock: ${adjustProduct.name}` : 'Adjust stock'}
        description="Appends a row to the stock_moves ledger (positive adds, negative removes)."
      >
        <form onSubmit={handleAdjustStock} className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-sm font-semibold">
              <span>Qty change ({adjustProduct?.unit})</span>
              <Input
                type="number"
                step="0.001"
                required
                value={adjustQty}
                onChange={(e) => setAdjustQty(e.target.value)}
                placeholder="e.g. 10 or -2"
                className="tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              <span>Reason</span>
              <select
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value as StockReason)}
                className="min-h-12 w-full rounded-md border border-input bg-background px-3 py-2 text-base"
              >
                <option value="purchase">Purchase</option>
                <option value="opening">Opening stock</option>
                <option value="adjust">Adjustment</option>
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1 text-sm font-semibold">
            <span>Note (optional)</span>
            <Input
              value={adjustNote}
              onChange={(e) => setAdjustNote(e.target.value)}
              placeholder="Supplier bill # or reason"
            />
          </label>

          <Button type="submit" disabled={adjustSaving} className="w-full">
            {adjustSaving ? 'Recording...' : 'Record stock move'}
          </Button>
        </form>
      </BottomSheet>

      {scannerOpen && (
        <Suspense fallback={null}>
          <BarcodeScannerSheet
            open={scannerOpen}
            onOpenChange={setScannerOpen}
            onScan={(code) => setBarcode(code)}
          />
        </Suspense>
      )}
    </div>
    </PullToRefresh>
  );
}
