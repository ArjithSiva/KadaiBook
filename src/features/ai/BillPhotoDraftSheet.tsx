import { useState, type ChangeEvent } from 'react';
import { Camera, CheckCircle2, Trash2 } from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { useI18n } from '@/i18n/useI18n';
import { getSupabaseClient } from '@/lib/supabase';
import { parseBillOcrDraft, type ParsedBillOcrItem } from '@/lib/ai';
import { calcLineTotalPaise, formatPaise, rupeesToPaise } from '@/lib/money';
import type { Json } from '@/lib/database.types';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface DraftProductOption {
  id: string;
  name: string;
  name_ta: string;
  unit: string;
}

interface DraftSupplierOption {
  supplier_id: string | null;
  name: string | null;
}

interface BillPhotoDraftSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  suppliers: readonly DraftSupplierOption[];
  products: readonly DraftProductOption[];
  onSaved: (message: string) => Promise<void> | void;
}

interface EditableOcrRow extends ParsedBillOcrItem {
  rowId: string;
  productId: string;
  unitCostRupees: string;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function BillPhotoDraftSheet({
  open,
  onOpenChange,
  suppliers,
  products,
  onSaved,
}: BillPhotoDraftSheetProps) {
  const { membership } = useAuth();
  const { locale } = useI18n();

  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [supplierId, setSupplierId] = useState(suppliers[0]?.supplier_id ?? '');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [rows, setRows] = useState<EditableOcrRow[]>([]);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !membership) return;

    setScanning(true);
    setError(null);
    setNotice(null);
    try {
      const imageBase64 = await fileToBase64(file);
      const supabase = getSupabaseClient();
      const { data, error: fnErr } = await supabase.functions.invoke('bill-ocr', {
        body: {
          shop_id: membership.shopId,
          image_base64: imageBase64,
          mime_type: file.type || 'image/jpeg',
        },
      });

      if (fnErr) {
        setNotice(
          'Gemini Bill OCR is not configured yet. Set GEMINI_API_KEY (and optional GEMINI_MODEL) in Supabase Edge Function secrets.'
        );
        return;
      }

      const res = data as {
        configured?: boolean;
        message?: string;
        draft?: unknown;
      } | null;

      if (res?.configured === false) {
        setNotice(res.message ?? 'Gemini Bill OCR is not configured yet.');
        return;
      }

      const draft = parseBillOcrDraft(res?.draft);
      if (draft.invoice_no) setInvoiceNo(draft.invoice_no);

      if (draft.supplier_name) {
        const lower = draft.supplier_name.toLowerCase();
        const supMatch = suppliers.find((s) => (s.name ?? '').toLowerCase().includes(lower));
        if (supMatch?.supplier_id) setSupplierId(supMatch.supplier_id);
      }

      const mapped: EditableOcrRow[] = draft.items.map((item) => {
        const lower = item.name.toLowerCase();
        const prodMatch = products.find(
          (p) =>
            p.name.toLowerCase().includes(lower) ||
            lower.includes(p.name.toLowerCase()) ||
            (p.name_ta && lower.includes(p.name_ta.toLowerCase()))
        );
        return {
          ...item,
          rowId: crypto.randomUUID(),
          productId: prodMatch?.id ?? products[0]?.id ?? '',
          unitCostRupees: (item.unit_cost_paise / 100).toFixed(2),
        };
      });

      setRows(mapped);
      if (mapped.length === 0) {
        setNotice('No legible items were extracted. Try a clearer photo or enter the purchase manually.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to scan supplier bill');
    } finally {
      setScanning(false);
    }
  };

