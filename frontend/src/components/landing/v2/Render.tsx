import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, ChevronsDown, Copy, GripVertical, Play, Trash2, Truck, Volume2, VolumeX } from 'lucide-react';
import { useFreeDelivery } from '@/hooks/useSettings';
import { LP_ICONS } from '@/lib/lp/icons';
import type { LandingTheme, PageContent, Section, Column, Widget, Style } from '@/lib/lp/model';
import { bnTaka, enTaka } from '@/lib/bnNumber';
import CustomHtmlFrame from '../CustomHtmlFrame';
import { goOrder } from '@/lib/lp/goOrder';
import { CtaPair, useWhatsAppHref } from './CallButton';
import { VIDEO_EVENT } from '@/lib/lp/engagement';
import { FONT_STACKS, fontFaces, usedFonts } from '@/lib/lp/fonts';
import { endOfDay, fromBdWall } from '@/lib/bdDate';

export interface EditHooks {
  selected?: string | null;
  onSelect: (id: string) => void;
  onText: (widgetId: string, path: string, value: string) => void;
  onAction: (id: string, action: 'up' | 'down' | 'dup' | 'del') => void;
  onDrop: (colId: string, index: number, data: { kind: 'new'; type: string } | { kind: 'move'; id: string }) => void;
}
export interface RenderProps {
  content: PageContent;
  product?: any;
  edit?: EditHooks;
  /** Renders the real order form for a `checkout` widget (public page only). */
  checkout?: (w: Widget) => ReactNode;
  /** Used by the editor's device preview: the width the page is laid out at, in px (0 = fill). */
  width?: number;
}

const FONTS = FONT_STACKS;

export function tokenColor(v: string | undefined, t: LandingTheme): string | undefined {
  if (!v) return undefined;
  const m: Record<string, string> = { bg: t.bg, surface: t.surface, text: t.text, muted: t.muted, accent: t.accent, accentText: t.accentText, deep: t.deep, white: '#ffffff', black: '#000000' };
  return m[v] ?? v;
}

const SHADOWS = ['none', '0 2px 8px rgba(0,0,0,.08)', '0 8px 24px rgba(0,0,0,.14)', '0 18px 48px rgba(0,0,0,.22)'];

export function styleCss(s: Style, t: LandingTheme): CSSProperties & Record<string, any> {
  const css: Record<string, any> = {};
  const px = (n?: number) => (n === undefined || n === null ? undefined : `${n}px`);
  if (s.color) { css.color = tokenColor(s.color, t); css['--lp-text'] = css.color; }
  if (s.size) { css['--fs'] = `${s.size}px`; css['--fst'] = `${Math.round(s.size * 1.25)}px`; }
  if (s.accent) css['--lp-accent'] = tokenColor(s.accent, t);
  if (s.accentText) css['--lp-accentText'] = tokenColor(s.accentText, t);
  if (s.surface) css['--lp-surface'] = tokenColor(s.surface, t);
  if (s.cols) css['--cols'] = s.cols;
  if (s.ratio) css['--ratio'] = s.ratio;
  if (s.layout) css['--fd'] = s.layout === 'row' ? 'row' : 'column';
  if (s.opacity !== undefined) css.opacity = s.opacity / 100;
  if (s.animDur) css['--ad'] = `${s.animDur}s`;
  if (s.animDelay) css['--adl'] = `${s.animDelay}s`;
  const grad = s.gradA && s.gradB ? (s.gradType === 'radial' ? `radial-gradient(circle,${tokenColor(s.gradA, t)},${s.gradC ? tokenColor(s.gradC, t) + ',' : ''}${tokenColor(s.gradB, t)})` : `linear-gradient(${s.gradAngle ?? 135}deg,${tokenColor(s.gradA, t)},${s.gradC ? tokenColor(s.gradC, t) + ',' : ''}${tokenColor(s.gradB, t)})`) : '';
  if (grad && s.textGrad) { css.backgroundImage = grad; css.WebkitBackgroundClip = 'text'; css.backgroundClip = 'text'; css.WebkitTextFillColor = 'transparent'; }
  if (s.align) { css['--jc'] = s.align === 'left' ? 'flex-start' : s.align === 'right' ? 'flex-end' : 'center'; css['--ai'] = css['--jc']; }
  if (s.weight) css.fontWeight = s.weight;
  if (s.align) css.textAlign = s.align;
  if (s.italic) css.fontStyle = 'italic';
  if (s.lineHeight) css.lineHeight = s.lineHeight;
  if (s.letterSpacing !== undefined) css.letterSpacing = `${s.letterSpacing}px`;
  if (s.font && s.font !== 'inherit') css.fontFamily = FONTS[s.font];
  if (s.bg) css.backgroundColor = tokenColor(s.bg, t);
  if (s.bgImage) {
    const o = (s.overlay ?? 0) / 100;
    const layer = grad && !s.textGrad ? `linear-gradient(${s.gradAngle ?? 135}deg,color-mix(in srgb,${tokenColor(s.gradA, t)} ${Math.round((o || 0.55) * 100)}%,transparent),color-mix(in srgb,${tokenColor(s.gradB, t)} ${Math.round((o || 0.55) * 100)}%,transparent))` : o > 0 ? `linear-gradient(rgba(0,0,0,${o}),rgba(0,0,0,${o}))` : '';
    css.backgroundImage = `${layer ? layer + ',' : ''}url("${s.bgImage}")`;
    css.backgroundSize = 'cover'; css.backgroundPosition = 'center';
    if (s.parallax) css.backgroundAttachment = 'fixed';
  } else if (grad && !s.textGrad) css.backgroundImage = grad;
  if (s.padT !== undefined) css.paddingTop = px(s.padT);
  if (s.padR !== undefined) css.paddingRight = px(s.padR);
  if (s.padB !== undefined) css.paddingBottom = px(s.padB);
  if (s.padL !== undefined) css.paddingLeft = px(s.padL);
  if (s.gap !== undefined) css.gap = px(s.gap);
  if (s.marT !== undefined) css.marginTop = px(s.marT);
  if (s.marB !== undefined) css.marginBottom = px(s.marB);
  if (s.radius !== undefined) { css.borderRadius = px(s.radius); css.overflow = s.radius > 0 ? 'hidden' : undefined; }
  if (s.borderW) { css.border = `${s.borderW}px solid ${tokenColor(s.borderColor || 'muted', t)}`; }
  if (s.shadow) css.boxShadow = SHADOWS[s.shadow];
  if (s.maxW) { css.maxWidth = px(s.maxW); css.width = '100%'; css.marginLeft = s.align === 'left' ? 0 : 'auto'; css.marginRight = s.align === 'right' ? 0 : 'auto'; }
  if (s.minH) css.minHeight = px(s.minH);
  return css;
}

/** CSS text for one node's declarations; every property is !important so a device rule beats the inline base style. */
const decl = (css: Record<string, any>) => Object.entries(css).filter(([, v]) => v !== undefined && v !== null && v !== '')
  .map(([k, v]) => `${k.startsWith('--') ? k : k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())}:${typeof v === 'number' && !k.startsWith('--') && !['fontWeight', 'lineHeight', 'opacity', 'zIndex'].includes(k) ? v + 'px' : v}!important`).join(';');
const BP = { desktop: '(min-width:1024px)', tablet: '(min-width:720px) and (max-width:1023px)', mobile: '(max-width:719px)' };

function deviceRules(content: PageContent, theme: LandingTheme, edit: boolean): string {
  const out: string[] = [];
  const one = (id: string, st: Style, isCol: boolean) => {
    for (const dev of ['desktop', 'tablet', 'mobile'] as const) {
      const o: any = dev === 'desktop' ? (st.hide ? { hide: true } : null) : dev === 'tablet' ? st.t : st.m;
      if (!o) continue;
      const { hide, span, ...rest } = o as Style;
      const css: Record<string, any> = dev === 'desktop' ? {} : styleCss(rest, theme);
      if (hide) { if (edit) css.opacity = 0.3; else css.display = 'none'; }
      if (span && isCol) css.gridColumn = `span ${span}`;
      const d = decl(css);
      if (d) out.push(`@container ${BP[dev]}{.lp-root [data-id="${id}"]{${d}}}`);
    }
  };
  for (const s of content.sections) {
    one(s.id, s.style, false);
    for (const c of s.columns) { one(c.id, c.style, true); for (const w of c.widgets) one(w.id, w.style, false); }
  }
  return out.join('\n');
}

const fx = (s: Style) => [s.loop ? `lp-l-${s.loop}` : '', s.hover ? `lp-h-${s.hover}` : ''].filter(Boolean).join(' ');

