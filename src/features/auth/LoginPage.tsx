import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  Languages,
  Moon,
  Printer,
  Sun,
  WifiOff,
} from 'lucide-react';
import { useAuth } from './AuthContext';
import { useI18n } from '@/i18n/useI18n';
import { useTheme } from '@/lib/theme';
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
      <rect width="64" height="64" rx="14" fill="#0F5C46" />
      <rect x="14" y="12" width="36" height="40" rx="5" fill="#FFFFFF" />
      <rect x="20" y="20" width="24" height="5" rx="2.5" fill="#0F5C46" />
      <rect x="20" y="29" width="18" height="4" rx="2" fill="#B6C8C0" />
      <rect x="20" y="38" width="24" height="8" rx="3" fill="#F2B705" />
    </svg>
  );
}

export function LoginPage() {
  const { t, toggleLocale } = useI18n();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { user, membership, loading, signIn, signUp } = useAuth();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/billing';

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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
    { icon: WifiOff, label: t.screens.login.featureOffline },
    { icon: Languages, label: t.screens.login.featureBilingual },
    { icon: Printer, label: t.screens.login.featureUpiPrint },
    { icon: BookOpen, label: t.screens.login.featureCreditPublic },
  ];

  return (
    <div className="grid min-h-dvh bg-background text-foreground lg:grid-cols-2">
      {/* Left panel: Desktop/tablet brand showcase & static HTML/CSS receipt mockup */}
      <aside className="relative hidden overflow-hidden border-r border-white/10 bg-[#0B4635] text-white lg:flex lg:flex-col lg:justify-between lg:p-10 xl:p-14">
        {/* Subtle crisp ledger grid background (zero images/bloat) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.22) 1px, transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full bg-[#178263]/40 blur-3xl"
        />

        {/* Wordmark */}
        <div className="relative z-10 flex items-center gap-3">
          <BrandMark className="h-10 w-10 shrink-0 rounded-lg border border-white/20" />
          <span className="text-2xl font-extrabold tracking-tight">{t.appName}</span>
        </div>

        {/* Headline, feature highlights & mini receipt mockup */}
        <div className="relative z-10 my-8 flex flex-col gap-6">
          <div className="max-w-lg">
            <h1 className="m-0 text-3xl font-extrabold leading-tight tracking-tight xl:text-4xl">
              {t.screens.login.heroTagline}
            </h1>
            <p className="m-0 mt-3 text-base leading-relaxed text-[#D7EAE0]">
              {t.screens.login.heroSubtitle}
            </p>
          </div>

          <ul className="m-0 grid max-w-lg list-none grid-cols-2 gap-2.5 p-0">
            {features.map(({ icon: Icon, label }) => (
              <li
                key={label}
                className="flex items-center gap-2 rounded-lg border border-white/15 bg-white/10 px-3 py-2.5 text-xs font-semibold text-white"
              >
                <Icon className="h-4 w-4 shrink-0 text-[#F2B705]" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </li>
            ))}
          </ul>

          {/* Static HTML/CSS mini shop receipt mockup */}
          <div className="max-w-sm rounded-xl border border-white/15 bg-white p-4 text-[#14201B]">
            <div className="flex items-start justify-between gap-2 border-b border-dashed border-[#C9D8D1] pb-2.5">
              <div>
                <div className="text-sm font-extrabold">Sri Lakshmi Stores</div>
                <div className="text-[11px] font-medium text-[#42564E] tabular-nums">
                  {t.screens.login.receiptSampleMeta}
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#E6F2EC] px-2 py-0.5 text-[10px] font-bold text-[#0F5C46]">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                UPI
              </span>
            </div>

            <div className="my-2.5 flex flex-col gap-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span>Ponni Rice (2 kg)</span>
                <span className="font-semibold tabular-nums">₹124.00</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>Toor Dal (1 kg)</span>
                <span className="font-semibold tabular-nums">₹145.00</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>Groundnut Oil (1 L)</span>
                <span className="font-semibold tabular-nums">₹190.00</span>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-dashed border-[#C9D8D1] pt-2.5">
              <span className="text-[11px] font-bold uppercase text-[#42564E]">Total</span>
              <span className="text-lg font-extrabold text-[#0F5C46] tabular-nums">₹459.00</span>
            </div>

            <div className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-[#EEF5F1] py-1.5 text-[11px] font-bold text-[#0F5C46]">
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.screens.login.receiptOfflineBadge}</span>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-[#C7DED2]">
          {t.screens.login.footer}
        </div>
      </aside>

      {/* Right panel: Sign-in / sign-up form */}
      <main className="flex min-h-dvh flex-col justify-between p-4 sm:p-6 lg:p-10">
        {/* Top utility controls: Brand (mobile only) + Language & Theme toggles */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 lg:invisible">
            <BrandMark className="h-8 w-8 shrink-0" />
            <span className="text-lg font-extrabold text-primary">{t.appName}</span>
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
        <div className="mx-auto my-auto w-full max-w-md py-6">
          {/* Compact mobile tagline chip (keeps inputs above the fold on 360px phones) */}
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
                  type="email"
                  autoComplete="email"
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
                  className="flex items-start gap-2 rounded-md border border-kb-due/40 bg-kb-due-surface p-2.5 text-xs font-medium text-kb-due"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              {notice && (
                <div
                  role="status"
                  className="rounded-md border border-kb-ok/30 bg-kb-ok-surface p-2.5 text-xs font-medium text-kb-ok"
                >
                  {notice}
                </div>
              )}

              <Button type="submit" disabled={submitting} className="mt-1 w-full">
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
        </div>

        {/* Minimal footer */}
        <footer className="text-center text-xs text-muted-foreground lg:hidden">
          {t.screens.login.footer}
        </footer>
      </main>
    </div>
  );
}
