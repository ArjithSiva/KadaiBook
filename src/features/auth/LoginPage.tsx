import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import {
  AlertCircle,
  BookOpen,
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  Languages,
  LogIn,
  Moon,
  Printer,
  Store,
  Sun,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from './AuthContext';
import { usePwaInstall } from '@/features/pwa/usePwaInstall';
import { useI18n } from '@/i18n/useI18n';
import { useTheme } from '@/lib/theme';
import { createShopWithDetails } from '@/lib/shopOnboarding';
import { PwaInstallGuideDialog } from '@/components/PwaInstallGuideDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

function BrandMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      className={className}
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="14" fill="#1C1917" />
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="12"
        fill="none"
        stroke="#3B3732"
        strokeWidth="2.5"
      />
      <rect x="14" y="12" width="36" height="40" rx="6" fill="#FBF8F4" />
      <rect x="20" y="20" width="24" height="5" rx="2.5" fill="#C2410C" />
      <rect x="20" y="29" width="18" height="4" rx="2" fill="#B5ADA3" />
      <rect x="20" y="38" width="24" height="8" rx="3" fill="#F59E0B" />
    </svg>
  );
}

export function LoginPage() {
  const { locale, t, toggleLocale } = useI18n();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { user, membership, loading, signIn, signUp, refreshShop } = useAuth();
  const pwa = usePwaInstall();
  const location = useLocation();
  const navigate = useNavigate();
  const from = (location.state as { from?: string } | null)?.from ?? '/billing';

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [shopName, setShopName] = useState('');
  const [phone, setPhone] = useState('');
  const [upiId, setUpiId] = useState('');
  const [address, setAddress] = useState('');
  const [hours, setHours] = useState('');
  const [moreDetailsOpen, setMoreDetailsOpen] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);

  // Allow redirect only once signup flow is not actively creating the shop row
  if (!loading && !submitting && user) {
    return <Navigate to={membership ? from : '/setup'} replace />;
  }

  const handleInstallClick = async () => {
    if (pwa.canPromptInstall) {
      const outcome = await pwa.promptInstall();
      if (outcome === 'unavailable') {
        setInstallGuideOpen(true);
      }
      return;
    }
    setInstallGuideOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.trim() || password.length < 6) {
      setError(t.screens.login.validationError);
      return;
    }

    if (mode === 'signup' && shopName.trim().length < 2) {
      setError(t.screens.login.shopNameError);
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signin') {
        await signIn(email, password);
        return;
      }

      // One-step New Shop onboarding: sign up -> create shop -> refresh -> /billing
      const result = await signUp(email, password);
      if (!result.session) {
        setError(t.screens.login.noSessionError);
        return;
      }

      await createShopWithDetails({
        name: shopName,
        phone,
        upiId,
        address,
        hours,
        language: locale,
      });

      await refreshShop();
      navigate('/billing', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  const features = [
    {
      icon: WifiOff,
      label: t.screens.login.featureOffline,
      accent: 'bg-[#2E1D12] text-[#FB923C] border-[#5C3418]',
    },
    {
      icon: Languages,
      label: t.screens.login.featureBilingual,
      accent: 'bg-[#2D2310] text-[#FBBF24] border-[#5A441A]',
    },
    {
      icon: Printer,
      label: t.screens.login.featureUpiPrint,
      accent: 'bg-[#2B2017] text-[#E0A36E] border-[#563C27]',
    },
    {
      icon: BookOpen,
      label: t.screens.login.featureCreditPublic,
      accent: 'bg-[#2E1515] text-[#F87171] border-[#5E2626]',
    },
  ];

  const showInstallBanner = !pwa.isInstalled && !bannerDismissed;

  return (
    <div className="grid min-h-dvh bg-background text-foreground lg:grid-cols-2">
      {/* Left panel: Desktop/tablet Warm Charcoal + Orange brand showcase */}
      <aside className="relative hidden overflow-hidden border-r border-[#2E2926] bg-[#1C1917] text-[#F2ECE6] lg:flex lg:flex-col lg:justify-between lg:p-10 xl:p-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(181,173,163,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(181,173,163,0.18) 1px, transparent 1px)',
            backgroundSize: '44px 44px',
          }}
        />
        <motion.div
          aria-hidden="true"
          animate={{ opacity: [0.16, 0.26, 0.16], scale: [1, 1.05, 1] }}
          transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute -top-28 -right-24 h-88 w-88 rounded-full bg-[#F97316]/28 blur-3xl"
        />
        <motion.div
          aria-hidden="true"
          animate={{ opacity: [0.1, 0.18, 0.1] }}
          transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute -bottom-24 -left-16 h-72 w-72 rounded-full bg-[#F59E0B]/20 blur-3xl"
        />

        <div className="relative z-10 flex items-center gap-3">
          <BrandMark className="h-10 w-10 shrink-0" />
          <span className="text-2xl font-extrabold tracking-tight text-[#F7F4F0]">
            {t.appName}
          </span>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="relative z-10 my-10 flex max-w-lg flex-col gap-8"
        >
          <div>
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#44403C] bg-[#262421]/90 px-3 py-1 text-[11px] font-bold tracking-wide text-[#FB923C] uppercase">
              <span className="h-1.5 w-1.5 rounded-full bg-[#F97316]" aria-hidden="true" />
              <span>{t.appName}</span>
            </div>
            <h1 className="m-0 text-4xl font-extrabold leading-[1.12] tracking-tight text-[#F7F4F0] xl:text-[2.75rem]">
              {t.screens.login.heroTagline}
            </h1>
            <p className="m-0 mt-4 max-w-md text-base leading-relaxed text-[#B5ADA3]">
              {t.screens.login.heroSubtitle}
            </p>
          </div>

          <div className="flex items-center gap-2" aria-hidden="true">
            <span className="h-1 w-14 rounded-full bg-[#F97316]" />
            <span className="h-1 w-5 rounded-full bg-[#F59E0B]" />
            <span className="h-1 w-2 rounded-full bg-[#E0A36E]" />
          </div>

          <ul className="m-0 grid list-none grid-cols-2 gap-3.5 p-0">
            {features.map(({ icon: Icon, label, accent }) => (
              <li
                key={label}
                className="flex flex-col gap-3 rounded-xl border border-[#3B3732] bg-[#24211E]/90 p-4 text-[#F7F4F0] shadow-[0_6px_18px_rgba(0,0,0,0.3)]"
              >
                <span
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-lg border ${accent}`}
                  aria-hidden="true"
                >
                  <Icon className="h-5 w-5" />
                </span>
                <span className="text-sm font-bold leading-snug">{label}</span>
              </li>
            ))}
          </ul>
        </motion.div>

        <div className="relative z-10 text-xs text-[#ABA299]">
          {t.screens.login.footer}
        </div>
      </aside>

      {/* Right panel: Segmented Sign in / New shop flow */}
      <main className="flex min-h-dvh flex-col justify-between p-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-6 lg:p-10">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 lg:invisible">
            <BrandMark className="h-8 w-8 shrink-0" />
            <span className="text-lg font-extrabold tracking-tight text-foreground">
              {t.appName}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Button variant="outline" size="sm" onClick={toggleLocale}>
              <Languages className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.actions.switchLanguage}</span>
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={toggleTheme}
              aria-label={resolvedTheme === 'dark' ? t.actions.lightMode : t.actions.darkMode}
              className="h-10 w-10 min-h-10"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
          </div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          className="mx-auto my-auto w-full max-w-md py-6"
        >
          {showInstallBanner && (
            <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-primary/35 bg-kb-ok-surface px-3 py-2 text-xs">
              <div className="flex min-w-0 items-center gap-2 font-semibold text-foreground">
                <Download className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="truncate">{t.pwa.installBanner}</span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button size="sm" onClick={() => void handleInstallClick()}>
                  {t.actions.install}
                </Button>
                <button
                  type="button"
                  onClick={() => setBannerDismissed(true)}
                  aria-label={t.actions.close}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          <div className="mb-3 lg:hidden">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-3 py-1 text-[11px] font-semibold text-foreground">
              <WifiOff className="h-3 w-3 text-primary" aria-hidden="true" />
              {t.screens.login.heroTagline}
            </span>
          </div>

          <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
            {/* Recessed segmented mode switcher with sliding active thumb */}
            <div
              role="tablist"
              aria-label="Account mode"
              className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-border bg-secondary/80 p-1"
            >
              {(
                [
                  { id: 'signin', label: t.screens.login.modeSignIn, Icon: LogIn },
                  { id: 'signup', label: t.screens.login.modeNewShop, Icon: Store },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = mode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setMode(id);
                      setError(null);
                    }}
                    className={`relative inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors duration-[120ms] ${
                      active
                        ? 'text-foreground'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="kb-auth-mode"
                        transition={{ duration: 0.16, ease: 'easeOut' }}
                        className="absolute inset-0 rounded-lg border border-border bg-card shadow-sm"
                        aria-hidden="true"
                      />
                    )}
                    <Icon
                      className={`relative z-10 h-3.5 w-3.5 shrink-0 ${
                        active ? 'text-primary' : ''
                      }`}
                      aria-hidden="true"
                    />
                    <span className="relative z-10">{label}</span>
                  </button>
                );
              })}
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={mode}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.15, ease: 'easeOut' }}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                      mode === 'signin'
                        ? 'border-primary/25 bg-primary/10 text-primary'
                        : 'border-kb-pay/30 bg-kb-ok-surface text-kb-pay'
                    }`}
                    aria-hidden="true"
                  >
                    {mode === 'signin' ? (
                      <LogIn className="h-5 w-5" />
                    ) : (
                      <Store className="h-5 w-5" />
                    )}
                  </span>
                  <div>
                    <h1 className="m-0 text-xl font-bold tracking-tight">
                      {mode === 'signin'
                        ? t.screens.login.title
                        : t.screens.login.signupTitle}
                    </h1>
                    <p className="m-0 mt-0.5 text-sm text-muted-foreground">
                      {mode === 'signin'
                        ? t.screens.login.subtitle
                        : t.screens.login.signupSubtitle}
                    </p>
                  </div>
                </div>

                <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-3.5">
                  {mode === 'signup' && (
                    <label className="flex flex-col gap-1.5 text-sm font-semibold">
                      <span>{t.screens.login.shopNameLabel} *</span>
                      <Input
                        name="shopName"
                        type="text"
                        autoComplete="organization"
                        required
                        value={shopName}
                        onChange={(e) => setShopName(e.target.value)}
                        placeholder={t.screens.login.shopNamePlaceholder}
                      />
                    </label>
                  )}

                  <label className="flex flex-col gap-1.5 text-sm font-semibold">
                    <span>
                      {mode === 'signin'
                        ? t.screens.login.emailLabel
                        : `${t.screens.login.ownerEmailLabel} *`}
                    </span>
                    <Input
                      name="email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="owner@example.com"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5 text-sm font-semibold">
                    <span>
                      {t.screens.login.passwordLabel}
                      {mode === 'signup' ? ' *' : ''}
                    </span>
                    <div className="relative">
                      <Input
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••"
                        className="pr-12"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={
                          showPassword
                            ? t.screens.login.hidePassword
                            : t.screens.login.showPassword
                        }
                        className="absolute top-1/2 right-1 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </label>

                  {mode === 'signup' && (
                    <>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label className="flex flex-col gap-1.5 text-sm font-semibold">
                          <span>{t.screens.login.phoneLabel}</span>
                          <Input
                            name="phone"
                            type="tel"
                            inputMode="tel"
                            autoComplete="tel"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder={t.screens.login.phonePlaceholder}
                          />
                        </label>
                        <label className="flex flex-col gap-1.5 text-sm font-semibold">
                          <span>{t.screens.login.upiLabel}</span>
                          <Input
                            name="upiId"
                            type="text"
                            autoComplete="off"
                            value={upiId}
                            onChange={(e) => setUpiId(e.target.value)}
                            placeholder={t.screens.login.upiPlaceholder}
                          />
                        </label>
                      </div>

                      <div className="rounded-lg border border-border bg-secondary/40">
                        <button
                          type="button"
                          onClick={() => setMoreDetailsOpen((prev) => !prev)}
                          aria-expanded={moreDetailsOpen}
                          className="flex min-h-10 w-full items-center justify-between px-3 text-xs font-bold text-muted-foreground hover:text-foreground"
                        >
                          <span>{t.screens.login.moreDetails}</span>
                          <ChevronDown
                            className={`h-4 w-4 transition-transform duration-[130ms] ${
                              moreDetailsOpen ? 'rotate-180' : ''
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                        {moreDetailsOpen && (
                          <div className="grid grid-cols-1 gap-3 border-t border-border p-3 sm:grid-cols-2">
                            <label className="flex flex-col gap-1 text-xs font-semibold">
                              <span>{t.screens.login.addressLabel}</span>
                              <Input
                                name="address"
                                type="text"
                                autoComplete="street-address"
                                value={address}
                                onChange={(e) => setAddress(e.target.value)}
                                placeholder={t.screens.login.addressPlaceholder}
                              />
                            </label>
                            <label className="flex flex-col gap-1 text-xs font-semibold">
                              <span>{t.screens.login.hoursLabel}</span>
                              <Input
                                name="hours"
                                type="text"
                                autoComplete="off"
                                value={hours}
                                onChange={(e) => setHours(e.target.value)}
                                placeholder={t.screens.login.hoursPlaceholder}
                              />
                            </label>
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {error && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-lg border border-kb-due/40 bg-kb-due-surface p-2.5 text-xs font-medium text-kb-due"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{error}</span>
                    </div>
                  )}

                  <Button type="submit" variant="pay" disabled={submitting} className="mt-1 w-full">
                    {submitting
                      ? t.screens.login.waitButton
                      : mode === 'signin'
                        ? t.screens.login.signInButton
                        : t.screens.login.signUpButton}
                  </Button>
                </form>
              </motion.div>
            </AnimatePresence>
          </section>
        </motion.div>

        <footer className="text-center text-xs text-muted-foreground lg:hidden">
          {t.screens.login.footer}
        </footer>
      </main>

      <PwaInstallGuideDialog
        open={installGuideOpen}
        onOpenChange={setInstallGuideOpen}
        pwa={pwa}
      />
    </div>
  );
}
