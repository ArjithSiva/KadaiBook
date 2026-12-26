import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router';
import {
  Clock,
  Languages,
  MapPin,
  MessageCircle,
  Minus,
  Phone,
  Plus,
  ShoppingBag,
  Store,
} from 'lucide-react';
import { useI18n } from '@/i18n/useI18n';
import { getSupabaseClient } from '@/lib/supabase';
import { formatPaise } from '@/lib/money';
import { haptics } from '@/lib/haptics';
import { buildWhatsAppPublicOrderUrl } from '@/lib/whatsapp';
import { PullToRefresh } from '@/components/PullToRefresh';
import { Input } from '@/components/ui/input';

interface PublicProduct {
  id: string;
  name: string;
  name_ta: string;
  unit: string;
  price_paise: number;
  image_url: string | null;
}

interface PublicShopData {
  name: string;
  slug: string;
  phone: string | null;
  address: string | null;
  hours: string | null;
  language: 'en' | 'ta';
  products: PublicProduct[];
}

export function PublicShopPage() {
  const { shopSlug } = useParams();
  const { locale, toggleLocale, setLocale } = useI18n();

  const [shop, setShop] = useState<PublicShopData | null>(null);
  const [loading, setLoading] = useState(true);
  const [basket, setBasket] = useState<Record<string, number>>({});
  const [note, setNote] = useState('');

  const loadShop = async () => {
    if (!shopSlug) {
      setLoading(false);
      return;
    }
    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.rpc('get_public_shop', {
        p_slug: shopSlug,
      });
      if (error || !data) {
        setShop(null);
      } else {
        const parsed = data as unknown as PublicShopData;
        setShop(parsed);
        if (parsed.language === 'ta' || parsed.language === 'en') {
          setLocale(parsed.language);
        }
      }
    } catch {
      setShop(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    void (async () => {
      if (active) await loadShop();
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shopSlug, setLocale]);

  const updateQty = (productId: string, delta: number) => {
    haptics.step();
    setBasket((prev) => {
      const next = Math.max(0, (prev[productId] ?? 0) + delta);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[productId];
        return copy;
      }
      return { ...prev, [productId]: next };
    });
  };

  const selectedItems = useMemo(() => {
    if (!shop) return [];
    return shop.products
      .filter((p) => (basket[p.id] ?? 0) > 0)
      .map((p) => ({
        id: p.id,
        name: locale === 'ta' && p.name_ta ? p.name_ta : p.name,
        unit: p.unit,
        pricePaise: p.price_paise,
        qty: basket[p.id] ?? 0,
      }));
  }, [shop, basket, locale]);

  const totalPaise = useMemo(
    () => selectedItems.reduce((sum, i) => sum + i.pricePaise * i.qty, 0),
    [selectedItems]
  );

  if (loading) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-background p-6 text-sm text-muted-foreground">
        {locale === 'ta' ? 'கடை பக்கம் ஏற்றப்படுகிறது...' : 'Loading shop page...'}
      </main>
    );
  }

  if (!shop) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-background p-4">
        <section className="w-full max-w-md rounded-lg border border-border bg-card p-6 text-center">
          <Store className="mx-auto h-10 w-10 text-muted-foreground" aria-hidden="true" />
          <h1 className="m-0 mt-3 text-lg font-bold">
            {locale === 'ta' ? 'கடைப் பக்கம் கிடைக்கவில்லை' : 'Shop page unavailable'}
          </h1>
          <p className="m-0 mt-1.5 text-sm text-muted-foreground">
            {locale === 'ta'
              ? 'இந்த இணைப்பு தவறானது அல்லது கடை உரிமையாளர் பொதுப் பக்கத்தை முடக்கியுள்ளார்.'
              : 'This shop link may be incorrect or the owner has turned off the public page.'}
          </p>
        </section>
      </main>
    );
  }

  const waUrl = buildWhatsAppPublicOrderUrl({
    shopName: shop.name,
    shopPhone: shop.phone,
    items: selectedItems,
    customerNote: note,
    locale,
  });

  return (
    <PullToRefresh onRefresh={loadShop} className="min-h-dvh bg-background text-foreground pb-28">
      {/* Header (Obsidian & Saffron) */}
      <header className="border-b border-border bg-card px-4 py-4 pt-[calc(1rem+env(safe-area-inset-top))] text-foreground">
        <div className="mx-auto flex max-w-2xl items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Store className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <h1 className="m-0 truncate text-xl font-extrabold">{shop.name}</h1>
            </div>
            <div className="mt-2 flex flex-col gap-1 text-xs text-muted-foreground">
              {shop.hours && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-primary/80" aria-hidden="true" />
                  <span>{shop.hours}</span>
                </span>
              )}
              {shop.address && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-primary/80" aria-hidden="true" />
                  <span>{shop.address}</span>
                </span>
              )}
              {shop.phone && (
                <a
                  href={`tel:${shop.phone}`}
                  className="kb-selectable inline-flex items-center gap-1.5 text-primary no-underline hover:underline tabular-nums"
                >
                  <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{shop.phone}</span>
                </a>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={toggleLocale}
            className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg border border-border bg-secondary px-2.5 text-xs font-bold text-foreground transition-colors duration-[110ms] hover:border-primary/50 hover:text-primary"
            aria-label="Toggle language"
          >
            <Languages className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{locale === 'ta' ? 'EN' : 'தமிழ்'}</span>
          </button>
        </div>
      </header>

      {/* Public product catalog (zero stock counts, zero cost, zero customer data) */}
      <main className="mx-auto max-w-2xl p-3">
        {shop.products.length === 0 ? (
          <section className="rounded-lg border border-border bg-secondary/40 p-6 text-center text-sm text-muted-foreground">
            {locale === 'ta'
              ? 'இந்த கடையில் இன்னும் பொதுப் பொருட்கள் எதுவும் இல்லை.'
              : 'No products are listed on this public page yet.'}
          </section>
        ) : (
          <ul className="m-0 list-none divide-y divide-border overflow-hidden rounded-lg border border-border bg-card p-0">
            {shop.products.map((p) => {
              const qty = basket[p.id] ?? 0;
              return (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-3 px-3 py-3"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    {p.image_url ? (
                      <img
                        src={p.image_url}
                        alt={locale === 'ta' && p.name_ta ? p.name_ta : p.name}
                        loading="lazy"
                        draggable={false}
                        className="h-14 w-14 shrink-0 rounded-md border border-border object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md border border-border bg-secondary text-muted-foreground">
                        <ShoppingBag className="h-5 w-5" aria-hidden="true" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="truncate font-bold">
                        {locale === 'ta' && p.name_ta ? p.name_ta : p.name}
                      </div>
                      {locale === 'ta' ? (
                        <div className="truncate text-xs text-muted-foreground">{p.name}</div>
                      ) : p.name_ta ? (
                        <div className="truncate text-xs text-muted-foreground">{p.name_ta}</div>
                      ) : null}
                      <div className="mt-0.5 text-sm font-extrabold text-primary tabular-nums">
                        {formatPaise(p.price_paise)}
                        <span className="text-xs font-normal text-muted-foreground">/{p.unit}</span>
                      </div>
                    </div>
                  </div>

                  {/* Stepper */}
                  <div className="flex shrink-0 items-center gap-1.5">
                    {qty > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() => updateQty(p.id, -1)}
                          aria-label={`Remove one ${p.name}`}
                          className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-border bg-background text-foreground transition-transform duration-[100ms] active:scale-[0.96]"
                        >
                          <Minus className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <span className="w-6 text-center text-sm font-bold tabular-nums">
                          {qty}
                        </span>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => updateQty(p.id, 1)}
                      aria-label={`Add ${p.name}`}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-primary bg-primary text-primary-foreground transition-transform duration-[100ms] active:scale-[0.96]"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {selectedItems.length > 0 && (
          <div className="mt-3">
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                locale === 'ta'
                  ? 'உங்கள் பெயர் / டெலிவரி குறிப்பு (விருப்பம்)'
                  : 'Your name or delivery note (optional)'
              }
            />
          </div>
        )}
      </main>

      {/* Fixed WhatsApp Order Bar */}
      {selectedItems.length > 0 && (
        <div className="fixed right-0 bottom-0 left-0 z-30 border-t border-border bg-background p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold uppercase text-muted-foreground tabular-nums">
                {selectedItems.reduce((s, i) => s + i.qty, 0)}{' '}
                {locale === 'ta' ? 'பொருட்கள்' : 'items'}
              </div>
              <div className="text-lg font-extrabold tabular-nums">
                {formatPaise(totalPaise)}
              </div>
            </div>
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-12 items-center gap-2 rounded-lg bg-kb-pay px-4 text-sm font-extrabold text-kb-pay-foreground no-underline transition-transform duration-[110ms] hover:brightness-105 active:scale-[0.97]"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              <span>
                {locale === 'ta' ? 'WhatsApp-இல் ஆர்டர்' : 'Send order on WhatsApp'}
              </span>
            </a>
          </div>
        </div>
      )}
    </PullToRefresh>
  );
}
