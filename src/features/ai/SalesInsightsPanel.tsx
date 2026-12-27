import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { BarChart3, Sparkles } from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { useI18n } from '@/i18n/useI18n';
import { getSupabaseClient } from '@/lib/supabase';
import { computeBarWidths, type SalesComparison } from '@/lib/ai';
import { formatPaise } from '@/lib/money';
import { toIstDateString } from '@/lib/reports';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

function shiftDays(isoDate: string, delta: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + delta));
  return dt.toISOString().slice(0, 10);
}

export function SalesInsightsPanel() {
  const { membership, isOwner } = useAuth();
  const { locale } = useI18n();

  const today = toIstDateString();
  const [aFrom, setAFrom] = useState(shiftDays(today, -13));
  const [aTo, setATo] = useState(shiftDays(today, -7));
  const [bFrom, setBFrom] = useState(shiftDays(today, -6));
  const [bTo, setBTo] = useState(today);

  const [loading, setLoading] = useState(false);
  const [comparison, setComparison] = useState<SalesComparison | null>(null);
  const [explanation, setExplanation] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const maxBarPaise = useMemo(() => {
    if (!comparison) return 1;
    let max = 1;
    for (const item of comparison.items) {
      if (item.rev_a_paise > max) max = item.rev_a_paise;
      if (item.rev_b_paise > max) max = item.rev_b_paise;
    }
    return max;
  }, [comparison]);

  if (!isOwner) return null;

  const handleAnalyze = async () => {
    if (!membership) return;
    setLoading(true);
    setError(null);
    setNotice(null);
    setExplanation(null);

    try {
      const supabase = getSupabaseClient();
      // 1. Always load exact SQL RPC numbers first (powers the chart even without Groq key)
      const { data: sqlData, error: sqlErr } = await supabase.rpc('compare_item_sales', {
        p_shop_id: membership.shopId,
        p_period_a_from: aFrom,
        p_period_a_to: aTo,
        p_period_b_from: bFrom,
        p_period_b_to: bTo,
      });
      if (sqlErr) throw sqlErr;
      setComparison(sqlData as unknown as SalesComparison);

      // 2. Ask Groq Edge Function to explain those exact numbers
      const { data: aiData, error: fnErr } = await supabase.functions.invoke(
        'sales-insights',
        {
          body: {
            shop_id: membership.shopId,
            period_a_from: aFrom,
            period_a_to: aTo,
            period_b_from: bFrom,
            period_b_to: bTo,
            language: locale,
          },
        }
      );

      if (fnErr) {
        setNotice(
          'Chart loaded from SQL. Add GROQ_API_KEY in Supabase Edge Function secrets to enable AI explanations.'
        );
        return;
      }

      const res = aiData as {
        configured?: boolean;
        message?: string;
        explanation?: string;
      } | null;

      if (res?.configured === false) {
        setNotice(
          res.message ??
            'Groq is not configured yet. Chart numbers above are exact from SQL.'
        );
        return;
      }

      setExplanation(res?.explanation ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to compare sales');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
          <h2 className="m-0 text-sm font-bold">
            {locale === 'ta' ? 'விற்பனை ஏன் குறைந்தது / உயர்ந்தது? (AI)' : 'Why did sales drop? (SQL + Groq)'}
          </h2>
        </div>
        <Button variant="pay" size="sm" onClick={() => void handleAnalyze()} disabled={loading}>
          {loading
            ? locale === 'ta'
              ? 'ஆய்வு செய்கிறது...'
              : 'Analyzing...'
            : locale === 'ta'
              ? 'ஒப்பிட்டுப் பார்'
              : 'Compare & explain'}
        </Button>
      </div>

      {/* Period A vs Period B pickers */}
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-border bg-secondary/40 p-2 text-xs">
          <span className="font-bold">A:</span>
          <Input
            type="date"
            value={aFrom}
            onChange={(e) => setAFrom(e.target.value)}
            className="min-h-9 w-auto px-2 text-xs tabular-nums"
          />
          <span>–</span>
          <Input
            type="date"
            value={aTo}
            onChange={(e) => setATo(e.target.value)}
            className="min-h-9 w-auto px-2 text-xs tabular-nums"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-border bg-secondary/40 p-2 text-xs">
          <span className="font-bold text-primary">B:</span>
          <Input
            type="date"
            value={bFrom}
            onChange={(e) => setBFrom(e.target.value)}
            className="min-h-9 w-auto px-2 text-xs tabular-nums"
          />
          <span>–</span>
          <Input
            type="date"
            value={bTo}
            onChange={(e) => setBTo(e.target.value)}
            className="min-h-9 w-auto px-2 text-xs tabular-nums"
          />
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-md border border-kb-due/40 bg-kb-due-surface p-2.5 text-xs font-semibold text-kb-due">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-md border border-kb-warn/40 bg-kb-warn-surface p-2.5 text-xs font-semibold text-kb-warn">
          {notice}
        </div>
      )}

      {comparison && (
        <motion.div
          initial={{ opacity: 0, y: 10, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
          className="grid gap-4 md:grid-cols-2"
        >
          {/* Lightweight horizontal grouped bar chart (stacked above on 360px phones) */}
          <div className="flex flex-col gap-2.5 rounded-md border border-border bg-background p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold">
                <BarChart3 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {locale === 'ta' ? 'முக்கிய மாற்றங்கள்' : 'Top movers (Period A vs B)'}
              </span>
              <span
                className={`font-bold tabular-nums ${
                  comparison.delta_paise >= 0 ? 'text-kb-gold' : 'text-kb-due'
                }`}
              >
                {comparison.delta_paise >= 0 ? '+' : ''}
                {formatPaise(comparison.delta_paise)}
                {comparison.delta_pct !== null ? ` (${comparison.delta_pct}%)` : ''}
              </span>
            </div>

            {comparison.items.length === 0 ? (
              <p className="m-0 py-4 text-center text-xs text-muted-foreground">
                No posted sales in either period.
              </p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {comparison.items.slice(0, 8).map((item, idx) => {
                  const widths = computeBarWidths(
                    item.rev_a_paise,
                    item.rev_b_paise,
                    maxBarPaise
                  );
                  const isGain = item.delta_paise >= 0;
                  return (
                    <div key={item.product_id} className="flex flex-col gap-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold">
                          {locale === 'ta' && item.name_ta ? item.name_ta : item.name}
                        </span>
                        <span
                          className={`shrink-0 font-bold tabular-nums ${
                            isGain ? 'text-kb-gold' : 'text-kb-due'
                          }`}
                        >
                          {isGain ? '+' : ''}
                          {formatPaise(item.delta_paise)}
                        </span>
                      </div>
                      <div className="flex flex-col gap-1">
                        <div className="h-2 w-full overflow-hidden rounded-sm bg-secondary">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${widths.aPct}%` }}
                            transition={{ duration: 0.24, delay: idx * 0.03, ease: 'easeOut' }}
                            className="h-full bg-muted-foreground/45"
                          />
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-sm bg-secondary">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${widths.bPct}%` }}
                            transition={{ duration: 0.28, delay: idx * 0.03 + 0.04, ease: 'easeOut' }}
                            className={`h-full ${isGain ? 'bg-primary' : 'bg-kb-due'}`}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Groq explanation */}
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.26, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col gap-2 rounded-md border border-border bg-secondary/40 p-3 text-sm"
          >
            <div className="text-xs font-bold uppercase text-muted-foreground">
              {locale === 'ta' ? 'AI விளக்கம் (SQL எண்களிலிருந்து)' : 'AI explanation (from exact SQL data)'}
            </div>
            {explanation ? (
              <div className="whitespace-pre-wrap leading-relaxed">{explanation}</div>
            ) : (
              <p className="m-0 text-xs text-muted-foreground">
                {locale === 'ta'
                  ? 'Period A மற்றும் B விற்பனை: '
                  : 'Period A vs B totals: '}
                <strong className="tabular-nums">
                  {formatPaise(comparison.period_a.total_paise)}
                </strong>{' '}
                →{' '}
                <strong className="tabular-nums">
                  {formatPaise(comparison.period_b.total_paise)}
                </strong>
                . Configure <code>GROQ_API_KEY</code> to generate a plain-language explanation.
              </p>
            )}
          </motion.div>
        </motion.div>
      )}
    </section>
  );
}
