import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useCart } from '@/contexts/CartContext';
import { pickPopup, type StorefrontPopup } from '@/lib/popupRules';

const SEEN_KEY = 'zb_first_seen';
const NEW_VISIT_KEY = 'zb_new_visit';
const SHOWN_KEY = 'zb_popup_shown';
const CLOSED_PREFIX = 'zb_popup_closed_';
const CACHE_KEY = 'zb_popups_cache';
export const ORDERED_KEY = 'zb_has_ordered';

const safe = <T,>(fn: () => T, fallback: T): T => { try { return fn(); } catch { return fallback; } };

/** First visit of this browser = a new visitor for the rest of that visit; later visits are returning ones. */
function visitorIsNew(): boolean {
  return safe(() => {
    if (!localStorage.getItem(SEEN_KEY)) {
      localStorage.setItem(SEEN_KEY, String(Date.now()));
      sessionStorage.setItem(NEW_VISIT_KEY, '1');
    }
    return sessionStorage.getItem(NEW_VISIT_KEY) === '1';
  }, true);
}

const send = (popupId: string, event: 'view' | 'click' | 'close') => {
  void supabase.rpc('public_popup_event' as never, { _popup_id: popupId, _event: event } as never).then(() => {}, () => {});
};

/** The offer popup (Online Store → Popups). Mounted once, after the page is idle; shows at most one popup per visit. */
export default function OfferPopup() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { isCheckoutOpen } = useCart();
  const [popup, setPopup] = useState<StorefrontPopup | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const { data: popups } = useQuery({
    queryKey: ['public-popups'],
    enabled: !pathname.startsWith('/admin'),
    staleTime: 10 * 60_000,
    queryFn: async () => {
      // A short browser cache so a visit that opens many pages asks the server once.
      const cached = safe(() => JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null') as { t: number; data: StorefrontPopup[] } | null, null);
      if (cached && Date.now() - cached.t < 5 * 60_000) return cached.data;
      const { data, error } = await supabase.rpc('public_popups' as never);
      if (error) throw error;
      const list = (data as StorefrontPopup[] | null) ?? [];
      safe(() => sessionStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), data: list })), undefined);
      return list;
    },
  });

  const dismiss = useCallback((p: StorefrontPopup, how: 'close' | 'click') => {
    safe(() => localStorage.setItem(CLOSED_PREFIX + p.id, String(Date.now())), undefined);
    send(p.id, how);
    setPopup(null);
  }, []);

  useEffect(() => {
    setPopup(null);
    if (!popups?.length || isCheckoutOpen) return;
    const closedAt: Record<string, number> = {};
    for (const p of popups) closedAt[p.id] = Number(safe(() => localStorage.getItem(CLOSED_PREFIX + p.id), null)) || 0;
    const candidate = pickPopup(popups, {
      pathname, isNewVisitor: visitorIsNew(), hasOrdered: safe(() => localStorage.getItem(ORDERED_KEY) === '1', false), closedAt,
      shownThisVisit: safe(() => sessionStorage.getItem(SHOWN_KEY) === '1', false), now: Date.now(),
    });
    if (!candidate) return;

    let done = false;
    const show = () => {
      if (done) return;
      done = true;
      // Another dialog (checkout, an image viewer) may have opened meanwhile: stay away.
      if (document.querySelector('[role="dialog"]')) return;
      safe(() => sessionStorage.setItem(SHOWN_KEY, '1'), undefined);
      send(candidate.id, 'view');
      setPopup(candidate);
    };
    const cleanups: (() => void)[] = [];
    const finePointer = safe(() => window.matchMedia('(hover: hover) and (pointer: fine)').matches, false);
    if (candidate.trigger === 'scroll') {
      const onScroll = () => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        if (max > 0 && (window.scrollY / max) * 100 >= candidate.trigger_value) show();
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      cleanups.push(() => window.removeEventListener('scroll', onScroll));
    } else if (candidate.trigger === 'exit' && finePointer) {
      const onLeave = (e: MouseEvent) => { if (!e.relatedTarget && e.clientY <= 0) show(); };
      document.addEventListener('mouseout', onLeave);
      cleanups.push(() => document.removeEventListener('mouseout', onLeave));
    } else {
      // A delay, and the fallback for exit-intent on a phone (no mouse to leave the page with).
      const seconds = candidate.trigger === 'exit' ? 20 : Math.max(3, candidate.trigger_value);
      const t = window.setTimeout(show, seconds * 1000);
      cleanups.push(() => window.clearTimeout(t));
    }
    return () => { done = true; cleanups.forEach((c) => c()); };
  }, [popups, pathname, isCheckoutOpen]);

  useEffect(() => {
    if (!popup) return;
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') dismiss(popup, 'close'); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [popup, dismiss]);

  if (!popup) return null;
  const go = (e: React.MouseEvent) => {
    if (!popup.link) return;
    e.preventDefault();
    const link = popup.link;
    dismiss(popup, 'click');
    if (link.startsWith('/')) navigate(link); else window.location.assign(link);
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4" onClick={() => dismiss(popup, 'close')} data-offer-popup>
      <div role="dialog" aria-modal="true" aria-label={popup.name} className="relative w-full max-w-[min(92vw,420px)] md:max-w-[min(92vw,560px)]" onClick={(e) => e.stopPropagation()}>
        <button ref={closeRef} type="button" aria-label="Close" onClick={() => dismiss(popup, 'close')}
          className="absolute right-2 top-2 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white text-black shadow-lg ring-1 ring-black/10 touch-manipulation">
          <X className="h-6 w-6" />
        </button>
        {popup.link ? (
          <a href={popup.link} onClick={go} className="block">{image(popup)}</a>
        ) : image(popup)}
      </div>
    </div>
  );
}

function image(p: StorefrontPopup) {
  return (
    <picture>
      <source media="(min-width: 768px)" srcSet={p.image_desktop} />
      <img src={p.image_mobile} alt={p.alt} className="max-h-[85vh] w-full rounded-xl object-contain shadow-2xl" />
    </picture>
  );
}
