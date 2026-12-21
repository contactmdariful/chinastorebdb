/**
 * Footer look. Stored as JSON text in footer_settings.design; anything missing or invalid falls back to the default,
 * so an old or hand-edited value can never break the footer.
 */
export interface FooterDesign {
  bg: string; bgTo: string; accent: string; text: string; card: string;
  showSocial: boolean; showContact: boolean; showPayment: boolean; showWave: boolean; animate: boolean;
  payTitle: string; paySub: string; payBg: string; payText: string; payIcon: boolean;
  /** Payment image height in px on desktop / mobile. */
  payImgH: number; payImgHM: number;
  cookieLabel: string;
}

export const DEFAULT_FOOTER_DESIGN: FooterDesign = {
  bg: '#0a1529', bgTo: '#0c1a33', accent: '#f97316', text: '#ffffff', card: '#1a2438',
  showSocial: true, showContact: true, showPayment: true, showWave: true, animate: true,
  payTitle: 'We Accept', paySub: 'Payment Methods', payBg: '#f8f9fb', payText: '#0f172a', payIcon: true,
  payImgH: 52, payImgHM: 26,
  cookieLabel: 'Cookie & Ad Preferences',
};

export const DEFAULT_PAYMENT_IMAGE = '/footer-payments.webp';

const HEX = /^#[0-9a-fA-F]{6}$/;
const COLOR_KEYS: (keyof FooterDesign)[] = ['bg', 'bgTo', 'accent', 'text', 'card', 'payBg', 'payText'];
const BOOL_KEYS: (keyof FooterDesign)[] = ['showSocial', 'showContact', 'showPayment', 'showWave', 'animate', 'payIcon'];
const TEXT_KEYS: (keyof FooterDesign)[] = ['payTitle', 'paySub', 'cookieLabel'];

export function parseFooterDesign(raw: unknown): FooterDesign {
  let src: any = raw;
  if (typeof raw === 'string') { try { src = JSON.parse(raw); } catch { src = null; } }
  const out: any = { ...DEFAULT_FOOTER_DESIGN };
  if (!src || typeof src !== 'object') return out;
  for (const k of COLOR_KEYS) if (typeof src[k] === 'string' && HEX.test(src[k])) out[k] = src[k];
  for (const k of BOOL_KEYS) if (typeof src[k] === 'boolean') out[k] = src[k];
  for (const k of TEXT_KEYS) if (typeof src[k] === 'string') out[k] = src[k].slice(0, 60);
  for (const k of ['payImgH', 'payImgHM'] as const) {
    const n = Number(src[k]);
    if (Number.isFinite(n)) out[k] = Math.min(160, Math.max(16, Math.round(n)));
  }
  return out;
}
