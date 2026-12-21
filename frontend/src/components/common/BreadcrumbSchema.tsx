import { useEffect } from 'react';
import { getPublicOrigin } from '@/lib/utils';

export interface BreadcrumbItem {
  name: string;
  /** Absolute or root-relative path. Root-relative paths are resolved against the public origin. */
  path: string;
}

interface BreadcrumbSchemaProps {
  items: BreadcrumbItem[];
}

/**
 * Emits a BreadcrumbList JSON-LD script into <head>.
 * Uses its own data attribute so it survives SEOHead's page-level jsonLd swaps.
 */
const BreadcrumbSchema = ({ items }: BreadcrumbSchemaProps) => {
  useEffect(() => {
    if (!items || items.length === 0) return;

    const origin = getPublicOrigin();
    const schema = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: items.map((item, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: item.name,
        item: item.path.startsWith('http') ? item.path : `${origin}${item.path}`,
      })),
    };

    // Remove any previous breadcrumb schema first
    document.querySelectorAll('script[data-seo-breadcrumb]').forEach((el) => el.remove());

    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.setAttribute('data-seo-breadcrumb', 'true');
    script.textContent = JSON.stringify(schema);
    document.head.appendChild(script);

    return () => {
      document.querySelectorAll('script[data-seo-breadcrumb]').forEach((el) => el.remove());
    };
  }, [items]);

  return null;
};

export default BreadcrumbSchema;
