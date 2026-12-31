import { useEffect, useState } from 'react';
import { Check, Copy, MessageCircle, Share2, Shield, Sparkles, WifiOff } from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { useI18n } from '@/i18n/useI18n';
import { getShopDb } from '@/lib/db';
import { getSupabaseClient } from '@/lib/supabase';
import {
  buildLocalOfferDraft,
  buildOfferWhatsAppUrl,
  FESTIVAL_PRESETS,
  type OfferDraftPublicProduct,
} from '@/lib/ai';
import { formatPaise } from '@/lib/money';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function OfferDraftPage() {
  const { membership, isOwner, shop } = useAuth();
  const { t, locale } = useI18n();
  const tx = t.offers;

  const shopId = membership?.shopId ?? null;

  // Strictly public-field-only catalog list
  const [products, setProducts] = useState<OfferDraftPublicProduct[]>([]);
  const [catalogSource, setCatalogSource] = useState<'live' | 'offline' | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  const [occasion, setOccasion] = useState<string>(FESTIVAL_PRESETS[0].en);
  const [customOccasion, setCustomOccasion] = useState('');
  const [lang, setLang] = useState<'ta' | 'en' | 'bilingual'>('bilingual');
  const [promoNote, setPromoNote] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [draftText, setDraftText] = useState('');
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [isOnline, setIsOnline] = useState(
    () => (typeof navigator === 'undefined' ? true : navigator.onLine)
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Reset shop-scoped selection, catalog, and draft whenever shopId changes
  useEffect(() => {
    setProducts([]);
    setSelectedIds([]);
    setDraftText('');
    setNotice(null);
    setError(null);
    setCatalogSource(null);
    setCopied(false);

    if (!shopId || !isOwner) return;

    let cancelled = false;
    setLoadingCatalog(true);

    const projectPublicProducts = (
      rows: readonly OfferDraftPublicProduct[]
    ): OfferDraftPublicProduct[] =>
      rows.map((p) => ({
        id: p.id,
        name: p.name,
        name_ta: p.name_ta,
        unit: p.unit,
        price_paise: p.price_paise,
      }));

    const loadOfflineCatalog = async () => {
      try {
        const db = getShopDb(shopId);
        const cached = await db.products
          .where('shop_id')
          .equals(shopId)
          .filter((p) => p.is_active === true)
          .toArray();
        cached.sort((a, b) => a.name.localeCompare(b.name));
        if (!cancelled) {
          setProducts(projectPublicProducts(cached));
          setCatalogSource('offline');
        }
      } catch {
        if (!cancelled) {
          setProducts([]);
          setCatalogSource('offline');
        }
      } finally {
        if (!cancelled) setLoadingCatalog(false);
      }
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      void loadOfflineCatalog();
      return () => {
        cancelled = true;
      };
    }

    const supabase = getSupabaseClient();
    supabase
      .from('products')
      .select('id, name, name_ta, unit, price_paise')
      .eq('shop_id', shopId)
      .eq('is_active', true)
      .order('name', { ascending: true })
      .then(({ data, error: fetchErr }) => {
        if (cancelled) return;
        if (fetchErr || !data) {
          void loadOfflineCatalog();
          return;
        }
        setProducts(projectPublicProducts(data));
        setCatalogSource('live');
        setLoadingCatalog(false);
      });

    return () => {
      cancelled = true;
    };
  }, [shopId, isOwner]);

  if (!isOwner) {
    return (
      <section className="mx-auto max-w-md rounded-lg border border-kb-warn/40 bg-kb-warn-surface p-5">
        <div className="flex items-center gap-2 font-bold text-kb-warn">
          <Shield className="h-5 w-5" aria-hidden="true" />
          <span>{t.roles.ownerOnlyTitle}</span>
        </div>
        <p className="m-0 mt-2 text-sm">{tx.ownerOnlyBody}</p>
      </section>
    );
  }

  const toggleProduct = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 6) return prev;
      return [...prev, id];
    });
  };

  const activeOccasion =
    occasion === 'Custom Occasion'
      ? customOccasion.trim() || tx.defaultOccasion
      : occasion;

  const buildLocalDraft = (): string => {
    const picked = products.filter((p) => selectedIds.includes(p.id));
    return buildLocalOfferDraft({
      shop: {
        name: shop?.name ?? 'KadaiBook Shop',
        slug: shop?.slug ?? null,
        hours: shop?.hours ?? null,
        address: shop?.address ?? null,
        public_page_on: shop?.public_page_on ?? false,
      },
      occasion: activeOccasion,
      language: lang,
      products: picked,
      promoNote: promoNote.trim() || undefined,
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
    });
  };

  const handleGenerate = async () => {
    if (!shopId || selectedIds.length === 0) {
      setError(tx.selectProductsError);
      return;
    }

    setError(null);
    setNotice(null);
    setCopied(false);

    // Offline-first: generate strictly locally with zero blocking network call
    if (!isOnline) {
      setDraftText(buildLocalDraft());
      setNotice(tx.offlineDraftNotice);
      return;
    }

    setGenerating(true);
    try {
      const supabase = getSupabaseClient();
      const { data, error: fnErr } = await supabase.functions.invoke('offer-draft', {
        body: {
          shop_id: shopId,
          occasion: activeOccasion,
          language: lang,
          promo_note: promoNote.trim() || undefined,
          items: selectedIds.map((product_id) => ({ product_id })),
        },
      });

      if (fnErr) {
        setDraftText(buildLocalDraft());
        setNotice(tx.aiNotConfiguredNotice);
        return;
      }

      const res = data as {
        configured?: boolean;
        message?: string;
        draft?: string;
      } | null;

      if (res?.configured === false || !res?.draft) {
        setDraftText(buildLocalDraft());
        setNotice(res?.message ?? tx.aiNotConfiguredNotice);
        return;
      }

      setDraftText(res.draft);
    } catch {
      setDraftText(buildLocalDraft());
      setNotice(tx.aiUnavailableNotice);
    } finally {
      setGenerating(false);
    }
  };

  const handleShare = async () => {
    const text = draftText.trim();
    if (!text) return;
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch {
        // Fallback to wa.me below
      }
    }
    window.open(buildOfferWhatsAppUrl(text), '_blank', 'noopener,noreferrer');
  };

  const handleCopy = async () => {
    const text = draftText.trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="m-0 text-xl font-bold">{tx.title}</h1>
          <p className="m-0 text-xs text-muted-foreground">{tx.subtitle}</p>
        </div>

        {catalogSource === 'offline' && (
          <Badge variant="warn" className="gap-1">
            <WifiOff className="h-3 w-3" aria-hidden="true" />
            <span>{tx.offlineCatalogBadge}</span>
          </Badge>
        )}
      </div>

      {/* Occasion presets */}
      <section className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
        <div className="text-xs font-bold uppercase text-muted-foreground">
          {tx.stepOccasion}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {FESTIVAL_PRESETS.map((p) => (
            <Button
              key={p.id}
              size="sm"
              variant={occasion === p.en ? 'primary' : 'outline'}
              onClick={() => setOccasion(p.en)}
            >
              {locale === 'ta' ? p.ta : p.en}
            </Button>
          ))}
        </div>
        {occasion === 'Custom Occasion' && (
          <Input
            value={customOccasion}
            onChange={(e) => setCustomOccasion(e.target.value)}
            placeholder={tx.customOccasionPlaceholder}
            className="mt-1"
          />
        )}

        <div className="mt-2 text-xs font-bold uppercase text-muted-foreground">
          {tx.stepLanguage}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={lang === 'ta' ? 'primary' : 'outline'}
            onClick={() => setLang('ta')}
          >
            {tx.langTamil}
          </Button>
          <Button
            size="sm"
            variant={lang === 'en' ? 'primary' : 'outline'}
            onClick={() => setLang('en')}
          >
            {tx.langEnglish}
          </Button>
          <Button
            size="sm"
            variant={lang === 'bilingual' ? 'primary' : 'outline'}
            onClick={() => setLang('bilingual')}
          >
            {tx.langBilingual}
          </Button>
        </div>
        <Input
          value={promoNote}
          onChange={(e) => setPromoNote(e.target.value)}
          placeholder={tx.promoNotePlaceholder}
        />
      </section>

      {/* Pick 1-6 products */}
      <section className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase text-muted-foreground">
            {tx.stepProducts} ({selectedIds.length}/6)
          </span>
        </div>

        {!loadingCatalog && products.length === 0 ? (
          <p className="m-0 py-3 text-xs text-muted-foreground">{tx.offlineEmptyCatalog}</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {products.map((p) => {
              const active = selectedIds.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => toggleProduct(p.id)}
                  className={`min-h-10 rounded-md border px-3 text-xs font-semibold tabular-nums transition-colors duration-[110ms] ${
                    active
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-background text-foreground hover:bg-secondary'
                  }`}
                >
                  {locale === 'ta' && p.name_ta ? p.name_ta : p.name} ({formatPaise(p.price_paise)})
                </button>
              );
            })}
          </div>
        )}

        <Button
          onClick={() => void handleGenerate()}
          disabled={generating || selectedIds.length === 0}
          className="mt-2 self-start"
        >
          {isOnline ? (
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          ) : (
            <WifiOff className="h-4 w-4" aria-hidden="true" />
          )}
          <span>
            {generating
              ? tx.generating
              : isOnline
                ? tx.generateButton
                : tx.generateOfflineButton}
          </span>
        </Button>
      </section>

      {notice && (
        <div className="rounded-md border border-kb-warn/40 bg-kb-warn-surface p-2.5 text-xs font-semibold text-kb-warn">
          {notice}
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="rounded-md border border-kb-due/40 bg-kb-due-surface p-2.5 text-xs font-semibold text-kb-due"
        >
          {error}
        </div>
      )}

      {/* Mandatory Edit & Preview before sharing (never writes back to catalog) */}
      {draftText && (
        <section className="flex flex-col gap-3 rounded-lg border border-primary/35 bg-secondary/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold uppercase text-primary">{tx.stepPreview}</div>
            <span className="text-[11px] text-muted-foreground">{tx.previewHint}</span>
          </div>
          <textarea
            rows={7}
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            className="w-full rounded-md border border-input bg-background p-3 text-sm leading-relaxed"
            aria-label={tx.previewAriaLabel}
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="pay" onClick={() => void handleShare()}>
              <Share2 className="h-4 w-4" aria-hidden="true" />
              <span>{tx.shareButton}</span>
            </Button>
            <Button variant="outline" onClick={() => void handleCopy()}>
              {copied ? (
                <Check className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{copied ? tx.copiedButton : tx.copyButton}</span>
            </Button>
            <a
              href={buildOfferWhatsAppUrl(draftText)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-12 items-center gap-2 rounded-md border border-border bg-background px-4 text-sm font-semibold text-foreground no-underline hover:bg-secondary"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              <span>{tx.openWaMe}</span>
            </a>
          </div>
        </section>
      )}
    </div>
  );
}
