import { useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import {
  BarChart3,
  Calculator,
  CalendarCheck,
  Languages,
  Menu,
  Moon,
  Package,
  Settings,
  Sparkles,
  Store,
  Sun,
  Truck,
  Users,
} from 'lucide-react';
import { useI18n } from '@/i18n/useI18n';
import { useTheme } from '@/lib/theme';
import { useAuth } from '@/features/auth/AuthContext';
import { SyncStatusPill } from '@/components/SyncStatusPill';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { cn } from '@/lib/utils';

interface NavItem {
  to: string;
  label: string;
  icon: typeof Calculator;
  ownerOnly?: boolean;
}

export function PosShell() {
  const { t, toggleLocale } = useI18n();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { isOwner, membership, shop } = useAuth();
  const role = membership?.role ?? 'staff';
  const [moreOpen, setMoreOpen] = useState(false);

  const primaryItems: NavItem[] = [
    { to: '/billing', label: t.nav.billing, icon: Calculator },
    { to: '/products', label: t.nav.products, icon: Package },
    { to: '/customers', label: t.nav.customers, icon: Users },
  ];

  const secondaryItems: NavItem[] = [
    { to: '/day-close', label: t.nav.dayClose, icon: CalendarCheck },
    ...(isOwner
      ? [
          { to: '/purchases', label: t.nav.purchases, icon: Truck, ownerOnly: true },
          { to: '/reports', label: t.nav.reports, icon: BarChart3, ownerOnly: true },
          { to: '/offers', label: t.nav.offers, icon: Sparkles, ownerOnly: true },
        ]
      : []),
    { to: '/settings', label: t.nav.settings, icon: Settings },
  ];

  const railItems: NavItem[] = [...primaryItems, ...secondaryItems];

  return (
    <div className="flex min-h-dvh bg-background text-foreground">
      {/* Desktop left navigation rail (>= md) */}
      <aside className="hidden md:flex md:w-52 md:shrink-0 md:flex-col md:border-r md:border-border md:bg-secondary/60">
        <div className="flex h-14 items-center gap-2 border-b border-border bg-[#0F5C46] px-4 text-white">
          <Store className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="truncate text-base font-bold">{t.appName}</span>
        </div>

        <nav className="flex flex-1 flex-col gap-1 p-2" aria-label="Main navigation">
          {railItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'flex min-h-12 items-center gap-3 rounded-md px-3 text-sm font-semibold transition-colors duration-[110ms]',
                  isActive
                    ? 'bg-primary text-primary-foreground'
                    : 'text-foreground hover:bg-secondary'
                )
              }
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="truncate">{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-border p-3 text-xs text-muted-foreground">
          {t.roles[role]}
        </div>
      </aside>

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top slim header */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-border bg-[#0F5C46] px-3 text-white md:bg-background md:text-foreground">
          <div className="flex min-w-0 items-center gap-2">
            <Store className="h-5 w-5 shrink-0 md:hidden" aria-hidden="true" />
            <span className="truncate text-sm font-bold md:text-base">
              {shop?.name ?? t.shopPlaceholder}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <SyncStatusPill />

            <button
              type="button"
              onClick={toggleLocale}
              aria-label="Toggle language"
              className="inline-flex h-10 min-w-10 items-center justify-center gap-1 rounded-md border border-white/25 bg-white/10 px-2.5 text-xs font-bold text-white hover:bg-white/20 md:border-border md:bg-secondary md:text-foreground md:hover:bg-accent"
            >
              <Languages className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t.actions.switchLanguage}</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={resolvedTheme === 'dark' ? t.actions.lightMode : t.actions.darkMode}
              className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-white/25 bg-white/10 text-white hover:bg-white/20 md:border-border md:bg-secondary md:text-foreground md:hover:bg-accent"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        {/* Active route view */}
        <main className="flex-1 p-3 pb-20 md:p-5 md:pb-5">
          <Outlet />
        </main>

        {/* Mobile fixed bottom navigation (< md) */}
        <nav
          aria-label="Primary navigation"
          className="fixed right-0 bottom-0 left-0 z-30 grid grid-cols-4 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
        >
          {primaryItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold transition-colors duration-[110ms]',
                  isActive
                    ? 'border-t-2 border-primary bg-secondary text-primary'
                    : 'text-muted-foreground hover:bg-secondary/60 hover:text-foreground'
                )
              }
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="truncate">{label}</span>
            </NavLink>
          ))}

          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-expanded={moreOpen}
            className="flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
          >
            <Menu className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{t.nav.more}</span>
          </button>
        </nav>
      </div>

      {/* Mobile "More" BottomSheet */}
      <BottomSheet
        open={moreOpen}
        onOpenChange={setMoreOpen}
        title={t.nav.moreTitle}
        description={t.nav.moreDescription}
        closeLabel={t.actions.close}
      >
        <div className="flex flex-col gap-2">
          {secondaryItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setMoreOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex min-h-12 items-center gap-3 rounded-md border px-3.5 text-sm font-semibold',
                  isActive
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background text-foreground hover:bg-secondary'
                )
              }
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      </BottomSheet>
    </div>
  );
}
