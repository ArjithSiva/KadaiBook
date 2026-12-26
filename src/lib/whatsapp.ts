import { formatPaise } from './money';

export interface WhatsAppBillItem {
  name: string;
  qty: number;
  unit: string;
  lineTotalPaise: number;
}

export function normalizeIndianPhone(phone?: string | null): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function buildWhatsAppBillUrl(params: {
  shopName: string;
  billNumber: string;
  totalPaise: number;
  discountPaise?: number | undefined;
  items: readonly WhatsAppBillItem[];
  customerPhone?: string | null | undefined;
  paymentSummary?: string | undefined;
}): string {
  const lines: string[] = [
    `*${params.shopName}*`,
    `Bill #${params.billNumber}`,
    '---',
  ];

  for (const item of params.items) {
    lines.push(
      `${item.name} (${item.qty} ${item.unit}) — ${formatPaise(item.lineTotalPaise)}`
    );
  }

  lines.push('---');
  if (params.discountPaise && params.discountPaise > 0) {
    lines.push(`Discount: -${formatPaise(params.discountPaise)}`);
  }
  lines.push(`*Total: ${formatPaise(params.totalPaise)}*`);
  if (params.paymentSummary) {
    lines.push(`Paid: ${params.paymentSummary}`);
  }
  lines.push('Thank you!');

  const text = encodeURIComponent(lines.join('\n'));
  const phone = normalizeIndianPhone(params.customerPhone);
  return phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
}

export function buildWhatsAppDueReminderUrl(params: {
  shopName: string;
  customerName: string;
  customerPhone?: string | null | undefined;
  duePaise: number;
  locale?: 'en' | 'ta' | undefined;
}): string {
  const message =
    params.locale === 'ta'
      ? `வணக்கம் ${params.customerName},\n${params.shopName} கடையிலிருந்து நினைவூட்டல்: உங்கள் நிலுவை பாக்கி ${formatPaise(params.duePaise)}. நன்றி!`
      : `Namaskaram ${params.customerName},\nFriendly reminder from ${params.shopName}: your pending balance is ${formatPaise(params.duePaise)}. Thank you!`;

  const text = encodeURIComponent(message);
  const phone = normalizeIndianPhone(params.customerPhone);
  return phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
}
