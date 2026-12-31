import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, Database, Download, ExternalLink, Globe, LogOut, Save, Shield, SunMedium, UserPlus, Volume2 } from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { LogoutDialog, useSignOutWithGuard } from '@/features/auth/useSignOutWithGuard';
import { usePwaInstall } from '@/features/pwa/usePwaInstall';
import { PwaInstallGuideDialog } from '@/components/PwaInstallGuideDialog';
import { useI18n } from '@/i18n/useI18n';
import { useTheme, type ThemePreference } from '@/lib/theme';
import { useWakeLockPreference } from '@/lib/useWakeLock';
import {
  requestPersistentStorage,
  type StorageRetentionStatus,
} from '@/lib/pwaRetention';
import { readSoundEnabled, setSoundEnabled, sound } from '@/lib/sound';
import { getDeviceCode, setDeviceCode } from '@/lib/device';
import { getSupabaseClient } from '@/lib/supabase';
import {
  BackupError,
  buildBackupFilename,
  downloadJson,
  exportShopBackup,
  serializeBackupSnapshot,
} from '@/lib/backup';
import { buildCsv, downloadCsv, paiseToCsvRupees } from '@/lib/csv';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';

interface MemberRow {
  user_id: string;
  role: 'owner' | 'staff';
  created_at: string;
}

