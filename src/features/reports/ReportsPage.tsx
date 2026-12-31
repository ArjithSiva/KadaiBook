import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { PullToRefresh } from '@/components/PullToRefresh';
import { SlidingTotal } from '@/components/SlidingTotal';
import {
  AlertTriangle,
  Banknote,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Mail,
  QrCode,
  Shield,
  TrendingDown,
  TrendingUp,
  UserRound,
} from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { useI18n } from '@/i18n/useI18n';
import { getSupabaseClient } from '@/lib/supabase';
import { formatPaise } from '@/lib/money';
import {
  getPresetDateRange,
  type ReportPreset,
  type ShopReport,
} from '@/lib/reports';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const InsightsTab = lazy(() =>
  import('@/features/reports/InsightsTab').then((m) => ({
    default: m.InsightsTab,
  }))
);

function shiftIsoDay(isoDate: string, delta: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + delta));
  return dt.toISOString().slice(0, 10);
}

const REPORT_GRID_VARIANTS = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.05,
    },
  },
  exit: {
    opacity: 0,
    y: -6,
    transition: { duration: 0.14, ease: 'easeIn' as const },
  },
};

const REPORT_CARD_VARIANTS = {
  hidden: { opacity: 0, y: 16, scale: 0.96 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] as const },
  },
};

