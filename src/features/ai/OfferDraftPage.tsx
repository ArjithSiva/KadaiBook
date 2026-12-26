import { useEffect, useState } from 'react';
import { MessageCircle, Share2, Shield, Sparkles } from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { useI18n } from '@/i18n/useI18n';
import { getSupabaseClient } from '@/lib/supabase';
import { buildOfferWhatsAppUrl, FESTIVAL_PRESETS } from '@/lib/ai';
import { formatPaise } from '@/lib/money';
import type { Database } from '@/lib/database.types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type ProductRow = Database['public']['Tables']['products']['Row'];

export function OfferDraftPage() {
  const { membership, isOwner, shop } = useAuth();
  const { t, locale } = useI18n();

  const [products, setProducts] = useState<ProductRow[]>([]);
  const [occasion, setOccasion] = useState<string>(FESTIVAL_PRESETS[0].en);
  const [customOccasion, setCustomOccasion] = useState('');
  const [lang, setLang] = useState<'ta' | 'en' | 'bilingual'>('bilingual');
  const [promoNote, setPromoNote] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [draftText, setDraftText] = useState('');
  const [generating, setGenerating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!membership || !isOwner) return;
    const supabase = getSupabaseClient();
    supabase
      .from('products')
      .select('*')
      .eq('shop_id', membership.shopId)
      .eq('is_active', true)
      .order('name', { ascending: true })
      .then(({ data }) => {
        if (data) setProducts(data);
      });
  }, [membership, isOwner]);

  if (!isOwner) {
    return (
      <section className="mx-auto max-w-md rounded-lg border border-kb-warn/40 bg-kb-warn-surface p-5">
        <div className="flex items-center gap-2 font-bold text-kb-warn">
          <Shield className="h-5 w-5" aria-hidden="true" />
          <span>{t.roles.ownerOnlyTitle}</span>
        </div>
        <p className="m-0 mt-2 text-sm">
          Offer &amp; festival WhatsApp post drafts are only available to the shop owner.
        </p>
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

  const activeOccasion = occasion === 'Custom Occasion' ? customOccasion.trim() || 'Special Offer' : occasion;

  const buildLocalFallbackDraft = (): string => {
    const picked = products.filter((p) => selectedIds.includes(p.id));
    const lines = [
      `*${shop?.name ?? 'KadaiBook Shop'} — ${activeOccasion}*`,
      '',
      ...picked.map(
        (p) => `• ${lang === 'ta' && p.name_ta ? p.name_ta : p.name}: ${formatPaise(p.price_paise)}/${p.unit}`
      ),
    ];
    if (promoNote.trim()) lines.push('', promoNote.trim());
    if (shop?.hours) lines.push('', `Hours: ${shop.hours}`);
    if (shop?.address) lines.push(shop.address);
    if (shop?.public_page_on && shop?.slug) {
      lines.push('', `Order: ${window.location.origin}/s/${shop.slug}`);
    }
    return lines.join('\n');
  };

  const handleGenerate = async () => {
    if (!membership || selectedIds.length === 0) {
      setError('Select 1 to 6 products first.');
      return;
    }
    setGenerating(true);
    setError(null);
    setNotice(null);
    try {
      const supabase = getSupabaseClient();
      const { data, error: fnErr } = await supabase.functions.invoke('offer-draft', {
        body: {
          shop_id: membership.shopId,
          occasion: activeOccasion,
          language: lang,
          promo_note: promoNote.trim() || undefined,
          items: selectedIds.map((product_id) => ({ product_id })),
        },
      });

      if (fnErr) {
        setDraftText(buildLocalFallbackDraft());
        setNotice(
          'Groq is not configured yet (set GROQ_API_KEY in Supabase secrets). Created a clean editable template draft below.'
        );
        return;
      }

      const res = data as {
        configured?: boolean;
        message?: string;
        draft?: string;
      } | null;

      if (res?.configured === false || !res?.draft) {
        setDraftText(buildLocalFallbackDraft());
        setNotice(
          res?.message ??
            'Groq is not configured yet. Edit the template draft below before sharing.'
        );
        return;
      }

      setDraftText(res.draft);
    } catch {
      setDraftText(buildLocalFallbackDraft());
      setNotice('Groq edge function unavailable — edit the template draft below before sharing.');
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

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <div>
        <h1 className="m-0 text-xl font-bold">
          {locale === 'ta' ? 'சலுகை & விழா WhatsApp பதிவுகள்' : 'Offer & Festival Post Drafts'}
        </h1>
        <p className="m-0 text-xs text-muted-foreground">
          Owner only · Never overwrites catalog prices · Never includes cost price, stock counts, or customer data.
        </p>
      </div>

      {/* Occasion presets */}
      <section className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
        <div className="text-xs font-bold uppercase text-muted-foreground">
          1. Occasion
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
            placeholder="e.g. Monthly Rice Combo"
            className="mt-1"
          />
        )}

        <div className="mt-2 text-xs font-bold uppercase text-muted-foreground">
          2. Language &amp; optional promo note
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={lang === 'ta' ? 'primary' : 'outline'}
            onClick={() => setLang('ta')}
          >
            தமிழ்
          </Button>
          <Button
            size="sm"
            variant={lang === 'en' ? 'primary' : 'outline'}
            onClick={() => setLang('en')}
          >
            English
          </Button>
          <Button
            size="sm"
            variant={lang === 'bilingual' ? 'primary' : 'outline'}
            onClick={() => setLang('bilingual')}
          >
            Bilingual
          </Button>
        </div>
        <Input
          value={promoNote}
          onChange={(e) => setPromoNote(e.target.value)}
          placeholder="Optional note (e.g. Free delivery within 2 km today!)"
        />
      </section>

      {/* Pick 1-6 products */}
      <section className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase text-muted-foreground">
            3. Pick 1–6 products ({selectedIds.length}/6)
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {products.map((p) => {
            const active = selectedIds.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => toggleProduct(p.id)}
                className={`min-h-10 rounded-md border px-3 text-xs font-semibold transition-colors duration-[110ms] ${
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

        <Button
          onClick={() => void handleGenerate()}
          disabled={generating || selectedIds.length === 0}
          className="mt-2 self-start"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>{generating ? 'Drafting...' : 'Generate WhatsApp draft'}</span>
        </Button>
      </section>

      {notice && (
        <div className="rounded-md border border-kb-warn/40 bg-kb-warn-surface p-2.5 text-xs font-semibold text-kb-warn">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-md border border-kb-due/40 bg-kb-due-surface p-2.5 text-xs font-semibold text-kb-due">
          {error}
        </div>
      )}

      {/* Mandatory Edit & Preview before sharing */}
      {draftText && (
        <section className="flex flex-col gap-3 rounded-lg border border-primary/30 bg-secondary/40 p-4">
          <div className="text-xs font-bold uppercase text-primary">
            4. Edit &amp; Preview before sharing
          </div>
          <textarea
            rows={7}
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            className="w-full rounded-md border border-input bg-background p-3 text-sm leading-relaxed"
            aria-label="Edit WhatsApp offer draft"
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="pay" onClick={() => void handleShare()}>
              <Share2 className="h-4 w-4" aria-hidden="true" />
              <span>Share to WhatsApp</span>
            </Button>
            <a
              href={buildOfferWhatsAppUrl(draftText)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-12 items-center gap-2 rounded-md border border-border bg-background px-4 text-sm font-semibold text-foreground no-underline hover:bg-secondary"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              <span>Open wa.me</span>
            </a>
          </div>
        </section>
      )}
    </div>
  );
}
