import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { PullToRefresh } from '@/components/PullToRefresh';
import { useAuth } from '@/features/auth/AuthContext';
import { useI18n } from '@/i18n/useI18n';
import { subscribeOutboxCount } from '@/lib/sync';
import { getSupabaseClient } from '@/lib/supabase';
import { formatPaise } from '@/lib/money';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface DayCloseSummary {
  date: string;
  cash_sales_paise: number;
  upi_sales_paise: number;
  credit_given_paise: number;
  credit_collected_cash_paise: number;
  credit_collected_upi_paise: number;
  credit_collected_total_paise: number;
  net_cash_in_drawer_paise: number;
  bill_count: number;
  void_bill_count: number;
  void_total_paise: number;
}

function todayIsoDate(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export function DayClosePage() {
  const { membership } = useAuth();
  const { locale } = useI18n();
  const [date, setDate] = useState(todayIsoDate);
  const [summary, setSummary] = useState<DayCloseSummary | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => subscribeOutboxCount(setPendingCount), []);

  const loadSummary = useCallback(async () => {
    if (!membership) return;
    setLoading(true);
    setError(null);
    try {
      const supabase = getSupabaseClient();
      const { data, error: rpcErr } = await (supabase.rpc as unknown as (
        fn: string,
        params: Record<string, unknown>
      ) => Promise<{ data: DayCloseSummary | null; error: Error | null }>)(
        'get_day_close_summary',
        { p_shop_id: membership.shopId, p_date: date }
      );
      if (rpcErr) throw rpcErr;
      setSummary(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load day close summary'
      );
    } finally {
      setLoading(false);
    }
  }, [membership, date]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  return (
    <PullToRefresh onRefresh={loadSummary}>
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="m-0 text-xl font-bold">
          {locale === 'ta' ? 'நாள் கணக்கு' : 'Day Close'}
        </h1>
        <div className="flex items-center gap-2">
          <Input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-auto min-h-10 text-sm"
            aria-label="Day close date"
          />
          <Button variant="outline" size="icon" onClick={() => void loadSummary()} aria-label="Refresh">
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {pendingCount > 0 && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-md border border-kb-warn/40 bg-kb-warn-surface p-3 text-xs font-semibold text-kb-warn"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {pendingCount} unsynced offline {pendingCount === 1 ? 'entry is' : 'entries are'} waiting
            on this device. Sync before closing the cash drawer.
          </span>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-md border border-kb-due/40 bg-kb-due-surface p-3 text-xs font-semibold text-kb-due">
          {error}
        </div>
      )}

      {loading ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          Loading day close...
        </p>
      ) : summary ? (
        <>
          <section className="rounded-lg border border-primary/30 bg-kb-ok-surface p-4">
            <div className="text-xs font-bold uppercase tracking-wide text-kb-ok">
              Expected cash in drawer
            </div>
            <div className="mt-1 text-4xl font-extrabold text-foreground tabular-nums">
              {formatPaise(summary.net_cash_in_drawer_paise)}
            </div>
            <div className="mt-1 text-xs text-muted-foreground tabular-nums">
              Cash sales ({formatPaise(summary.cash_sales_paise)}) + Cash credit collected (
              {formatPaise(summary.credit_collected_cash_paise)})
            </div>
          </section>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <SummaryCard label="Cash sales" value={formatPaise(summary.cash_sales_paise)} />
            <SummaryCard label="UPI sales" value={formatPaise(summary.upi_sales_paise)} />
            <SummaryCard
              label="Credit given"
              value={formatPaise(summary.credit_given_paise)}
              tone="due"
            />
            <SummaryCard
              label="Credit collected"
              value={formatPaise(summary.credit_collected_total_paise)}
              hint={`Cash ${formatPaise(summary.credit_collected_cash_paise)} · UPI ${formatPaise(summary.credit_collected_upi_paise)}`}
            />
            <SummaryCard label="Posted bills" value={String(summary.bill_count)} />
            <SummaryCard
              label="Voided bills"
              value={`${summary.void_bill_count}`}
              hint={formatPaise(summary.void_total_paise)}
              tone={summary.void_bill_count > 0 ? 'warn' : 'default'}
            />
          </div>
        </>
      ) : null}
    </div>
    </PullToRefresh>
  );
}

function SummaryCard({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'default' | 'due' | 'warn';
}) {
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className="flex items-center justify-between gap-1">
        <span className="text-xs font-semibold text-muted-foreground">{label}</span>
        {tone === 'due' && <Badge variant="due">Due</Badge>}
        {tone === 'warn' && <Badge variant="warn">Void</Badge>}
      </div>
      <div className="mt-1 text-xl font-extrabold tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">{hint}</div>}
    </div>
  );
}