const CSS = `
@keyframes lp-fade{from{opacity:0}to{opacity:1}}
@keyframes lp-up{from{opacity:0;transform:translateY(34px)}to{opacity:1;transform:none}}
@keyframes lp-down{from{opacity:0;transform:translateY(-34px)}to{opacity:1;transform:none}}
@keyframes lp-left{from{opacity:0;transform:translateX(-44px)}to{opacity:1;transform:none}}
@keyframes lp-right{from{opacity:0;transform:translateX(44px)}to{opacity:1;transform:none}}
@keyframes lp-zoom{from{opacity:0;transform:scale(.8)}to{opacity:1;transform:none}}
@keyframes lp-flip{from{opacity:0;transform:perspective(600px) rotateX(-40deg)}to{opacity:1;transform:none}}
@keyframes lp-bounce{0%{opacity:0;transform:translateY(40px)}55%{opacity:1;transform:translateY(-12px)}75%{transform:translateY(5px)}100%{transform:none}}
@keyframes lp-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.07)}}
@keyframes lp-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-10px)}}
@keyframes lp-shake{0%,86%,100%{transform:none}88%{transform:translateX(-5px)}91%{transform:translateX(5px)}94%{transform:translateX(-4px)}97%{transform:translateX(4px)}}
@keyframes lp-glow{0%,100%{filter:drop-shadow(0 0 0 transparent)}50%{filter:drop-shadow(0 0 14px var(--lp-accent))}}
@keyframes lp-swing{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(3deg)}}
@keyframes lp-spin{to{transform:rotate(360deg)}}
@keyframes lp-blur{from{opacity:0;filter:blur(14px)}to{opacity:1;filter:none}}
@keyframes lp-rise{from{opacity:0;transform:translateY(60px) scale(.92)}to{opacity:1;transform:none}}
@keyframes lp-rotate{from{opacity:0;transform:rotate(-8deg) scale(.9)}to{opacity:1;transform:none}}
@keyframes lp-heartbeat{0%,40%,100%{transform:scale(1)}10%,30%{transform:scale(1.08)}20%{transform:scale(.97)}}
@keyframes lp-wobble{0%,70%,100%{transform:none}75%{transform:rotate(-4deg)}80%{transform:rotate(4deg)}85%{transform:rotate(-3deg)}90%{transform:rotate(2deg)}}
[data-anim=blur].lp-in{animation-name:lp-blur}[data-anim=rise].lp-in{animation-name:lp-rise}[data-anim=rotate].lp-in{animation-name:lp-rotate}
.lp-l-heartbeat{animation:lp-heartbeat 1.6s ease-in-out infinite}.lp-l-wobble{animation:lp-wobble 3s ease-in-out infinite}
.lp-h-shine{position:relative;overflow:hidden}.lp-h-shine:after{content:'';position:absolute;top:0;bottom:0;left:-70%;width:40%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.5),transparent);transform:skewX(-20deg);transition:left .7s;pointer-events:none}.lp-h-shine:hover:after{left:130%}
[data-stg]:not(.lp-in)>:last-child>*{opacity:0}
[data-stg].lp-in>:last-child>*{animation:lp-up .55s ease-out both}
[data-stg].lp-in>:last-child>:nth-child(2){animation-delay:0.12s}[data-stg].lp-in>:last-child>:nth-child(3){animation-delay:0.24s}[data-stg].lp-in>:last-child>:nth-child(4){animation-delay:0.36s}[data-stg].lp-in>:last-child>:nth-child(5){animation-delay:0.48s}[data-stg].lp-in>:last-child>:nth-child(6){animation-delay:0.60s}[data-stg].lp-in>:last-child>:nth-child(7){animation-delay:0.72s}[data-stg].lp-in>:last-child>:nth-child(8){animation-delay:0.84s}[data-stg].lp-in>:last-child>:nth-child(9){animation-delay:0.96s}[data-stg].lp-in>:last-child>:nth-child(10){animation-delay:1.08s}[data-stg].lp-in>:last-child>:nth-child(11){animation-delay:1.20s}[data-stg].lp-in>:last-child>:nth-child(12){animation-delay:1.32s}
@media (hover:none){.lp-root [style*="background-attachment: fixed"]{background-attachment:scroll!important}}
@media (prefers-reduced-motion:reduce){[data-stg]>:last-child>*{opacity:1!important;animation:none!important}.lp-l-heartbeat,.lp-l-wobble{animation:none}}
.lp-zoomable{cursor:zoom-in}
@keyframes lp-marq{from{transform:translateX(0)}to{transform:translateX(-50%)}}
[data-anim]:not(.lp-in){opacity:0}
[data-anim].lp-in{animation-duration:var(--ad,.7s);animation-delay:var(--adl,0s);animation-fill-mode:both;animation-timing-function:ease-out}
[data-anim=fade].lp-in{animation-name:lp-fade}[data-anim=up].lp-in{animation-name:lp-up}[data-anim=down].lp-in{animation-name:lp-down}[data-anim=left].lp-in{animation-name:lp-left}
[data-anim=right].lp-in{animation-name:lp-right}[data-anim=zoom].lp-in{animation-name:lp-zoom}[data-anim=flip].lp-in{animation-name:lp-flip}[data-anim=bounce].lp-in{animation-name:lp-bounce}
.lp-l-pulse{animation:lp-pulse 1.8s ease-in-out infinite}.lp-l-float{animation:lp-float 3.2s ease-in-out infinite}.lp-l-shake{animation:lp-shake 3s ease-in-out infinite}
.lp-l-glow{animation:lp-glow 2s ease-in-out infinite}.lp-l-swing{animation:lp-swing 2.4s ease-in-out infinite;transform-origin:top center}.lp-l-spin{animation:lp-spin 6s linear infinite}
.lp-h-lift,.lp-h-scale,.lp-h-glow,.lp-h-tilt{transition:transform .25s,box-shadow .25s,filter .25s}
.lp-h-lift:hover{transform:translateY(-8px);box-shadow:0 18px 40px rgba(0,0,0,.2)}.lp-h-scale:hover{transform:scale(1.05)}
.lp-h-glow:hover{box-shadow:0 0 0 3px var(--lp-accent),0 10px 30px color-mix(in srgb,var(--lp-accent) 45%,transparent)}.lp-h-tilt:hover{transform:rotate(-2deg) scale(1.03)}
@media (prefers-reduced-motion:reduce){[data-anim]{opacity:1!important;animation:none!important}.lp-l-pulse,.lp-l-float,.lp-l-shake,.lp-l-glow,.lp-l-swing,.lp-l-spin{animation:none}}
.lp-snap{padding:8px 4px 34px;margin:-8px -4px -26px;display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;scroll-behavior:smooth}.lp-snap::-webkit-scrollbar{display:none}
.lp-snap>*{scroll-snap-align:start;flex:0 0 calc((100% - var(--gap,12px)*(var(--cols,3) - 1))/var(--cols,3))}
.lp-root{container-type:inline-size;position:relative;margin:0 auto;-webkit-text-size-adjust:100%}
.lp-root *{box-sizing:border-box}
.lp-root img{max-width:100%;display:block}
.lp-row{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));margin:0 auto;width:100%}
.lp-col{min-width:0;display:flex;flex-direction:column}
.lp-f-lalsalu #order{zoom:1.18;text-align:left}
.lp-f-lalsalu #order,.lp-f-lalsalu #order *{font-family:'Lal Salu','Hind Siliguri','Noto Sans Bengali',sans-serif!important}
.lp-f-lalsalu ul li{align-items:center!important}
.lp-f-lalsalu ul li>span:first-child{margin-top:0!important}
@container (max-width:719px){
 .lp-f-lalsalu [data-id]{text-align:center!important;--jc:center!important;--ai:center!important;--fd:column!important}
 .lp-f-lalsalu [data-id] div:not(#order,#order *){text-align:center!important}
}
@container (max-width:719px){
 .lp-f-lalsalu #order{zoom:1.04}
 .lp-f-lalsalu p,.lp-f-lalsalu blockquote,.lp-f-lalsalu li span,.lp-f-lalsalu [data-id] span{line-height:1.4!important}
 .lp-f-lalsalu h1,.lp-f-lalsalu h2,.lp-f-lalsalu h3{line-height:1.22!important}
 .lp-f-lalsalu h1,.lp-f-lalsalu h2,.lp-f-lalsalu p{text-wrap:balance}
}
.lp-fs{font-size:var(--fs)}
.lp-fl{font-size:var(--fs,var(--fl-d))}
@container (max-width:719px){
 .lp-fl{font-size:var(--fs,var(--fl-m,var(--fl-d)))}
 .lp-row{display:flex;flex-direction:column}
 .lp-col{grid-column:1/-1!important;width:100%}
 .lp-rev{flex-direction:column-reverse}
}
.lp-pt{display:flex;align-items:stretch;gap:8px;font-family:'Baloo Da 2','Hind Siliguri',system-ui,sans-serif}
.lp-pt[data-v=strip]{background:#fff;color:#1c1a3a;border-radius:22px;padding:8px;box-shadow:0 8px 24px rgba(120,60,0,.14);width:100%}
.lp-pt-c{flex:1 1 0;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:6px 8px;line-height:1.15;font-family:'Baloo Da 2','Hind Siliguri',system-ui,sans-serif}
.lp-pt-o{flex:1.45 1 0;color:var(--lp-accentText);background:linear-gradient(135deg,color-mix(in srgb,var(--lp-accent) 78%,#ffb066),var(--lp-accent));border-radius:18px;transform:skewX(-9deg);box-shadow:0 6px 16px color-mix(in srgb,var(--lp-accent) 40%,transparent)}
.lp-pt-o>*{transform:skewX(9deg)}
.lp-pt[data-v=banner] .lp-pt-c:not(.lp-pt-o){background:#fff;color:#1c1a3a;border-radius:18px}
.lp-pt-l{font-size:14px;font-weight:700;opacity:.9}.lp-pt-n{font-weight:800;font-size:26px;line-height:1.1;font-family:'Baloo Da 2','Hind Siliguri',system-ui,sans-serif}
.lp-pt-n.o{font-size:38px}.lp-pt-n.f{color:var(--lp-accent)}
.lp-pt-n.r{text-decoration:line-through;text-decoration-color:#dc2626;text-decoration-thickness:2px}
.lp-pt[data-v=banner] .lp-pt-n{font-size:27px}.lp-pt[data-v=banner] .lp-pt-n.o{font-size:46px}
.lp-pt[data-v=banner] .lp-pt-c{min-height:92px}
.lp-offer{position:relative;overflow:hidden;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.5fr);align-items:center;gap:28px;color:#fff;border-radius:30px;padding:26px 30px;background:linear-gradient(120deg,var(--ob1,#0b2a57),var(--ob2,#143a70))}
.lp-offer:after{content:'';position:absolute;right:0;bottom:0;width:130px;height:30px;background:var(--lp-accent);border-top-left-radius:130px 30px}
.lp-offer-t{padding-right:28px;border-right:1px solid rgba(255,255,255,.28)}
.lp-offer-h{font-family:'Baloo Da 2','Hind Siliguri',sans-serif;font-size:44px;font-weight:800;line-height:1.1;margin:0}
.lp-offer-h b{color:#ff8a1f}
.lp-offer-s{margin:6px 0 0;font-size:18px;line-height:1.5;opacity:.95}
.lp-cards{display:grid;gap:var(--cg,18px);grid-template-columns:repeat(var(--cols,3),minmax(0,1fr));position:relative}
.lp-card{display:flex;flex-direction:row;align-items:center;gap:14px;background:var(--lp-surface);color:var(--lp-text);border-radius:22px;padding:12px;box-shadow:0 8px 24px rgba(120,60,0,.09);min-width:0}
.lp-ci{flex:none;width:var(--iw,40%);height:auto;aspect-ratio:var(--ratio,auto);object-fit:cover;border-radius:16px}
.lp-cb{min-width:0;flex:1}
.lp-ct-t{font-family:'Baloo Da 2','Hind Siliguri',sans-serif;font-weight:800;line-height:1.15;font-size:var(--ts,22px)}.lp-ct-s{font-weight:800;font-style:italic;font-size:calc(var(--ts,22px) * .85);margin-top:4px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.lp-ct-b{background:linear-gradient(135deg,#ff8a1f,var(--lp-accent));color:var(--lp-accentText);border-radius:8px;padding:1px 10px;font-style:normal}
.lp-ct-x{margin-top:6px;line-height:1.5;color:var(--lp-muted);font-size:var(--xs,15px)}
.lp-cards[data-d=stack] .lp-card{flex-direction:column;text-align:center}.lp-cards[data-d=stack] .lp-ci{width:100%}
.lp-conn{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:44px;height:44px;border-radius:99px;background:var(--lp-accent);color:var(--lp-accentText);display:flex;align-items:center;justify-content:center;box-shadow:0 6px 16px rgba(0,0,0,.2);z-index:2}
.lp-conn .dn{display:none}
.lp-rc{display:flex;gap:14px;align-items:center;background:var(--lp-surface);border-radius:22px;padding:14px;box-shadow:0 8px 24px rgba(120,60,0,.09);height:100%}
.lp-rc img{width:76px;height:76px;border-radius:99px;object-fit:cover;flex:none}
@container (min-width:720px) and (max-width:1023px){
 .lp-fl{font-size:var(--fs,var(--fl-t,var(--fl-d)))}
 .lp-cards[data-t=stack] .lp-card{flex-direction:column;text-align:center}.lp-cards[data-t=stack] .lp-ci{width:100%}
 .lp-cards[data-t=row] .lp-card{flex-direction:row;text-align:left}.lp-cards[data-t=row] .lp-ci{width:var(--iw,40%)}
 .lp-offer{padding:22px}.lp-offer-h{font-size:32px}
}
@container (max-width:719px){
 .lp-cards[data-m=stack] .lp-card{flex-direction:column;text-align:center;padding:8px;gap:8px}.lp-cards[data-m=stack] .lp-ci{width:100%}
 .lp-cards[data-m=row] .lp-card{flex-direction:row;text-align:left}.lp-cards[data-m=row] .lp-ci{width:var(--iw,40%)}
 .lp-cards[data-mt="0"] .lp-ct-x{display:none}
 .lp-ct-t{font-size:var(--tsm,var(--ts,18px))}.lp-ct-s{font-size:calc(var(--tsm,var(--ts,18px)) * .8);gap:6px}.lp-ct-b{padding:0 8px}.lp-ct-x{font-size:var(--xsm,var(--xs,14px))}
 .lp-conn{position:static;transform:none;background:none;box-shadow:none;color:var(--lp-accent);width:auto;height:34px;justify-self:center;grid-column:1/-1}
 .lp-conn .rt{display:none}.lp-conn .dn{display:block}
 .lp-pt-l{font-size:13px}.lp-pt-n{font-size:21px}.lp-pt-n.o{font-size:29px}
 .lp-pt[data-v=banner] .lp-pt-n{font-size:18px}.lp-pt[data-v=banner] .lp-pt-n.o{font-size:28px}.lp-pt[data-v=banner] .lp-pt-c{min-height:70px;padding:4px}
 .lp-pt{gap:6px}.lp-pt[data-v=strip]{padding:6px}
 .lp-offer{grid-template-columns:1fr;gap:14px;padding:20px 14px 28px;text-align:center;border-radius:26px}
 .lp-offer-t{padding:0;border:0}.lp-offer-h{font-size:30px}.lp-offer-s{font-size:15px}
 .lp-rc{padding:12px;gap:12px}.lp-rc img{width:72px;height:72px}
}
.lp-bl{position:absolute;inset:-24px;z-index:0;background-size:cover;background-position:center 58%;transform:scale(1.06);opacity:.24;pointer-events:none}
.lp-ov{position:absolute;inset:0;z-index:0;pointer-events:none}
.lp-eb{display:inline-flex;align-items:center;gap:9px;color:#df6414;font-size:var(--fs,15px);font-weight:700;margin:0}
.lp-pp{display:grid;grid-template-columns:.8fr 1.2fr;align-items:center;min-height:112px;background:rgba(255,255,255,.94);border:1px solid #eee8df;border-radius:22px;padding:17px 22px;box-shadow:0 12px 36px color-mix(in srgb,var(--lp-deep) 8%,transparent);position:relative;overflow:hidden;text-align:left;width:100%}
.lp-pp:after{content:'';position:absolute;right:-44px;top:-75px;width:170px;height:170px;border-radius:50%;background:color-mix(in srgb,var(--lp-accent) 7%,transparent);pointer-events:none}
.lp-pp-r{padding-right:18px;border-right:1px solid #e9e3da}.lp-pp-o{padding-left:22px;position:relative;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:12px}.lp-pp-fd{display:inline-flex;align-items:center;gap:7px;flex-shrink:0;background:var(--lp-deep,#0f2a4a);color:#fff;border-radius:999px;padding:9px 16px;font-size:17px;font-weight:700;line-height:1;white-space:nowrap;box-shadow:0 6px 16px color-mix(in srgb,var(--lp-deep,#0f2a4a) 22%,transparent)}
.lp-pp-l{display:block;color:#7b8491;font-size:15px;font-weight:500;margin-bottom:2px}
.lp-pp-rv{display:block;color:#7d8794;font-size:27px;font-weight:600;text-decoration:line-through;text-decoration-color:#d76d54;text-decoration-thickness:2px;white-space:nowrap}
.lp-pp-ov{display:block;color:var(--lp-accent);font-size:clamp(34px,4cqw,46px);line-height:1.05;font-weight:700;white-space:nowrap}
.lp-ob{position:relative;overflow:hidden;display:flex;align-items:center;justify-content:space-between;gap:30px;padding:38px 48px;border-radius:28px;color:#fff;background:linear-gradient(112deg,var(--ob1,var(--lp-deep)) 0%,color-mix(in srgb,var(--ob1,var(--lp-deep)) 90%,#fff) 72%,color-mix(in srgb,var(--ob1,var(--lp-deep)) 80%,#fff) 100%);box-shadow:0 22px 54px color-mix(in srgb,var(--lp-deep) 20%,transparent)}
.lp-ob:before{content:'';position:absolute;width:360px;height:360px;right:18%;top:-230px;border:1px solid rgba(255,255,255,.13);border-radius:50%}
.lp-ob:after{content:'';position:absolute;width:250px;height:250px;right:22%;bottom:-205px;border:1px solid color-mix(in srgb,var(--lp-accent) 45%,transparent);border-radius:50%}
.lp-ob>*{position:relative;z-index:1}
.lp-ob h2{margin:0 0 7px;font-size:clamp(27px,3cqw,37px);line-height:1.2;font-weight:700}
.lp-ob-s{margin:0;color:rgba(255,255,255,.72);font-size:17px}
.lp-ob-p{display:flex;align-items:center;gap:25px}
.lp-ob-r{color:rgba(255,255,255,.68);font-size:16px;white-space:nowrap}.lp-ob-r s{display:block;font:21px Arial,sans-serif}
.lp-ob-b{color:color-mix(in srgb,var(--lp-accent) 70%,#fff);font:800 clamp(38px,4.4cqw,55px) Arial,sans-serif;white-space:nowrap}
.lp-pill{display:inline-flex;justify-content:center;align-items:center;gap:13px;min-height:58px;padding:0 30px;border-radius:999px;color:var(--lp-accentText);background:var(--lp-accent);font:700 19px inherit;font-family:inherit;border:0;cursor:pointer;box-shadow:0 12px 26px color-mix(in srgb,var(--lp-accent) 28%,transparent);text-decoration:none}
.lp-fr{position:relative}
.lp-fr-in{position:relative;overflow:hidden;border-radius:var(--fr,34px);background:rgba(243,238,230,.78);box-shadow:0 24px 70px color-mix(in srgb,var(--lp-deep) 10%,transparent);border:1px solid rgba(255,255,255,.62);isolation:isolate}
.lp-fr-in:before{content:'';position:absolute;inset:0;background:linear-gradient(135deg,rgba(255,255,255,.45),transparent 48%);z-index:1;pointer-events:none}
.lp-fr-in img{position:relative;z-index:2;display:block;width:100%;height:auto;max-height:var(--fh,600px);padding:20px 22px 8px;box-sizing:border-box;object-position:center bottom;filter:drop-shadow(0 22px 20px rgba(35,40,45,.13))}
.lp-fr-cap{position:absolute;left:24px;bottom:22px;z-index:3;background:rgba(255,255,255,.93);color:var(--lp-deep);border:1px solid #fff;border-radius:13px;padding:10px 17px;font-size:15px;font-weight:600;box-shadow:0 8px 24px color-mix(in srgb,var(--lp-deep) 9%,transparent)}
.lp-fr-orb{position:absolute;width:130px;height:130px;border:1px solid color-mix(in srgb,var(--lp-accent) 22%,transparent);border-radius:50%;right:-28px;top:-25px;pointer-events:none}
.lp-card.ov{position:relative;display:block;padding:0;border-radius:24px;overflow:hidden;min-height:var(--mh,300px);background:#e9e1d7;box-shadow:none}
.lp-card.ov .lp-ci{position:absolute;inset:0;width:100%;height:100%;aspect-ratio:auto;border-radius:0}
.lp-card.ov:after{content:'';position:absolute;inset:35% 0 0;background:linear-gradient(transparent,var(--tint,rgba(13,27,45,.72)))}
.lp-card.ov .lp-cb{position:absolute;z-index:2;left:24px;right:24px;bottom:22px;color:#fff}
.lp-card.ov .lp-ct-t{font-size:var(--ts,23px);font-weight:600;line-height:1.3}
.lp-card.inf{display:block;border:1px solid #e9e3da;border-radius:19px;padding:25px 21px 24px;min-height:175px;box-shadow:none;background:var(--lp-surface);transition:transform .25s,box-shadow .25s,border-color .25s}
.lp-card.inf:hover{transform:translateY(-5px);border-color:color-mix(in srgb,var(--lp-accent) 35%,transparent);box-shadow:0 16px 34px color-mix(in srgb,var(--lp-deep) 8%,transparent)}
.lp-ck{color:var(--lp-accent);font:700 13px Arial,sans-serif;letter-spacing:.08em}
.lp-card.inf .lp-ct-t{color:var(--lp-deep);font-size:var(--ts,21px);font-weight:700;margin:13px 0 7px;line-height:1.25}
.lp-card.inf .lp-ct-x{margin:0;font-size:var(--xs,16px);line-height:1.55}
@container (max-width:900px){.lp-pp-t{}}
@container (max-width:719px){
 .lp-pp{max-width:430px;margin:0 auto;padding:15px 14px;border-radius:18px;min-height:104px;grid-template-columns:.85fr 1.15fr}.lp-pp-r{padding-right:10px}.lp-pp-o{padding-left:14px}.lp-pp-fd{display:none}.lp-pp-l{font-size:13px}.lp-pp-rv{font-size:clamp(21px,6cqw,25px)}.lp-pp-ov{font-size:clamp(31px,8.5cqw,39px)}
 .lp-ob{display:block;padding:27px 20px 25px;border-radius:22px;text-align:center}.lp-ob h2{font-size:26px}.lp-ob-s{font-size:15px}.lp-ob-p{justify-content:center;gap:18px;margin:22px 0 20px}.lp-ob-r{font-size:13px;text-align:left}.lp-ob-r s{font-size:18px}.lp-ob-b{font-size:clamp(35px,10cqw,45px)}.lp-ob .lp-pill{width:100%;min-height:56px;font-size:18px}.lp-ob-act .lp-pair{width:100%}
 .lp-fr-in{--fr:24px}.lp-fr-in img{padding:12px 12px 4px}.lp-fr-cap{left:13px;bottom:13px;font-size:13px;padding:8px 12px}.lp-fr-orb{width:90px;height:90px;right:-12px;top:-15px}
 .lp-card.ov{min-height:var(--mhm,235px)}.lp-card.ov .lp-cb{left:18px;right:18px;bottom:17px}.lp-card.ov .lp-ct-t{font-size:var(--tsm,20px)}
 .lp-card.inf{min-height:155px;padding:18px 15px;border-radius:16px}.lp-card.inf .lp-ct-t{font-size:var(--tsm,18px);margin-top:10px}.lp-card.inf .lp-ct-x{font-size:var(--xsm,14px);line-height:1.48}
}
.lp-mx{width:100%;border:1px solid #e9e3da;border-radius:20px;overflow:hidden;background:var(--lp-surface);font-size:var(--fs,16px)}
.lp-mx-r{display:grid;grid-template-columns:1.25fr 1fr 1fr 1fr;border-top:1px solid #eee8df}
.lp-mx-r:first-child{border-top:0}
.lp-mx-c{padding:14px 12px;display:flex;align-items:center;justify-content:center;text-align:center;line-height:1.35;color:var(--lp-muted);min-width:0}
.lp-mx-c:first-child{justify-content:flex-start;text-align:left;color:var(--lp-text);font-weight:600;padding-left:20px}
.lp-mx-c.hl{background:color-mix(in srgb,var(--lp-accent) 9%,transparent);color:var(--lp-deep);font-weight:700}
.lp-mx-h .lp-mx-c{font-weight:700;color:var(--lp-deep);font-size:.95em;padding-top:16px;padding-bottom:16px}
.lp-mx-h .lp-mx-c.hl{background:var(--lp-accent);color:var(--lp-accentText)}
.lp-mx-y,.lp-mx-n{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:50%;font-weight:800;font-size:15px}
.lp-mx-y{background:#16a34a;color:#fff}.lp-mx-n{background:#fee2e2;color:#dc2626}
.lp-card.ov.bl{display:flex;flex-direction:column;min-height:0;background:var(--lp-surface);border:1px solid #e9e3da}
.lp-card.ov.bl .lp-ci{position:static;width:100%;height:auto;aspect-ratio:auto;object-fit:cover;border-radius:0}
.lp-card.ov.bl:after{display:none}
.lp-card.ov.bl .lp-cb{position:static;color:var(--lp-deep);padding:16px 20px 18px}
.lp-card.ov.bl .lp-ck{font-size:13px}
@container (max-width:719px){.lp-mx-c{padding:11px 5px;font-size:.88em}.lp-mx-c:first-child{padding-left:11px}.lp-mx-r{grid-template-columns:1.2fr 1fr 1fr 1fr}.lp-mx-y,.lp-mx-n{width:22px;height:22px;font-size:13px}.lp-card.ov.bl .lp-cb{padding:13px 15px 15px}}
.lp-note{color:var(--lp-muted)}
@container (max-width:719px){.lp-steps-row{grid-template-columns:1fr!important}.lp-counter{grid-template-columns:repeat(2,minmax(0,1fr))!important}}
@container (max-width:719px){.lp-note{flex-basis:100%!important;text-align:center!important}}
.lp-edit [data-lp]{cursor:pointer}
.lp-edit [data-lp]:hover{outline:1px dashed #60a5fa;outline-offset:-1px}
.lp-edit [data-lp].lp-sel{outline:2px solid #2563eb!important;outline-offset:-2px}
.lp-edit [contenteditable=true]{outline:none;cursor:text;min-width:12px}
.lp-edit [contenteditable=true]:focus{box-shadow:0 0 0 2px rgba(37,99,235,.45);border-radius:3px}
.lp-faq summary{list-style:none;cursor:pointer}.lp-faq summary::-webkit-details-marker{display:none}
@keyframes lp-ctapulse{0%{transform:scale(1);box-shadow:0 0 0 0 rgba(217,80,10,.5)}35%{transform:scale(1.05);box-shadow:0 0 0 14px rgba(217,80,10,0)}42%{transform:scale(1.05) rotate(-1.2deg)}49%{transform:scale(1.05) rotate(1.2deg)}56%{transform:scale(1.05) rotate(0)}100%{transform:scale(1);box-shadow:0 0 0 0 rgba(217,80,10,0)}}
@keyframes lp-sheen{0%{left:-60%}55%,100%{left:130%}}
@keyframes lp-hlmove{from{background-position:0 0}to{background-position:-250% 0}}
@keyframes lp-gfill{0%{transform:scaleX(0)}60%,100%{transform:scaleX(1)}}
.lp-cta,.lp-l-cta{position:relative;overflow:hidden;animation:lp-ctapulse 2.6s ease-in-out infinite}
.lp-cta:after,.lp-sheen:after{content:'';position:absolute;top:0;bottom:0;left:-60%;width:38%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.55),transparent);transform:skewX(-20deg);animation:lp-sheen 2.8s ease-in-out infinite;pointer-events:none}
.lp-sheen{position:relative;overflow:hidden}
.lp-fr-cap{animation:lp-float 3.4s ease-in-out infinite}
.lp-hl{display:inline;padding:2px 22px 6px;border-radius:16px;-webkit-box-decoration-break:clone;box-decoration-break:clone;background:linear-gradient(100deg,color-mix(in srgb,var(--lp-accent) 26%,#fff),color-mix(in srgb,var(--lp-accent) 14%,#fff),color-mix(in srgb,var(--lp-accent) 26%,#fff),color-mix(in srgb,var(--lp-accent) 9%,#fff),color-mix(in srgb,var(--lp-accent) 26%,#fff));background-size:250% 100%;animation:lp-hlmove 7s linear infinite;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--lp-accent) 35%,#fff)}
.lp-gg-t{height:12px;border-radius:999px;background:#CFE0EE;overflow:hidden}
.lp-gg-f{height:100%;width:100%;border-radius:999px;background:linear-gradient(90deg,#F08A4B,var(--lp-accent));transform-origin:left center;animation:lp-gfill 4s ease-out infinite}
.lp-gg-l{display:flex;justify-content:space-between;gap:12px;margin-top:10px;font-size:14px;color:var(--lp-muted)}.lp-gg-l b{color:color-mix(in srgb,var(--lp-accent) 80%,#000)}
.lp-big{font-family:'Baloo Da 2','Hind Siliguri',sans-serif}.lp-big strong{font-size:.4em;margin-left:.2em;color:var(--lp-accent)}
.lp-cdb{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px 16px;font-size:15px;color:var(--lp-deep)}
.lp-cdb-t{display:inline-flex;align-items:center;gap:6px}
.lp-cdb-n{background:#fff;color:var(--lp-deep);border-radius:6px;padding:2px 9px;min-width:30px;text-align:center;font:800 17px 'Baloo Da 2','Hind Siliguri',sans-serif;box-shadow:0 1px 2px rgba(14,34,56,.12)}
.lp-cdb-c{color:color-mix(in srgb,var(--lp-accent) 80%,#000);font-weight:700}
.lp-cdb-s{color:color-mix(in srgb,var(--lp-accent) 80%,#000);font-weight:600}
.lp-cdi{font-size:17px;color:var(--lp-muted)}.lp-cdi b{color:var(--lp-accent);font-family:'Baloo Da 2','Hind Siliguri',sans-serif}
.lp-vid{max-width:860px;margin:0 auto;padding:10px;border-radius:24px;background:#fff;border:1px solid #E6E0D5;box-shadow:0 28px 56px rgba(14,34,56,.14)}
.lp-vid>*:first-child{border-radius:16px!important}
.lp-vid-cap{padding:12px 6px 4px;text-align:center;font-weight:700;color:#10264A;font-size:16px}
.lp-fr.w .lp-fr-in{background:#fff;border:1px solid #E6E0D5;box-shadow:0 28px 56px rgba(14,34,56,.16)}
.lp-fr.w:before{content:'';position:absolute;inset:5% -3%;border-radius:50%;background:#D6E7F5;opacity:.7;z-index:0;pointer-events:none}
.lp-pc{background:#fff;border:1px solid #E6E0D5;border-radius:20px;padding:26px 28px;display:flex;flex-direction:column;gap:20px;box-shadow:0 16px 40px rgba(14,34,56,.1);width:100%;max-width:560px;font-family:'Hind Siliguri',system-ui,sans-serif}
.lp-pc-top{display:flex;align-items:flex-end;justify-content:space-between;gap:16px}
.lp-pc-l{display:block;font-size:14px;color:var(--lp-muted);font-weight:500;margin-bottom:8px}
.lp-pc-p{display:flex;align-items:baseline;gap:14px}.lp-pc-p b{font:800 clamp(42px,4.5cqw,58px)/1 'Baloo Da 2','Hind Siliguri',sans-serif;color:var(--lp-accent)}.lp-pc-p s{font-size:22px;color:var(--lp-muted);text-decoration-color:#d76d54}
.lp-pc-pills{display:flex;flex-direction:column;align-items:flex-end;gap:8px}
.lp-pc-off{background:color-mix(in srgb,var(--lp-accent) 14%,#fff);color:color-mix(in srgb,var(--lp-accent) 80%,#000);border-radius:999px;padding:6px 15px;font-size:15px;font-weight:700}
.lp-pc-fd{display:inline-flex;align-items:center;gap:7px;background:var(--lp-deep);color:#fff;border-radius:999px;padding:9px 20px;font-size:19px;font-weight:700}
.lp-pc-btn{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;border:0;cursor:pointer;background:var(--lp-accent);color:var(--lp-accentText);border-radius:14px;padding:17px 24px;font:700 24px 'Baloo Da 2','Hind Siliguri',sans-serif;box-shadow:0 10px 22px color-mix(in srgb,var(--lp-accent) 28%,transparent)}
.lp-pc-note{text-align:center;font-size:15px;color:var(--lp-muted);font-weight:500}
.lp-ob.lt{background:#fff;color:var(--lp-deep);border:1px solid #E6E0D5;box-shadow:0 14px 36px rgba(14,34,56,.08)}
.lp-ob.lt:before,.lp-ob.lt:after{display:none}.lp-ob.lt h2{font-size:clamp(24px,2.5cqw,32px)}.lp-ob>div:first-child{flex:1 1 300px;min-width:0}.lp-ob-p{flex:none}.lp-ob .lp-pill{flex:none;white-space:nowrap}.lp-root h1,.lp-root h2,.lp-root h3{text-wrap:balance}.lp-card.ov.bl{align-items:stretch}.lp-ob.lt .lp-ob-s,.lp-ob.lt .lp-ob-r{color:var(--lp-muted)}.lp-ob.lt .lp-ob-b{color:var(--lp-accent)}
.lp-ob-act{display:flex;flex-direction:column;align-items:center;flex:none}
.lp-pair{display:flex;align-items:stretch;justify-content:center;gap:10px;width:100%;max-width:460px}
.lp-pair>button,.lp-pair>a{display:flex!important;flex:1 1 0;min-width:0;width:auto!important;margin:0!important;box-sizing:border-box;align-items:center;justify-content:center;gap:8px!important;min-height:58px!important;padding:8px!important;border:2px solid var(--lp-accent)!important;border-radius:14px!important;font-family:inherit;font-size:clamp(16px,5cqw,20px)!important;font-weight:800!important;line-height:1.25!important;text-align:center;cursor:pointer}
.lp-ob-act .lp-pair{width:390px}
.lp-ob-cd{margin-top:10px;font-size:17px;color:var(--lp-muted)}.lp-ob-cd b{color:var(--lp-accent);font-family:'Baloo Da 2','Hind Siliguri',sans-serif}
.lp-cards[data-k=num] .lp-ck{font:800 36px/1 'Baloo Da 2','Hind Siliguri',sans-serif;letter-spacing:0}
.lp-d-hero{background:radial-gradient(circle at 88% 12%,rgba(217,80,10,.1),transparent 36%),radial-gradient(circle at 8% 95%,rgba(110,165,215,.28),transparent 42%),repeating-linear-gradient(100deg,rgba(14,34,56,.022) 0 1px,transparent 1px 7px),url("data:image/svg+xml,%3Csvg%20xmlns=%27http://www.w3.org/2000/svg%27%20width=%2726%27%20height=%2726%27%3E%3Ccircle%20cx=%272%27%20cy=%272%27%20r=%271.1%27%20fill=%27%230E2238%27%20fill-opacity=%27.11%27/%3E%3C/svg%3E"),linear-gradient(120deg,#FBF8F3 0%,#F3F7FA 55%,#E6F0F8 100%);overflow:hidden}
.lp-d-hero:before{content:'';position:absolute;left:-90px;bottom:-70px;width:520px;height:570px;background:url("data:image/svg+xml,%3Csvg%20xmlns=%27http://www.w3.org/2000/svg%27%20viewBox=%270%200%20420%20470%27%20fill=%27none%27%20stroke=%27%230E2238%27%20stroke-opacity=%27.09%27%20stroke-width=%272.5%27%20stroke-linejoin=%27round%27%3E%3Cpath%20d=%27M40%2090H300L380%2060H120Z%27/%3E%3Cpath%20d=%27M40%20195H300L380%20165H120Z%27/%3E%3Cpath%20d=%27M40%20300H300L380%20270H120Z%27/%3E%3Cpath%20d=%27M40%20405H300L380%20375H120Z%27/%3E%3Cpath%20d=%27M40%2090V405M300%2090V405M380%2060V375M120%2060V375%27/%3E%3C/svg%3E") no-repeat center/contain;pointer-events:none;z-index:0}
.lp-d-dots{background:url("data:image/svg+xml,%3Csvg%20xmlns=%27http://www.w3.org/2000/svg%27%20width=%2726%27%20height=%2726%27%3E%3Ccircle%20cx=%272%27%20cy=%272%27%20r=%271.1%27%20fill=%27%230E2238%27%20fill-opacity=%27.11%27/%3E%3C/svg%3E"),linear-gradient(180deg,#FBF8F3,#F7F1E8)}
.lp-d-load{background:url("data:image/svg+xml,%3Csvg%20xmlns=%27http://www.w3.org/2000/svg%27%20width=%27120%27%20height=%2722%27%3E%3Cpath%20d=%27M1%2022V4M25%2022V13M49%2022V13M73%2022V13M97%2022V13%27%20stroke=%27%230E2238%27%20stroke-opacity=%27.22%27%20stroke-width=%272%27/%3E%3C/svg%3E") repeat-x 0 100%,url("data:image/svg+xml,%3Csvg%20xmlns=%27http://www.w3.org/2000/svg%27%20width=%27120%27%20height=%2722%27%3E%3Cpath%20d=%27M1%200V18M25%200V9M49%200V9M73%200V9M97%200V9%27%20stroke=%27%230E2238%27%20stroke-opacity=%27.22%27%20stroke-width=%272%27/%3E%3C/svg%3E") repeat-x 0 0,radial-gradient(circle at 20% 50%,rgba(255,255,255,.75),transparent 55%),linear-gradient(120deg,#EAF3FA 0%,#F3F8FC 100%);border-top:1px solid #DCE8F2;border-bottom:1px solid #DCE8F2}
.lp-d-offer{background:radial-gradient(circle at 85% 0%,rgba(217,80,10,.09),transparent 42%),url("data:image/svg+xml,%3Csvg%20xmlns=%27http://www.w3.org/2000/svg%27%20width=%2726%27%20height=%2726%27%3E%3Ccircle%20cx=%272%27%20cy=%272%27%20r=%271.1%27%20fill=%27%230E2238%27%20fill-opacity=%27.11%27/%3E%3C/svg%3E"),#FBF8F3}
@container (max-width:719px){
 .lp-hl{padding:4px 16px 7px;border-radius:12px}.lp-nwm{white-space:nowrap!important}
 .lp-pc{padding:14px 18px;gap:8px;align-items:center;text-align:center;border-radius:18px}.lp-pc-top{flex-direction:column;align-items:center;gap:8px}.lp-pc-p{justify-content:center}.lp-pc-p b{font-size:38px}.lp-pc-p s{font-size:16px}.lp-pc-pills{flex-direction:row;align-items:center}.lp-pc-off{font-size:13px;padding:5px 12px}.lp-pc-fd{font-size:14px;padding:5px 14px}.lp-pc-btn,.lp-pc-note,.lp-pc .lp-pair{display:none!important}
 .lp-cdb{font-size:13px;gap:4px 8px}.lp-cdb-n{font:800 15px 'Baloo Da 2','Hind Siliguri',sans-serif;padding:1px 7px;min-width:0}
 .lp-d-hero:before{width:340px;height:372px;left:-110px;bottom:-60px}
 .lp-cards[data-k=num] .lp-ck{font-size:30px}.lp-ob.lt{text-align:center}
}
@media (prefers-reduced-motion:reduce){.lp-cta,.lp-l-cta,.lp-hl,.lp-fr-cap,.lp-gg-f{animation:none}.lp-cta:after,.lp-sheen:after{display:none}}
`;

