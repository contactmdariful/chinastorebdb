import { useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, CreditCard, Facebook, Instagram, Mail, MapPin, MessageCircle, Music2, Phone, Youtube } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useSiteInfo } from '@/hooks/useSettings';
import { useFooterSettings, useFooterLinks } from '@/hooks/useFooterSettings';
import { DEFAULT_PAYMENT_IMAGE, parseFooterDesign } from '@/lib/footerDesign';
import { getOptimizedImageUrl } from '@/lib/imageUtils';

const FALLBACK_LINKS: Record<string, { title: string; url: string }[]> = {
  'Quick Links': [
    { title: 'About Us', url: '/about' },
    { title: 'Contact Us', url: '/contact' },
    { title: 'Track Order', url: '/track-order' },
  ],
  'Policies': [
    { title: 'Privacy Policy', url: '/privacy-policy' },
    { title: 'Terms & Conditions', url: '/terms-conditions' },
    { title: 'Shipping Policy', url: '/shipping-policy' },
    { title: 'Return Policy', url: '/return-policy' },
  ],
};

/** Links to the storefront this site does not have are not shown, even if saved in Admin → Footer links. */
const STOREFRONT_LINK = /^\/(shop|cart|checkout|category|brand|product|account|customer|my-orders)([/?#]|$)/;

const CSS = `
.zf{position:relative;overflow:hidden}
.zf-link{display:inline-flex;align-items:center;gap:.65rem;transition:color .2s,transform .2s}
.zf-link svg{transition:transform .2s}
.zf-link:hover{transform:translateX(2px)}
.zf-link:hover svg{transform:translateX(3px)}
.zf-soc{transition:transform .25s,box-shadow .25s,border-color .25s,background-color .25s}
.zf-soc:hover{transform:translateY(-3px)}
.zf-card{transition:transform .2s,border-color .2s,background-color .2s}
a.zf-card:hover{transform:translateX(3px)}
@keyframes zf-rise{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
@keyframes zf-drift{0%,100%{transform:translateX(0)}50%{transform:translateX(-28px)}}
@keyframes zf-glow{0%,100%{opacity:.55}50%{opacity:.85}}
[data-zf="pre"] .zf-rise{opacity:0}
[data-zf="in"] .zf-rise{animation:zf-rise .65s cubic-bezier(.2,.7,.2,1) both;animation-delay:calc(var(--i,0)*90ms)}
.zf-wave{animation:zf-drift 14s ease-in-out infinite,zf-glow 7s ease-in-out infinite}
@media (prefers-reduced-motion:reduce){[data-zf] .zf-rise{animation:none;opacity:1}.zf-wave{animation:none}.zf-link,.zf-soc,.zf-card{transition:none}}
`;

const Footer = () => {
  const { t } = useLanguage();
  const { data: siteInfo } = useSiteInfo();
  const { data: footerSettings } = useFooterSettings();
  const { data: footerLinks } = useFooterLinks();
  const d = useMemo(() => parseFooterDesign(footerSettings?.design), [footerSettings?.design]);
  const rootRef = useRef<HTMLElement>(null);

  // Entrance animation: hidden only while we know the observer will reveal it.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    if (!d.animate || !('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { el.dataset.zf = 'off'; return; }
    el.dataset.zf = 'pre';
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.dataset.zf = 'in'; io.disconnect(); } }, { threshold: 0.08 });
    io.observe(el);
    return () => io.disconnect();
  }, [d.animate]);

  const siteName = siteInfo?.name_en || 'ChinaStoreBD';
  const ownFooterLogo = (siteInfo as any)?.footer_logo_url as string | undefined;
  // A logo uploaded for the footer keeps its colours; the header logo is turned white to suit the dark footer.
  const footerLogoUrl = ownFooterLogo || (siteInfo as any)?.header_logo_url || (siteInfo as any)?.logo_url;
  const footerLogoHeight = (siteInfo as any)?.footer_logo_height || 32;
  const aboutText = footerSettings?.about_text_en || 'Your trusted online shopping destination.';
  const copyrightText = footerSettings?.copyright_text_en;
  const paymentImage = footerSettings?.payment_image_url || DEFAULT_PAYMENT_IMAGE;

  const groupedLinks = useMemo(() => {
    if (!footerLinks || footerLinks.length === 0) return {};
    return footerLinks.filter((link) => !STOREFRONT_LINK.test(link.url)).reduce((acc, link) => {
      if (!acc[link.group_name_en]) acc[link.group_name_en] = [];
      acc[link.group_name_en].push(link);
      return acc;
    }, {} as Record<string, typeof footerLinks>);
  }, [footerLinks]);

  const hasDbLinks = Object.keys(groupedLinks).length > 0;
  const linkGroups = hasDbLinks
    ? Object.entries(groupedLinks)
    : Object.entries(FALLBACK_LINKS).map(([group, links]) => [
        group,
        links.map((l, i) => ({ id: `fallback-${i}`, title_en: l.title, url: l.url, group_name_en: group, sort_order: i, is_active: true })),
      ] as const);

  const whatsappLink = footerSettings?.whatsapp_number
    ? `https://wa.me/${footerSettings.whatsapp_number}${footerSettings.whatsapp_message ? `?text=${encodeURIComponent(footerSettings.whatsapp_message)}` : ''}`
    : null;
  const hasSocialLinks = footerSettings?.facebook_url || footerSettings?.youtube_url || footerSettings?.instagram_url || footerSettings?.tiktok_url || whatsappLink;
  const phone = footerSettings?.contact_phone || siteInfo?.phone;
  const email = footerSettings?.contact_email || siteInfo?.email;
  const address = footerSettings?.contact_address || siteInfo?.address;
  const hasContact = d.showContact && (phone || email || address);
  const cols = 1 + linkGroups.length + (hasContact ? 1 : 0);

  const css = { '--zf-accent': d.accent, '--zf-card': d.card, '--zf-text': d.text } as React.CSSProperties;
  const heading = (text: string, i: number) => (
    <div className="zf-rise" style={{ '--i': i } as React.CSSProperties}>
      <h4 className="text-[13px] font-bold uppercase tracking-wider" style={{ color: d.text }}>{text}</h4>
      <div className="mt-2 h-[2px] w-9 rounded-full" style={{ background: d.accent }} />
    </div>
  );

  return (
    <footer ref={rootRef} className="zf" style={{ ...css, background: `linear-gradient(180deg, ${d.bg}, ${d.bgTo})`, color: d.text }}>
      <style>{CSS}</style>

      {d.showWave && (
        <svg aria-hidden className="zf-wave pointer-events-none absolute -bottom-2 left-0 h-32 w-[130%] sm:h-44" viewBox="0 0 1600 220" preserveAspectRatio="none">
          <defs>
            <linearGradient id="zf-g" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor={d.accent} stopOpacity="0" />
              <stop offset=".55" stopColor={d.accent} stopOpacity=".22" />
              <stop offset="1" stopColor={d.accent} stopOpacity=".8" />
            </linearGradient>
            <filter id="zf-b"><feGaussianBlur stdDeviation="14" /></filter>
          </defs>
          <path d="M0 190 C 300 160 520 215 820 190 C 1120 165 1300 80 1600 70 L1600 220 L0 220 Z" fill="url(#zf-g)" filter="url(#zf-b)" />
          <path d="M0 200 C 300 170 520 218 820 198 C 1120 178 1300 100 1600 92" fill="none" stroke={d.accent} strokeOpacity=".45" strokeWidth="2" />
        </svg>
      )}

      <div className="container relative z-10 mx-auto px-4 pt-9 sm:px-6 lg:px-8 lg:pt-11">
        <div className="grid grid-cols-2 gap-x-6 gap-y-7 lg:gap-0 lg:[grid-template-columns:repeat(var(--cols),minmax(0,1fr))]" style={{ '--cols': cols } as React.CSSProperties}>
          {/* Brand */}
          <div className="col-span-2 space-y-4 lg:col-span-1 lg:pr-8">
            <div className="zf-rise" style={{ '--i': 0 } as React.CSSProperties}>
              {footerLogoUrl ? (
                <Link to="/" className="inline-block">
                  <img src={getOptimizedImageUrl(footerLogoUrl, 240, 80)} alt={siteName} width={240} height={67} loading="lazy" decoding="async" style={{ height: `${footerLogoHeight}px` }} className={`w-auto object-contain ${ownFooterLogo ? '' : 'brightness-0 invert'}`} />
                </Link>
              ) : (
                <Link to="/" className="inline-block text-2xl font-extrabold tracking-tight">{siteName}</Link>
              )}
            </div>
            <p className="zf-rise max-w-xs text-sm leading-snug opacity-80" style={{ '--i': 1 } as React.CSSProperties}>{aboutText}</p>
            {d.showSocial && hasSocialLinks && (
              <div className="zf-rise flex flex-wrap items-center gap-2.5" style={{ '--i': 2 } as React.CSSProperties}>
                <SocialIcon href={footerSettings?.facebook_url} label="Facebook"><Facebook className="h-4 w-4" /></SocialIcon>
                <SocialIcon href={footerSettings?.youtube_url} label="YouTube"><Youtube className="h-4 w-4" /></SocialIcon>
                <SocialIcon href={footerSettings?.instagram_url} label="Instagram"><Instagram className="h-4 w-4" /></SocialIcon>
                <SocialIcon href={footerSettings?.tiktok_url} label="TikTok"><Music2 className="h-4 w-4" /></SocialIcon>
                <SocialIcon href={whatsappLink} label="WhatsApp"><MessageCircle className="h-4 w-4" /></SocialIcon>
              </div>
            )}
          </div>

          {/* Link groups (Policies, Quick Links … come from Footer Links in the admin) */}
          {linkGroups.map(([groupName, links], gi) => (
            <div key={groupName as string} className="space-y-4 lg:border-l lg:border-white/10 lg:px-8">
              {heading(groupName as string, gi + 1)}
              <ul className="space-y-2.5">
                {(links as any[]).map((link: any, li: number) => {
                  const inner = (<><ChevronRight className="h-3.5 w-3.5 shrink-0" strokeWidth={3} style={{ color: d.accent }} /><span>{link.title_en}</span></>);
                  const cls = 'zf-link text-sm opacity-85 hover:opacity-100';
                  return (
                    <li key={link.id} className="zf-rise" style={{ '--i': gi + 2 + li * 0.4 } as React.CSSProperties}>
                      {link.url.startsWith('/')
                        ? <Link to={link.url} className={cls}>{inner}</Link>
                        : <a href={link.url} target="_blank" rel="noopener noreferrer" className={cls}>{inner}</a>}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}

          {/* Contact */}
          {hasContact && (
            <div className="col-span-2 space-y-4 lg:col-span-1 lg:border-l lg:border-white/10 lg:pl-8">
              {heading(t('footer.contact'), linkGroups.length + 1)}
              <ul className="space-y-2.5">
                {phone && (
                  <li className="zf-rise" style={{ '--i': 3 } as React.CSSProperties}>
                    <a href={`tel:${phone}`} className="zf-card flex items-center gap-3 rounded-xl border border-white/10 px-4 py-2.5 text-sm" style={{ background: d.card }}>
                      <Phone className="h-5 w-5 shrink-0" style={{ color: d.accent }} /><span>{phone}</span>
                    </a>
                  </li>
                )}
                {email && (
                  <li className="zf-rise" style={{ '--i': 4 } as React.CSSProperties}>
                    <a href={`mailto:${email}`} className="zf-card flex min-w-0 items-center gap-3 rounded-xl border border-white/10 px-4 py-2.5 text-sm" style={{ background: d.card }}>
                      <Mail className="h-5 w-5 shrink-0" style={{ color: d.accent }} /><span className="min-w-0 break-all">{email}</span>
                    </a>
                  </li>
                )}
                {address && (
                  <li className="zf-rise" style={{ '--i': 5 } as React.CSSProperties}>
                    <div className="zf-card flex items-center gap-3 rounded-xl border border-white/10 px-4 py-2.5 text-sm leading-snug" style={{ background: d.card }}>
                      <MapPin className="h-5 w-5 shrink-0" style={{ color: d.accent }} /><span>{address}</span>
                    </div>
                  </li>
                )}
              </ul>
            </div>
          )}
        </div>

        {/* We Accept */}
        {d.showPayment && (
          <div className="zf-rise mt-8 flex flex-col gap-3 rounded-2xl px-4 py-3 shadow-[0_10px_40px_-12px_rgba(0,0,0,.6)] sm:flex-row sm:items-center sm:gap-5 sm:px-6" style={{ background: d.payBg, color: d.payText, '--i': 6 } as React.CSSProperties}>
            <div className="flex shrink-0 items-center gap-4 sm:border-r sm:pr-5" style={{ borderColor: `${d.payText}26` }}>
              {d.payIcon && <CreditCard className="h-8 w-8" strokeWidth={1.8} style={{ color: d.accent }} />}
              <div className="leading-tight">
                <p className="text-base font-bold">{d.payTitle}</p>
                <p className="text-xs opacity-60">{d.paySub}</p>
              </div>
            </div>
            <div className="min-w-0 flex-1 overflow-x-auto sm:flex sm:justify-center [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <img src={paymentImage} alt="Accepted payment methods: Visa, Mastercard, American Express, UnionPay, bKash, Nagad, Rocket, Upay, Cash on Delivery"
                loading="lazy" decoding="async"
                className="block h-[var(--hm)] w-auto max-w-none object-contain sm:h-[var(--h)] sm:max-w-full"
                style={{ '--h': `${d.payImgH}px`, '--hm': `${d.payImgHM}px` } as React.CSSProperties} />
            </div>
          </div>
        )}

        {/* Bottom bar */}
        <div className="relative z-10 mt-6 border-t border-white/15 py-4 text-center">
          <p className="text-xs opacity-80 sm:text-sm">
            {copyrightText || `© ${new Date().getFullYear()} ${siteName}. ${t('footer.rights')}.`}
            {d.cookieLabel && <> <span className="mx-1 hidden opacity-50 sm:inline">·</span><Link to="/privacy/advertising" className="mt-1 block underline-offset-4 opacity-80 hover:underline hover:opacity-100 sm:mt-0 sm:inline">{d.cookieLabel}</Link></>}
          </p>
        </div>
      </div>
    </footer>
  );
};

const SocialIcon = ({ href, label, children }: { href: string | null | undefined; label: string; children: React.ReactNode }) => {
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label}
      className="zf-soc flex h-10 w-10 items-center justify-center rounded-lg border border-white/30 bg-white/[0.03] hover:border-[var(--zf-accent)] hover:bg-[var(--zf-accent)]/10 hover:shadow-[0_0_22px_-4px_var(--zf-accent)]">
      {children}
    </a>
  );
};

export default Footer;
