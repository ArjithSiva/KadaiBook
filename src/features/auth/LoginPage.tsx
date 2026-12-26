import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { Navigate, useLocation } from 'react-router';
import {
  AlertCircle,
  BookOpen,
  Download,
  Eye,
  EyeOff,
  Languages,
  Moon,
  Printer,
  Share,
  Sun,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from './AuthContext';
import { usePwaInstall } from '@/features/pwa/usePwaInstall';
import { useI18n } from '@/i18n/useI18n';
import { useTheme } from '@/lib/theme';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

function BrandMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      className={className}
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="14" fill="#2D1120" />
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="12"
        fill="none"
        stroke="#421D31"
        strokeWidth="2.5"
      />
      <rect
        x="14"
        y="12"
        width="36"
        height="40"
        rx="6"
        fill="#FFFFFF"
      />
      <rect x="20" y="20" width="24" height="5" rx="2.5" fill="#6E233F" />
      <rect x="20" y="29" width="18" height="4" rx="2" fill="#BFA8B2" />
      <rect x="20" y="38" width="24" height="8" rx="3" fill="#B85234" />
    </svg>
  );
}

export function LoginPage() {
  const { t, toggleLocale } = useI18n();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { user, membership, loading, signIn, signUp } = useAuth();
  const pwa = usePwaInstall();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/billing';

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  if (!loading && user) {
    return <Navigate to={membership ? from : '/setup'} replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!email.trim() || password.length < 6) {
      setError(t.screens.login.validationError);
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signin') {
        await signIn(email, password);
      } else {
        await signUp(email, password);
        setNotice(t.screens.login.signUpNotice);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setSubmitting(false);
    }
  };

  const features = [
    {
      icon: WifiOff,
      label: t.screens.login.featureOffline,
      accent: 'bg-[#3C2217] text-[#E49972] border-[#663A26]',
    },
    {
      icon: Languages,
      label: t.screens.login.featureBilingual,
      accent: 'bg-[#3D1D2C] text-[#E27D8C] border-[#683049]',
    },
    {
      icon: Printer,
      label: t.screens.login.featureUpiPrint,
      accent: 'bg-[#392914] text-[#F0BE67] border-[#5E431E]',
    },
    {
      icon: BookOpen,
      label: t.screens.login.featureCreditPublic,
      accent: 'bg-[#362218] text-[#D9A07B] border-[#5C3A28]',
    },
  ];

  const showInstallBanner =
    !pwa.isInstalled && !bannerDismissed && (pwa.canPromptInstall || pwa.isIosSafari);

  return (
    <div className="grid min-h-dvh bg-background text-foreground lg:grid-cols-2">
      {/* Left panel: Desktop/tablet Plum & Copper brand showcase */}
      <aside className="relative hidden overflow-hidden border-r border-[#421D31] bg-[#2D1120] text-[#EFE5E9] lg:flex lg:flex-col lg:justify-between lg:p-10 xl:p-14">
        {/* Crisp subtle aubergine ledger grid + warm ambient coral-rose glow (scoped strictly to /login) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-35"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(191,168,178,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(191,168,178,0.22) 1px, transparent 1px)',
            backgroundSize: '44px 44px',
          }}
        />
        <motion.div
          aria-hidden="true"
          animate={{ opacity: [0.18, 0.28, 0.18], scale: [1, 1.05, 1] }}
          transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute -top-28 -right-24 h-88 w-88 rounded-full bg-[#B84758]/30 blur-3xl"
        />

        {/* Wordmark */}
        <div className="relative z-10 flex items-center gap-3">
          <BrandMark className="h-10 w-10 shrink-0" />
          <span className="text-2xl font-extrabold tracking-tight text-[#EFE5E9]">
            {t.appName}
          </span>
        </div>

        {/* Purposeful brand hierarchy & 2x2 warm feature grid (zero fake shop names or receipts) */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="relative z-10 my-10 flex max-w-lg flex-col gap-8"
        >
          <div>
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#5A2940] bg-[#3A172A]/85 px-3 py-1 text-[11px] font-bold tracking-wide text-[#E49972] uppercase">
              <span className="h-1.5 w-1.5 rounded-full bg-[#E49972]" aria-hidden="true" />
              <span>{t.appName}</span>
            </div>
            <h1 className="m-0 text-4xl font-extrabold leading-[1.12] tracking-tight text-[#F8F1F4] xl:text-[2.75rem]">
              {t.screens.login.heroTagline}
            </h1>
            <p className="m-0 mt-4 max-w-md text-base leading-relaxed text-[#C9B3BE]">
              {t.screens.login.heroSubtitle}
            </p>
          </div>

          {/* Subtle geometric accent divider */}
          <div className="flex items-center gap-2" aria-hidden="true">
            <span className="h-1 w-14 rounded-full bg-[#C85532]" />
            <span className="h-1 w-5 rounded-full bg-[#B84758]" />
            <span className="h-1 w-2 rounded-full bg-[#F0BE67]" />
          </div>

          <ul className="m-0 grid list-none grid-cols-2 gap-3.5 p-0">
            {features.map(({ icon: Icon, label, accent }) => (
              <li
                key={label}
                className="flex flex-col gap-3 rounded-xl border border-[#4D2439] bg-[#361626]/90 p-4 text-[#F8F1F4] shadow-[0_6px_18px_rgba(10,3,7,0.3)]"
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

        <div className="relative z-10 text-xs text-[#BFA8B2]">
          {t.screens.login.footer}
        </div>
      </aside>

      {/* Right panel: Sign-in / sign-up form */}
      <main className="flex min-h-dvh flex-col justify-between p-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-6 lg:p-10">
        {/* Top utility controls */}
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

        {/* Centered auth card */}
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
                <span className="truncate">
                  {t.pwa.installBanner}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  size="sm"
                  onClick={() => {
                    if (pwa.canPromptInstall) {
                      void pwa.promptInstall();
                    } else if (pwa.isIosSafari) {
                      setIosGuideOpen(true);
                    }
                  }}
                >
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

          {/* Compact mobile tagline chip */}
          <div className="mb-3 lg:hidden">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-3 py-1 text-[11px] font-semibold text-foreground">
              <WifiOff className="h-3 w-3 text-primary" aria-hidden="true" />
              {t.screens.login.heroTagline}
            </span>
          </div>

          <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
            <h1 className="m-0 text-xl font-bold tracking-tight">
              {mode === 'signin'
                ? t.screens.login.title
                : t.screens.login.signupTitle}
            </h1>
            <p className="m-0 mt-1 text-sm text-muted-foreground">
              {t.screens.login.subtitle}
            </p>

            <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-3.5">
              <label className="flex flex-col gap-1.5 text-sm font-semibold">
                <span>{t.screens.login.emailLabel}</span>
                <Input
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@example.com"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-sm font-semibold">
                <span>{t.screens.login.passwordLabel}</span>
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

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-kb-due/40 bg-kb-due-surface p-2.5 text-xs font-medium text-kb-due"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              {notice && (
                <div
                  role="status"
                  className="rounded-lg border border-kb-ok/35 bg-kb-ok-surface p-2.5 text-xs font-medium text-kb-ok"
                >
                  {notice}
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

            <div className="mt-4 border-t border-border pt-3.5 text-center text-sm">
              <button
                type="button"
                onClick={() => {
                  setMode((m) => (m === 'signin' ? 'signup' : 'signin'));
                  setError(null);
                  setNotice(null);
                }}
                className="font-semibold text-primary underline underline-offset-2"
              >
                {mode === 'signin'
                  ? t.screens.login.toSignUp
                  : t.screens.login.toSignIn}
              </button>
            </div>
          </section>
        </motion.div>

        <footer className="text-center text-xs text-muted-foreground lg:hidden">
          {t.screens.login.footer}
        </footer>
      </main>

      <Dialog
        open={iosGuideOpen}
        onOpenChange={setIosGuideOpen}
        title={t.pwa.iosGuideTitle}
        description={t.pwa.iosGuideDescription}
      >
        <ol className="m-0 flex list-decimal flex-col gap-2 pl-5 text-sm text-foreground">
          <li>
            {t.pwa.iosStep1Before}
            <Share className="inline h-4 w-4 text-primary" aria-hidden="true" />
            {t.pwa.iosStep1After}
          </li>
          <li>{t.pwa.iosStep2}</li>
          <li>{t.pwa.iosStep3}</li>
        </ol>
      </Dialog>
    </div>
  );
}