/** `{img0}`, `{img1}` … stand for the product's own photos, so a template shows the real product before anything is edited. */
export function resolveImg(src: string | undefined, product: any): string {
  const m = /^\{img(\d)\}$/.exec(src || '');
  if (!m) return src || '';
  const list: any[] = product?.images || [];
  return list[+m[1]]?.image_url || list[+m[1] % Math.max(list.length, 1)]?.image_url || list[0]?.image_url || '';
}

const sub = (s: any, product: any) => {
  const str = typeof s === 'string' ? s : '';
  if (!product) return str;
  const off = product.compare_price && product.compare_price > product.price ? Math.round((1 - product.price / product.compare_price) * 100) : 0;
  return str.replace(/\{off\}/g, off.toLocaleString('bn-BD')).replace(/\{name\}/g, product.name_en || '').replace(/\{price\}/g, bnTaka(product.price)).replace(/\{compare\}/g, product.compare_price ? bnTaka(product.compare_price) : '');
};

/** Fluid text size: [min px, % of page width, max px] per device, used as the default until a size is set in the Style tab. */
const fluidVars = (f: any): Record<string, string> | undefined => {
  if (!f) return undefined;
  const c = (a?: number[]) => (a ? `clamp(${a[0]}px,${a[1]}cqw,${a[2]}px)` : undefined);
  const o: Record<string, string> = {};
  if (f.d) o['--fl-d'] = c(f.d)!;
  if (f.t) o['--fl-t'] = c(f.t)!;
  if (f.m) o['--fl-m'] = c(f.m)!;
  return o;
};

