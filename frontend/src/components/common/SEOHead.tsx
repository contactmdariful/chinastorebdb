import { useEffect } from 'react';
import { useMetaTrackingConfig } from '@/hooks/useMetaTrackingConfig';

const DEFAULT_SITE_URL = 'https://chinastorebdb.com';
const SITE_NAME = 'ChinaStoreBD';
const DEFAULT_TITLE = 'ChinaStoreBD | Online Shopping in Bangladesh';
const DEFAULT_DESCRIPTION =
  'ChinaStoreBD — Shop quality products at the best prices with fast delivery across Bangladesh.';
const MAX_DESCRIPTION_LENGTH = 160;

interface SEOHeadProps {
  title?: string;
  description?: string;
  canonicalPath?: string;
  ogImage?: string;
  ogType?: string;
  jsonLd?: Record<string, unknown> | Record<string, unknown>[];
  noindex?: boolean;
}

/** Ensure "… | ChinaStoreBD" suffix without duplicating it. */
const formatTitle = (raw?: string): string => {
  const base = (raw && raw.trim()) || '';
  if (!base) return DEFAULT_TITLE;
  // strip any existing site-name suffix variants to avoid duplication
  const cleaned = base
    .replace(/\s*[|\-–—]\s*Zabely\.com\s*$/i, '')
    .replace(/\s*[|\-–—]\s*Zabely\s*$/i, '')
    .trim();
  if (!cleaned) return DEFAULT_TITLE;
  return `${cleaned} | ${SITE_NAME}`;
};

const formatDescription = (raw?: string): string => {
  const text = (raw && raw.trim()) || DEFAULT_DESCRIPTION;
  // Strip HTML if any leaked through
  const plain = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (plain.length <= MAX_DESCRIPTION_LENGTH) return plain;
  const truncated = plain.slice(0, MAX_DESCRIPTION_LENGTH - 1);
  // avoid cutting mid-word
  const lastSpace = truncated.lastIndexOf(' ');
  return `${lastSpace > 80 ? truncated.slice(0, lastSpace) : truncated}…`;
};

const SEOHead = ({
  title,
  description,
  canonicalPath = '/',
  ogImage,
  ogType = 'website',
  jsonLd,
  noindex = false,
}: SEOHeadProps) => {
  const { data: metaConfig } = useMetaTrackingConfig();
  const siteUrl = metaConfig?.site_url || DEFAULT_SITE_URL;

  useEffect(() => {
    const finalTitle = formatTitle(title);
    const finalDescription = formatDescription(description);

    document.title = finalTitle;

    const setMeta = (attr: 'name' | 'property', key: string, content: string) => {
      let el = document.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    const removeMeta = (attr: 'name' | 'property', key: string) => {
      document.querySelectorAll(`meta[${attr}="${key}"]`).forEach((el) => el.remove());
    };

    // Description
    setMeta('name', 'description', finalDescription);

    // Canonical — strip query/hash; reconcile in place so the prerendered tag stays stable.
    const cleanPath = canonicalPath.split('?')[0].split('#')[0];
    const canonicalUrl = `${siteUrl}${cleanPath}`;
    const canonicalLinks = document.querySelectorAll('link[rel="canonical"]');
    if (canonicalLinks.length === 0) {
      const link = document.createElement('link');
      link.setAttribute('rel', 'canonical');
      link.setAttribute('href', canonicalUrl);
      document.head.appendChild(link);
    } else {
      canonicalLinks[0].setAttribute('href', canonicalUrl);
      for (let i = 1; i < canonicalLinks.length; i++) canonicalLinks[i].remove();
    }

    // Robots — explicit for both public and private
    setMeta('name', 'robots', noindex ? 'noindex, nofollow' : 'index, follow');

    // Open Graph
    setMeta('property', 'og:site_name', SITE_NAME);
    setMeta('property', 'og:title', finalTitle);
    setMeta('property', 'og:description', finalDescription);
    setMeta('property', 'og:url', canonicalUrl);
    setMeta('property', 'og:type', ogType);
    if (ogImage) {
      setMeta('property', 'og:image', ogImage);
    } else {
      removeMeta('property', 'og:image');
    }

    // Twitter Card
    setMeta('name', 'twitter:card', 'summary_large_image');
    setMeta('name', 'twitter:title', finalTitle);
    setMeta('name', 'twitter:description', finalDescription);
    if (ogImage) {
      setMeta('name', 'twitter:image', ogImage);
    } else {
      removeMeta('name', 'twitter:image');
    }

    // JSON-LD (page-level; breadcrumb schema is managed separately). Reconcile
    // by serialized content — only rewrite when the payload changes so the
    // prerendered <script data-seo-jsonld> tags survive hydration intact.
    if (jsonLd) {
      const schemas = Array.isArray(jsonLd) ? jsonLd : [jsonLd];
      const serialized = schemas.map((s) => JSON.stringify(s));
      const existing = Array.from(
        document.querySelectorAll('script[data-seo-jsonld]'),
      ) as HTMLScriptElement[];
      const same =
        existing.length === serialized.length &&
        existing.every((el, i) => (el.textContent || '').trim() === serialized[i]);
      if (!same) {
        existing.forEach((el) => el.remove());
        serialized.forEach((json) => {
          const script = document.createElement('script');
          script.type = 'application/ld+json';
          script.setAttribute('data-seo-jsonld', 'true');
          script.textContent = json;
          document.head.appendChild(script);
        });
      }
    } else {
      document.querySelectorAll('script[data-seo-jsonld]').forEach((el) => el.remove());
    }
  }, [title, description, canonicalPath, ogImage, ogType, jsonLd, siteUrl, noindex]);

  return null;
};

export default SEOHead;
