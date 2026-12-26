/**
 * Builds a standard Indian UPI payment URI for exact amount QR codes.
 * Payment confirmation is ALWAYS manual — UPI QR does not notify the app.
 */
export function buildUpiUri(params: {
  upiId: string;
  shopName: string;
  amountPaise: number;
  note?: string;
}): string {
  const amountRupees = (params.amountPaise / 100).toFixed(2);
  const query = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: params.shopName.trim(),
    am: amountRupees,
    cu: 'INR',
  });
  if (params.note) {
    query.set('tn', params.note.trim());
  }
  return `upi://pay?${query.toString()}`;
}