function Rich({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return <>{parts.map((p, i) => (p.startsWith('**') && p.endsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : <span key={i}>{p}</span>))}</>;
}

interface Ctx { theme: LandingTheme; product?: any; edit?: EditHooks; checkout?: RenderProps['checkout'] }

/** Text that can be typed into in the editor, and is plain (with **bold**) on the live page. */
function Txt({ w, path, v, ctx, as: Tag = 'span', className, style }: { w: Widget; path: string; v: string; ctx: Ctx; as?: any; className?: string; style?: CSSProperties }) {
  if (ctx.edit) {
    return (
      <Tag
        className={className} style={{ ...style, whiteSpace: 'pre-wrap' }} contentEditable suppressContentEditableWarning
        onBlur={(e: any) => { const val = e.currentTarget.innerText.replace(/\n$/, ''); if (val !== v) ctx.edit!.onText(w.id, path, val); }}
        onClick={(e: any) => { ctx.edit!.onSelect(w.id); e.stopPropagation(); }}
        onKeyDown={(e: any) => { if (e.key === 'Enter' && Tag !== 'p' && Tag !== 'div') { e.preventDefault(); e.currentTarget.blur(); } }}
      >{v}</Tag>
    );
  }
  return <Tag className={className} style={{ ...style, whiteSpace: 'pre-line' }}><Rich text={sub(v, ctx.product)} /></Tag>;
}

function Icon({ name, size = 24, color }: { name?: string; size?: number; color?: string }) {
  if (!name) return null;
  const C = LP_ICONS[name];
  if (C) return <C width={size} height={size} color={color} strokeWidth={2} aria-hidden />;
  return <span style={{ fontSize: size, lineHeight: 1 }} aria-hidden>{name}</span>; // an emoji
}

export function videoEmbed(url: string): { kind: 'iframe' | 'file'; src: string } | null {
  if (!url) return null;
  const yt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/);
  if (yt) return { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${yt[1]}?rel=0` };
  const vm = url.match(/vimeo\.com\/(\d+)/);
  if (vm) return { kind: 'iframe', src: `https://player.vimeo.com/video/${vm[1]}` };
  if (/facebook\.com|fb\.watch/.test(url)) return { kind: 'iframe', src: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=false` };
  return { kind: 'file', src: url };
}

/** YouTube player script, loaded once and only when a video that autoplays comes into view. */
let ytApi: Promise<any> | null = null;
function loadYt(): Promise<any> {
  if (!ytApi) ytApi = new Promise((res) => {
    const w = window as any;
    if (w.YT?.Player) return res(w.YT);
    const prev = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => { prev?.(); res(w.YT); };
    const sc = document.createElement('script'); sc.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(sc);
  });
  return ytApi;
}

/**
 * Our own player for uploaded videos: the picture only, with no browser or YouTube chrome.
 * Tap to pause or play, one sound button and a thin progress line.
 */
/** Reports an uploaded file's own width / height once the browser knows it. */
const fileShape = (onShape?: (r: number) => void) => (e: { currentTarget: HTMLVideoElement }) => {
  const { videoWidth: w, videoHeight: h } = e.currentTarget;
  if (w && h) onShape?.(snapShape(w / h));
};

function CleanVideo({ vid, src, poster, loop, onShape }: { vid: React.RefObject<HTMLVideoElement>; src: string; poster?: string; loop?: boolean; onShape?: (r: number) => void }) {
  const [paused, setPaused] = useState(false);
  const [silent, setSilent] = useState(false);
  const [done, setDone] = useState(0);
  const toggle = () => {
    const v = vid.current; if (!v) return;
    if (v.paused) void v.play()?.catch(() => {}); else v.pause();
  };
  return (
    <>
      <video ref={vid} src={src} playsInline loop={loop} preload="metadata" poster={poster} disablePictureInPicture onClick={toggle} onLoadedMetadata={fileShape(onShape)}
        onContextMenu={(e) => e.preventDefault()} onPlay={() => setPaused(false)} onPause={() => setPaused(true)}
        onVolumeChange={(e) => setSilent(e.currentTarget.muted)} onTimeUpdate={(e) => setDone(e.currentTarget.currentTime / (e.currentTarget.duration || 1))}
        style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block', cursor: 'pointer' }} />
      {paused && (
        <button type="button" onClick={toggle} aria-label="ভিডিও চালু করুন" style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', width: 68, height: 68, borderRadius: 99, border: 0, padding: 0, background: 'rgba(0,0,0,.55)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
          <Play width={30} height={30} fill="#fff" />
        </button>
      )}
      <button type="button" onClick={() => { const v = vid.current; if (v) v.muted = !v.muted; }} aria-label={silent ? 'সাউন্ড চালু করুন' : 'সাউন্ড বন্ধ করুন'} style={{ position: 'absolute', right: 10, bottom: 12, width: 38, height: 38, borderRadius: 99, border: 0, padding: 0, background: 'rgba(0,0,0,.5)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
        {silent ? <VolumeX width={19} height={19} /> : <Volume2 width={19} height={19} />}
      </button>
      <span aria-hidden style={{ position: 'absolute', left: 0, bottom: 0, height: 3, width: `${done * 100}%`, background: 'rgba(255,255,255,.85)' }} />
    </>
  );
}

/**
 * Autoplays when it scrolls into view, with sound. If the browser refuses sound without a tap (most do),
 * it plays muted instead and shows a "turn sound on" button, so the video never sits stopped.
 */
function AutoVideo({ yt, file, poster, loop, frame, onShape }: { yt?: string; file?: string; poster?: string; loop?: boolean; frame: CSSProperties; onShape?: (r: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const player = useRef<any>(null);
  const vid = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(false);
  useEffect(() => {
    const el = box.current; if (!el) return;
    let done = false, timer = 0, watch = 0;
    // YouTube gives no progress events: read the position while it plays, for tracking.
    const report = (pl: any) => {
      const length = pl.getDuration?.() || 0;
      window.dispatchEvent(new CustomEvent(VIDEO_EVENT, { detail: { id: yt, percent: length > 0 ? ((pl.getCurrentTime?.() || 0) / length) * 100 : 0 } }));
    };
    const mutedPlay = (pl: any) => { try { pl.mute(); pl.playVideo(); setMuted(true); } catch { /* player gone */ } };
    const start = () => {
      if (done) return; done = true;
      if (file) {
        const v = vid.current; if (!v) return;
        v.muted = false;
        v.play().catch(() => { v.muted = true; setMuted(true); v.play().catch(() => {}); });
        return;
      }
      loadYt().then((YT) => {
        const mount = el.querySelector('[data-yt]'); if (!mount) return;
        player.current = new YT.Player(mount, {
          host: 'https://www.youtube-nocookie.com', videoId: yt, width: '100%', height: '100%',
          playerVars: { autoplay: 1, mute: 0, playsinline: 1, rel: 0, modestbranding: 1, controls: 0, fs: 0, iv_load_policy: 3, ...(loop ? { loop: 1, playlist: yt } : {}) },
          events: {
            onReady: (ev: any) => {
              ev.target.unMute(); ev.target.playVideo();
              // Slow networks only buffer (state 3): keep the sound. Mute only when the browser really refused to start it.
              timer = window.setTimeout(() => { if ([-1, 5].includes(ev.target.getPlayerState())) mutedPlay(ev.target); }, 4500);
            },
            onAutoplayBlocked: (ev: any) => mutedPlay(ev.target),
            onStateChange: (ev: any) => {
              window.clearInterval(watch);
              if (ev.data !== 1) return;
              setMuted(!!ev.target.isMuted?.());
              report(ev.target);
              watch = window.setInterval(() => report(ev.target), 2000);
            },
          },
        });
      }).catch(() => {});
    };
    if (!file) void loadYt().catch(() => {});
    if (!('IntersectionObserver' in window)) { start(); return; }
    const io = new IntersectionObserver((en) => { if (en.some((x) => x.isIntersecting)) { io.disconnect(); start(); } }, { rootMargin: '500px 0px', threshold: 0 });
    io.observe(el);
    return () => { io.disconnect(); window.clearTimeout(timer); window.clearInterval(watch); try { player.current?.destroy?.(); } catch { /* already gone */ } };
  }, [yt, file, loop]);
  // Muted only because the browser blocked sound: the first tap, click or key anywhere on the page turns the sound on.
  useEffect(() => {
    if (!muted) return;
    // Only a real tap, click or key press lets a browser play sound. A scroll also fires pointerdown / touchend,
    // and unmuting then would be refused and use up the chance, so those are not listened to.
    const on = (e: Event) => { if (!box.current?.contains(e.target as Node)) soundOn(false); };
    const evs = ['click', 'keydown'] as const;
    evs.forEach((n) => document.addEventListener(n, on, true));
    return () => evs.forEach((n) => document.removeEventListener(n, on, true));
  }, [muted, file]); // eslint-disable-line react-hooks/exhaustive-deps
  const soundOn = (restart: boolean) => {
    if (file) {
      const v = vid.current; if (!v) return;
      if (restart) v.currentTime = 0;
      v.muted = false;
      void v.play()?.catch(() => {});
    } else {
      const pl = player.current; if (!pl?.unMute) return;
      pl.unMute(); pl.setVolume?.(100);
      if (restart) pl.seekTo?.(0, true);
      pl.playVideo?.();
    }
    setMuted(false);
  };
  return (
    <div ref={box} style={{ position: 'relative', ...frame, overflow: 'hidden', ...(yt ? { backgroundImage: `url(https://i.ytimg.com/vi/${yt}/hqdefault.jpg)`, backgroundSize: 'cover', backgroundPosition: 'center' } : {}) }}>
      {file
        ? <CleanVideo vid={vid} src={file} poster={poster} loop={loop} onShape={onShape} />
        : <div data-yt style={{ width: '100%', height: '100%' }} />}
      {muted && (
        // Over the whole video, so one tap anywhere on it starts it again from the beginning with sound.
        <button type="button" onClick={() => soundOn(true)} aria-label="সাউন্ড চালু করুন" style={{ position: 'absolute', inset: 0, zIndex: 3, border: 0, padding: 0, background: 'rgba(0,0,0,.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
          <span className="lp-sheen" style={{ borderRadius: 99, padding: '14px 24px', background: 'rgba(16,38,74,.94)', color: '#fff', fontWeight: 800, fontSize: 17, boxShadow: '0 8px 24px rgba(0,0,0,.35)' }}>🔊 ট্যাপ করে সাউন্ড চালু করুন</span>
        </button>
      )}
    </div>
  );
}

/** Snaps a measured width/height to the usual video shapes. */
const SHAPES = [16 / 9, 4 / 3, 1, 4 / 5, 9 / 16];
const snapShape = (r: number) => { const n = SHAPES.reduce((m, x) => (Math.abs(x - r) < Math.abs(m - r) ? x : m), SHAPES[0]); return Math.abs(n - r) / n < 0.08 ? n : r; };
const shapeCache = new Map<string, number>();

/** The real shape of a YouTube video: Shorts are tall; for the rest the thumbnail's black bars show the picture's edges. */
function useYtShape(id: string, isShort: boolean, on: boolean): number | null {
  const [r, setR] = useState<number | null>(() => (on ? shapeCache.get(id) ?? (isShort ? 9 / 16 : null) : null));
  useEffect(() => {
    if (!on || !id) return;
    const hit = shapeCache.get(id); if (hit) { setR(hit); return; }
    let dead = false;
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const W = 160, H = Math.round((img.naturalHeight / img.naturalWidth) * W);
        const c = document.createElement('canvas'); c.width = W; c.height = H;
        const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(img, 0, 0, W, H);
        const d = x.getImageData(0, 0, W, H).data;
        const lit = (px: number, py: number) => { const i = (py * W + px) * 4; return d[i] + d[i + 1] + d[i + 2] > 36; };
        const colLit = (px: number) => { let n = 0; for (let py = 0; py < H; py++) if (lit(px, py)) n++; return n > H * 0.04; };
        const rowLit = (py: number) => { let n = 0; for (let px = 0; px < W; px++) if (lit(px, py)) n++; return n > W * 0.04; };
        let l = 0, rr = W - 1, t = 0, b = H - 1;
        while (l < rr && !colLit(l)) l++; while (rr > l && !colLit(rr)) rr--;
        while (t < b && !rowLit(t)) t++; while (b > t && !rowLit(b)) b--;
        const w = rr - l + 1, h = b - t + 1;
        const ratio = w > 20 && h > 20 ? snapShape(w / h) : 0;
        if (!dead && ratio) { shapeCache.set(id, ratio); setR(ratio); }
      } catch { /* thumbnail not readable: keep the default shape */ }
    };
    img.src = `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`;
    return () => { dead = true; };
  }, [id, isShort, on]);
  return r;
}

function VideoW({ p, edit }: { p: Record<string, any>; edit: boolean }) {
  const v = videoEmbed(p.url);
  const yt = v && v.kind === 'iframe' && v.src.includes('youtube-nocookie.com/embed/') ? v.src.split('/embed/')[1].slice(0, 11) : '';
  const shape = p.shape || 'auto';
  const found = useYtShape(yt, /youtube\.com\/shorts\//.test(p.url || ''), !!yt && shape === 'auto');
  const [own, setOwn] = useState<{ src: string; r: number } | null>(null);
  const onShape = (r: number) => setOwn({ src: v?.src || '', r });
  if (!v && !edit) return null;
  if (!v) return <div style={{ aspectRatio: '16/9', background: '#0001', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0007', fontSize: 14, borderRadius: 12 }}>Paste a YouTube, Facebook or video file link</div>;
  const manual = shape !== 'auto' ? Number(shape.split('/')[0]) / Number(shape.split('/')[1]) : 0;
  const r = manual || found || (v.kind === 'file' && own?.src === v.src ? own.r : 0) || 16 / 9;
  const frame: CSSProperties = { width: '100%', aspectRatio: `var(--ratio, ${r})`, border: 0, display: 'block', borderRadius: 12, background: '#000', pointerEvents: edit ? 'none' : undefined };
  const auto = !!p.autoplay && !edit && (!!yt || v.kind === 'file');
  const player = auto
    ? <AutoVideo yt={yt || undefined} file={v.kind === 'file' ? v.src : undefined} poster={p.poster} loop={!!p.loop} onShape={onShape} frame={{ ...frame, boxShadow: p.framed ? '0 24px 60px -22px rgba(16,38,74,.45)' : undefined }} />
    : v.kind === 'iframe' ? <iframe src={v.src} title="Video" loading="lazy" allow="accelerometer; encrypted-media; picture-in-picture" allowFullScreen style={frame} /> : <video src={v.src} controls playsInline preload="metadata" poster={p.poster} onLoadedMetadata={fileShape(onShape)} style={{ ...frame, objectFit: 'cover' }} />;
  // Tall and square videos are narrower so they are not blown up to the full page width.
  const maxW = r < 1.2 ? Math.round(Math.min(r < 0.9 ? 640 * r : 540, 540)) : undefined;
  const wrap: CSSProperties = { maxWidth: maxW, margin: maxW ? '0 auto' : undefined };
  return p.framed
    ? <div className="lp-vid" style={maxW ? { maxWidth: maxW + 20 } : undefined}>{player}{p.caption && <div className="lp-vid-cap">{p.caption}</div>}</div>
    : <div style={wrap}>{player}</div>;
}

export { goOrder };

function Btn({ w, ctx }: { w: Widget; ctx: Ctx }) {
  // A "call" button opens WhatsApp when the store has a number there.
  const whatsapp = useWhatsAppHref();
  const p = w.props, t = ctx.theme;
  const kind = p.variant || 'solid';
  const bg = kind === 'solid' ? (p.pill && p.grad ? `linear-gradient(135deg,color-mix(in srgb,${t.accent} 78%,#ffb066),${t.accent})` : t.accent) : 'transparent';
  const fg = kind === 'solid' ? t.accentText : t.accent;
  const st: CSSProperties = {
    background: bg, color: fg, border: kind === 'solid' ? 'none' : `2px solid ${t.accent}`, borderRadius: p.pill ? 999 : t.radius, padding: p.pill ? '0 30px' : '16px 28px', minHeight: p.pill ? 58 : undefined,
    fontWeight: p.pill ? 700 : 800, fontSize: 'var(--fs, 18px)', display: p.full ? 'flex' : 'inline-flex', width: p.full ? '100%' : undefined, justifyContent: 'center', alignItems: 'center', gap: 10, textDecoration: 'none',
    boxShadow: kind === 'solid' ? (p.pill ? `0 12px 26px color-mix(in srgb,${t.accent} 28%,transparent)` : '0 8px 20px rgba(0,0,0,.18)') : 'none', fontFamily: 'inherit',
  };
  const inner = <>{p.icon && !p.iconRight && <Icon name={p.icon} size={22} />}<Txt w={w} path="text" v={p.text || ''} ctx={ctx} />{p.icon && p.iconRight && <Icon name={p.icon} size={22} />}</>;
  const note = p.note !== undefined && (p.note || ctx.edit) ? <Txt as="span" w={w} path="note" v={p.note || ''} ctx={ctx} style={{ fontSize: 14, opacity: .7, fontWeight: 400 }} /> : null;
  const cls = p.attn ? 'lp-cta' : undefined;
  const wrap = (btn: ReactNode) => note ? <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', justifyContent: 'var(--jc, flex-start)', width: '100%' }}>{btn}<span style={{ flexBasis: 'auto', textAlign: 'inherit' }} className="lp-note">{note}</span></div> : btn;
  if (ctx.edit) return wrap(<div style={st} role="button" className={cls}>{inner}</div>);
  const action = p.action || 'order';
  // No number or link yet: nothing to tap, so no button on the live page.
  if (action !== 'order' && !p.href && !(action === 'call' && whatsapp)) return null;
  if (action === 'order') return wrap(<div style={{ display: 'flex', flexDirection: 'column', alignItems: 'var(--jc, center)', width: '100%' }}><CtaPair><button type="button" style={st} className={cls} onClick={goOrder}>{inner}</button></CtaPair></div>);
  const href = action === 'call' ? whatsapp || `tel:${p.href}` : action === 'whatsapp' ? `https://wa.me/${String(p.href || '').replace(/\D/g, '')}` : p.href;
  return wrap(<a style={st} href={href} target={action === 'link' ? undefined : '_blank'} rel="noopener noreferrer">{inner}</a>);
}

const bnPad = (n: number) => String(n).padStart(2, '0').replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[+d]);

/** Seconds left, per the widget's mode: `daily` = until midnight Bangladesh time, `fixed` = a real end date (Bangladesh time),
 *  `visitor` (the old behaviour, also the default) = hours counted from each visitor's first visit. Returns null once a fixed date has passed. */
export function useCountdownLeft(p: Record<string, any>, id: string, edit: boolean, on = true): number | null {
  const mode: string = p.mode || 'visitor';
  const hours = Number(p.hours) || 24;
  const endAt: string = p.endAt || '';
  const [left, setLeft] = useState<number | null>(mode === 'visitor' ? hours * 3600 : 0);
  useEffect(() => {
    if (!on) return;
    let end = 0;
    if (mode === 'daily') end = endOfDay(new Date()).getTime() + 1;
    else if (mode === 'fixed') {
      const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(endAt.trim());
      end = m ? fromBdWall(new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])).getTime() : 0;
    } else if (!edit) {
      const key = `lp_cd_${id}`;
      try { end = Number(localStorage.getItem(key)) || 0; } catch { /* storage blocked */ }
      if (end < Date.now()) { end = Date.now() + hours * 3600_000; try { localStorage.setItem(key, String(end)); } catch { /* ignore */ } }
    }
    if (!end) { setLeft(mode === 'visitor' ? hours * 3600 : null); return; }
    const tick = () => {
      const now = Date.now();
      if (mode === 'daily' && now >= end) end = endOfDay(new Date()).getTime() + 1; // a new day started while the page was open
      setLeft(Math.max(0, Math.floor((end - now) / 1000)));
    };
    tick();
    if (edit && mode === 'visitor') return;
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [mode, hours, endAt, id, edit, on]);
  return left;
}

function Countdown({ w, ctx }: { w: Widget; ctx: Ctx }) {
  const p = w.props;
  const left = useCountdownLeft(p, w.id, !!ctx.edit);
  if (left === null || (p.mode === 'fixed' && left <= 0 && !ctx.edit)) return null; // no / ended date: show nothing rather than a stale timer
  const hh = bnPad(Math.floor(left / 3600)), mm = bnPad(Math.floor((left % 3600) / 60)), ss = bnPad(left % 60);
  if (p.variant === 'bar') return (
    <div className="lp-cdb" role="timer">
      {(p.label || ctx.edit) && <Txt w={w} path="label" v={p.label || ''} ctx={ctx} style={{ fontWeight: 500 }} />}
      <span className="lp-cdb-t"><span className="lp-cdb-n">{hh}</span><span className="lp-cdb-c">:</span><span className="lp-cdb-n">{mm}</span><span className="lp-cdb-c">:</span><span className="lp-cdb-n">{ss}</span></span>
      {(p.suffix || ctx.edit) && <Txt w={w} path="suffix" v={p.suffix || ''} ctx={ctx} className="lp-cdb-s" />}
    </div>
  );
  if (p.variant === 'inline') return <div className="lp-cdi" role="timer"><Txt w={w} path="label" v={p.label || ''} ctx={ctx} /> <b>{hh}:{mm}:{ss}</b></div>;
  const parts = [[Math.floor(left / 3600), 'ঘণ্টা'], [Math.floor((left % 3600) / 60), 'মিনিট'], [left % 60, 'সেকেন্ড']] as const;
  return (
    <div style={{ display: 'flex', gap: 10, justifyContent: 'var(--jc, center)' }}>
      {parts.map(([n, l]) => (
        <div key={l} style={{ background: ctx.theme.deep, color: '#fff', borderRadius: Math.min(ctx.theme.radius, 14), padding: '10px 14px', minWidth: 70, textAlign: 'center' }}>
          <div style={{ fontSize: 'var(--fs, 28px)', fontWeight: 800, lineHeight: 1.1 }}>{bnPad(n)}</div><div style={{ fontSize: 12, opacity: .8 }}>{l}</div>
        </div>
      ))}
    </div>
  );
}

function Compare({ w, product }: { w: Widget; product?: any }) {
  const [pos, setPos] = useState(50);
  const before = resolveImg(w.props.before, product), after = resolveImg(w.props.after, product);
  if (!before || !after) return <div style={{ padding: 24, textAlign: 'center', background: '#0001', borderRadius: 12 }}>Add a before and an after image</div>;
  return (
    <div style={{ position: 'relative', overflow: 'hidden', borderRadius: 12, aspectRatio: w.props.ratio || '4/3', userSelect: 'none' }}>
      <img src={after} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
      <img src={before} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', clipPath: `inset(0 ${100 - pos}% 0 0)` }} />
      <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${pos}%`, width: 3, background: '#fff', boxShadow: '0 0 6px #0008' }} />
      <span style={{ position: 'absolute', top: 10, left: 10, background: '#000a', color: '#fff', padding: '2px 10px', borderRadius: 99, fontSize: 13 }}>{w.props.labelBefore || 'Before'}</span>
      <span style={{ position: 'absolute', top: 10, right: 10, background: '#000a', color: '#fff', padding: '2px 10px', borderRadius: 99, fontSize: 13 }}>{w.props.labelAfter || 'After'}</span>
      <input type="range" min={0} max={100} value={pos} onChange={(e) => setPos(+e.target.value)} aria-label="Compare" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'ew-resize' }} />
    </div>
  );
}

function Carousel({ children, autoplay, interval = 4, arrows = true, dots = true, gap = 12, edit }: { children: ReactNode[]; autoplay?: boolean; interval?: number; arrows?: boolean; dots?: boolean; gap?: number; edit?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(0);
  const [pages, setPages] = useState(1);
  const measure = () => {
    const el = ref.current; if (!el || !el.children.length) return;
    const step = (el.children[0] as HTMLElement).offsetWidth + gap;
    const per = Math.max(1, Math.round((el.clientWidth + gap) / step));
    setPages(Math.max(1, el.children.length - per + 1)); setIdx(Math.min(Math.round(el.scrollLeft / step), Math.max(0, el.children.length - per)));
  };
  useEffect(() => { measure(); const ro = new ResizeObserver(measure); if (ref.current) ro.observe(ref.current); return () => ro.disconnect(); }); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (dir: number | 'next') => {
    const el = ref.current; if (!el) return;
    const step = (el.children[0] as HTMLElement).offsetWidth + gap;
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    if (dir === 'next') { atEnd ? el.scrollTo({ left: 0 }) : el.scrollBy({ left: step }); } else el.scrollBy({ left: dir * step });
  };
  useEffect(() => {
    if (!autoplay || edit) return;
    const id = setInterval(() => go('next'), Math.max(1.5, interval) * 1000);
    return () => clearInterval(id);
  }, [autoplay, interval, edit]); // eslint-disable-line react-hooks/exhaustive-deps
  const btn: CSSProperties = { position: 'absolute', top: '50%', transform: 'translateY(-50%)', width: 38, height: 38, borderRadius: 99, border: 0, background: 'rgba(0,0,0,.55)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2, cursor: 'pointer', fontSize: 20, lineHeight: 1 };
  return (
    <div style={{ position: 'relative' }}>
      <div ref={ref} className="lp-snap" onScroll={measure} style={{ gap, ['--gap' as any]: `${gap}px` }}>{children}</div>
      {arrows && children.length > 1 && <><button type="button" aria-label="Previous" style={{ ...btn, left: 6 }} onClick={(e) => { e.stopPropagation(); go(-1); }}>‹</button><button type="button" aria-label="Next" style={{ ...btn, right: 6 }} onClick={(e) => { e.stopPropagation(); go(1); }}>›</button></>}
      {dots && pages > 1 && <div style={{ display: 'flex', justifyContent: 'center', gap: 7, marginTop: 12 }}>{Array.from({ length: pages }).map((_, i) => <span key={i} style={{ width: i === idx ? 22 : 8, height: 8, borderRadius: 99, background: i === idx ? 'var(--lp-accent)' : 'color-mix(in srgb, var(--lp-muted) 40%, transparent)', transition: 'width .2s' }} />)}</div>}
    </div>
  );
}

function ReviewCard({ it, w, i, ctx, compact }: { it: any; w: Widget; i: number; ctx: Ctx; compact?: boolean }) {
  const t = ctx.theme;
  if (compact) {
    const av = resolveImg(it.image || it.photo, ctx.product);
    return (
      <figure className="lp-rc" style={{ margin: 0, color: t.text }}>
        {av && <img src={av} alt="" loading="lazy" />}
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', gap: 2, marginBottom: 4 }}>{Array.from({ length: Math.round(it.stars || 5) }).map((_, k) => <LP_ICONS.Star key={k} width={15} height={15} fill="#f59e0b" color="#f59e0b" />)}</div>
          <Txt as="blockquote" w={w} path={`items.${i}.text`} v={it.text || ''} ctx={ctx} style={{ margin: 0, lineHeight: 1.5, fontSize: 'var(--fs, 15px)' }} />
          <figcaption style={{ marginTop: 6, fontWeight: 700, fontSize: 14, color: t.accent }}>— <Txt w={w} path={`items.${i}.name`} v={it.name || ''} ctx={ctx} />{(it.place || ctx.edit) && <>, <Txt w={w} path={`items.${i}.place`} v={it.place || ''} ctx={ctx} /></>}</figcaption>
        </div>
      </figure>
    );
  }
  return (
    <figure style={{ margin: 0, background: t.surface, color: t.text, borderRadius: t.radius, overflow: 'hidden', boxShadow: SHADOWS[1], height: '100%', display: 'flex', flexDirection: 'column' }}>
      {it.photo && <img src={resolveImg(it.photo, ctx.product)} alt="" loading="lazy" style={{ width: '100%', aspectRatio: 'var(--ratio, auto)', objectFit: 'cover' }} />}
      <div style={{ padding: 18, display: 'flex', flexDirection: 'column', flex: 1 }}>
        <div style={{ display: 'flex', gap: 3, marginBottom: 8 }}>{Array.from({ length: Math.round(it.stars || 5) }).map((_, k) => <LP_ICONS.Star key={k} width={17} height={17} fill="#f59e0b" color="#f59e0b" />)}</div>
        <Txt as="blockquote" w={w} path={`items.${i}.text`} v={it.text || ''} ctx={ctx} style={{ margin: 0, lineHeight: 1.65, fontSize: 'var(--fs, clamp(15px,2.4cqw,17px))', flex: 1 }} />
        <figcaption style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 14, fontWeight: 700 }}>
          {it.image && <img src={resolveImg(it.image, ctx.product)} alt="" loading="lazy" style={{ width: 42, height: 42, borderRadius: 99, objectFit: 'cover' }} />}
          <span><Txt w={w} path={`items.${i}.name`} v={it.name || ''} ctx={ctx} /><br /><Txt w={w} path={`items.${i}.place`} v={it.place || ''} ctx={ctx} style={{ fontSize: 13, fontWeight: 400, opacity: .65 }} /></span>
        </figcaption>
      </div>
    </figure>
  );
}

/** "ফ্রি ডেলিভারি" badge: only when this product has free delivery (and it is on in Settings). Nothing is stored in the page. */
function FreeDeliveryPill({ product, className, style }: { product?: any; className?: string; style?: CSSProperties }) {
  const on = useFreeDelivery(product?.free_shipping);
  if (!on) return null;
  return <span className={className} style={style} data-testid="lp-free-delivery"><Truck size={18} aria-hidden="true" />ফ্রি ডেলিভারি</span>;
}

function PriceTiles({ w, ctx }: { w: Widget; ctx: Ctx }) {
  const p = w.props, product = ctx.product;
  const offer = product ? enTaka(product.price) : '৳2,999';
  const reg = product ? (product.compare_price && product.compare_price > product.price ? enTaka(product.compare_price) : '') : '৳4,500';
  const off = product ? (product.compare_price && product.compare_price > product.price ? Math.round((1 - product.price / product.compare_price) * 100) : 0) : 33;
  const cdOn = p.variant === 'offer' && !!p.cdLabel;
  const cdLeft = useCountdownLeft({ mode: p.cdMode || 'daily', endAt: p.cdEndAt, hours: p.cdHours }, `${w.id}-cd`, !!ctx.edit, cdOn);
  if (p.variant === 'card') {
    const bt = <><Txt w={w} path="btnText" v={p.btnText ?? 'এখনই অর্ডার করুন'} ctx={ctx} /><ArrowRight size={24} /></>;
    return (
      <div className="lp-pc" aria-label="Offer price">
        <div className="lp-pc-top">
          <div><Txt w={w} path="offerLabel" v={p.offerLabel ?? 'অফার মূল্য'} ctx={ctx} className="lp-pc-l" /><div className="lp-pc-p"><b>{offer}</b>{reg && <s>{reg}</s>}</div></div>
          <div className="lp-pc-pills">{off > 0 && <span className="lp-pc-off">{off.toLocaleString('bn-BD')}% ছাড়</span>}{p.showFree !== false && <FreeDeliveryPill product={product} className="lp-pc-fd lp-sheen" />}</div>
        </div>
        {ctx.edit ? <div className="lp-pc-btn lp-cta" role="button">{bt}</div> : <CtaPair><button type="button" className="lp-pc-btn lp-cta" onClick={goOrder}>{bt}</button></CtaPair>}
        {(p.note || ctx.edit) && <Txt w={w} path="note" v={p.note ?? ''} ctx={ctx} className="lp-pc-note" as="div" />}
      </div>
    );
  }
  if (p.variant === 'panel') return (
    <div className="lp-pp" aria-label="Regular and offer price">
      {reg && <div className="lp-pp-r"><Txt w={w} path="regLabel" v={p.regLabel ?? 'নিয়মিত মূল্য'} ctx={ctx} className="lp-pp-l" /><span className="lp-pp-rv">{reg}</span></div>}
      <div className="lp-pp-o" style={reg ? undefined : { gridColumn: '1 / -1', paddingLeft: 0 }}><div><Txt w={w} path="offerLabel" v={p.offerLabel ?? 'অফার মূল্য'} ctx={ctx} className="lp-pp-l" /><span className="lp-pp-ov">{offer}</span></div>{p.showFree !== false && <FreeDeliveryPill product={product} className="lp-pp-fd" />}</div>
    </div>
  );
  if (p.variant === 'offer') {
    const bt = <><Txt w={w} path="btnText" v={p.btnText ?? 'এখনই অর্ডার করুন'} ctx={ctx} /><ArrowRight size={22} /></>;
    return (
      <div className={`lp-ob${p.light ? ' lt' : ''}`} style={{ ['--ob1' as any]: p.bgA || undefined }}>
        <div>
          <Txt as="h2" w={w} path="title" v={p.title ?? ''} ctx={ctx} />
          <Txt as="p" w={w} path="sub" v={p.sub ?? ''} ctx={ctx} className="lp-ob-s" />
          {cdOn && cdLeft !== null && (p.cdMode !== 'fixed' || cdLeft > 0 || ctx.edit) && <div className="lp-ob-cd" role="timer"><Txt w={w} path="cdLabel" v={p.cdLabel ?? ''} ctx={ctx} /> <b>{bnPad(Math.floor(cdLeft / 3600))}:{bnPad(Math.floor((cdLeft % 3600) / 60))}:{bnPad(cdLeft % 60)}</b></div>}
        </div>
        <div className="lp-ob-p">
          {reg && <div className="lp-ob-r"><Txt w={w} path="regLabel" v={p.regLabel ?? 'নিয়মিত মূল্য'} ctx={ctx} /><s>{reg}</s></div>}
          <div className="lp-ob-b">{offer}</div>
        </div>
        {ctx.edit ? <div className="lp-pill" role="button">{bt}</div> : <div className="lp-ob-act"><CtaPair><button type="button" className={p.light ? 'lp-pill lp-cta' : 'lp-pill'} onClick={goOrder}>{bt}</button></CtaPair></div>}
      </div>
    );
  }
  const tiles = (
    <div className="lp-pt" data-v={p.variant === 'banner' ? 'banner' : 'strip'}>
      {reg && <div className="lp-pt-c"><Txt w={w} path="regLabel" v={p.regLabel ?? 'নিয়মিত মূল্য:'} ctx={ctx} className="lp-pt-l" /><span className="lp-pt-n r">{reg}</span></div>}
      <div className="lp-pt-c lp-pt-o"><Txt w={w} path="offerLabel" v={p.offerLabel ?? 'অফার মূল্য:'} ctx={ctx} className="lp-pt-l" /><span className="lp-pt-n o">{offer}</span></div>
      {p.showDelivery !== false && <div className="lp-pt-c"><Txt w={w} path="delLabel" v={p.delLabel ?? 'ডেলিভারি'} ctx={ctx} className="lp-pt-l" /><Txt w={w} path="delValue" v={p.delValue ?? 'FREE'} ctx={ctx} className="lp-pt-n f" /></div>}
    </div>
  );
  if (p.variant !== 'banner') return tiles;
  return (
    <div className="lp-offer" style={{ ['--ob1' as any]: p.bgA || undefined, ['--ob2' as any]: p.bgB || undefined }}>
      <div className="lp-offer-t">
        <h2 className="lp-offer-h"><Txt w={w} path="title1" v={p.title1 ?? 'বিশেষ'} ctx={ctx} /> <b><Txt w={w} path="title2" v={p.title2 ?? 'অফার'} ctx={ctx} /></b></h2>
        <Txt as="p" w={w} path="sub" v={p.sub ?? ''} ctx={ctx} className="lp-offer-s" />
      </div>
      {tiles}
    </div>
  );
}

function Cards({ w, ctx }: { w: Widget; ctx: Ctx }) {
  const p = w.props, items: any[] = p.items || [];
  const dir = p.dir === 'stack' ? 'stack' : 'row';
  const kind = p.variant === 'overlay' ? (p.below ? 'ov bl' : 'ov') : p.variant === 'info' ? 'inf' : '';
  const vars: Record<string, string> = {};
  if (p.minH) vars['--mh'] = `${p.minH}px`;
  if (p.mobMinH) vars['--mhm'] = `${p.mobMinH}px`;
  if (p.imgW) vars['--iw'] = `${p.imgW}%`;
  if (p.gap !== undefined) vars['--cg'] = `${p.gap}px`;
  if (p.titleSize) vars['--ts'] = `${p.titleSize}px`;
  if (p.mobTitleSize) vars['--tsm'] = `${p.mobTitleSize}px`;
  if (p.textSize) vars['--xs'] = `${p.textSize}px`;
  if (p.mobTextSize) vars['--xsm'] = `${p.mobTextSize}px`;
  if (!items.length) return <div style={{ padding: 24, textAlign: 'center', background: '#0001', borderRadius: 12 }}>Add cards</div>;
  const out: ReactNode[] = [];
  items.forEach((it, i) => {
    if (i === 1 && p.connector) out.push(<span key="conn" className="lp-conn" aria-hidden><ArrowRight className="rt" width={24} height={24} /><ChevronsDown className="dn" width={34} height={34} strokeWidth={2.6} /></span>);
    out.push(
      <div key={i} className={`lp-card ${kind}`} style={it.tint ? ({ ['--tint' as any]: it.tint } as CSSProperties) : undefined}>
        {it.image && <img className="lp-ci" src={resolveImg(it.image, ctx.product)} alt={it.alt || it.title || ''} loading="lazy" />}
        <div className="lp-cb">
          {(it.kicker || (ctx.edit && kind === 'inf')) && <Txt as="div" w={w} path={`items.${i}.kicker`} v={it.kicker || ''} ctx={ctx} className="lp-ck" />}
          <Txt as="div" w={w} path={`items.${i}.title`} v={it.title || ''} ctx={ctx} className="lp-ct-t" />
          {(it.sub || it.badge || ctx.edit) && <div className="lp-ct-s">{(it.sub || ctx.edit) && <Txt w={w} path={`items.${i}.sub`} v={it.sub || ''} ctx={ctx} />}{it.badge && <span className="lp-ct-b"><Txt w={w} path={`items.${i}.badge`} v={it.badge} ctx={ctx} /></span>}</div>}
          {(it.text || ctx.edit) && <Txt as="div" w={w} path={`items.${i}.text`} v={it.text || ''} ctx={ctx} className="lp-ct-x" />}
        </div>
      </div>,
    );
  });
  return <div className="lp-cards" data-d={dir} data-t={p.tabDir || dir} data-m={p.mobDir || dir} data-mt={p.mobText === false ? '0' : '1'} data-k={p.bigKicker ? 'num' : undefined} style={vars as CSSProperties}>{out}</div>;
}

/** Numbers that count up once when they scroll into view (static in the editor and for reduced motion). */
function CountUp({ value, en, run }: { value: number; en?: boolean; run: boolean }) {
  const [n, setN] = useState(run ? 0 : value);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!run) { setN(value); return; }
    const el = ref.current; if (!el) return;
    if (typeof IntersectionObserver === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setN(value); return; }
    let raf = 0;
    const io = new IntersectionObserver(([en0]) => {
      if (!en0.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now(), dur = 1400;
      const tick = (t: number) => { const k = Math.min(1, (t - t0) / dur); setN(Math.round(value * (1 - Math.pow(1 - k, 3)))); if (k < 1) raf = requestAnimationFrame(tick); };
      raf = requestAnimationFrame(tick);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [value, run]);
  return <span ref={ref}>{en ? n.toLocaleString('en-US') : n.toLocaleString('bn-BD')}</span>;
}

function Steps({ w, ctx }: { w: Widget; ctx: Ctx }) {
  const p = w.props, t = ctx.theme, items: any[] = p.items || [];
  const col = p.dir === 'stack';
  return (
    <div style={{ display: 'grid', gap: col ? 0 : 18, gridTemplateColumns: col ? '1fr' : `repeat(${Math.max(1, Math.min(items.length, 4))}, minmax(0,1fr))` }} className={col ? undefined : 'lp-steps-row'}>
      {items.map((it, i) => (
        <div key={i} style={{ display: 'flex', flexDirection: col ? 'row' : 'column', alignItems: col ? 'flex-start' : 'center', gap: 14, textAlign: col ? 'left' : 'center', position: 'relative', paddingBottom: col && i < items.length - 1 ? 22 : 0 }}>
          {col && i < items.length - 1 && <span aria-hidden style={{ position: 'absolute', left: 25, top: 52, bottom: 0, width: 2, background: `color-mix(in srgb, ${t.accent} 30%, transparent)` }} />}
          <span style={{ flex: 'none', width: 52, height: 52, borderRadius: 99, background: t.accent, color: t.accentText, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 20, boxShadow: SHADOWS[1], position: 'relative' }}>
            {it.icon ? <Icon name={it.icon} size={24} /> : (i + 1).toLocaleString('bn-BD')}
            {it.icon && <span style={{ position: 'absolute', top: -4, right: -4, width: 20, height: 20, borderRadius: 99, background: t.deep, color: '#fff', fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{(i + 1).toLocaleString('bn-BD')}</span>}
          </span>
          <div style={{ minWidth: 0 }}>
            <Txt as="div" w={w} path={`items.${i}.title`} v={it.title || ''} ctx={ctx} style={{ fontWeight: 800, fontSize: 'var(--fs, 18px)' }} />
            <Txt as="div" w={w} path={`items.${i}.text`} v={it.text || ''} ctx={ctx} style={{ marginTop: 4, opacity: .8, lineHeight: 1.55, fontSize: 15 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function Tabs({ w, ctx }: { w: Widget; ctx: Ctx }) {
  const p = w.props, t = ctx.theme, items: any[] = p.items || [];
  const [a, setA] = useState(0);
  const cur = items[Math.min(a, Math.max(0, items.length - 1))];
  if (!cur) return null;
  return (
    <div>
      <div role="tablist" style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4, justifyContent: 'var(--jc, center)', scrollbarWidth: 'none' }}>
        {items.map((it, i) => (
          <button key={i} type="button" role="tab" aria-selected={i === a} onClick={(ev) => { ev.stopPropagation(); setA(i); }}
            style={{ flex: 'none', cursor: 'pointer', border: `1.5px solid ${i === a ? t.accent : 'color-mix(in srgb, var(--lp-muted) 35%, transparent)'}`, background: i === a ? t.accent : 'transparent', color: i === a ? t.accentText : t.text, borderRadius: 99, padding: '9px 18px', fontWeight: 700, fontSize: 'var(--fs, 15px)', fontFamily: 'inherit' }}>
            {it.label || `Tab ${i + 1}`}
          </button>
        ))}
      </div>
      <div role="tabpanel" key={a} style={{ marginTop: 14, background: t.surface, color: t.text, borderRadius: Math.min(t.radius, 20), padding: 20, boxShadow: SHADOWS[1], display: 'grid', gap: 16, gridTemplateColumns: cur.image ? 'repeat(auto-fit, minmax(240px, 1fr))' : '1fr', alignItems: 'center', animation: ctx.edit ? undefined : 'lp-fade .35s ease-out' }}>
        {cur.image && <img src={resolveImg(cur.image, ctx.product)} alt={cur.title || ''} loading="lazy" style={{ width: '100%', borderRadius: 14, objectFit: 'cover' }} />}
        <div>
          <Txt as="div" w={w} path={`items.${a}.title`} v={cur.title || ''} ctx={ctx} style={{ fontWeight: 800, fontSize: 'var(--fs, 20px)' }} />
          <Txt as="div" w={w} path={`items.${a}.text`} v={cur.text || ''} ctx={ctx} style={{ marginTop: 8, opacity: .85, lineHeight: 1.65 }} />
        </div>
      </div>
    </div>
  );
}

/** A popup offer: after a delay, on scroll, or when the mouse leaves the top of the window (phones: after the delay). Once per visit. */
function Popup({ w, ctx }: { w: Widget; ctx: Ctx }) {
  const p = w.props, t = ctx.theme;
  const [open, setOpen] = useState(false);
  const key = `zb:popup:${w.id}`;
  useEffect(() => {
    if (ctx.edit || typeof window === 'undefined') return;
    try { if (p.once !== false && sessionStorage.getItem(key)) return; } catch { /* storage blocked: it may show again */ }
    const show = () => setOpen(true);
    const clean: (() => void)[] = [];
    const delay = Math.max(1, Number(p.delay) || 12) * 1000;
    const touch = window.matchMedia?.('(pointer: coarse)').matches;
    if (p.trigger === 'exit' && !touch) {
      const onOut = (e: MouseEvent) => { if (e.clientY <= 0) show(); };
      const armed = window.setTimeout(() => document.addEventListener('mouseout', onOut), 5000);
      clean.push(() => { clearTimeout(armed); document.removeEventListener('mouseout', onOut); });
    } else if (p.trigger === 'scroll') {
      const onScroll = () => { const h = document.documentElement; if ((h.scrollTop + innerHeight) / h.scrollHeight > 0.6) show(); };
      window.addEventListener('scroll', onScroll, { passive: true }); clean.push(() => window.removeEventListener('scroll', onScroll));
    } else { const id = window.setTimeout(show, delay); clean.push(() => clearTimeout(id)); }
    return () => clean.forEach((f) => f());
  }, [ctx.edit, p.trigger, p.delay, p.once, key]);
  const close = () => { setOpen(false); try { sessionStorage.setItem(key, '1'); } catch { /* ignore */ } };
  useEffect(() => { if (!open) return; const on = (e: KeyboardEvent) => e.key === 'Escape' && close(); window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const card = (
    <div role="dialog" aria-modal="true" aria-label={p.title || 'Offer'} onClick={(ev) => ev.stopPropagation()}
      style={{ position: 'relative', width: 'min(92vw, 420px)', maxHeight: '90dvh', overflowY: 'auto', background: t.surface, color: t.text, borderRadius: Math.min(t.radius + 6, 26), boxShadow: SHADOWS[3], textAlign: 'center', animation: ctx.edit ? undefined : 'lp-zoom .35s ease-out' }}>
      {!ctx.edit && <button type="button" aria-label="Close" onClick={close} style={{ position: 'absolute', top: 8, right: 8, width: 36, height: 36, borderRadius: 99, border: 0, background: 'rgba(0,0,0,.08)', cursor: 'pointer', fontSize: 20, lineHeight: 1, color: 'inherit' }}>×</button>}
      {p.image && <img src={resolveImg(p.image, ctx.product)} alt="" style={{ width: '100%', maxHeight: 220, objectFit: 'cover', borderRadius: `${Math.min(t.radius + 6, 26)}px ${Math.min(t.radius + 6, 26)}px 0 0` }} />}
      <div style={{ padding: '22px 22px 24px' }}>
        <Txt as="div" w={w} path="title" v={p.title || ''} ctx={ctx} style={{ fontWeight: 800, fontSize: 24, lineHeight: 1.25 }} />
        <Txt as="div" w={w} path="text" v={p.text || ''} ctx={ctx} style={{ marginTop: 8, opacity: .85, lineHeight: 1.6 }} />
        <button type="button" onClick={ctx.edit ? undefined : () => { close(); goOrder(); }} style={{ marginTop: 18, width: '100%', border: 0, cursor: 'pointer', background: t.accent, color: t.accentText, borderRadius: 99, padding: '14px 20px', fontWeight: 800, fontSize: 17, fontFamily: 'inherit' }}>{p.button || 'অর্ডার করুন'}</button>
      </div>
    </div>
  );
  if (ctx.edit) return <div><div style={{ fontSize: 11, opacity: .6, marginBottom: 6, textAlign: 'center' }}>Popup offer — shows on the live page only</div><div style={{ display: 'flex', justifyContent: 'center' }}>{card}</div></div>;
  if (!open) return null;
  return <div onClick={close} style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(0,0,0,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12 }}>{card}</div>;
}

/** Full-screen photo viewer: arrows, swipe, Esc. Opened by tapping an image or gallery photo on the live page. */
function Lightbox({ images, start, onClose }: { images: string[]; start: number; onClose: () => void }) {
  const [i, setI] = useState(start);
  const n = images.length;
  const go = (d: number) => setI((x) => (x + d + n) % n);
  const touch = useRef<number | null>(null);
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); else if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); };
    window.addEventListener('keydown', on);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', on); document.body.style.overflow = prev; };
  }, [n]); // eslint-disable-line react-hooks/exhaustive-deps
  const btn: CSSProperties = { position: 'absolute', top: '50%', transform: 'translateY(-50%)', width: 44, height: 44, borderRadius: 99, border: 0, background: 'rgba(255,255,255,.18)', color: '#fff', fontSize: 26, cursor: 'pointer' };
  return (
    <div role="dialog" aria-modal="true" aria-label="Photo" onClick={onClose}
      onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => { if (touch.current === null) return; const dx = e.changedTouches[0].clientX - touch.current; touch.current = null; if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1); }}
      style={{ position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(0,0,0,.92)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12 }}>
      <img src={images[i]} alt="" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '100%', maxHeight: '88dvh', objectFit: 'contain', borderRadius: 8, animation: 'lp-fade .25s' }} />
      <button type="button" aria-label="Close" onClick={onClose} style={{ ...btn, top: 22, right: 14, transform: 'none' }}>×</button>
      {n > 1 && <><button type="button" aria-label="Previous" onClick={(e) => { e.stopPropagation(); go(-1); }} style={{ ...btn, left: 10 }}>‹</button>
        <button type="button" aria-label="Next" onClick={(e) => { e.stopPropagation(); go(1); }} style={{ ...btn, right: 10 }}>›</button>
        <div style={{ position: 'absolute', bottom: 16, left: 0, right: 0, textAlign: 'center', color: '#fff', fontSize: 14 }}>{i + 1} / {n}</div></>}
    </div>
  );
}

function ZoomImages({ images, render }: { images: string[]; render: (open: (i: number) => void) => ReactNode }) {
  const [at, setAt] = useState<number | null>(null);
  return <>{render((i) => setAt(i))}{at !== null && <Lightbox images={images} start={at} onClose={() => setAt(null)} />}</>;
}

/** One video review: a still picture with a play button; the player loads only when tapped (keeps the page fast). */
function VideoReviewCard({ it, w, i, ctx, shape }: { it: any; w: Widget; i: number; ctx: Ctx; shape: string }) {
  const [play, setPlay] = useState(false);
  const t = ctx.theme;
  const v = videoEmbed(it.url || '');
  const yt = (it.url || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/)?.[1];
  const poster = it.poster ? resolveImg(it.poster, ctx.product) : yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : '';
  const frame: CSSProperties = { position: 'relative', width: '100%', aspectRatio: shape, borderRadius: 16, overflow: 'hidden', background: '#111' };
  return (
    <div style={{ background: t.surface, color: t.text, borderRadius: Math.min(t.radius + 4, 22), padding: 10, boxShadow: SHADOWS[1], height: '100%' }}>
      <div style={frame}>
        {play && v && !ctx.edit ? (
          v.kind === 'file'
            ? <video src={v.src} controls autoPlay playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            : <iframe src={`${v.src}${v.src.includes('?') ? '&' : '?'}autoplay=1`} title={it.name || 'Video review'} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }} />
        ) : (
          <button type="button" aria-label={`Play video review${it.name ? ` by ${it.name}` : ''}`} onClick={ctx.edit ? undefined : () => setPlay(true)} disabled={!v}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0, padding: 0, cursor: v ? 'pointer' : 'default', background: '#1f1f1f' }}>
            {poster ? <img src={poster} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: .9 }} />
              : v?.kind === 'file' ? <video src={`${v.src}#t=0.5`} preload="metadata" muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : null}
            <span aria-hidden style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', width: 62, height: 62, borderRadius: 99, background: t.accent, color: t.accentText, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 8px 24px rgba(0,0,0,.35)' }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
            </span>
            {!v && <span style={{ position: 'absolute', bottom: 10, left: 0, right: 0, color: '#fff', fontSize: 12, opacity: .8 }}>Add a video link</span>}
          </button>
        )}
      </div>
      {(it.name || it.text || ctx.edit) && <div style={{ padding: '10px 6px 4px' }}>
        <div style={{ color: '#f59e0b', fontSize: 14, letterSpacing: 2 }} aria-label="5 stars">★★★★★</div>
        <Txt as="div" w={w} path={`items.${i}.name`} v={it.name || ''} ctx={ctx} style={{ fontWeight: 800, marginTop: 2 }} />
        {(it.text || ctx.edit) && <Txt as="div" w={w} path={`items.${i}.text`} v={it.text || ''} ctx={ctx} style={{ marginTop: 4, opacity: .8, fontSize: 14, lineHeight: 1.5 }} />}
      </div>}
    </div>
  );
}