export function ReportsPage() {
  const { membership, isOwner, shop } = useAuth();
  const { t, locale } = useI18n();

  const [activeTab, setActiveTab] = useState<'overview' | 'insights'>('overview');

  const initial = getPresetDateRange('today');
  const [preset, setPreset] = useState<ReportPreset>('today');
  const [fromDate, setFromDate] = useState(initial.from);
  const [toDate, setToDate] = useState(initial.to);

  const [report, setReport] = useState<ShopReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Email summary status (Resend Edge Function)
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailNotice, setEmailNotice] = useState<{
    kind: 'ok' | 'warn';
    text: string;
  } | null>(null);

  const applyPreset = (next: Exclude<ReportPreset, 'custom'>) => {
    const range = getPresetDateRange(next);
    setPreset(next);
    setFromDate(range.from);
    setToDate(range.to);
  };

  const stepDates = (deltaDays: number) => {
    setPreset('custom');
    setFromDate((prev) => shiftIsoDay(prev, deltaDays));
    setToDate((prev) => shiftIsoDay(prev, deltaDays));
  };

  const loadReport = useCallback(async () => {
    if (!membership || !isOwner) {
      setLoading(false);
      return;
    }
    if (!fromDate || !toDate || toDate < fromDate) {
      setError(
        locale === 'ta'
          ? 'சரியான தேதி வரம்பைத் தேர்ந்தெடுக்கவும்.'
          : 'End date must be on or after start date.'
      );
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const supabase = getSupabaseClient();
      const { data, error: rpcErr } = await supabase.rpc('get_shop_report', {
        p_shop_id: membership.shopId,
        p_from: fromDate,
        p_to: toDate,
      });
      if (rpcErr) throw rpcErr;
      setReport(data as unknown as ShopReport);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load report');
    } finally {
      setLoading(false);
    }
  }, [membership, isOwner, fromDate, toDate, locale]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const handleSendOwnerEmail = async () => {
    if (!membership || !isOwner) return;
    setSendingEmail(true);
    setEmailNotice(null);
    try {
      const supabase = getSupabaseClient();
      const { data, error: fnErr } = await supabase.functions.invoke('owner-email', {
        body: {
          shop_id: membership.shopId,
          from: fromDate,
          to: toDate,
        },
      });

      if (fnErr) {
        // Gracefully explain Resend setup when Edge Function is not deployed or missing keys.
        setEmailNotice({
          kind: 'warn',
          text:
            locale === 'ta'
              ? 'மின்னஞ்சல் அனுப்ப முடியவில்லை: Resend (RESEND_API_KEY & MAIL_FROM) இன்னும் அமைக்கப்படவில்லை.'
              : 'Owner email is not configured yet. Deploy the owner-email Edge Function and set RESEND_API_KEY + MAIL_FROM with a verified domain in Supabase secrets.',
        });
        return;
      }

      const payload = data as { configured?: boolean; message?: string; ok?: boolean } | null;
      if (payload && payload.configured === false) {
        setEmailNotice({
          kind: 'warn',
          text:
            payload.message ??
            'Resend is not configured yet. Set RESEND_API_KEY and MAIL_FROM in Supabase Edge Function secrets.',
        });
        return;
      }

      setEmailNotice({
        kind: 'ok',
        text:
          locale === 'ta'
            ? `சுருக்க அறிக்கை மின்னஞ்சலில் அனுப்பப்பட்டது (${fromDate} – ${toDate}).`
            : `Summary email sent for ${fromDate} to ${toDate}.`,
      });
    } catch {
      setEmailNotice({
        kind: 'warn',
        text:
          locale === 'ta'
            ? 'மின்னஞ்சல் சேவை இன்னும் அமைக்கப்படவில்லை (RESEND_API_KEY, MAIL_FROM தேவை).'
            : 'Email service is not configured yet. Set RESEND_API_KEY and MAIL_FROM in Supabase Edge Function secrets to enable owner email summaries.',
      });
    } finally {
      setSendingEmail(false);
    }
  };

  if (!isOwner) {
    return (
      <section className="mx-auto max-w-md rounded-lg border border-kb-warn/40 bg-kb-warn-surface p-5">
        <div className="flex items-center gap-2 font-bold text-kb-warn">
          <Shield className="h-5 w-5" aria-hidden="true" />
          <span>{t.roles.ownerOnlyTitle}</span>
        </div>
        <p className="m-0 mt-2 text-sm">{t.roles.ownerOnlyBody}</p>
      </section>
    );
  }

  return (
    <PullToRefresh onRefresh={loadReport}>
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="m-0 text-xl font-bold">
            {locale === 'ta' ? 'விற்பனை அறிக்கைகள்' : 'Reports'}
          </h1>
          <p className="m-0 text-xs text-muted-foreground">
            {shop?.name} ·{' '}
            {locale === 'ta' ? 'உரிமையாளர் மட்டும் (ரத்து செய்யப்பட்ட பில்கள் நீக்கப்படும்)' : 'Owner only · Posted bills only (voids excluded)'}
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={handleSendOwnerEmail}
          disabled={sendingEmail || !report}
        >
          <Mail className="h-4 w-4" aria-hidden="true" />
          <span>
            {sendingEmail
              ? locale === 'ta'
                ? 'அனுப்புகிறது...'
                : 'Sending...'
              : locale === 'ta'
                ? 'சுருக்க மின்னஞ்சல் அனுப்பு'
                : 'Send owner summary email'}
          </span>
        </Button>
      </div>

      {emailNotice && (
        <div
          role="status"
          className={`rounded-md border p-2.5 text-xs font-semibold ${
            emailNotice.kind === 'ok'
              ? 'border-kb-ok/30 bg-kb-ok-surface text-kb-ok'
              : 'border-kb-warn/40 bg-kb-warn-surface text-kb-warn'
          }`}
        >
          {emailNotice.text}
        </div>
      )}

      {/* Overview / Insights segmented tab switcher (Option A) */}
      <div
        role="tablist"
        aria-label={locale === 'ta' ? 'அறிக்கை பிரிவுகள்' : 'Report views'}
        className="inline-flex w-full rounded-xl border border-border bg-secondary/80 p-1 sm:w-fit"
      >
        {(
          [
            { id: 'overview', label: t.insights.tabOverview },
            { id: 'insights', label: t.insights.tabInsights },
          ] as const
        ).map(({ id, label }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(id)}
              className={`relative min-h-10 flex-1 rounded-lg px-4 text-xs font-bold whitespace-nowrap transition-colors duration-[120ms] sm:flex-none ${
                active
                  ? 'text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="kb-report-tab"
                  transition={{ duration: 0.15, ease: 'easeOut' }}
                  className="absolute inset-0 rounded-lg border border-border bg-card shadow-sm"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10">{label}</span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
      {activeTab === 'insights' ? (
        <motion.div
          key="insights-tab"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.14, ease: 'easeOut' }}
        >
          <Suspense
            fallback={
              <p className="m-0 py-10 text-center text-sm text-muted-foreground">
                {t.insights.loading}
              </p>
            }
          >
            <InsightsTab />
          </Suspense>
        </motion.div>
      ) : (
        <motion.div
          key="overview-tab"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.14, ease: 'easeOut' }}
          className="flex flex-col gap-4"
        >
      {/* Recessed segmented date presets + Warm Charcoal & Copper date selector */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label={locale === 'ta' ? 'அறிக்கை காலம்' : 'Report range'}
          className="inline-flex w-full rounded-xl border border-border bg-secondary/80 p-1 sm:w-auto"
        >
          {(
            [
              { id: 'today', label: locale === 'ta' ? 'இன்று' : 'Today' },
              { id: 'last7', label: locale === 'ta' ? '7 நாட்கள்' : '7 days' },
              { id: 'thisMonth', label: locale === 'ta' ? 'இந்த மாதம்' : 'This month' },
            ] as const
          ).map(({ id, label }) => {
            const active = preset === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => applyPreset(id)}
                className={`relative min-h-10 flex-1 rounded-lg px-3.5 text-xs font-bold whitespace-nowrap transition-colors duration-[120ms] sm:flex-none ${
                  active
                    ? 'text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="kb-report-preset"
                    transition={{ duration: 0.16, ease: 'easeOut' }}
                    className="absolute inset-0 rounded-lg border border-border bg-card shadow-sm"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex w-full flex-wrap items-center gap-1.5 rounded-xl border border-border bg-card p-1 sm:w-auto">
          <button
            type="button"
            onClick={() => stepDates(-1)}
            aria-label={locale === 'ta' ? 'முந்தைய நாள்' : 'Previous day'}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-transparent text-muted-foreground transition-colors duration-[110ms] hover:border-border hover:bg-secondary hover:text-foreground active:scale-[0.96]"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <Calendar className="hidden h-4 w-4 shrink-0 text-primary sm:inline-block" aria-hidden="true" />
          <Input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setPreset('custom');
              setFromDate(e.target.value);
            }}
            className="min-h-9 min-w-0 flex-1 border-border bg-secondary/60 px-2 text-xs font-semibold tabular-nums hover:border-primary/50 focus-visible:border-primary sm:w-34 sm:flex-none"
            aria-label="From date"
          />
          <span className="text-xs font-semibold text-muted-foreground">–</span>
          <Input
            type="date"
            value={toDate}
            onChange={(e) => {
              setPreset('custom');
              setToDate(e.target.value);
            }}
            className="min-h-9 min-w-0 flex-1 border-border bg-secondary/60 px-2 text-xs font-semibold tabular-nums hover:border-primary/50 focus-visible:border-primary sm:w-34 sm:flex-none"
            aria-label="To date"
          />
          <button
            type="button"
            onClick={() => stepDates(1)}
            aria-label={locale === 'ta' ? 'அடுத்த நாள்' : 'Next day'}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-transparent text-muted-foreground transition-colors duration-[110ms] hover:border-border hover:bg-secondary hover:text-foreground active:scale-[0.96]"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-md border border-kb-due/40 bg-kb-due-surface p-2.5 text-xs font-semibold text-kb-due">
          {error}
        </div>
      )}

      {loading ? (
        <p className="m-0 py-10 text-center text-sm text-muted-foreground">
          {locale === 'ta' ? 'அறிக்கை கணக்கிடப்படுகிறது...' : 'Calculating report...'}
        </p>
      ) : report ? (
        <AnimatePresence mode="wait">
        <motion.div
          key={`${preset}-${fromDate}-${toDate}`}
          variants={REPORT_GRID_VARIANTS}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="flex flex-col gap-4"
        >
          {/* KPI cards with uniform 1px borders */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <motion.section
              variants={REPORT_CARD_VARIANTS}
              className="rounded-lg border border-border bg-card p-3.5 shadow-sm"
            >
              <div className="text-xs font-semibold uppercase text-muted-foreground">
                {locale === 'ta' ? 'நிகர விற்பனை' : 'Net sales'}
              </div>
              <SlidingTotal
                value={formatPaise(report.net_sales_paise)}
                className="mt-1 block text-2xl font-extrabold text-primary tabular-nums"
              />
              <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                {locale === 'ta' ? 'மொத்தம்' : 'Gross'}: {formatPaise(report.gross_sales_paise)}
              </div>
            </motion.section>

            <motion.section
              variants={REPORT_CARD_VARIANTS}
              className="rounded-lg border border-border bg-card p-3.5 shadow-sm"
            >
              <div className="text-xs font-semibold uppercase text-muted-foreground">
                {locale === 'ta' ? 'பில்கள்' : 'Bills'}
              </div>
              <SlidingTotal
                value={String(report.bill_count)}
                className="mt-1 block text-2xl font-extrabold text-foreground tabular-nums"
              />
              <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                {report.void_bill_count > 0
                  ? `${report.void_bill_count} ${locale === 'ta' ? 'ரத்து' : 'void excluded'}`
                  : locale === 'ta'
                    ? 'ரத்து இல்லை'
                    : 'No voids'}
              </div>
            </motion.section>

            <motion.section
              variants={REPORT_CARD_VARIANTS}
              className="rounded-lg border border-border bg-card p-3.5 shadow-sm"
            >
              <div className="text-xs font-semibold uppercase text-muted-foreground">
                {locale === 'ta' ? 'தள்ளுபடி' : 'Discounts'}
              </div>
              <SlidingTotal
                value={formatPaise(report.discounts_paise)}
                className="mt-1 block text-2xl font-extrabold text-kb-bronze tabular-nums"
              />
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                {locale === 'ta' ? 'பில் தள்ளுபடி மொத்தம்' : 'Bill-level discounts'}
              </div>
            </motion.section>

            <motion.section
              variants={REPORT_CARD_VARIANTS}
              className="rounded-lg border border-border bg-card p-3.5 shadow-sm"
            >
              <div className="text-xs font-semibold uppercase text-muted-foreground">
                {locale === 'ta' ? 'மதிப்பிடப்பட்ட லாபம்' : 'Est. profit'}
              </div>
              <SlidingTotal
                value={formatPaise(report.estimated_profit.profit_paise)}
                className={`mt-1 block text-2xl font-extrabold tabular-nums ${
                  report.estimated_profit.profit_paise >= 0 ? 'text-kb-gold' : 'text-kb-due'
                }`}
              />
              <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                {locale === 'ta' ? 'அடக்க விலை' : 'Cost'}:{' '}
                {formatPaise(report.estimated_profit.total_cost_paise)}
              </div>
            </motion.section>
          </div>

          {/* Missing cost price warning */}
          {report.estimated_profit.missing_cost_count > 0 && (
            <div className="flex items-start gap-2 rounded-md border border-kb-warn/40 bg-kb-warn-surface p-3 text-xs font-semibold text-kb-warn">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <span>
                  {locale === 'ta'
                    ? `${report.estimated_profit.missing_cost_count} பொருட்களுக்கு கொள்முதல் விலை இல்லை; அவை லாபக் கணக்கில் சேர்க்கப்படவில்லை:`
                    : `${report.estimated_profit.missing_cost_count} sold item(s) are missing a cost price and are excluded from estimated profit:`}
                </span>{' '}
                <span className="font-normal text-foreground">
                  {report.estimated_profit.missing_cost_items.join(', ')}
                </span>
              </div>
            </div>
          )}

          {/* Payment mode breakdown */}
          <motion.section
            variants={REPORT_CARD_VARIANTS}
            className="grid grid-cols-3 gap-2 rounded-lg border border-border bg-secondary/45 p-3 shadow-sm"
          >
            <div className="flex flex-col gap-0.5">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-kb-gold">
                <Banknote className="h-3.5 w-3.5" aria-hidden="true" />
                {locale === 'ta' ? 'ரொக்கம்' : 'Cash'}
              </span>
              <SlidingTotal
                value={formatPaise(report.payment_breakdown.cash_paise)}
                className="text-base font-extrabold tabular-nums"
              />
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                UPI
              </span>
              <SlidingTotal
                value={formatPaise(report.payment_breakdown.upi_paise)}
                className="text-base font-extrabold tabular-nums"
              />
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-kb-due">
                <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                {locale === 'ta' ? 'கடன்' : 'Credit'}
              </span>
              <SlidingTotal
                value={formatPaise(report.payment_breakdown.credit_paise)}
                className="text-base font-extrabold text-kb-due tabular-nums"
              />
            </div>
          </motion.section>

          {/* Top & Slow Items */}
          <div className="grid gap-4 md:grid-cols-2">
            {/* Top items */}
            <motion.section
              variants={REPORT_CARD_VARIANTS}
              className="overflow-hidden rounded-lg border border-border bg-card shadow-sm"
            >
              <div className="flex items-center gap-2 border-b border-border bg-secondary/40 px-3.5 py-2.5 text-sm font-bold">
                <TrendingUp className="h-4 w-4 text-kb-ok" aria-hidden="true" />
                <span>{locale === 'ta' ? 'அதிகம் விற்ற பொருட்கள்' : 'Top items'}</span>
              </div>
              {report.top_items.length === 0 ? (
                <p className="m-0 p-5 text-center text-xs text-muted-foreground">
                  {locale === 'ta' ? 'இந்தத் தேதியில் விற்பனை இல்லை.' : 'No sales in this period.'}
                </p>
              ) : (
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border text-left font-bold uppercase text-muted-foreground">
                      <th className="px-3 py-2">{locale === 'ta' ? 'பொருள்' : 'Item'}</th>
                      <th className="px-3 py-2 text-right">{locale === 'ta' ? 'அளவு' : 'Qty'}</th>
                      <th className="px-3 py-2 text-right">{locale === 'ta' ? 'விற்பனை' : 'Sales'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {report.top_items.map((item) => (
                      <tr key={item.product_id}>
                        <td className="px-3 py-2 font-semibold">
                          <div>{locale === 'ta' && item.name_ta ? item.name_ta : item.name}</div>
                          {item.profit_paise !== null ? (
                            <span className="text-[11px] font-normal text-kb-ok tabular-nums">
                              {locale === 'ta' ? 'லாபம்' : 'Profit'}: {formatPaise(item.profit_paise)}
                            </span>
                          ) : (
                            <Badge variant="warn" className="mt-0.5 text-[10px]">
                              {locale === 'ta' ? 'அடக்க விலை இல்லை' : 'No cost'}
                            </Badge>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                          {Number(item.qty_sold)} {item.unit}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-bold tabular-nums">
                          {formatPaise(item.revenue_paise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </motion.section>

            {/* Slow items */}
            <motion.section
              variants={REPORT_CARD_VARIANTS}
              className="overflow-hidden rounded-lg border border-border bg-card shadow-sm"
            >
              <div className="flex items-center gap-2 border-b border-border bg-secondary/40 px-3.5 py-2.5 text-sm font-bold">
                <TrendingDown className="h-4 w-4 text-kb-warn" aria-hidden="true" />
                <span>{locale === 'ta' ? 'மெதுவாக விற்ற பொருட்கள்' : 'Slow items'}</span>
              </div>
              {report.slow_items.length === 0 ? (
                <p className="m-0 p-5 text-center text-xs text-muted-foreground">
                  {locale === 'ta' ? 'செயல்பாட்டில் உள்ள பொருட்கள் இல்லை.' : 'No active products.'}
                </p>
              ) : (
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border text-left font-bold uppercase text-muted-foreground">
                      <th className="px-3 py-2">{locale === 'ta' ? 'பொருள்' : 'Item'}</th>
                      <th className="px-3 py-2 text-right">{locale === 'ta' ? 'அளவு' : 'Qty'}</th>
                      <th className="px-3 py-2 text-right">{locale === 'ta' ? 'விற்பனை' : 'Sales'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {report.slow_items.map((item) => (
                      <tr key={item.product_id}>
                        <td className="px-3 py-2 font-semibold">
                          {locale === 'ta' && item.name_ta ? item.name_ta : item.name}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                          {Number(item.qty_sold)} {item.unit}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right text-muted-foreground tabular-nums">
                          {formatPaise(item.revenue_paise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </motion.section>
          </div>

        </motion.div>
        </AnimatePresence>
      ) : null}
        </motion.div>
      )}
      </AnimatePresence>
    </div>
    </PullToRefresh>
  );
}
