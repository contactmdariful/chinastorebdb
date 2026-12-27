import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import CallButton from '@/components/landing/v2/CallButton';
import { useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, Phone, Truck } from 'lucide-react';
import { landingApi, type LandingSettings } from '@/lib/landingPages';
import { useProduct } from '@/hooks/useProducts';
import { usePackageProducts } from '@/hooks/usePackageProducts';
import { useFreeDelivery } from '@/hooks/useSettings';
import { trackMetaEventOnce, claimEarlyProductView } from '@/lib/metaPixel';
import { trackAd } from '@/lib/trackingHub';
import { bnTaka, enTaka } from '@/lib/bnNumber';
import { isV2 } from '@/lib/lp/model';
import { startEngagement } from '@/lib/lp/engagement';
import Render, { goOrder } from '@/components/landing/v2/Render';
import InlineOrder from '@/components/landing/v2/InlineOrder';
import CustomHtmlFrame from '@/components/landing/CustomHtmlFrame';
import { setHomeLandingSlug } from '@/lib/landingSlug';
import Layout from '@/components/layout/Layout';
import NotFound from './NotFound';

// The same chat button as the rest of the site (WhatsApp + Call), numbers from Admin → Footer settings.
const SiteChatButton = lazy(() => import('@/components/common/WhatsAppFloatingButton'));

function setMeta(name: string, content: string | null, attr: 'name' | 'property' = 'name') {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${name}"]`);
  if (!content) { el?.remove(); return; }
  if (!el) { el = document.createElement('meta'); el.setAttribute(attr, name); document.head.appendChild(el); }
  el.setAttribute('content', content);
}

type LandingData = Awaited<ReturnType<typeof landingApi.get>>;

/** The page data the server wrote into the HTML (live pages), so the page draws without a request. */
function inlineData(slug: string): LandingData | undefined {
  try {
    const raw = document.getElementById('__LP_BOOTSTRAP__')?.textContent;
    if (!raw) return undefined;
    const d = JSON.parse(raw) as LandingData;
    return d?.page?.slug === slug ? d : undefined;
  } catch { return undefined; }
}

/** Public landing page: /lp/:slug, or "/" (`home`). No site header or footer; the order form sits inside the page. */
export default function LandingPage({ home = false }: { home?: boolean }) {
  const { slug = '' } = useParams<{ slug: string }>();
  return home ? <HomeLanding /> : <LandingView key={slug} slug={slug} />;
}

/** The server wrote the home page's data into the HTML; without it (in-app navigation, dev) ask which page it is. */
function homeInline(): LandingData | undefined {
  try {
    const d = JSON.parse(document.getElementById('__LP_BOOTSTRAP__')?.textContent || 'null');
    return d?.home && d.page?.slug ? d : undefined;
  } catch { return undefined; }
}

function HomeLanding() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['landing-home'], initialData: homeInline, staleTime: 60_000, retry: 1,
    queryFn: async () => {
      const res = await landingApi.home();
      if (res.page) qc.setQueryData(['landing-page', res.page.slug], res);
      return res;
    },
  });
  const slug = data?.page?.slug ?? null;
  // Set during render: the order form inside must see it from its first effect.
  setHomeLandingSlug(slug);
  if (slug) return <LandingView key={slug} slug={slug} />;
  if (isLoading) return <div className="min-h-screen bg-white" />;
  return (
    <Layout>
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-4 text-center">
        <h1 className="text-2xl font-bold">শীঘ্রই আসছে</h1>
        <p className="text-muted-foreground">আমাদের অফার পেজ প্রস্তুত হচ্ছে।</p>
      </div>
    </Layout>
  );
}