function WidgetView({ w, ctx }: { w: Widget; ctx: Ctx }) {
  const t = ctx.theme, p = w.props, e = ctx.edit;
  const product = ctx.product;
  switch (w.type) {
    case 'heading': {
      const Tag = (p.tag || 'h2') as 'h1' | 'h2' | 'h3';
      const dflt = Tag === 'h1' ? 'clamp(30px,8cqw,56px)' : Tag === 'h2' ? 'clamp(24px,5.4cqw,40px)' : 'clamp(19px,3.6cqw,26px)';
      const fl = fluidVars(p.fluid);
      return <Tag className={`${fl ? 'lp-fl' : ''} ${p.big ? 'lp-big' : ''}`.trim() || undefined} style={{ margin: 0, ...(fl || {}), fontSize: fl ? undefined : `var(--fs, ${dflt})`, fontWeight: w.style.weight || 800, lineHeight: w.style.lineHeight || 1.25 }}><Txt w={w} path="text" v={p.text || ''} ctx={ctx} className={p.hl ? `lp-hl${p.nowrapM ? ' lp-nwm' : ''}` : undefined} /></Tag>;
    }
    case 'text':
      if (p.eyebrow) return <div style={{ display: 'flex', justifyContent: 'var(--jc, flex-start)' }}><Txt as="p" w={w} path="text" v={p.text || ''} ctx={ctx} className="lp-eb" /></div>;
      { const fl = fluidVars(p.fluid);
      return <Txt as="p" w={w} path="text" v={p.text || ''} ctx={ctx} className={fl ? 'lp-fl' : undefined} style={{ margin: 0, ...(fl || {}), fontSize: fl ? undefined : 'var(--fs, clamp(16px,2.6cqw,19px))', lineHeight: w.style.lineHeight || 1.7 }} />; }
    case 'image':
      const src = resolveImg(p.src, product);
      // An empty photo slot shows only in the editor, never to a visitor.
      if (!src && !e) return null;
      if (p.frame) return (
        <div className={`lp-fr${p.frameTone === 'white' ? ' w' : ''}`} style={{ width: '100%', ...(p.frameRadius ? { ['--fr' as any]: `${p.frameRadius}px` } : {}), ...(p.frameH ? { ['--fh' as any]: `${p.frameH}px` } : {}) }}>
          {p.orbit !== false && <div className="lp-fr-orb" />}
          <div className="lp-fr-in">
            {src ? <img src={src} alt={p.alt || ''} loading={p.eager ? 'eager' : 'lazy'} style={{ objectFit: p.fit || 'contain' }} /> : <div style={{ height: 320, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0007', fontSize: 14 }}>Choose an image</div>}
            {(p.caption || ctx.edit) && <div className="lp-fr-cap"><Txt w={w} path="caption" v={p.caption || ''} ctx={ctx} /></div>}
          </div>
        </div>
      );
      if (src && p.zoom && !e) return <ZoomImages images={[src]} render={(open) => <img src={src} alt={p.alt || ''} loading={p.eager ? 'eager' : 'lazy'} className="lp-zoomable" onClick={() => open(0)} style={{ width: '100%', height: 'auto', aspectRatio: `var(--ratio, ${p.ratio || 'auto'})`, objectFit: p.fit || 'cover', borderRadius: 'inherit' }} />} />;
      return src
        ? <img src={src} alt={p.alt || ''} loading={p.eager ? 'eager' : 'lazy'} style={{ width: '100%', height: 'auto', aspectRatio: `var(--ratio, ${p.ratio || 'auto'})`, objectFit: p.fit || 'cover', borderRadius: 'inherit' }} />
        : <div style={{ aspectRatio: `var(--ratio, ${p.ratio || '4/3'})`, background: '#0001', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0007', fontSize: 14, borderRadius: 12 }}>Choose an image</div>;
    case 'video': return <VideoW p={p} edit={!!e} />;
    case 'button': return <Btn w={w} ctx={ctx} />;
    case 'badge':
      return <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: p.bgColor ? tokenColor(p.bgColor, t) : t.accent, color: p.color ? tokenColor(p.color, t) : t.accentText, borderRadius: 99, padding: '6px 16px', fontWeight: 700, fontSize: 'var(--fs, 14px)' }}>{p.icon && <Icon name={p.icon} size={16} />}<Txt w={w} path="text" v={p.text || ''} ctx={ctx} /></span>;
    case 'icon-box': {
      const row = p.layout === 'row';
      return (
        <div style={{ display: 'flex', flexDirection: `var(--fd, ${row ? 'row' : 'column'})` as any, alignItems: 'var(--ai, center)', gap: 14, textAlign: row ? 'left' : 'inherit' }}>
          <span style={{ flex: 'none', width: (p.iconSize || 28) + 28, height: (p.iconSize || 28) + 28, borderRadius: p.round === false ? t.radius : 99, background: p.iconBg ? tokenColor(p.iconBg, t) : 'color-mix(in srgb, var(--lp-accent) 14%, transparent)', color: p.iconColor ? tokenColor(p.iconColor, t) : t.accent, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><Icon name={p.icon} size={p.iconSize || 28} /></span>
          <div style={{ minWidth: 0 }}>
            <Txt as="div" w={w} path="title" v={p.title || ''} ctx={ctx} style={{ fontWeight: 800, fontSize: 'var(--fst, clamp(17px,2.8cqw,21px))', marginBottom: 4 }} />
            <Txt as="div" w={w} path="text" v={p.text || ''} ctx={ctx} style={{ opacity: .85, lineHeight: 1.6, fontSize: 'var(--fs, clamp(15px,2.4cqw,17px))' }} />
          </div>
        </div>
      );
    }
    case 'icon-list':
      return (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 12 }}>
          {(p.items || []).map((it: any, i: number) => (
            <li key={i} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <span style={{ flex: 'none', color: p.iconColor ? tokenColor(p.iconColor, t) : t.accent, marginTop: 3 }}><Icon name={it.icon || p.icon || 'CheckCircle2'} size={22} /></span>
              <Txt w={w} path={`items.${i}.text`} v={it.text || ''} ctx={ctx} style={{ fontSize: 'var(--fs, clamp(16px,2.6cqw,19px))', lineHeight: 1.55 }} />
            </li>
          ))}
        </ul>
      );
    case 'gallery': {
      const imgs: string[] = (p.images || []).map((src: string) => resolveImg(src, product));
      const zoom = p.zoom !== false && !e;
      return <ZoomImages images={imgs} render={(open) => (
        <div style={{ display: 'grid', gap: p.gap ?? 10, gridTemplateColumns: `repeat(var(--cols, ${p.cols || 3}),minmax(0,1fr))` }}>
          {imgs.map((src, i) => <img key={i} src={src} alt="" loading="lazy" className={zoom ? 'lp-zoomable' : undefined} onClick={zoom ? () => open(i) : undefined} style={{ width: '100%', aspectRatio: `var(--ratio, ${p.ratio || 'auto'})`, objectFit: 'cover', borderRadius: 12 }} />)}
          {imgs.length === 0 && <div style={{ gridColumn: '1/-1', padding: 24, textAlign: 'center', background: '#0001', borderRadius: 12, color: '#0007' }}>Add gallery images</div>}
        </div>
      )} />;
    }
    case 'review':
      return (
        <figure style={{ margin: 0, background: t.surface, color: t.text, borderRadius: t.radius, padding: 20, boxShadow: SHADOWS[1], height: '100%' }}>
          <div style={{ display: 'flex', gap: 3, color: '#f59e0b', marginBottom: 10 }}>{Array.from({ length: Math.round(p.stars || 5) }).map((_, i) => <LP_ICONS.Star key={i} width={18} height={18} fill="#f59e0b" />)}</div>
          <Txt as="blockquote" w={w} path="text" v={p.text || ''} ctx={ctx} style={{ margin: 0, lineHeight: 1.65, fontSize: 'var(--fs, clamp(15px,2.4cqw,17px))' }} />
          <figcaption style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 14, fontWeight: 700 }}>
            {p.image && <img src={p.image} alt="" loading="lazy" style={{ width: 40, height: 40, borderRadius: 99, objectFit: 'cover' }} />}
            <span><Txt w={w} path="name" v={p.name || ''} ctx={ctx} /><br /><Txt w={w} path="place" v={p.place || ''} ctx={ctx} style={{ fontSize: 13, fontWeight: 400, opacity: .65 }} /></span>
          </figcaption>
        </figure>
      );
    case 'faq':
      return (
        <div style={{ display: 'grid', gap: 10 }}>
          {(p.items || []).map((it: any, i: number) => (
            <details key={i} open={!!e} className="lp-faq" style={{ fontSize: 'var(--fs, 16px)', background: t.surface, color: t.text, borderRadius: Math.min(t.radius, 16), padding: '14px 18px', boxShadow: SHADOWS[1] }}>
              <summary style={{ fontWeight: 700, display: 'flex', justifyContent: 'space-between', gap: 10 }}><Txt w={w} path={`items.${i}.q`} v={it.q || ''} ctx={ctx} /><span aria-hidden style={{ color: t.accent }}>+</span></summary>
              <Txt as="div" w={w} path={`items.${i}.a`} v={it.a || ''} ctx={ctx} style={{ marginTop: 10, opacity: .85, lineHeight: 1.65 }} />
            </details>
          ))}
        </div>
      );
    case 'price': {
      if (!product) return <div style={{ opacity: .6 }}>Price shows once a product is attached</div>;
      const off = product.compare_price && product.compare_price > product.price ? Math.round((1 - product.price / product.compare_price) * 100) : 0;
      return (
        <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: 12, justifyContent: 'var(--jc, center)' }}>
          <span style={{ fontSize: 'var(--fs, clamp(34px,8cqw,56px))', fontWeight: 800, color: t.accent, lineHeight: 1 }}>{(p.en ? enTaka : bnTaka)(product.price)}</span>
          {off > 0 && <span style={{ fontSize: 22, textDecoration: 'line-through', opacity: .55 }}>{(p.en ? enTaka : bnTaka)(product.compare_price)}</span>}
          {off > 0 && <span style={{ background: t.accent, color: t.accentText, borderRadius: 99, padding: '4px 12px', fontWeight: 700, fontSize: 14 }}>{p.en ? `${off}% OFF` : `${off.toLocaleString('bn-BD')}% ছাড়`}</span>}
          {p.showFree !== false && <FreeDeliveryPill product={product} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, border: `1.5px solid ${t.accent}`, color: t.accent, borderRadius: 99, padding: '3px 11px', fontWeight: 700, fontSize: 14 }} />}
        </div>
      );
    }
    case 'slider': {
      const items: any[] = p.items || [];
      if (!items.length) return <div style={{ padding: 24, textAlign: 'center', background: '#0001', borderRadius: 12 }}>Add slides</div>;
      return (
        <Carousel autoplay={p.autoplay} interval={p.interval} arrows={p.arrows !== false} dots={p.dots !== false} gap={p.gap ?? 12} edit={!!e}>
          {items.map((it, i) => {
            const img = <img src={resolveImg(it.image, product)} alt={it.caption || ''} loading="lazy" draggable={false} style={{ width: '100%', aspectRatio: 'var(--ratio, auto)', objectFit: 'cover', borderRadius: p.radius ?? 14, display: 'block' }} />;
            return <div key={i}>{it.link && !e ? <a href={it.link} target="_blank" rel="noopener noreferrer">{img}</a> : img}{(it.caption || e) && <Txt as="div" w={w} path={`items.${i}.caption`} v={it.caption || ''} ctx={ctx} style={{ textAlign: 'center', marginTop: 8, fontSize: 14, opacity: .85 }} />}</div>;
          })}
        </Carousel>
      );
    }
    case 'vreviews': {
      const items: any[] = p.items || [];
      const shape = p.shape || '9/16';
      if (p.layout === 'grid') return <div style={{ display: 'grid', gap: p.gap ?? 16, gridTemplateColumns: 'repeat(var(--cols, 3),minmax(0,1fr))' }}>{items.map((it, i) => <VideoReviewCard key={i} it={it} w={w} i={i} ctx={ctx} shape={shape} />)}</div>;
      return <Carousel arrows={p.arrows !== false} dots={p.dots !== false} gap={p.gap ?? 16} edit={!!e}>{items.map((it, i) => <div key={i}><VideoReviewCard it={it} w={w} i={i} ctx={ctx} shape={shape} /></div>)}</Carousel>;
    }
    case 'reviews': {
      const items: any[] = p.items || [];
      if (p.layout === 'grid') return <div style={{ display: 'grid', gap: p.gap ?? 16, gridTemplateColumns: 'repeat(var(--cols, 3),minmax(0,1fr))' }}>{items.map((it, i) => <ReviewCard key={i} it={it} w={w} i={i} ctx={ctx} compact={p.card === 'compact'} />)}</div>;
      return <Carousel autoplay={p.autoplay} interval={p.interval} arrows={p.arrows !== false} dots={p.dots !== false} gap={p.gap ?? 16} edit={!!e}>{items.map((it, i) => <div key={i} style={{ height: 'auto' }}><ReviewCard it={it} w={w} i={i} ctx={ctx} compact={p.card === 'compact'} /></div>)}</Carousel>;
    }
    case 'marquee': {
      const items: any[] = p.items?.length ? p.items : [{ text: 'Your text' }];
      const row = items.map((it, i) => <span key={i} style={{ padding: '0 28px', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 28 }}><Txt w={w} path={`items.${i}.text`} v={it.text || ''} ctx={ctx} /><span aria-hidden style={{ opacity: .6 }}>{p.sep ?? '✦'}</span></span>);
      return (
        <div style={{ overflow: 'hidden', width: '100%', fontWeight: 700, fontSize: 'var(--fs, 18px)' }}>
          <div style={{ display: 'flex', width: 'max-content', animation: e ? undefined : `lp-marq ${p.speed || 24}s linear infinite` }}><div style={{ display: 'flex' }}>{row}</div><div style={{ display: 'flex' }} aria-hidden>{row}</div></div>
        </div>
      );
    }
    case 'counter': {
      const items: any[] = p.items || [];
      return (
        <div style={{ display: 'grid', gap: 14, gridTemplateColumns: `repeat(${Math.max(1, Math.min(items.length, 4))}, minmax(0, 1fr))` }} className="lp-counter">
          {items.map((it, i) => (
            <div key={i} style={{ textAlign: 'center', background: t.surface, borderRadius: Math.min(t.radius, 18), padding: '18px 10px', boxShadow: SHADOWS[1] }}>
              <div style={{ fontWeight: 800, fontSize: 'var(--fs, clamp(28px, 6cqw, 44px))', color: t.accent, lineHeight: 1.1, fontFamily: "'Baloo Da 2','Hind Siliguri',sans-serif" }}>
                {it.prefix}<CountUp value={Number(it.value) || 0} en={!!p.en} run={!e} />{it.suffix}
              </div>
              <Txt as="div" w={w} path={`items.${i}.label`} v={it.label || ''} ctx={ctx} style={{ marginTop: 6, fontSize: 15, opacity: .8 }} />
            </div>
          ))}
        </div>
      );
    }
    case 'steps': return <Steps w={w} ctx={ctx} />;
    case 'tabs': return <Tabs w={w} ctx={ctx} />;
    case 'popup': return <Popup w={w} ctx={ctx} />;
    case 'stockbar': {
      if (p.variant === 'gauge') return (
        <div className="lp-gg">
          {(p.text || e) && <Txt as="div" w={w} path="text" v={p.text || ''} ctx={ctx} style={{ fontWeight: 700, marginBottom: 10, fontSize: 'var(--fs, 17px)' }} />}
          <div className="lp-gg-t"><div className="lp-gg-f" style={{ width: `${Math.min(100, Math.max(3, Number(p.percent ?? 100)))}%`, animation: e ? 'none' : undefined }} /></div>
          <div className="lp-gg-l"><Txt w={w} path="left" v={p.left || ''} ctx={ctx} /><b><Txt w={w} path="right" v={p.right || ''} ctx={ctx} /></b></div>
        </div>
      );
      const pct = Math.min(100, Math.max(3, Number(p.percent ?? 70)));
      return (
        <div>
          <Txt as="div" w={w} path="text" v={p.text || ''} ctx={ctx} style={{ fontWeight: 800, marginBottom: 8, fontSize: 'var(--fs, 17px)' }} />
          <div style={{ height: 16, borderRadius: 99, background: 'color-mix(in srgb, var(--lp-muted) 25%, transparent)', overflow: 'hidden' }}>
            <div style={{ width: `${pct}%`, height: '100%', borderRadius: 99, background: 'linear-gradient(90deg,var(--lp-accent),color-mix(in srgb,var(--lp-accent) 60%,#fff))', backgroundSize: '200% 100%', }} />
          </div>
        </div>
      );
    }
    case 'matrix': {
      const heads: string[] = p.heads || [];
      const cell = (v: string) => { const t = (v || '').trim(); return t === '+' || t === '✓' ? <span className="lp-mx-y">✓</span> : t === '-' || t === '−' || t === '✗' ? <span className="lp-mx-n">✕</span> : t; };
      return (
        <div className="lp-mx">
          <div className="lp-mx-r lp-mx-h"><div className="lp-mx-c">{p.corner || ''}</div>{[0, 1, 2].map((i) => <div key={i} className={`lp-mx-c ${i === 0 ? 'hl' : ''}`}>{heads[i] || ''}</div>)}</div>
          {(p.rows || []).map((r: any, i: number) => (
            <div key={i} className="lp-mx-r"><div className="lp-mx-c">{r.l}</div>{(['a', 'b', 'c'] as const).map((k, j) => <div key={k} className={`lp-mx-c ${j === 0 ? 'hl' : ''}`}>{cell(r[k])}</div>)}</div>
          ))}
        </div>
      );
    }
    case 'table':
      return (
        <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed', overflowWrap: 'anywhere', fontSize: 'var(--fs, 16px)' }}>
          <tbody>{(p.rows || []).map((r: any, i: number) => (
            <tr key={i} style={{ background: i % 2 === 0 ? 'color-mix(in srgb, var(--lp-accent) 7%, transparent)' : 'transparent' }}>
              <td style={{ padding: '12px 14px', fontWeight: 700, width: '40%', borderBottom: '1px solid color-mix(in srgb, var(--lp-muted) 25%, transparent)' }}><Txt w={w} path={`rows.${i}.a`} v={r.a || ''} ctx={ctx} /></td>
              <td style={{ padding: '12px 14px', borderBottom: '1px solid color-mix(in srgb, var(--lp-muted) 25%, transparent)' }}><Txt w={w} path={`rows.${i}.b`} v={r.b || ''} ctx={ctx} /></td>
            </tr>))}</tbody>
        </table>
      );
    case 'pricetiles': return <PriceTiles w={w} ctx={ctx} />;
    case 'cards': return <Cards w={w} ctx={ctx} />;
    case 'countdown': return <Countdown w={w} ctx={ctx} />;
    case 'spacer': return <div style={{ height: p.h ?? 32 }} aria-hidden />;
    case 'divider': if (p.swoosh) return <svg width="140" height="12" viewBox="0 0 140 12" aria-hidden style={{ display: 'block', margin: '0 auto' }}><path d="M3 8 Q70 -1 137 6" stroke={t.accent} strokeWidth="4.5" fill="none" strokeLinecap="round" /></svg>;
      return <hr style={{ border: 0, borderTop: `${p.thickness || 2}px ${p.line || 'solid'} ${tokenColor(p.color || 'muted', t)}`, opacity: p.color ? 1 : .4, margin: 0 }} />;
    case 'compare': return <Compare w={w} product={product} />;
    case 'html': return e ? <div style={{ padding: 20, background: '#0001', borderRadius: 12, textAlign: 'center' }}>Custom HTML block (shown on the live page)</div> : <CustomHtmlFrame html={p.code || ''} />;
    case 'checkout':
      if (e && ctx.checkout) return <div style={{ pointerEvents: 'none' }}>{ctx.checkout(w)}</div>;
      if (e || !ctx.checkout) return <div id="order" style={{ padding: 28, border: '2px dashed #2563eb88', borderRadius: 16, textAlign: 'center', color: t.text, background: t.surface }}><strong>Order form</strong><br /><span style={{ opacity: .7, fontSize: 14 }}>The real order form (name, phone, address, delivery area, coupon, total) appears here on the live page.</span></div>;
      return <>{ctx.checkout(w)}</>;
    default: return null;
  }
}

