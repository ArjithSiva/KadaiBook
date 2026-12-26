import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { MessageCircle, Printer } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { formatPaise } from '@/lib/money';
import { buildWhatsAppBillUrl } from '@/lib/whatsapp';
import type { Database } from '@/lib/database.types';
import { Button } from '@/components/ui/button';

type BillRow = Database['public']['Tables']['bills']['Row'];
type BillItemRow = Database['public']['Tables']['bill_items']['Row'];
type PaymentRow = Database['public']['Tables']['payments']['Row'];
type ShopRow = Database['public']['Tables']['shops']['Row'];

export function BillPrintPage() {
  const { id } = useParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bill, setBill] = useState<BillRow | null>(null);
  const [items, setItems] = useState<BillItemRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [shop, setShop] = useState<ShopRow | null>(null);

  useEffect(() => {
    if (!id) {
      setLoading(false);
      return;
    }
    let active = true;
    const supabase = getSupabaseClient();

    (async () => {
      try {
        const { data: billRow, error: billErr } = await supabase
          .from('bills')
          .select('*')
          .eq('id', id)
          .single();
        if (billErr) throw billErr;

        const [itemsRes, payRes, shopRes] = await Promise.all([
          supabase.from('bill_items').select('*').eq('bill_id', id),
          supabase.from('payments').select('*').eq('bill_id', id),
          supabase.from('shops').select('*').eq('id', billRow.shop_id).single(),
        ]);

        if (!active) return;
        setBill(billRow);
        setItems(itemsRes.data ?? []);
        setPayments(payRes.data ?? []);
        setShop(shopRes.data ?? null);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Bill not found');
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-[58mm] items-center justify-center p-4 text-xs text-muted-foreground">
        Loading receipt...
      </main>
    );
  }

  if (error || !bill) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-3 p-4 text-sm">
        <p className="m-0 font-semibold text-kb-due">{error ?? 'Bill not found'}</p>
        <Link to="/billing" className="font-semibold text-primary underline">
          Back to Billing
        </Link>
      </main>
    );
  }

  const netPayments = payments.reduce<Record<string, number>>((acc, p) => {
    acc[p.mode] = (acc[p.mode] ?? 0) + p.amount_paise;
    return acc;
  }, {});

  const paymentSummary = Object.entries(netPayments)
    .filter(([, amt]) => amt !== 0)
    .map(([mode, amt]) => `${mode.toUpperCase()} ${formatPaise(amt)}`)
    .join(', ');

  const waUrl = buildWhatsAppBillUrl({
    shopName: shop?.name ?? 'KadaiBook',
    billNumber: bill.number,
    totalPaise: bill.total_paise,
    discountPaise: bill.discount_paise,
    items: items.map((i) => ({
      name: i.name_snapshot,
      qty: Number(i.qty),
      unit: i.unit_snapshot,
      lineTotalPaise: i.line_total_paise,
    })),
    paymentSummary,
  });

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[58mm] flex-col gap-2 bg-white p-2 text-[11px] leading-snug text-black print:min-h-0 print:p-0">
      <div className="border-b border-dashed border-black/60 pb-1.5 text-center">
        <h1 className="m-0 text-sm font-extrabold">{shop?.name ?? 'KadaiBook'}</h1>
        {shop?.address && <p className="m-0 text-[10px]">{shop.address}</p>}
        {shop?.phone && <p className="m-0 text-[10px] tabular-nums">Ph: {shop.phone}</p>}
      </div>

      <div className="flex justify-between border-b border-dashed border-black/60 pb-1 text-[10px] tabular-nums">
        <span>Bill #{bill.number}</span>
        <span>{new Date(bill.billed_at).toLocaleDateString('en-IN')}</span>
      </div>

      {bill.status === 'void' && (
        <div className="border border-black p-1 text-center font-bold uppercase">
          VOID — {bill.void_reason ?? 'Cancelled'}
        </div>
      )}

      <table className="w-full border-collapse text-[10px]">
        <thead>
          <tr className="border-b border-black/40 text-left">
            <th className="py-1">Item</th>
            <th className="py-1 text-right">Qty</th>
            <th className="py-1 text-right">Amt</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id} className="border-b border-dotted border-black/25">
              <td className="py-1 pr-1">{item.name_snapshot}</td>
              <td className="py-1 pr-1 text-right tabular-nums">
                {Number(item.qty)} {item.unit_snapshot}
              </td>
              <td className="py-1 text-right font-semibold tabular-nums">
                {formatPaise(item.line_total_paise)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="border-t border-dashed border-black/60 pt-1 text-[11px] tabular-nums">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span>{formatPaise(bill.subtotal_paise)}</span>
        </div>
        {bill.discount_paise > 0 && (
          <div className="flex justify-between">
            <span>Discount</span>
            <span>-{formatPaise(bill.discount_paise)}</span>
          </div>
        )}
        <div className="mt-1 flex justify-between border-t border-black pt-1 text-sm font-extrabold">
          <span>TOTAL</span>
          <span>{formatPaise(bill.total_paise)}</span>
        </div>
        {paymentSummary && (
          <div className="mt-1 text-[10px]">Paid: {paymentSummary}</div>
        )}
      </div>

      <p className="m-0 border-t border-dashed border-black/60 pt-1.5 text-center text-[10px]">
        Thank you! Visit again.
      </p>

      <div className="mt-4 flex flex-col gap-2 print:hidden">
        <Button onClick={() => window.print()}>
          <Printer className="h-4 w-4" aria-hidden="true" />
          <span>Print 58 mm</span>
        </Button>
        <a
          href={waUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md border border-border bg-secondary px-4 text-sm font-semibold text-foreground no-underline"
        >
          <MessageCircle className="h-4 w-4" aria-hidden="true" />
          <span>Share on WhatsApp</span>
        </a>
        <Link
          to="/billing"
          className="text-center text-xs font-semibold text-primary underline"
        >
          Back to Billing
        </Link>
      </div>
    </main>
  );
}
