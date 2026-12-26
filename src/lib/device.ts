const DEVICE_CODE_KEY = 'kadaibook.device_code';
const SHOP_DEVICE_CODE_PREFIX = 'kadaibook.device_code.';
const BILL_SEQ_KEY_PREFIX = 'kadaibook.bill_seq.';

export function getDeviceCode(shopId?: string): string {
  if (typeof window === 'undefined') return 'A';
  if (shopId) {
    const shopStored = window.localStorage
      .getItem(`${SHOP_DEVICE_CODE_PREFIX}${shopId}`)
      ?.trim()
      .toUpperCase();
    if (shopStored && /^[A-Z0-9]{1,8}$/.test(shopStored)) {
      return shopStored;
    }
  }
  const stored = window.localStorage.getItem(DEVICE_CODE_KEY)?.trim().toUpperCase();
  if (stored && /^[A-Z0-9]{1,8}$/.test(stored)) {
    return stored;
  }
  return 'A';
}

export function setDeviceCode(code: string, shopId?: string): string {
  const cleaned = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'A';
  if (typeof window !== 'undefined') {
    const key = shopId ? `${SHOP_DEVICE_CODE_PREFIX}${shopId}` : DEVICE_CODE_KEY;
    window.localStorage.setItem(key, cleaned);
  }
  return cleaned;
}

export function nextBillNumber(shopId: string, deviceCode = getDeviceCode(shopId)): string {
  const key = `${BILL_SEQ_KEY_PREFIX}${shopId}.${deviceCode}`;
  let current = 0;
  if (typeof window !== 'undefined') {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    current = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    window.localStorage.setItem(key, String(current + 1));
  }
  const next = current + 1;
  return `${deviceCode}-${String(next).padStart(4, '0')}`;
}