  const handleConfirmSave = async () => {
    if (!membership || !supplierId || rows.length === 0) {
      setError('Select a supplier and ensure at least one item is present.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const itemsPayload = rows.map((r) => {
        const prod = products.find((p) => p.id === r.productId);
        return {
          id: crypto.randomUUID(),
          product_id: r.productId,
          name_snapshot: prod?.name ?? r.name,
          qty: Number(r.qty),
          unit_cost_paise: rupeesToPaise(r.unitCostRupees || '0'),
        };
      });

      const totalPaise = itemsPayload.reduce(
        (sum, i) => sum + calcLineTotalPaise(i.unit_cost_paise, i.qty),
        0
      );

      const supabase = getSupabaseClient();
      const { error: rpcErr } = await supabase.rpc('post_purchase', {
        payload: {
          id: crypto.randomUUID(),
          shop_id: membership.shopId,
          supplier_id: supplierId,
          invoice_no: invoiceNo.trim() || null,
          purchased_at: new Date().toISOString(),
          paid_paise: 0,
          items: itemsPayload,
        } as unknown as Json,
      });
      if (rpcErr) throw rpcErr;

      setRows([]);
      setInvoiceNo('');
      onOpenChange(false);
      await onSaved(`Scanned purchase draft saved (${formatPaise(totalPaise)}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save purchase draft');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={locale === 'ta' ? 'பில் புகைப்படம் (சரிபார்க்கவும்)' : 'Scan supplier bill (draft)'}
      description={
        locale === 'ta'
          ? 'Gemini மூலம் படிக்கப்படும் வரைவு — சேமிப்பதற்கு முன் கட்டாயம் திருத்தி உறுதிசெய்.'
          : 'Gemini extracts a purchase draft only. Nothing is saved until you edit and confirm.'
      }
    >
      <div className="flex flex-col gap-3">
        <label className="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-primary bg-secondary/50 px-4 py-3 text-sm font-bold text-primary">
          <Camera className="h-5 w-5" aria-hidden="true" />
          <span>
            {scanning
              ? 'Reading bill with Gemini...'
              : locale === 'ta'
                ? 'விநியோகஸ்தர் பில் புகைப்படம் எடு'
                : 'Take or upload supplier bill photo'}
          </span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(e) => void handleFileChange(e)}
            disabled={scanning}
          />
        </label>

        {notice && (
          <div className="rounded-md border border-kb-warn/40 bg-kb-warn-surface p-2.5 text-xs font-semibold text-kb-warn">
            {notice}
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-md border border-kb-due/40 bg-kb-due-surface p-2.5 text-xs font-semibold text-kb-due">
            {error}
          </div>
        )}

        {rows.length > 0 && (
          <>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="min-h-11 rounded-md border border-input bg-background px-3 text-sm"
                aria-label="Supplier"
              >
                {suppliers.map((s) => (
                  <option key={s.supplier_id} value={s.supplier_id ?? ''}>
                    {s.name}
                  </option>
                ))}
              </select>
              <Input
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                placeholder="Invoice #"
              />
            </div>

            <div className="flex flex-col gap-2">
              {rows.map((r) => (
                <div
                  key={r.rowId}
                  className="grid grid-cols-[1fr_68px_88px_38px] items-center gap-1.5 rounded-md border border-border bg-secondary/30 p-2"
                >
                  <select
                    value={r.productId}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((x) => (x.rowId === r.rowId ? { ...x, productId: e.target.value } : x))
                      )
                    }
                    className="min-h-10 rounded-md border border-input bg-background px-2 text-xs"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {locale === 'ta' && p.name_ta ? p.name_ta : p.name}
                      </option>
                    ))}
                  </select>
                  <Input
                    type="number"
                    step="0.001"
                    min="0.001"
                    value={r.qty}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((x) => (x.rowId === r.rowId ? { ...x, qty: Number(e.target.value) } : x))
                      )
                    }
                    className="min-h-10 px-2 text-xs tabular-nums"
                  />
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={r.unitCostRupees}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((x) =>
                          x.rowId === r.rowId ? { ...x, unitCostRupees: e.target.value } : x
                        )
                      )
                    }
                    className="min-h-10 px-2 text-xs tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => setRows((prev) => prev.filter((x) => x.rowId !== r.rowId))}
                    aria-label="Remove row"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border text-muted-foreground hover:text-kb-due"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>

            <Button variant="pay" onClick={() => void handleConfirmSave()} disabled={saving}>
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>{saving ? 'Saving...' : 'Confirm & save purchase'}</span>
            </Button>
          </>
        )}
      </div>
    </BottomSheet>
  );
}