const TB: CSSProperties = { position: 'absolute', top: -30, right: 0, zIndex: 30, display: 'flex', gap: 2, background: '#2563eb', borderRadius: 6, padding: 2, color: '#fff', fontFamily: 'system-ui', fontSize: 11, alignItems: 'center' };
const TBtn = ({ onClick, children, title }: { onClick?: () => void; children: ReactNode; title: string }) => (
  <button type="button" title={title} aria-label={title} onClick={(e) => { e.stopPropagation(); onClick?.(); }} style={{ background: 'transparent', border: 0, color: '#fff', padding: 4, display: 'flex', cursor: 'pointer' }}>{children}</button>
);
function Toolbar({ id, label, edit, grip }: { id: string; label: string; edit: EditHooks; grip?: boolean }) {
  return (
    <div style={TB} onClick={(e) => e.stopPropagation()}>
      {grip && <span draggable title="Drag to move" onDragStart={(e) => { e.dataTransfer.setData('text/lp', JSON.stringify({ kind: 'move', id })); e.dataTransfer.effectAllowed = 'move'; }} style={{ cursor: 'grab', display: 'flex', padding: 4 }}><GripVertical width={14} height={14} /></span>}
      <span style={{ padding: '0 6px', textTransform: 'capitalize' }}>{label}</span>
      <TBtn title="Move up" onClick={() => edit.onAction(id, 'up')}><ArrowUp width={14} height={14} /></TBtn>
      <TBtn title="Move down" onClick={() => edit.onAction(id, 'down')}><ArrowDown width={14} height={14} /></TBtn>
      <TBtn title="Duplicate" onClick={() => edit.onAction(id, 'dup')}><Copy width={14} height={14} /></TBtn>
      <TBtn title="Delete" onClick={() => edit.onAction(id, 'del')}><Trash2 width={14} height={14} /></TBtn>
    </div>
  );
}

