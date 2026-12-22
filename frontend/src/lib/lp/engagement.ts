/**
 * What a visitor does on a landing page, sent to Meta (browser + server copy, one event ID):
 * TimeOnPage, ScrollDepth, VideoPlay, VideoProgress, and Subscribe for a button or link press.
 * Each step counts once per page view.
 */
import { trackMetaEvent } from '@/lib/metaPixel';

export const TIME_MARKS = [10, 30, 60, 120, 180, 300];
export const SCROLL_MARKS = [25, 50, 75, 90, 100];
export const VIDEO_MARKS = [25, 50, 75, 95];
export const VIDEO_EVENT = 'zb:lp-video';
export type VideoSignal = { id: string; percent: number };

/** Inside the order form only the submit button counts: other controls there can show what the buyer typed. */
export function buttonName(target: EventTarget | null): string {
  const el = target instanceof Element ? target.closest<HTMLElement>('button, a[href], [role="button"], [role="radio"]') : null;
  if (!el || el.matches('[role="combobox"]')) return '';
  if (el.closest('[data-inline-checkout]') && !el.matches('button[type="submit"]')) return '';
  const text = el.getAttribute('aria-label') || el.textContent || '';
  return text.replace(/[0-9০-৯+\-\s]{7,}/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}

export function startEngagement(productIds: () => string[]): () => void {
  const sent = new Set<string>();
  const once = (key: string, name: string, data: Record<string, unknown>) => {
    if (sent.has(key)) return;
    sent.add(key);
    void trackMetaEvent(name, { content_ids: productIds(), ...data });
  };

  // Only time with the page actually on screen.
  let seconds = 0;
  const timer = window.setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    seconds += 1;
    if (TIME_MARKS.includes(seconds)) once(`t${seconds}`, 'TimeOnPage', { seconds });
  }, 1000);

  const scrolled = () => {
    const room = document.documentElement.scrollHeight - window.innerHeight;
    if (room <= 0 || window.scrollY <= 0) return;
    const at = ((window.scrollY + 2) / room) * 100;
    for (const percent of SCROLL_MARKS) if (at >= percent) once(`s${percent}`, 'ScrollDepth', { percent });
  };

  const video = (id: string, percent: number) => {
    once(`v${id}`, 'VideoPlay', {});
    for (const mark of VIDEO_MARKS) if (percent >= mark) once(`v${id}:${mark}`, 'VideoProgress', { percent: mark });
  };
  // Media events do not bubble: listen on the way down.
  const media = (e: Event) => {
    const v = e.target;
    if (v instanceof HTMLVideoElement) video(v.currentSrc || v.src, v.duration > 0 ? (v.currentTime / v.duration) * 100 : 0);
  };
  const youtube = (e: Event) => { const d = (e as CustomEvent<VideoSignal>).detail; video(d.id, d.percent); };

  const click = (e: Event) => {
    const button_name = buttonName(e.target);
    if (button_name) once(`b${button_name}`, 'Subscribe', { button_name });
  };

  window.addEventListener('scroll', scrolled, { passive: true });
  window.addEventListener(VIDEO_EVENT, youtube);
  document.addEventListener('playing', media, true);
  document.addEventListener('timeupdate', media, true);
  document.addEventListener('click', click, true);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener('scroll', scrolled);
    window.removeEventListener(VIDEO_EVENT, youtube);
    document.removeEventListener('playing', media, true);
    document.removeEventListener('timeupdate', media, true);
    document.removeEventListener('click', click, true);
  };
}
