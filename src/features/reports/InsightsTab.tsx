import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { useAutoAnimate } from '@formkit/auto-animate/react';
import {
  AlertTriangle,
  BarChart3,
  MessageSquareText,
  RefreshCw,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { useI18n } from '@/i18n/useI18n';
import {
  getCachedInsight,
  listCachedInsightsForShop,
  saveCachedInsight,
  type CachedInsightEntry,
} from '@/lib/db';
import { getSupabaseClient } from '@/lib/supabase';
import { computeBarWidths } from '@/lib/ai';
import { formatPaise } from '@/lib/money';
import {
  answerInsightQuestion,
  getInsightsComparisonRanges,
  INSIGHT_QUESTIONS,
  type InsightQuestionId,
  type InsightsMode,
  type SalesInsightsComparison,
} from '@/lib/insights';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

type PresetMode = Exclude<InsightsMode, 'custom'>;

const PRESET_MODES: readonly PresetMode[] = ['day', 'week', 'month'] as const;

export function InsightsTab() {
  const { membership, isOwner } = useAuth();
  const { t, locale } = useI18n();
  const tx = t.insights;

  const [mode, setMode] = useState<PresetMode>('week');
  const ranges = useMemo(() => getInsightsComparisonRanges(mode), [mode]);

  const [comparison, setComparison] = useState<SalesInsightsComparison | null>(null);
  const [source, setSource] = useState<'live' | 'cache' | null>(null);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [availableOfflineModes, setAvailableOfflineModes] = useState<PresetMode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeQuestion, setActiveQuestion] = useState<InsightQuestionId>('why_changed');

  // Optional online Groq prose narration (never blocks deterministic UI)
  const [aiLoading, setAiLoading] = useState(false);
  const [aiText, setAiText] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);

  const [listRef] = useAutoAnimate<HTMLDivElement>();

  const refreshAvailableOffline = useCallback(async () => {
    if (!membership) return;
    try {
      const entries: CachedInsightEntry[] = await listCachedInsightsForShop(membership.shopId);
      const modes = new Set<PresetMode>();
      for (const e of entries) {
        if (e.mode === 'day' || e.mode === 'week' || e.mode === 'month') {
          modes.add(e.mode);
        }
      }
      setAvailableOfflineModes([...modes]);
    } catch {
      setAvailableOfflineModes([]);
    }
  }, [membership]);

  const loadComparison = useCallback(
    async (preferLive: boolean) => {
      if (!membership || !isOwner) {
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);
      setAiText(null);
      setAiNotice(null);

      const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;

      if (!preferLive || !isOnline) {
        const cached = await getCachedInsight(
          membership.shopId,
          mode,
          ranges.aFrom,
          ranges.aTo,
          ranges.bFrom,
          ranges.bTo
        );
        await refreshAvailableOffline();
        if (cached) {
          setComparison(cached.payload as SalesInsightsComparison);
          setSource('cache');
          setCachedAt(cached.cached_at);
        } else {
          setComparison(null);
          setSource(null);
          setCachedAt(null);
        }
        setLoading(false);
        return;
      }

      try {
        const supabase = getSupabaseClient();
        const { data, error: rpcErr } = await supabase.rpc(
          'get_sales_insights_comparison',
          {
            p_shop_id: membership.shopId,
            p_period_a_from: ranges.aFrom,
            p_period_a_to: ranges.aTo,
            p_period_b_from: ranges.bFrom,
            p_period_b_to: ranges.bTo,
            p_mode: mode,
          }
        );
        if (rpcErr) throw rpcErr;

        const parsed = data as unknown as SalesInsightsComparison;
        setComparison(parsed);
        setSource('live');
        const saved = await saveCachedInsight(
          membership.shopId,
          mode,
          ranges.aFrom,
          ranges.aTo,
          ranges.bFrom,
          ranges.bTo,
          parsed
        );
        setCachedAt(saved.cached_at);
        await refreshAvailableOffline();
      } catch (err) {
        // Graceful fallback to cached snapshot on transient network failures
        const cached = await getCachedInsight(
          membership.shopId,
          mode,
          ranges.aFrom,
          ranges.aTo,
          ranges.bFrom,
          ranges.bTo
        );
        await refreshAvailableOffline();
        if (cached) {
          setComparison(cached.payload as SalesInsightsComparison);
          setSource('cache');
          setCachedAt(cached.cached_at);
        } else {
          setComparison(null);
          setSource(null);
          setCachedAt(null);
          setError(err instanceof Error ? err.message : 'Failed to load insights');
        }
      } finally {
        setLoading(false);
      }
    },
    [membership, isOwner, mode, ranges.aFrom, ranges.aTo, ranges.bFrom, ranges.bTo, refreshAvailableOffline]
  );

  useEffect(() => {
    void loadComparison(true);
  }, [loadComparison]);

  const maxBarPaise = useMemo(() => {
    if (!comparison) return 1;
    let max = 1;
    for (const item of comparison.items) {
      if (item.rev_a_paise > max) max = item.rev_a_paise;
      if (item.rev_b_paise > max) max = item.rev_b_paise;
    }
    return max;
  }, [comparison]);

  const deterministicAnswer = useMemo(() => {
    if (!comparison) return null;
    return answerInsightQuestion(activeQuestion, comparison, locale);
  }, [activeQuestion, comparison, locale]);

  const handleAskAi = async () => {
    if (!membership || !comparison) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setAiNotice(tx.aiOfflineHint);
      return;
    }

    setAiLoading(true);
    setAiNotice(null);
    setAiText(null);
    try {
      const supabase = getSupabaseClient();
      const { data, error: fnErr } = await supabase.functions.invoke(
        'sales-insights',
        {
          body: {
            shop_id: membership.shopId,
            period_a_from: ranges.aFrom,
            period_a_to: ranges.aTo,
            period_b_from: ranges.bFrom,
            period_b_to: ranges.bTo,
            mode,
            language: locale,
          },
        }
      );

      if (fnErr) {
        setAiNotice(tx.aiNotConfigured);
        return;
      }

      const res = data as {
        configured?: boolean;
        message?: string;
        explanation?: string;
      } | null;

      if (res?.configured === false || !res?.explanation) {
        setAiNotice(res?.message ?? tx.aiNotConfigured);
        return;
      }

      setAiText(res.explanation);
    } catch {
      setAiNotice(tx.aiNotConfigured);
    } finally {
      setAiLoading(false);
    }
  };

  if (!isOwner) return null;

  const modeLabel = (m: PresetMode) =>
    m === 'day' ? tx.modeDay : m === 'week' ? tx.modeWeek : tx.modeMonth;

  const questionLabel = (id: InsightQuestionId) => {
    if (id === 'why_changed') return tx.qWhyChanged;
    if (id === 'biggest_drops') return tx.qBiggestDrops;
    if (id === 'stockout_impact') return tx.qStockoutImpact;
    if (id === 'qty_vs_price') return tx.qQtyVsPrice;
    return tx.qTopGainers;
  };

  const formattedSavedAt = cachedAt
    ? new Intl.DateTimeFormat(locale === 'ta' ? 'ta-IN' : 'en-IN', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(cachedAt))
    : null;

  const signed = (paise: number) => `${paise >= 0 ? '+' : ''}${formatPaise(paise)}`;

  return (
    <div className="flex flex-col gap-4">
      {/* Mode selector + refresh + snapshot status */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label={tx.tabInsights}
          className="inline-flex w-full rounded-xl border border-border bg-secondary/80 p-1 sm:w-auto"
        >
          {PRESET_MODES.map((m) => {
            const active = mode === m;
            return (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMode(m)}
                className={`relative min-h-10 flex-1 rounded-lg px-4 text-xs font-bold whitespace-nowrap transition-colors duration-[120ms] sm:flex-none ${
                  active
                    ? 'text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="kb-insights-mode"
                    transition={{ duration: 0.15, ease: 'easeOut' }}
                    className="absolute inset-0 rounded-lg border border-border bg-card shadow-sm"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{modeLabel(m)}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {source === 'cache' && formattedSavedAt && (
            <Badge variant="warn" className="gap-1">
              <WifiOff className="h-3 w-3" aria-hidden="true" />
              <span>
                {tx.offlineSnapshot} · {tx.savedAt} {formattedSavedAt}
              </span>
            </Badge>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadComparison(true)}
            disabled={loading}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{tx.compareButton}</span>
          </Button>
        </div>
      </div>

      {/* Period labels */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-secondary/40 px-3 py-2 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
          <span>
            <strong className="text-foreground">{tx.periodA}:</strong> {ranges.aFrom}
            {ranges.aTo !== ranges.aFrom ? ` – ${ranges.aTo}` : ''}
          </span>
          <span>
            <strong className="text-primary">{tx.periodB}:</strong> {ranges.bFrom}
            {ranges.bTo !== ranges.bFrom ? ` – ${ranges.bTo}` : ''}
          </span>
        </div>
        <Link
          to="/offers"
          className="font-semibold text-primary underline-offset-4 hover:underline"
        >
          {tx.offerLinkLabel}
        </Link>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-kb-due/40 bg-kb-due-surface p-3 text-xs font-semibold text-kb-due"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-24 animate-pulse rounded-lg border border-border bg-secondary/60"
            />
          ))}
        </div>
      ) : !comparison ? (
        <section className="flex flex-col gap-2.5 rounded-lg border border-border bg-card p-5 text-sm">
          <div className="flex items-center gap-2 font-bold text-foreground">
            <WifiOff className="h-4 w-4 text-kb-warn" aria-hidden="true" />
            <span>{tx.offlineNoCacheTitle}</span>
          </div>
          <p className="m-0 text-xs text-muted-foreground">{tx.offlineNoCacheBody}</p>
          {availableOfflineModes.length > 0 && (
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-muted-foreground">
                {tx.offlineAvailableLabel}
              </span>
              {availableOfflineModes.map((m) => (
                <Button
                  key={m}
                  variant="outline"
                  size="sm"
                  onClick={() => setMode(m)}
                >
                  {modeLabel(m)}
                </Button>
              ))}
            </div>
          )}
        </section>
      ) : (
        <AnimatePresence mode="wait">
          <motion.div
            key={`${mode}-${ranges.aFrom}-${ranges.bTo}-${source}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14, ease: 'easeOut' }}
            className="flex flex-col gap-4"
          >
            {/* Low-data notice */}
            {comparison.low_data.is_low_data && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-lg border border-kb-warn/40 bg-kb-warn-surface p-3 text-xs text-kb-warn"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="flex flex-col gap-0.5">
                  <span className="font-bold">{tx.lowDataTitle}</span>
                  <span className="text-foreground">
                    {comparison.low_data.reason === 'no_sales'
                      ? tx.lowDataBodyNoSales
                      : comparison.low_data.reason === 'few_selling_days'
                        ? tx.lowDataBodyFewDays
                        : tx.lowDataBodyFewBills}
                  </span>
                </div>
              </div>
            )}

            {/* KPI cards — uniform 1px borders (no edge/top strips) */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <section className="rounded-lg border border-border bg-card p-3.5">
                <div className="text-xs font-semibold uppercase text-muted-foreground">
                  {tx.kpiNetChange}
                </div>
                <div
                  className={`mt-1 text-xl font-extrabold tabular-nums sm:text-2xl ${
                    comparison.delta_net_paise >= 0 ? 'text-kb-gold' : 'text-kb-due'
                  }`}
                >
                  {signed(comparison.delta_net_paise)}
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                  {comparison.delta_net_pct !== null
                    ? `${comparison.delta_net_pct >= 0 ? '+' : ''}${comparison.delta_net_pct}%`
                    : '—'}{' '}
                  · {tx.billsLabel}: {comparison.period_a.bill_count} →{' '}
                  {comparison.period_b.bill_count}
                </div>
              </section>

              <section className="rounded-lg border border-border bg-card p-3.5">
                <div className="text-xs font-semibold uppercase text-muted-foreground">
                  {tx.kpiQtyEffect}
                </div>
                <div
                  className={`mt-1 text-xl font-extrabold tabular-nums sm:text-2xl ${
                    comparison.reconciliation.total_qty_effect_paise >= 0
                      ? 'text-kb-gold'
                      : 'text-kb-due'
                  }`}
                >
                  {signed(comparison.reconciliation.total_qty_effect_paise)}
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                  {tx.grossLabel}: {formatPaise(comparison.period_b.gross_paise)}
                </div>
              </section>

              <section className="rounded-lg border border-border bg-card p-3.5">
                <div className="text-xs font-semibold uppercase text-muted-foreground">
                  {tx.kpiPriceEffect}
                </div>
                <div
                  className={`mt-1 text-xl font-extrabold tabular-nums sm:text-2xl ${
                    comparison.reconciliation.total_price_effect_paise >= 0
                      ? 'text-kb-bronze'
                      : 'text-kb-due'
                  }`}
                >
                  {signed(comparison.reconciliation.total_price_effect_paise)}
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                  {tx.discountsLabel}: {formatPaise(comparison.period_b.discounts_paise)}
                </div>
              </section>

              <section className="rounded-lg border border-border bg-card p-3.5">
                <div className="text-xs font-semibold uppercase text-muted-foreground">
                  {tx.kpiStockouts}
                </div>
                <div
                  className={`mt-1 text-xl font-extrabold tabular-nums sm:text-2xl ${
                    comparison.stockout_driver_count > 0 ? 'text-kb-due' : 'text-foreground'
                  }`}
                >
                  {comparison.stockout_driver_count}
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                  {tx.netLabel}: {formatPaise(comparison.period_b.net_paise)}
                </div>
              </section>
            </div>

            {/* Ready-made deterministic questions (100% offline) */}
            <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase text-muted-foreground">
                <MessageSquareText className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>{tx.questionsHeading}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {INSIGHT_QUESTIONS.map((qId) => {
                  const selected = activeQuestion === qId;
                  return (
                    <Button
                      key={qId}
                      variant={selected ? 'primary' : 'outline'}
                      size="sm"
                      onClick={() => setActiveQuestion(qId)}
                    >
                      {questionLabel(qId)}
                    </Button>
                  );
                })}
              </div>

              {deterministicAnswer && (
                <div
                  aria-live="polite"
                  className="flex flex-col gap-1.5 rounded-md border border-border bg-secondary/45 p-3"
                >
                  <div className="text-sm font-bold text-foreground">
                    {deterministicAnswer.headline}
                  </div>
                  <ul className="m-0 flex list-disc flex-col gap-1 pl-4 text-xs leading-relaxed text-foreground tabular-nums">
                    {deterministicAnswer.bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            {/* Chart + Optional AI side-by-side on desktop/tablet, stacked on phone */}
            <div className="grid gap-4 md:grid-cols-2">
              {/* Pure CSS horizontal grouped bar chart */}
              <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-bold text-foreground">
                    <BarChart3 className="h-4 w-4 text-primary" aria-hidden="true" />
                    {tx.chartHeading}
                  </span>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <span className="inline-block h-2 w-3 rounded-xs bg-muted-foreground/45" />
                      {tx.chartLegendA}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="inline-block h-2 w-3 rounded-xs bg-primary" />
                      {tx.chartLegendB}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="inline-block h-2 w-3 rounded-xs bg-kb-due" />
                      {tx.chartLegendDrop}
                    </span>
                  </div>
                </div>

                {comparison.items.length === 0 ? (
                  <p className="m-0 py-6 text-center text-xs text-muted-foreground">
                    {tx.chartNoItems}
                  </p>
                ) : (
                  <div ref={listRef} className="flex flex-col gap-3">
                    {comparison.items.slice(0, 8).map((item, idx) => {
                      const widths = computeBarWidths(
                        item.rev_a_paise,
                        item.rev_b_paise,
                        maxBarPaise
                      );
                      const isGain = item.delta_paise >= 0;
                      const label =
                        locale === 'ta' && item.name_ta ? item.name_ta : item.name;
                      return (
                        <div key={item.product_id} className="flex flex-col gap-1 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span className="truncate font-semibold">{label}</span>
                              {item.stockout_driver && (
                                <Badge variant="due" className="shrink-0 text-[10px]">
                                  {tx.stockoutBadge}
                                </Badge>
                              )}
                              {item.qty_a === 0 && (
                                <Badge variant="default" className="shrink-0 text-[10px]">
                                  {tx.newBadge}
                                </Badge>
                              )}
                            </div>
                            <span
                              className={`shrink-0 font-bold tabular-nums ${
                                isGain ? 'text-kb-gold' : 'text-kb-due'
                              }`}
                            >
                              {signed(item.delta_paise)}
                            </span>
                          </div>

                          <div className="flex flex-col gap-1">
                            <div className="h-2 w-full overflow-hidden rounded-xs bg-secondary">
                              <motion.div
                                initial={{ scaleX: 0 }}
                                animate={{ scaleX: widths.aPct / 100 }}
                                style={{ transformOrigin: 'left center' }}
                                transition={{ duration: 0.16, delay: idx * 0.02, ease: 'easeOut' }}
                                className="h-full w-full bg-muted-foreground/45"
                              />
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-xs bg-secondary">
                              <motion.div
                                initial={{ scaleX: 0 }}
                                animate={{ scaleX: widths.bPct / 100 }}
                                style={{ transformOrigin: 'left center' }}
                                transition={{ duration: 0.18, delay: idx * 0.02 + 0.02, ease: 'easeOut' }}
                                className={`h-full w-full ${isGain ? 'bg-primary' : 'bg-kb-due'}`}
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-x-2 text-[11px] text-muted-foreground tabular-nums">
                            <span>
                              {Number(item.qty_a)} → {Number(item.qty_b)} {item.unit}
                            </span>
                            <span>
                              {tx.qtyLabel}: {signed(item.qty_effect_paise)} · {tx.priceLabel}:{' '}
                              {signed(item.price_effect_paise)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <p className="m-0 border-t border-border pt-2 text-[11px] text-muted-foreground">
                  {tx.reconciliationNote}
                  {comparison.period_a.void_bill_count + comparison.period_b.void_bill_count > 0 &&
                    ` (${comparison.period_a.void_bill_count + comparison.period_b.void_bill_count} ${tx.voidsExcluded})`}
                </p>
              </section>

              {/* Optional online Groq plain-language summary */}
              <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                    <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
                    <span>{tx.aiHeading}</span>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void handleAskAi()}
                    disabled={aiLoading}
                  >
                    {aiLoading ? tx.aiLoading : tx.aiButton}
                  </Button>
                </div>

                {aiNotice && (
                  <div className="rounded-md border border-kb-warn/40 bg-kb-warn-surface p-2.5 text-xs font-semibold text-kb-warn">
                    {aiNotice}
                  </div>
                )}

                {aiText ? (
                  <div className="whitespace-pre-wrap rounded-md border border-border bg-secondary/45 p-3 text-sm leading-relaxed text-foreground">
                    {aiText}
                  </div>
                ) : (
                  <p className="m-0 text-xs leading-relaxed text-muted-foreground">
                    {tx.aiDisclaimer}
                  </p>
                )}
              </section>
            </div>
          </motion.div>
        </AnimatePresence>
      )}
    </div>
  );
}