function ColumnView({ col, ctx }: { col: Column; ctx: Ctx }) {
  const sel = ctx.edit?.selected === col.id;
  const colCss = styleCss({ ...col.style, bgImage: col.style.bgImage ? resolveImg(col.style.bgImage, ctx.product) || undefined : undefined }, ctx.theme);
  const [over, setOver] = useState(false);
  const justify = col.valign === 'center' ? 'center' : col.valign === 'end' ? 'flex-end' : 'flex-start';
  return (
    <div className={`lp-col ${sel ? 'lp-sel' : ''} ${fx(col.style)}`} data-anim={col.style.anim} data-lp={ctx.edit ? 'column' : undefined}
      onClick={ctx.edit ? (e) => { e.stopPropagation(); ctx.edit!.onSelect(col.id); } : undefined}
      style={{ gridColumn: `span ${col.span}`, justifyContent: justify, gap: 14, position: 'relative', ...colCss, ...(over ? { outline: '2px dashed #2563eb', outlineOffset: -2 } : {}) }}
      data-id={col.id}
      onDragOver={ctx.edit ? (e) => { e.preventDefault(); setOver(true); } : undefined}
      onDragLeave={ctx.edit ? () => setOver(false) : undefined}
      onDrop={ctx.edit ? (e) => {
        e.preventDefault(); e.stopPropagation(); setOver(false);
        let data: any; try { data = JSON.parse(e.dataTransfer.getData('text/lp')); } catch { return; }
        const kids = Array.from((e.currentTarget as HTMLElement).querySelectorAll(':scope > [data-lp="widget"]')) as HTMLElement[];
        let index = kids.length;
        for (let i = 0; i < kids.length; i++) { const r = kids[i].getBoundingClientRect(); if (e.clientY < r.top + r.height / 2) { index = i; break; } }
        ctx.edit!.onDrop(col.id, index, data);
      } : undefined}>
      {col.widgets.map((w) => <WidgetBox key={w.id} w={w} ctx={ctx} />)}
      {ctx.edit && sel && <Toolbar id={col.id} label="column" edit={ctx.edit} />}
      {ctx.edit && col.widgets.length === 0 && <div style={{ border: '2px dashed #60a5fa88', borderRadius: 10, padding: 18, textAlign: 'center', fontSize: 13, color: '#2563eb' }}>Empty column — add a widget from the left</div>}
    </div>
  );
}

