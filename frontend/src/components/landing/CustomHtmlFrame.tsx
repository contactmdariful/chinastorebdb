import { useEffect, useMemo, useRef, useState } from 'react';
import { goOrder } from '@/lib/lp/goOrder';

/**
 * Pasted HTML (for example written by an AI tool) runs in a sandboxed frame without the site's origin, so it cannot read
 * the shop's storage, cookies, customer sign-in or tracking. It reports its height and any tap on an order button
 * (`data-order`, or a link to #order) to this page, which scrolls to the real order block.
 */
const BRIDGE = `<script>(function(){var P=parent;function h(){P.postMessage({lpFrame:1,h:Math.max(document.documentElement.scrollHeight,document.body.scrollHeight)},'*')}
addEventListener('load',h);addEventListener('resize',h);new MutationObserver(h).observe(document.documentElement,{subtree:true,childList:true,attributes:true});setInterval(h,1000);
document.addEventListener('click',function(e){var t=e.target&&e.target.closest&&e.target.closest('[data-order],a[href="#order"],a[href="#checkout"]');if(t){e.preventDefault();P.postMessage({lpFrame:1,order:1},'*')}},true)})();</script>`;

export default function CustomHtmlFrame({ html }: { html: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [h, setH] = useState(600);
  const doc = useMemo(() => {
    const meta = '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank">';
    return /<head[\s>]/i.test(html) ? html.replace(/<head([^>]*)>/i, `<head$1>${meta}`) .replace(/<\/body>/i, `${BRIDGE}</body>`) + (/<\/body>/i.test(html) ? '' : BRIDGE)
      : `<!doctype html><html><head>${meta}<style>body{margin:0}</style></head><body>${html}${BRIDGE}</body></html>`;
  }, [html]);

  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow || !e.data?.lpFrame) return;
      if (typeof e.data.h === 'number') setH(Math.min(Math.max(200, Math.ceil(e.data.h)), 40000));
      if (e.data.order) goOrder();
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, []);

  return <iframe ref={ref} title="Page" srcDoc={doc} sandbox="allow-scripts allow-popups" style={{ width: '100%', height: h, border: 0, display: 'block' }} />;
}
