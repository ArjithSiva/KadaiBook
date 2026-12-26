import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router';
import { AlertCircle, Store } from 'lucide-react';
import { useAuth } from './AuthContext';
import { useI18n } from '@/i18n/useI18n';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function LoginPage() {
  const { t, locale, toggleLocale } = useI18n();
  const { user, membership, loading, signIn, signUp } = useAuth();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/billing';

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
      setError(
        locale === 'ta'
          ? 'சரியான மின்னஞ்சல் மற்றும் குறைந்தது 6 எழுத்து கடவுச்சொல் தேவை.'
          : 'Enter a valid email and a password of at least 6 characters.'
      );
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signin') {
        await signIn(email, password);
      } else {
        await signUp(email, password);
        setNotice(
          locale === 'ta'
            ? 'கணக்கு உருவாக்கப்பட்டது. மின்னஞ்சல் உறுதிப்படுத்தல் தேவைப்பட்டால் இன்பாக்ஸைச் சரிபார்க்கவும்.'
            : 'Account created. Check your inbox if email confirmation is required, then sign in.'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-primary">
          <Store className="h-7 w-7" aria-hidden="true" />
          <span className="text-xl font-extrabold">{t.appName}</span>
        </div>
        <Button variant="outline" size="sm" onClick={toggleLocale}>
          {t.actions.switchLanguage}
        </Button>
      </div>

      <section className="rounded-lg border border-border bg-card p-5">
        <h1 className="m-0 text-xl font-bold">
          {mode === 'signin'
            ? t.screens.login.title
            : locale === 'ta'
              ? 'புதிய கணக்கு உருவாக்கவும்'
              : 'Create your account'}
        </h1>
        <p className="m-0 mt-1 text-sm text-muted-foreground">
          {locale === 'ta'
            ? 'கடை உரிமையாளர் மற்றும் ஊழியர்கள் உள்நுழையவும்.'
            : 'Sign in with your shop owner or staff email.'}
        </p>

        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm font-semibold">
            <span>{locale === 'ta' ? 'மின்னஞ்சல்' : 'Email'}</span>
            <Input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@example.com"
            />
          </label>

          <label className="flex flex-col gap-1 text-sm font-semibold">
            <span>{locale === 'ta' ? 'கடவுச்சொல்' : 'Password'}</span>
            <Input
              type="password"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••"
            />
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
              ? locale === 'ta'
                ? 'காத்திருக்கவும்...'
                : 'Please wait...'
              : mode === 'signin'
                ? locale === 'ta'
                  ? 'உள்நுழை'
                  : 'Sign in'
                : locale === 'ta'
                  ? 'கணக்கு உருவாக்கு'
                  : 'Create account'}
          </Button>
        </form>

        <div className="mt-4 border-t border-border pt-3 text-center text-sm">
          <button
            type="button"
            onClick={() => {
              setMode((m) => (m === 'signin' ? 'signup' : 'signin'));
              setError(null);
              setNotice(null);
            }}
            className="font-semibold text-primary underline"
          >
            {mode === 'signin'
              ? locale === 'ta'
                ? 'புதிய கடையா? கணக்கு உருவாக்கவும்'
                : 'New shop? Create an account'
              : locale === 'ta'
                ? 'ஏற்கனவே கணக்கு உள்ளதா? உள்நுழையவும்'
                : 'Already have an account? Sign in'}
          </button>
        </div>
      </section>
    </main>
  );
}