function WidgetBox({ w, ctx }: { w: Widget; ctx: Ctx }) {
  const e = ctx.edit;
  const css = styleCss(ctx.product ? { ...w.style, bgImage: resolveImg(w.style.bgImage, ctx.product) || undefined } : w.style, ctx.theme);
  const inline = w.type === 'button' || w.type === 'badge' || (w.type === 'image' && !!w.style.maxW);
  return (
    <div data-lp={e ? 'widget' : undefined} data-id={w.id} className={`${e?.selected === w.id ? 'lp-sel' : ''} ${fx(w.style)}`} data-anim={w.style.anim} data-stg={w.style.stagger ? '' : undefined}
      onClick={e ? (ev) => { ev.stopPropagation(); e.onSelect(w.id); } : undefined}
      style={{ position: 'relative', ...css, ...(inline ? { display: 'flex', justifyContent: 'var(--jc, center)' } : {}) }}>
      {e && e.selected === w.id && <Toolbar id={w.id} label={w.type.replace('-', ' ')} edit={e} grip />}
      <WidgetView w={w} ctx={ctx} />
    </div>
  );
}

function SectionView({ s, ctx }: { s: Section; ctx: Ctx }) {
  const e = ctx.edit;
  // A video section with no link yet stays out of the live page (it only shows in the editor).
  if (!e) { const ws = s.columns.flatMap((c) => c.widgets); if (ws.length && ws.every((w) => w.type === 'video' && !videoEmbed(w.props.url))) return null; }
  const img = s.style.bgImage ? resolveImg(s.style.bgImage, ctx.product) || undefined : undefined;
  const blur = !!(img && s.style.bgBlur);
  const css = styleCss({ ...s.style, maxW: undefined, bgImage: blur ? undefined : img, ...(blur ? { gradA: undefined, gradB: undefined } : {}) }, ctx.theme);
  const ov = blur ? `radial-gradient(ellipse at 78% 22%,color-mix(in srgb,var(--lp-accent) 10%,transparent),transparent 34%),radial-gradient(ellipse at 10% 12%,color-mix(in srgb,var(--lp-deep) 6%,transparent),transparent 35%),linear-gradient(${s.style.gradAngle ?? 90}deg,${tokenColor(s.style.gradA, ctx.theme) || 'transparent'},${tokenColor(s.style.gradB, ctx.theme) || 'transparent'})` : '';
  return (
    <section data-lp={e ? 'section' : undefined} data-id={s.id} className={`${e?.selected === s.id ? 'lp-sel' : ''} ${fx(s.style)} ${s.style.deco ? `lp-d-${s.style.deco}` : ''}`}
      data-anim={s.style.anim}
      onClick={e ? (ev) => { ev.stopPropagation(); e.onSelect(s.id); } : undefined}
      style={{ position: 'relative', ...css, ...(blur ? { overflow: 'hidden', isolation: 'isolate' } : {}) }}>
      {blur && <><div className="lp-bl" aria-hidden style={{ backgroundImage: `url("${img}")`, filter: `blur(${s.style.bgBlur}px)` }} /><div className="lp-ov" aria-hidden style={{ background: ov }} /></>}
      {e && e.selected === s.id && <Toolbar id={s.id} label={s.name || 'section'} edit={e} />}
      <div className={`lp-row ${s.reverseM ? 'lp-rev' : ''}`} style={{ position: 'relative', zIndex: 1, maxWidth: s.maxW || undefined, columnGap: `min(${s.gap}px, 6cqw)`, rowGap: Math.min(s.gap, 24) }}>
        {s.columns.map((c) => <ColumnView key={c.id} col={c} ctx={ctx} />)}
      </div>
    </section>
  );
}

/** Draws a page: the same component serves the live page, the editor canvas and the template previews. */
/** Plays a widget's entrance animation again (used by the editor's "Play" button). */
export function replayAnim(id: string) {
  const el = document.querySelector<HTMLElement>(`.lp-root [data-id="${id}"]`);
  if (!el) return;
  el.classList.remove('lp-in'); void el.offsetWidth; el.classList.add('lp-in');
}

export default function Render({ content, product, edit, checkout, width }: RenderProps) {
  const t = content.theme;
  // Components read colours through CSS variables, so a widget, column or section can re-colour everything inside it.
  const vt = useMemo<LandingTheme>(() => ({ ...t, bg: 'var(--lp-bg)', surface: 'var(--lp-surface)', text: 'var(--lp-text)', muted: 'var(--lp-muted)', accent: 'var(--lp-accent)', accentText: 'var(--lp-accentText)', deep: 'var(--lp-deep)' }), [t]);
  const ctx = useMemo<Ctx>(() => ({ theme: vt, product, edit, checkout }), [vt, product, edit, checkout]);
  const rules = useMemo(() => deviceRules(content, vt, !!edit), [content, vt, edit]);
  const faces = useMemo(() => fontFaces(usedFonts(content)), [content]);
  const vars: Record<string, string> = { '--lp-bg': t.bg, '--lp-surface': t.surface, '--lp-text': t.text, '--lp-muted': t.muted, '--lp-accent': t.accent, '--lp-accentText': t.accentText, '--lp-deep': t.deep };
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = rootRef.current; if (!root) return;
    const targets = Array.from(root.querySelectorAll<HTMLElement>('[data-anim],[data-stg]'));
    if (edit || typeof IntersectionObserver === 'undefined') { targets.forEach((el) => el.classList.add('lp-in')); return; }
    const io = new IntersectionObserver((entries) => entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('lp-in'); io.unobserve(en.target); } }), { threshold: 0.12 });
    targets.forEach((el) => { if (!el.classList.contains('lp-in')) io.observe(el); });
    return () => io.disconnect();
  }, [content, edit]);
  const page = content.pageStyle ? styleCss(content.pageStyle, vt) : {};
  return (
    <div ref={rootRef} className={`lp-root ${edit ? 'lp-edit' : ''} ${t.font === 'lalsalu' ? 'lp-f-lalsalu' : ''}`} style={{ ...vars, background: t.bg, ...page, color: t.text, fontFamily: FONTS[t.font], width: width || '100%', maxWidth: '100%' } as CSSProperties}>
      <style>{faces}{CSS}{rules}</style>
      {content.sections.map((s) => <SectionView key={s.id} s={s} ctx={ctx} />)}
    </div>
  );
}
