import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { AlertCircle, Store } from 'lucide-react';
import { useAuth } from './AuthContext';
import { useI18n } from '@/i18n/useI18n';
import { getSupabaseClient } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

function toSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export function SetupPage() {
  const { user, membership, loading, refreshShop, signOut } = useAuth();
  const { locale, t } = useI18n();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [upiId, setUpiId] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [language, setLanguage] = useState<'en' | 'ta'>(locale);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!loading && !user) {
    return <Navigate to="/login" replace />;
  }
  if (!loading && membership) {
    return <Navigate to="/billing" replace />;
  }

  const handleNameChange = (val: string) => {
    setName(val);
    if (!slug || slug === toSlug(name)) {
      setSlug(toSlug(val));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanSlug = toSlug(slug || name);
    if (name.trim().length < 2) {
      setError('Shop name is required.');
      return;
    }
    if (cleanSlug.length < 3) {
      setError('Shop link slug must be at least 3 letters or numbers.');
      return;
    }

    setSubmitting(true);
    try {
      const supabase = getSupabaseClient();
      const { data: createdShop, error: rpcErr } = await supabase.rpc(
        'create_shop_with_owner',
        {
          p_name: name.trim(),
          p_slug: cleanSlug,
          ...(upiId.trim() ? { p_upi_id: upiId.trim() } : {}),
          p_language: language,
        }
      );
      if (rpcErr) throw rpcErr;

      if (createdShop && (phone.trim() || address.trim())) {
        await supabase
          .from('shops')
          .update({
            phone: phone.trim() || null,
            address: address.trim() || null,
          })
          .eq('id', createdShop.id);
      }

      await refreshShop();
      navigate('/billing', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create shop');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-4 p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-primary">
          <Store className="h-6 w-6" aria-hidden="true" />
          <span className="text-lg font-extrabold">{t.appName}</span>
        </div>
        <Button variant="ghost" size="sm" onClick={() => void signOut()}>
          Sign out
        </Button>
      </div>

      <section className="rounded-lg border border-border bg-card p-5">
        <h1 className="m-0 text-xl font-bold">{t.screens.setup.title}</h1>
        <p className="m-0 mt-1 text-sm text-muted-foreground">
          {t.screens.setup.body}
        </p>

        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm font-semibold">
            <span>Shop name *</span>
            <Input
              required
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder="Sri Lakshmi Stores"
            />
          </label>

          <label className="flex flex-col gap-1 text-sm font-semibold">
            <span>Shop URL slug *</span>
            <Input
              required
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="sri-lakshmi-stores"
            />
            <span className="text-xs font-normal text-muted-foreground">
              Public page link: /s/{toSlug(slug || name) || 'your-shop'}
            </span>
          </label>

          <label className="flex flex-col gap-1 text-sm font-semibold">
            <span>UPI ID (for QR payments)</span>
            <Input
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="shopname@upi"
            />
          </label>

          <label className="flex flex-col gap-1 text-sm font-semibold">
            <span>Phone</span>
            <Input
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="98401 23456"
            />
          </label>

          <label className="flex flex-col gap-1 text-sm font-semibold">
            <span>Address</span>
            <Input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="12 South Car Street, Madurai"
            />
          </label>

          <div className="flex flex-col gap-1 text-sm font-semibold">
            <span>Default language</span>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant={language === 'en' ? 'primary' : 'outline'}
                onClick={() => setLanguage('en')}
              >
                English
              </Button>
              <Button
                variant={language === 'ta' ? 'primary' : 'outline'}
                onClick={() => setLanguage('ta')}
              >
                தமிழ்
              </Button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-kb-due/40 bg-kb-due-surface p-2.5 text-xs font-medium text-kb-due"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <Button type="submit" variant="pay" disabled={submitting} className="mt-1 w-full">
            {submitting ? 'Creating shop...' : 'Create shop & start billing'}
          </Button>
        </form>
      </section>
    </main>
  );
}
