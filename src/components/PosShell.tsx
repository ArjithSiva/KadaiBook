import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { NavLink, Outlet, useLocation } from 'react-router';
import {
  BarChart3,
  Calculator,
  CalendarCheck,
  Download,
  Languages,
  LogOut,
  Menu,
  Moon,
  Package,
  Settings,
  Share,
  Sparkles,
  Sun,
  Truck,
  Users,
} from 'lucide-react';
import { useI18n } from '@/i18n/useI18n';
import { useTheme } from '@/lib/theme';
import { useAuth } from '@/features/auth/AuthContext';
import { LogoutDialog, useSignOutWithGuard } from '@/features/auth/useSignOutWithGuard';
import { usePwaInstall } from '@/features/pwa/usePwaInstall';
import { SyncStatusPill } from '@/components/SyncStatusPill';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

interface NavItem {
  to: string;
  label: string;
  icon: typeof Calculator;
  ownerOnly?: boolean;
}

function BrandLogoMark({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      className={className}
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="14" fill="#0C0C0B" />
      <rect x="2" y="2" width="60" height="60" rx="12" fill="none" stroke="#2E2B24" strokeWidth="2.5" />
      <rect x="14" y="12" width="36" height="40" rx="6" fill="#171715" stroke="#2E2B24" strokeWidth="2" />
      <rect x="20" y="20" width="24" height="5" rx="2.5" fill="#F5A623" />
      <rect x="20" y="29" width="18" height="4" rx="2" fill="#A8A295" />
      <rect x="20" y="38" width="24" height="8" rx="3" fill="#FFB020" />
    </svg>
  );
}