export function SettingsPage() {
  const { t, locale, setLocale } = useI18n();
  const { theme, setTheme } = useTheme();
  const { shop, membership, isOwner, user, refreshShop } = useAuth();
  const logoutGuard = useSignOutWithGuard();
  const pwa = usePwaInstall();
  const wakeLock = useWakeLockPreference();
  const [iosGuideOpen, setIosGuideOpen] = useState(false);
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(readSoundEnabled);
  const [storageStatus, setStorageStatus] = useState<StorageRetentionStatus>('standard');

  useEffect(() => {
    void requestPersistentStorage().then(setStorageStatus);
  }, []);

  const handleToggleSound = (next: boolean) => {
    setSoundEnabled(next);
    setSoundEnabledState(next);
    if (next) sound.beepAdd();
  };

  const [name, setName] = useState(shop?.name ?? '');
  const [upiId, setUpiId] = useState(shop?.upi_id ?? '');
  const [phone, setPhone] = useState(shop?.phone ?? '');
  const [address, setAddress] = useState(shop?.address ?? '');
  const [hours, setHours] = useState(shop?.hours ?? '');
  const [publicPageOn, setPublicPageOn] = useState(shop?.public_page_on ?? false);
  const [copiedSlug, setCopiedSlug] = useState(false);
  const [device, setDevice] = useState(() => getDeviceCode(membership?.shopId));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [members, setMembers] = useState<MemberRow[]>([]);
  const [staffUserId, setStaffUserId] = useState('');
  const [staffMsg, setStaffMsg] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);
  const [backingUp, setBackingUp] = useState(false);

  // Reset export/backup feedback whenever the active shop changes.
  useEffect(() => {
    setExporting(null);
    setBackingUp(false);
    setMessage(null);
    setError(null);
  }, [shop?.id]);

  const handleFullBackup = async () => {
    if (!shop || !isOwner) return;
    setBackingUp(true);
    setError(null);
    setMessage(null);
    try {
      const supabase = getSupabaseClient();
      const snapshot = await exportShopBackup(supabase, shop.id, shop.name);
      const totalRows = Object.values(snapshot.row_counts).reduce((sum, n) => sum + n, 0);
      const json = serializeBackupSnapshot(snapshot);
      downloadJson(buildBackupFilename(shop.slug, snapshot.exported_at), json);
      setMessage(t.backup.successMessage.replace('{count}', String(totalRows)));
    } catch (err) {
      if (err instanceof BackupError) {
        if (err.code === 'offline') {
          setError(t.backup.offlineError);
        } else if (err.code === 'isolation_violation') {
          setError(t.backup.isolationError);
        } else {
          setError(t.backup.failedError.replace('{table}', err.table ?? 'data'));
        }
      } else {
        setError(t.backup.failedError.replace('{table}', 'data'));
      }
    } finally {
      setBackingUp(false);
    }
  };

  const handleExportCsv = async (
    kind: 'products' | 'bills' | 'customers' | 'purchases'
  ) => {
    if (!shop || !isOwner) return;
    setExporting(kind);
    setError(null);
    setMessage(null);
    try {
      const supabase = getSupabaseClient();
      const dateTag = new Date().toISOString().slice(0, 10);

      if (kind === 'products') {
        const [prodRes, stockRes, costRes] = await Promise.all([
          supabase.from('products').select('*').eq('shop_id', shop.id).order('name'),
          supabase.from('product_stock_summary').select('product_id, stock_qty').eq('shop_id', shop.id),
          supabase.from('product_costs').select('product_id, cost_paise').eq('shop_id', shop.id),
        ]);
        if (prodRes.error) throw prodRes.error;
        const stockMap = new Map<string, number>();
        for (const s of stockRes.data ?? []) {
          if (s.product_id) stockMap.set(s.product_id, Number(s.stock_qty ?? 0));
        }
        const costMap = new Map<string, number>();
        for (const c of costRes.data ?? []) {
          costMap.set(c.product_id, c.cost_paise);
        }
        const csv = buildCsv(
          ['Name (EN)', 'Name (TA)', 'Unit', 'Selling Price (INR)', 'Cost Price (INR)', 'Stock Qty', 'Low Stock', 'Barcode', 'Active'],
          (prodRes.data ?? []).map((p) => [
            p.name,
            p.name_ta,
            p.unit,
            paiseToCsvRupees(p.price_paise),
            paiseToCsvRupees(costMap.get(p.id) ?? null),
            stockMap.get(p.id) ?? 0,
            p.low_stock,
            p.barcode ?? '',
            p.is_active ? 'Yes' : 'No',
          ])
        );
        downloadCsv(`${shop.slug}-products-${dateTag}.csv`, csv);
      } else if (kind === 'bills') {
        const { data, error: billErr } = await supabase
          .from('bills')
          .select('*')
          .eq('shop_id', shop.id)
          .order('billed_at', { ascending: false });
        if (billErr) throw billErr;
        const csv = buildCsv(
          ['Bill Number', 'Device', 'Date', 'Status', 'Subtotal (INR)', 'Discount (INR)', 'Total (INR)', 'Void Reason'],
          (data ?? []).map((b) => [
            b.number,
            b.device_code,
            b.billed_at,
            b.status,
            paiseToCsvRupees(b.subtotal_paise),
            paiseToCsvRupees(b.discount_paise),
            paiseToCsvRupees(b.total_paise),
            b.void_reason ?? '',
          ])
        );
        downloadCsv(`${shop.slug}-bills-${dateTag}.csv`, csv);
      } else if (kind === 'customers') {
        const { data, error: custErr } = await supabase
          .from('customer_credit_summary')
          .select('*')
          .eq('shop_id', shop.id)
          .order('name');
        if (custErr) throw custErr;
        const csv = buildCsv(
          ['Name', 'Phone', 'Credit Limit (INR)', 'Due Balance (INR)'],
          (data ?? []).map((c) => [
            c.name,
            c.phone ?? '',
            paiseToCsvRupees(c.credit_limit_paise ?? 0),
            paiseToCsvRupees(c.due_paise ?? 0),
          ])
        );
        downloadCsv(`${shop.slug}-customers-${dateTag}.csv`, csv);
      } else {
        const [supRes, purRes] = await Promise.all([
          supabase.from('supplier_due_summary').select('*').eq('shop_id', shop.id).order('name'),
          supabase.from('purchases').select('*').eq('shop_id', shop.id).order('purchased_at', { ascending: false }),
        ]);
        if (supRes.error) throw supRes.error;
        if (purRes.error) throw purRes.error;
        const supName = new Map<string, string>();
        for (const s of supRes.data ?? []) {
          if (s.supplier_id && s.name) supName.set(s.supplier_id, s.name);
        }
        const csv = buildCsv(
          ['Type', 'Supplier', 'Invoice #', 'Date', 'Total (INR)', 'Paid (INR)', 'Due (INR)'],
          [
            ...(supRes.data ?? []).map((s) => [
              'Supplier Summary',
              s.name ?? '',
              '',
              '',
              paiseToCsvRupees(s.total_purchased_paise ?? 0),
              paiseToCsvRupees(s.total_paid_paise ?? 0),
              paiseToCsvRupees(s.due_paise ?? 0),
            ]),
            ...(purRes.data ?? []).map((p) => [
              'Purchase Invoice',
              supName.get(p.supplier_id) ?? '',
              p.invoice_no ?? '',
              p.purchased_at,
              paiseToCsvRupees(p.total_paise),
              paiseToCsvRupees(p.paid_paise),
              paiseToCsvRupees(p.total_paise - p.paid_paise),
            ]),
          ]
        );
        downloadCsv(`${shop.slug}-purchases-suppliers-${dateTag}.csv`, csv);
      }

      setMessage(`Exported ${kind} CSV (UTF-8 BOM, Excel & Tamil ready).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to export ${kind} CSV`);
    } finally {
      setExporting(null);
    }
  };

  const handleSignOutClick = logoutGuard.requestSignOut;

  useEffect(() => {
    if (!shop) return;
    setName(shop.name);
    setUpiId(shop.upi_id ?? '');
    setPhone(shop.phone ?? '');
    setAddress(shop.address ?? '');
    setHours(shop.hours ?? '');
    setPublicPageOn(shop.public_page_on);
  }, [shop]);

  useEffect(() => {
    if (!shop || !isOwner) return;
    const supabase = getSupabaseClient();
    supabase
      .from('members')
      .select('user_id, role, created_at')
      .eq('shop_id', shop.id)
      .order('created_at', { ascending: true })
      .then(({ data }) => {
        if (data) setMembers(data);
      });
  }, [shop, isOwner]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!shop || !isOwner) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const supabase = getSupabaseClient();
      const { error: updErr } = await supabase
        .from('shops')
        .update({
          name: name.trim(),
          upi_id: upiId.trim() || null,
          phone: phone.trim() || null,
          address: address.trim() || null,
          hours: hours.trim() || null,
          public_page_on: publicPageOn,
        })
        .eq('id', shop.id);
      if (updErr) throw updErr;
      await refreshShop();
      setMessage('Shop details saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save shop details');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDevice = () => {
    const cleaned = setDeviceCode(device, membership?.shopId);
    setDevice(cleaned);
    setMessage(`Device code saved as "${cleaned}". Offline bills will use ${cleaned}-0001.`);
  };

  const handleAddStaff = async (e: FormEvent) => {
    e.preventDefault();
    if (!shop || !isOwner) return;
    setStaffMsg(null);
    const trimmed = staffUserId.trim();
    if (!trimmed) return;
    try {
      const supabase = getSupabaseClient();
      const { error: insErr } = await supabase.from('members').insert({
        shop_id: shop.id,
        user_id: trimmed,
        role: 'staff',
      });
      if (insErr) throw insErr;
      setStaffUserId('');
      setStaffMsg('Staff member added.');
      const { data } = await supabase
        .from('members')
        .select('user_id, role, created_at')
        .eq('shop_id', shop.id)
        .order('created_at', { ascending: true });
      if (data) setMembers(data);
    } catch (err) {
      setStaffMsg(err instanceof Error ? err.message : 'Could not add staff member');
    }
  };

  const themeOptions: ThemePreference[] = ['light', 'dark', 'system'];

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="m-0 text-xl font-bold">{t.screens.settings.title}</h1>
          <p className="m-0 text-xs text-muted-foreground">
            {user?.email} · {membership ? t.roles[membership.role] : ''}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={handleSignOutClick}>
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>Sign out</span>
        </Button>
      </div>

      {message && (
        <div role="status" className="rounded-md border border-kb-ok/30 bg-kb-ok-surface p-2.5 text-xs font-semibold text-kb-ok">
          {message}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-md border border-kb-due/40 bg-kb-due-surface p-2.5 text-xs font-semibold text-kb-due">
          {error}
        </div>
      )}

      {/* Preferences (all users) */}
      <section className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
        <div>
          <h2 className="m-0 mb-2 text-sm font-bold">{t.screens.settings.languageLabel}</h2>
          <div className="flex flex-wrap gap-2">
            <Button
              variant={locale === 'en' ? 'primary' : 'outline'}
              onClick={() => setLocale('en')}
            >
              English
            </Button>
            <Button
              variant={locale === 'ta' ? 'primary' : 'outline'}
              onClick={() => setLocale('ta')}
            >
              தமிழ்
            </Button>
          </div>
        </div>

        <div>
          <h2 className="m-0 mb-2 text-sm font-bold">{t.screens.settings.themeLabel}</h2>
          <div className="flex flex-wrap gap-2">
            {themeOptions.map((option) => (
              <Button
                key={option}
                variant={theme === option ? 'primary' : 'outline'}
                onClick={() => setTheme(option)}
              >
                {option === 'light'
                  ? t.actions.lightMode
                  : option === 'dark'
                    ? t.actions.darkMode
                    : t.actions.systemMode}
              </Button>
            ))}
          </div>
        </div>

        <div>
          <h2 className="m-0 mb-1 text-sm font-bold">Device code (bill numbering)</h2>
          <p className="m-0 mb-2 text-xs text-muted-foreground">
            Give each phone a unique code (A, B, C) so offline bill numbers never clash.
          </p>
          <div className="flex gap-2">
            <Input
              autoComplete="off"
              spellCheck={false}
              value={device}
              onChange={(e) => setDevice(e.target.value.toUpperCase())}
              maxLength={8}
              className="max-w-32 font-mono font-bold uppercase tabular-nums"
              aria-label="Device code"
            />
            <Button variant="secondary" onClick={handleSaveDevice}>
              Save code
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-border pt-3">
          {wakeLock.supported && (
            <div className="flex min-h-10 items-center justify-between gap-3 text-sm font-semibold">
              <label htmlFor="wake-lock-switch" className="inline-flex cursor-pointer items-center gap-2">
                <SunMedium className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>{t.pwa.wakeLockLabel}</span>
              </label>
              <Switch
                id="wake-lock-switch"
                checked={wakeLock.enabled}
                onCheckedChange={wakeLock.setEnabled}
                aria-label={t.pwa.wakeLockLabel}
              />
            </div>
          )}

          <div className="flex min-h-10 items-center justify-between gap-3 text-sm font-semibold">
            <label htmlFor="sound-cues-switch" className="inline-flex cursor-pointer items-center gap-2">
              <Volume2 className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>{t.pwa.soundCuesLabel}</span>
            </label>
            <Switch
              id="sound-cues-switch"
              checked={soundEnabled}
              onCheckedChange={handleToggleSound}
              aria-label={t.pwa.soundCuesLabel}
            />
          </div>

          <div className="flex min-h-10 items-center justify-between gap-3 text-sm font-semibold">
            <span className="inline-flex items-center gap-2">
              <Database className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>{t.pwa.offlineStorageLabel}</span>
            </span>
            <Badge
              variant={
                storageStatus === 'persisted'
                  ? 'ok'
                  : storageStatus === 'standard'
                    ? 'warn'
                    : 'default'
              }
            >
              {storageStatus === 'persisted'
                ? t.pwa.storageProtected
                : storageStatus === 'standard'
                  ? t.pwa.storageStandard
                  : t.pwa.storageUnsupported}
            </Badge>
          </div>

          {!pwa.isInstalled && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/35 bg-kb-ok-surface p-3">
              <span className="text-xs font-semibold text-foreground">
                {t.pwa.installDevice}
              </span>
              <Button
                size="sm"
                onClick={() => {
                  if (pwa.canPromptInstall) {
                    void pwa.promptInstall().then((outcome) => {
                      if (outcome === 'unavailable') setIosGuideOpen(true);
                    });
                  } else {
                    setIosGuideOpen(true);
                  }
                }}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.actions.install}</span>
              </Button>
            </div>
          )}
        </div>
      </section>

      {/* Owner-only shop profile */}
      {isOwner && shop && (
        <section className="rounded-lg border border-border bg-card p-4">
          <div className="mb-3 flex items-center gap-2">
            <Shield className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="m-0 text-sm font-bold">Shop profile (Owner only)</h2>
          </div>

          <form onSubmit={handleSaveProfile} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-sm font-semibold">
              <span>Shop name</span>
              <Input required value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              <span>UPI ID (for exact-amount QR)</span>
              <Input
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="shopname@upi"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              <span>Phone</span>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              <span>Address</span>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              <span>Hours</span>
              <Input
                value={hours}
                onChange={(e) => setHours(e.target.value)}
                placeholder="7:00 AM – 9:30 PM"
              />
            </label>

            <div className="rounded-md border border-border bg-secondary/40 p-3">
              <div className="flex min-h-10 items-center justify-between gap-3 text-sm font-semibold">
                <label htmlFor="public-page-switch" className="inline-flex cursor-pointer items-center gap-2">
                  <Globe className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>{locale === 'ta' ? 'பொது கடைப் பக்கம் (/s/slug)' : 'Public Shop Page'}</span>
                </label>
                <Switch
                  id="public-page-switch"
                  checked={publicPageOn}
                  onCheckedChange={setPublicPageOn}
                  aria-label={locale === 'ta' ? 'பொது கடைப் பக்கம் (/s/slug)' : 'Public Shop Page'}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <code className="kb-selectable rounded bg-background px-2 py-1 font-mono text-foreground">
                  /s/{shop.slug}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    const url = `${window.location.origin}/s/${shop.slug}`;
                    void navigator.clipboard?.writeText(url);
                    setCopiedSlug(true);
                    setTimeout(() => setCopiedSlug(false), 1800);
                  }}
                  className="inline-flex min-h-9 items-center gap-1 rounded-md border border-border bg-background px-2.5 font-semibold text-foreground"
                >
                  {copiedSlug ? (
                    <Check className="h-3.5 w-3.5 text-kb-ok" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{copiedSlug ? 'Copied' : 'Copy link'}</span>
                </button>
                <a
                  href={`/s/${shop.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-9 items-center gap-1 rounded-md border border-border bg-background px-2.5 font-semibold text-primary no-underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Preview</span>
                </a>
              </div>
              <p className="m-0 mt-1.5 text-[11px] text-muted-foreground">
                Shows only shop details and products marked &ldquo;Show on public page&rdquo;. Never exposes stock counts, cost, or customer data.
              </p>
            </div>

            <Button type="submit" disabled={saving} className="self-start">
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>{saving ? 'Saving...' : 'Save shop details'}</span>
            </Button>
          </form>
        </section>
      )}

      {/* Owner-only staff membership */}
      {isOwner && shop && (
        <section className="rounded-lg border border-border bg-card p-4">
          <div className="mb-2 flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="m-0 text-sm font-bold">Staff & members (Owner only)</h2>
          </div>
          <p className="m-0 mb-3 text-xs text-muted-foreground">
            Staff can bill customers and view products, but cannot read cost price or profit.
            Paste a staff user&apos;s Auth UUID from Supabase to add them under strict RLS.
          </p>

          <ul className="m-0 mb-3 flex list-none flex-col gap-1.5 p-0">
            {members.map((m) => (
              <li
                key={m.user_id}
                className="flex items-center justify-between gap-2 rounded-md border border-border bg-secondary/50 px-3 py-2 text-xs"
              >
                <span className="truncate font-mono">{m.user_id}</span>
                <Badge variant={m.role === 'owner' ? 'ok' : 'default'}>
                  {t.roles[m.role]}
                </Badge>
              </li>
            ))}
          </ul>

          <form onSubmit={handleAddStaff} className="flex flex-wrap gap-2">
            <Input
              value={staffUserId}
              onChange={(e) => setStaffUserId(e.target.value)}
              placeholder="Staff Auth User UUID"
              className="flex-1 min-w-52 font-mono text-xs"
              aria-label="Staff Auth User UUID"
            />
            <Button type="submit" variant="secondary">
              Add staff
            </Button>
          </form>
          {staffMsg && (
            <p className="m-0 mt-2 text-xs font-medium text-muted-foreground">{staffMsg}</p>
          )}
        </section>
      )}

      {/* Owner-only CSV export */}
      {isOwner && shop && (
        <section className="rounded-lg border border-border bg-card p-4">
          <div className="mb-1 flex items-center gap-2">
            <Download className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="m-0 text-sm font-bold">
              {locale === 'ta' ? 'கடை தரவை CSV ஆகப் பதிவிறக்கு (உரிமையாளர் மட்டும்)' : 'Export Shop Data (CSV · Owner only)'}
            </h2>
          </div>
          <p className="m-0 mb-3 text-xs text-muted-foreground">
            {locale === 'ta'
              ? 'தமிழ் பெயர்கள் Excel-இல் சரியாகத் திறக்க UTF-8 BOM வடிவத்தில் பதிவிறக்கப்படும்.'
              : 'Downloads use UTF-8 BOM so Tamil (தமிழ்) product and customer names open cleanly in Microsoft Excel.'}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Button
              variant="outline"
              size="sm"
              disabled={exporting !== null || backingUp}
              onClick={() => void handleExportCsv('products')}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {exporting === 'products' ? '...' : 'Products'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={exporting !== null || backingUp}
              onClick={() => void handleExportCsv('bills')}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {exporting === 'bills' ? '...' : 'Bills'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={exporting !== null || backingUp}
              onClick={() => void handleExportCsv('customers')}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {exporting === 'customers' ? '...' : 'Customers'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={exporting !== null || backingUp}
              onClick={() => void handleExportCsv('purchases')}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {exporting === 'purchases' ? '...' : 'Purchases'}
            </Button>
          </div>

          <div className="mt-4 flex flex-col gap-2 border-t border-border pt-3">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-primary" aria-hidden="true" />
              <h3 className="m-0 text-xs font-bold">{t.backup.sectionTitle}</h3>
            </div>
            <p className="m-0 text-xs text-muted-foreground">{t.backup.sectionBody}</p>
            <div>
              <Button
                variant="secondary"
                size="sm"
                disabled={backingUp || exporting !== null}
                onClick={() => void handleFullBackup()}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{backingUp ? t.backup.downloading : t.backup.downloadButton}</span>
              </Button>
            </div>
          </div>
        </section>
      )}

      {/* Logout guardrail when unsynced offline bills exist */}
      <LogoutDialog guard={logoutGuard} />
      <PwaInstallGuideDialog
        open={iosGuideOpen}
        onOpenChange={setIosGuideOpen}
        pwa={pwa}
      />
    </div>
  );
}