function LandingView({ slug }: { slug: string }) {
  const { data, isLoading, isError } = useQuery({ queryKey: ['landing-page', slug], queryFn: () => landingApi.get(slug), initialData: () => inlineData(slug), staleTime: 60_000, retry: false });
  const page = data?.page;
  const settings = data?.settings;
  const { data: product } = useProduct(data?.product?.slug || '');
  const packages = usePackageProducts(data?.products ?? [], data?.page?.product_id);
  // What the buyer is ordering: the chosen package, else the page's product. Page text and tracking stay on the latter.
  const chosen: typeof product = packages.selected ?? product;
  const freeDelivery = useFreeDelivery(chosen?.free_shipping);
  const [barVisible, setBarVisible] = useState(true);
  const simpleBar = packages.options.length > 1 || data?.page?.content?.theme?.font === 'lalsalu';
  const viewed = useRef('');

  const lalSalu = data?.page?.content?.theme?.font === 'lalsalu';
  useEffect(() => {
    if (!lalSalu) return;
    document.body.classList.add('lp-lalsalu');
    return () => document.body.classList.remove('lp-lalsalu');
  }, [lalSalu]);

  useEffect(() => {
    if (!page) return;
    const prev = document.title;
    document.title = page.seo_title || page.title;
    setMeta('description', page.seo_description);
    setMeta('robots', page.noindex || !page.live ? 'noindex,nofollow' : null);
    setMeta('og:title', page.seo_title || page.title, 'property');
    setMeta('og:description', page.seo_description, 'property');
    setMeta('og:image', page.og_image || settings?.defaultOg || null, 'property');
    return () => { document.title = prev; setMeta('robots', null); setMeta('description', null); setMeta('og:title', null, 'property'); setMeta('og:description', null, 'property'); setMeta('og:image', null, 'property'); };
  }, [page, settings?.defaultOg]);

  useEffect(() => {
    if (!page || !page.live || viewed.current === page.id) return;
    viewed.current = page.id;
    landingApi.view(page.slug);
  }, [page]);
  // Time on page, scroll depth, video and button presses.
  const productId = useRef<string>();
  productId.current = product?.id;
  useEffect(() => {
    if (!page?.live) return;
    return startEngagement(() => (productId.current ? [productId.current] : []));
  }, [page?.id, page?.live]);
  // Once per visit, in order, after the PageView: LandingPageView (this page), ViewContent (its product), then — because
  // the whole page is a checkout page — AddToCart and InitiateCheckout, which the order block sends once per visit, when the
  // visitor first clicks or types in the form (or on open when "autoEvents" is switched on; the event ids keep them from counting twice). A direct visit already sent PageView and ViewContent from the HTML.
  useEffect(() => {
    if (!page?.live) return;
    let dead = false;
    void (async () => {
      await trackMetaEventOnce('LandingPageView', { content_ids: product ? [product.id] : [] });
      if (dead || !product) return;
      trackAd('view_item', { value: product.price, items: [{ id: product.id, name: product.name_en, price: product.price }] });
      if (!claimEarlyProductView(product.id)) {
        await trackMetaEventOnce('ViewContent', { content_ids: [product.id], content_name: product.name_en, content_type: 'product', value: product.price, currency: 'BDT', content_category: product.categories?.[0]?.name_en });
      }
      // AddToCart / InitiateCheckout on page open only when the owner switched that on; by default they wait for the form to be touched.
      if (dead || settings?.autoEvents !== true) return;
      try {
        const key = `zb:lp-auto:${product.id}`;
        if (sessionStorage.getItem(key)) return;
        sessionStorage.setItem(key, '1');
      } catch { /* storage blocked: the order block still sends each event once per page view */ }
      (window as any).__zbLpPending = true;
      window.dispatchEvent(new Event('zb:lp-order'));
    })();
    return () => { dead = true; };
  }, [product?.id, page?.id, settings?.autoEvents]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = document.getElementById('order');
    if (!el || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(([e]) => setBarVisible(!e.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, [page, product]);

  // No spinner: until the data arrives (only when it was not in the HTML) the screen stays a plain blank page.
  if (isLoading) return <div className="min-h-screen bg-white" />;
  if (isError || !page) return <NotFound />;

  const content: any = page.content;
  const v2 = isV2(content);
  const theme = v2 ? content.theme : null;
  const draft = !page.live;
  const en = JSON.stringify(content || {}).includes('"variant":"panel"') || JSON.stringify(content || {}).includes('"en":true');
  const money = (n: number) => (en ? enTaka(n) : bnTaka(n));
  const order = (t: any, o?: any) => <InlineOrder product={chosen} theme={t} opts={o} packages={packages.options} onPick={packages.pick} />;

  return (
    <div>
      {page.custom_css && <style>{page.custom_css}</style>}
      {draft && <div className="sticky top-0 z-50 bg-amber-400 px-3 py-1 text-center text-sm font-bold text-black">Draft — only you can see this</div>}
      {page.mode === 'html' ? (
        <>
          <CustomHtmlFrame html={page.custom_html || ''} />
          {v2 && <div style={{ background: theme.bg, padding: '40px 16px 90px' }}><div style={{ maxWidth: 680, margin: '0 auto' }}>{order(theme)}</div></div>}
        </>
      ) : v2 ? (
        <Render content={content} product={product} checkout={(w) => order(theme, w.props)} />
      ) : (
        <p className="p-8 text-center">This page uses an old format. Open it in the editor and re-create it from a template.</p>
      )}
      {chosen && barVisible && theme && (settings?.stickyBar?.enabled ?? false) && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-white/95 p-3 shadow-[0_-4px_20px_rgba(0,0,0,.12)] backdrop-blur md:hidden" style={theme.font === 'lalsalu' ? { fontFamily: "'Lal Salu','Hind Siliguri',sans-serif" } : undefined}>
          {simpleBar ? (
            // With several packages one price would mislead: the buyer compares them in the order form.
            <div className="mx-auto flex max-w-md items-center gap-2.5">
              {freeDelivery && <div className="lp-sheen flex shrink-0 items-center gap-1.5 rounded-full bg-green-700 px-3 py-2.5 text-base font-bold leading-none text-white" data-testid="lp-bar-free-delivery"><Truck className="h-5 w-5" aria-hidden="true" />ফ্রি ডেলিভারি</div>}
              <span className="contents" style={{ ['--lp-accent' as any]: theme.accent }}><CallButton compact /></span>
              <button type="button" onClick={goOrder} className="lp-cta flex flex-1 items-center justify-center rounded-full px-4 py-3 text-xl font-extrabold" style={{ background: theme.accent, color: theme.accentText }}>
                {settings?.stickyBar?.label || 'অর্ডার করুন'}
              </button>
            </div>
          ) : (
          <div className="mx-auto flex max-w-md items-center gap-3">
            <div className="min-w-0 leading-tight">
              {freeDelivery && <div className="lp-sheen mb-1 inline-flex items-center gap-1 rounded bg-sky-600 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white" data-testid="lp-bar-free-delivery"><Truck className="h-3 w-3" aria-hidden="true" />ফ্রি ডেলিভারি</div>}
              {chosen.compare_price > chosen.price && <div className="text-xs text-gray-500">নিয়মিত <s className="decoration-red-400">{money(chosen.compare_price)}</s></div>}
              <div className="text-xl font-extrabold" style={{ color: theme.accent }}>{money(chosen.price)}</div>
            </div>
            <span className="contents" style={{ ['--lp-accent' as any]: theme.accent }}><CallButton compact /></span>
            <button type="button" onClick={goOrder} className={`lp-cta ml-auto flex flex-1 items-center justify-center rounded-full px-5 py-3.5 text-base font-extrabold`} style={{ background: theme.accent, color: theme.accentText }}>
              {settings?.stickyBar?.label || 'অর্ডার করুন'}
            </button>
          </div>
          )}
        </div>
      )}
      {!(settings?.floating && (settings.floating.whatsapp || settings.floating.call)) && <Suspense fallback={null}><SiteChatButton /></Suspense>}
      <FloatingContact settings={settings} lift={!!(chosen && barVisible && theme && (settings?.stickyBar?.enabled ?? false))} />
    </div>
  );
}

const digits = (v: string) => v.replace(/[^\d+]/g, '');

/** WhatsApp and call buttons set once in Landing page settings. On phones they sit above the sticky order bar. */
function FloatingContact({ settings, lift }: { settings?: LandingSettings; lift: boolean }) {
  const f = settings?.floating;
  if (!f || (!f.whatsapp && !f.call) || (!f.mobile && !f.desktop)) return null;
  const vis = `${f.mobile ? '' : 'max-md:hidden '}${f.desktop ? '' : 'md:hidden '}`;
  const wa = f.whatsapp ? `https://wa.me/${digits(f.whatsapp).replace(/^\+/, '')}${f.message ? `?text=${encodeURIComponent(f.message)}` : ''}` : '';
  return (
    <div className={`${vis}fixed right-3 z-30 flex flex-col gap-2 ${lift ? 'bottom-24 md:bottom-5' : 'bottom-5'}`}>
      {f.call && <a href={`tel:${digits(f.call)}`} aria-label="Call" className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg"><Phone className="h-5 w-5" /></a>}
      {wa && <a href={wa} target="_blank" rel="noreferrer" aria-label="WhatsApp" className="flex h-12 w-12 items-center justify-center rounded-full bg-green-500 text-white shadow-lg"><MessageCircle className="h-5 w-5" /></a>}
    </div>
  );
}
