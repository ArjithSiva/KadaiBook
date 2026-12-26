import { formatPaise } from './money';
import { normalizeIndianPhone } from './whatsapp';

export interface ReceiptShareItem {
  name: string;
  qty: number;
  unit: string;
  lineTotalPaise: number;
}

export interface ReceiptShareParams {
  shopName: string;
  billNumber: string;
  billedAt?: string | undefined;
  items: readonly ReceiptShareItem[];
  discountPaise?: number | undefined;
  totalPaise: number;
  paymentSummary?: string | undefined;
  upiId?: string | null | undefined;
  customerPhone?: string | null | undefined;
  locale?: 'en' | 'ta' | undefined;
}

/**
 * Formats a crisp bilingual (EN / TA) itemized receipt for Web Share, WhatsApp, or clipboard.
 */
export function formatReceiptMessage(params: ReceiptShareParams): string {
  const isTa = params.locale === 'ta';
  const lines: string[] = [
    `*${params.shopName}*`,
    isTa ? `பில் #${params.billNumber}` : `Bill #${params.billNumber}`,
  ];

  if (params.billedAt) {
    const dt = new Date(params.billedAt);
    if (!Number.isNaN(dt.getTime())) {
      lines.push(dt.toLocaleString('en-IN'));
    }
  }

  lines.push('---');

  for (const item of params.items) {
    lines.push(
      `${item.name} (${item.qty} ${item.unit}) — ${formatPaise(item.lineTotalPaise)}`
    );
  }

  lines.push('---');

  if (params.discountPaise && params.discountPaise > 0) {
    lines.push(
      `${isTa ? 'தள்ளுபடி' : 'Discount'}: -${formatPaise(params.discountPaise)}`
    );
  }

  lines.push(
    `*${isTa ? 'மொத்தம்' : 'Total'}: ${formatPaise(params.totalPaise)}*`
  );

  if (params.paymentSummary) {
    lines.push(
      `${isTa ? 'செலுத்தியது' : 'Paid'}: ${params.paymentSummary}`
    );
  }

  if (params.upiId?.trim()) {
    lines.push(`UPI: ${params.upiId.trim()}`);
  }

  lines.push(isTa ? 'நன்றி! மீண்டும் வருக.' : 'Thank you! Visit again.');
  return lines.join('\n');
}

export function buildReceiptWhatsAppUrl(params: ReceiptShareParams): string {
  const text = encodeURIComponent(formatReceiptMessage(params));
  const phone = normalizeIndianPhone(params.customerPhone);
  return phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
}

export type ShareReceiptResult = 'shared' | 'whatsapp' | 'copied' | 'cancelled';

/**
 * Shares a receipt via Web Share API on mobile, falling back to WhatsApp or clipboard.
 */
export async function shareReceipt(
  params: ReceiptShareParams
): Promise<ShareReceiptResult> {
  const message = formatReceiptMessage(params);

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: `${params.shopName} — Bill #${params.billNumber}`,
        text: message,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to WhatsApp / clipboard
    }
  }

  if (typeof window !== 'undefined') {
    const url = buildReceiptWhatsAppUrl(params);
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    if (opened) return 'whatsapp';
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(message);
    return 'copied';
  }

  return 'cancelled';
}