export function PosShell() {
  const { t, locale, toggleLocale } = useI18n();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { isOwner, membership, shop, user } = useAuth();
  const location = useLocation();
  const role = membership?.role ?? 'staff';
  const [moreOpen, setMoreOpen] = useState(false);
  const [iosGuideOpen, setIosGuideOpen] = useState(false);
  const logoutGuard = useSignOutWithGuard();
  const pwa = usePwaInstall();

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
  const logoutLabel = locale === 'ta' ? 'வெளியேறு' : 'Logout';

  return (
    <div className="flex min-h-dvh bg-background text-foreground">
      {/* Desktop left navigation rail (>= md) */}
      <aside className="hidden md:flex md:w-56 md:shrink-0 md:flex-col md:border-r md:border-border md:bg-card">
        <div className="flex h-14 items-center gap-2.5 border-b border-border px-4">
          <BrandLogoMark className="h-8 w-8 shrink-0" />
          <span className="truncate text-base font-extrabold tracking-tight text-foreground">
            {t.appName}
          </span>
        </div>

        <nav className="flex flex-1 flex-col gap-1 p-2.5" aria-label="Main navigation">
          {railItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'relative flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-semibold transition-colors duration-[110ms]',
                  isActive
                    ? 'text-primary-foreground'
                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId="kb-rail-active"
                      transition={{ duration: 0.14, ease: 'easeOut' }}
                      className="absolute inset-0 rounded-lg bg-primary"
                      aria-hidden="true"
                    />
                  )}
                  <Icon className="relative z-10 h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                  <span className="relative z-10 truncate">{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Pinned profile role + explicit outlined Logout button */}
        <div className="flex flex-col gap-2.5 border-t border-border p-3">
          <div className="flex flex-col px-1">
            <span className="text-xs font-bold text-foreground">{t.roles[role]}</span>
            {user?.email && (
              <span className="truncate text-[11px] text-muted-foreground">
                {user.email}
              </span>
            )}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={logoutGuard.requestSignOut}
            className="w-full justify-center gap-2 border-border text-foreground hover:border-kb-due/60 hover:bg-kb-due-surface hover:text-kb-due"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{logoutLabel}</span>
          </Button>
        </div>
      </aside>

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top slim header */}
        <header className="sticky top-0 z-30 flex min-h-14 items-center justify-between gap-2 border-b border-border bg-card/95 px-3 pt-[env(safe-area-inset-top)] md:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <BrandLogoMark className="h-7 w-7 shrink-0 md:hidden" />
            <span className="truncate text-sm font-bold text-foreground md:text-base">
              {shop?.name ?? t.shopPlaceholder}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <SyncStatusPill />

            <button
              type="button"
              onClick={toggleLocale}
              aria-label="Toggle language"
              className="inline-flex h-10 min-w-10 items-center justify-center gap-1 rounded-lg border border-border bg-secondary px-2.5 text-xs font-bold text-foreground transition-colors duration-[110ms] hover:border-primary/50 hover:text-primary active:scale-[0.97]"
            >
              <Languages className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t.actions.switchLanguage}</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={resolvedTheme === 'dark' ? t.actions.lightMode : t.actions.darkMode}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-secondary text-foreground transition-colors duration-[110ms] hover:border-primary/50 hover:text-primary active:scale-[0.97]"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        {/* Active route view with subtle <140ms transition (initial={false} for instant boot) */}
        <main className="flex-1 p-3 pb-20 md:p-5 md:pb-5">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.12, ease: 'easeOut' }}
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>

        {/* Mobile fixed bottom navigation (< md) */}
        <nav
          aria-label="Primary navigation"
          className="fixed right-0 bottom-0 left-0 z-30 grid grid-cols-4 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
        >
          {primaryItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'relative flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold transition-colors duration-[110ms]',
                  isActive
                    ? 'text-primary'
                    : 'text-muted-foreground hover:text-foreground'
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId="kb-bottom-active"
                      transition={{ duration: 0.13, ease: 'easeOut' }}
                      className="absolute top-0 right-3 left-3 h-0.5 rounded-b-full bg-primary"
                      aria-hidden="true"
                    />
                  )}
                  <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{label}</span>
                </>
              )}
            </NavLink>
          ))}

          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-expanded={moreOpen}
            className="flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold text-muted-foreground transition-colors duration-[110ms] hover:text-foreground"
          >
            <Menu className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{t.nav.more}</span>
          </button>
        </nav>
      </div>

      {/* Mobile "More" BottomSheet with explicit Logout button */}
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
                  'flex min-h-12 items-center gap-3 rounded-lg border px-3.5 text-sm font-semibold transition-colors duration-[110ms]',
                  isActive
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-secondary/50 text-foreground hover:border-primary/40'
                )
              }
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}

          {!pwa.isInstalled && (pwa.canPromptInstall || pwa.isIosSafari) && (
            <Button
              variant="secondary"
              onClick={() => {
                setMoreOpen(false);
                if (pwa.canPromptInstall) {
                  void pwa.promptInstall();
                } else {
                  setIosGuideOpen(true);
                }
              }}
              className="mt-1 w-full justify-center gap-2 border-primary/35 text-primary"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{locale === 'ta' ? 'KadaiBook நிறுவவும்' : 'Install KadaiBook'}</span>
            </Button>
          )}

          <div className="mt-2 border-t border-border pt-3">
            <div className="mb-2 flex items-center justify-between px-1 text-xs">
              <span className="font-bold text-foreground">{t.roles[role]}</span>
              {user?.email && (
                <span className="max-w-[65%] truncate text-muted-foreground">
                  {user.email}
                </span>
              )}
            </div>
            <Button
              variant="outline"
              onClick={() => {
                setMoreOpen(false);
                logoutGuard.requestSignOut();
              }}
              className="w-full justify-center gap-2 border-border text-foreground hover:border-kb-due/60 hover:bg-kb-due-surface hover:text-kb-due"
            >
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{logoutLabel}</span>
            </Button>
          </div>
        </div>
      </BottomSheet>

      <LogoutDialog guard={logoutGuard} />
      <Dialog
        open={iosGuideOpen}
        onOpenChange={setIosGuideOpen}
        title={locale === 'ta' ? 'முகப்புத் திரையில் சேர்' : 'Add to Home Screen'}
        description={
          locale === 'ta'
            ? 'Safari-இல் KadaiBook-ஐ செயலியாக நிறுவ:'
            : 'Install KadaiBook on iPhone or iPad Safari:'
        }
      >
        <ol className="m-0 flex list-decimal flex-col gap-2 pl-5 text-sm text-foreground">
          <li>
            {locale === 'ta' ? 'கீழே உள்ள ' : 'Tap the '}
            <Share className="inline h-4 w-4 text-primary" aria-hidden="true" />
            {locale === 'ta' ? ' Share பொத்தானைத் தட்டவும்.' : ' Share button.'}
          </li>
          <li>
            {locale === 'ta'
              ? '"Add to Home Screen" என்பதைத் தேர்ந்தெடுக்கவும்.'
              : 'Scroll and tap "Add to Home Screen".'}
          </li>
          <li>
            {locale === 'ta'
              ? '"Add" என்பதைத் தட்டினால் கடையில் உடனே திறக்கலாம்.'
              : 'Tap "Add" to launch KadaiBook full-screen.'}
          </li>
        </ol>
      </Dialog>
    </div>
  );
}
