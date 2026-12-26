import { useParams } from 'react-router';
import { Lock, Store } from 'lucide-react';
import { useI18n } from '@/i18n/useI18n';
import { useAuth } from '@/features/auth/AuthContext';
import { Badge } from '@/components/ui/badge';

function ScreenPlaceholder({
  title,
  phase,
  body,
  meta,
}: {
  title: string;
  phase: string;
  body: string;
  meta?: string | undefined;
}) {
  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col gap-3 rounded-lg border border-border bg-secondary/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="m-0 text-xl font-bold leading-tight">{title}</h1>
        <Badge variant="ok">{phase}</Badge>
      </div>
      {meta && (
        <p className="m-0 text-xs font-semibold text-muted-foreground tabular-nums">
          {meta}
        </p>
      )}
      <p className="m-0 text-sm text-muted-foreground">{body}</p>
    </section>
  );
}

export function CustomersPage() {
  const { t } = useI18n();
  return (
    <ScreenPlaceholder
      title={t.screens.customers.title}
      phase={t.screens.customers.phase}
      body={t.screens.customers.body}
    />
  );
}

export function CustomerLedgerPage() {
  const { t } = useI18n();
  const { id } = useParams();
  return (
    <ScreenPlaceholder
      title={t.screens.customerLedger.title}
      phase={t.screens.customerLedger.phase}
      body={t.screens.customerLedger.body}
      meta={id ? `ID: ${id}` : undefined}
    />
  );
}

export function DayClosePage() {
  const { t } = useI18n();
  return (
    <ScreenPlaceholder
      title={t.screens.dayClose.title}
      phase={t.screens.dayClose.phase}
      body={t.screens.dayClose.body}
    />
  );
}

export function ReportsPage() {
  const { t } = useI18n();
  const { isOwner } = useAuth();

  if (!isOwner) {
    return (
      <section className="mx-auto flex w-full max-w-md flex-col items-start gap-2 rounded-lg border border-kb-due/40 bg-kb-due-surface p-4 text-kb-due">
        <div className="flex items-center gap-2">
          <Lock className="h-5 w-5 shrink-0" aria-hidden="true" />
          <h1 className="m-0 text-lg font-bold">{t.roles.ownerOnlyTitle}</h1>
        </div>
        <p className="m-0 text-sm">{t.roles.ownerOnlyBody}</p>
      </section>
    );
  }

  return (
    <ScreenPlaceholder
      title={t.screens.reports.title}
      phase={t.screens.reports.phase}
      body={t.screens.reports.body}
    />
  );
}

export function PublicShopPage() {
  const { t } = useI18n();
  const { shopSlug } = useParams();
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-4 p-4">
      <div className="flex items-center gap-2 border-b border-border pb-3">
        <Store className="h-6 w-6 text-primary" aria-hidden="true" />
        <span className="text-lg font-bold">{shopSlug ?? t.shopPlaceholder}</span>
      </div>
      <ScreenPlaceholder
        title={t.screens.publicShop.title}
        phase={t.screens.publicShop.phase}
        body={t.screens.publicShop.body}
        meta={shopSlug ? `/s/${shopSlug}` : undefined}
      />
    </main>
  );
}
