import { useEffect } from 'react';
import { useSiteInfo } from '@/hooks/useSettings';

interface ExtendedSiteInfo {
  name_en: string;
  name_bn: string;
  phone: string;
  email: string;
  address: string;
  logo_url?: string;
  favicon_url?: string;
}

const DynamicFavicon = () => {
  const { data: siteInfo } = useSiteInfo();
  
  useEffect(() => {
    const extendedInfo = siteInfo as ExtendedSiteInfo | undefined;
    if (!extendedInfo) return;
    // The server serves the Branding favicon at /favicon.png and /apple-touch-icon.png (square, sized).
    // A version from the chosen file makes the browser fetch the new icon as soon as it changes.
    const chosen = extendedInfo.favicon_url || (extendedInfo as { square_logo_url?: string }).square_logo_url || '';
    let h = 0;
    for (let i = 0; i < chosen.length; i++) h = (h * 31 + chosen.charCodeAt(i)) | 0;
    const v = chosen ? `?v=${(h >>> 0).toString(36)}` : '';

    const set = (rel: string, href: string) => {
      let link = document.querySelector<HTMLLinkElement>(`link[rel='${rel}']`);
      if (!link) {
        link = document.createElement('link');
        link.rel = rel;
        document.head.appendChild(link);
      }
      link.href = href;
    };
    set('icon', `/favicon.png${v}`);
    set('apple-touch-icon', `/apple-touch-icon.png${v}`);
  }, [siteInfo]);

  return null; // This component doesn't render anything
};

export default DynamicFavicon;
