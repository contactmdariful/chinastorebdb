import { uid, type Column, type LandingTheme, type PageContent, type Section, type Style, type Widget, type WidgetType } from './model';

export const wd = (type: WidgetType, props: Record<string, any> = {}, style: Style = {}): Widget => ({ id: uid(), type, props, style });
export const cl = (span: number, widgets: Widget[], style: Style = {}, valign?: Column['valign']): Column => ({ id: uid(), span, widgets, style, valign });
export const sc = (columns: Column[], style: Style = {}, o: Partial<Pick<Section, 'maxW' | 'gap' | 'reverseM' | 'name'>> = {}): Section =>
  ({ id: uid(), columns, style: { padT: 56, padB: 56, padL: 24, padR: 24, ...style }, maxW: 1100, gap: 32, ...o });

export const H = (text: string, style: Style = {}, tag = 'h2') => wd('heading', { text, tag }, { align: 'center', ...style });
export const T = (text: string, style: Style = {}) => wd('text', { text }, { align: 'center', ...style });
export const IMG = (n: number, style: Style = {}, extra: Record<string, any> = {}) => wd('image', { src: `{img${n}}`, alt: '{name}', ...extra }, { radius: 18, ...style });
export const CTA = (text = 'এখনই অর্ডার করুন', extra: Record<string, any> = {}) => wd('button', { text, action: 'order', icon: 'ShoppingBag', ...extra }, { align: 'center' });
export const box = (icon: string, title: string, text: string, extra: Record<string, any> = {}, style: Style = {}) => wd('icon-box', { icon, title, text, ...extra }, { align: extra.layout === 'row' ? 'left' : 'center', ...style });
export const card = (bg = 'surface'): Style => ({ bg, radius: 18, padT: 22, padB: 22, padL: 20, padR: 20, shadow: 1 });

export const REVIEW_ITEMS = [
  { name: 'রুবিনা আক্তার', place: 'ঢাকা', text: 'অর্ডার করার দুই দিনের মধ্যেই পেয়ে গেছি। প্রোডাক্টের মান ছবির মতোই, খুব ভালো লেগেছে।', stars: 5 },
  { name: 'তানভীর হোসেন', place: 'চট্টগ্রাম', text: 'দাম অনুযায়ী অনেক ভালো। প্যাকেজিং সুন্দর ছিল, আবারও নেব ইনশাআল্লাহ।', stars: 5 },
  { name: 'সুমাইয়া ইসলাম', place: 'সিলেট', text: 'বন্ধুকে দেখে অর্ডার করেছি, এখন নিজেই সবাইকে রেকমেন্ড করছি।', stars: 5 },
  { name: 'ফারহান আহমেদ', place: 'রাজশাহী', text: 'ডেলিভারি দ্রুত ছিল, ক্যাশ অন ডেলিভারি হওয়ায় ভরসা পেয়েছি।', stars: 5 },
];

export const TRUST = [
  { icon: 'Truck', text: 'সারা বাংলাদেশে হোম ডেলিভারি' },
  { icon: 'Banknote', text: 'ক্যাশ অন ডেলিভারি, পণ্য দেখে টাকা দিন' },
  { icon: 'ShieldCheck', text: 'পছন্দ না হলে রিটার্ন পলিসি অনুযায়ী ফেরত' },
];

const benefits3 = (items: [string, string, string][], style: Style = {}, layout?: string) =>
  sc(items.map(([i, t, d]) => cl(4, [box(i, t, d, layout ? { layout } : {})], card())), style, { gap: 20 });

const reviews = (bg?: string, title = 'আমাদের কাস্টমাররা যা বলছেন') => sc([cl(12, [
  H(title, {}, 'h2'),
  wd('reviews', { layout: 'slider', autoplay: true, interval: 5, arrows: true, dots: true, items: REVIEW_ITEMS.map((r) => ({ ...r, photo: '', image: '' })) }, { cols: 3, m: { cols: 1 } }),
])], bg ? { bg } : {}, { gap: 20 });

const faq = (extra: [string, string][] = []) => sc([cl(12, [
  H('সচরাচর জিজ্ঞাসা'),
  wd('faq', { items: [
    ['ডেলিভারি কতদিনে পাব?', 'ঢাকার ভেতরে সাধারণত ১-২ দিন, ঢাকার বাইরে ২-৪ দিনের মধ্যে ডেলিভারি দেওয়া হয়।'],
    ['কীভাবে টাকা দেব?', 'ক্যাশ অন ডেলিভারি, অর্থাৎ পণ্য হাতে পেয়ে ডেলিভারি ম্যানকে টাকা দেবেন। আগে কোনো টাকা দিতে হবে না।'],
    ['পছন্দ না হলে কী করব?', 'আমাদের রিটার্ন পলিসি অনুযায়ী পণ্য ফেরত বা পরিবর্তন করা যাবে। কোনো সমস্যা হলে কল করুন।'],
    ...extra,
  ].map(([q, a]) => ({ q, a })) }),
])], {}, { maxW: 760 });

export const orderSection = (title = 'অর্ডার করতে নিচের ফর্মটি পূরণ করুন', style: Style = {}, sub = 'কোনো অগ্রিম টাকা লাগবে না। পণ্য হাতে পেয়ে টাকা দিন।') => sc([cl(12, [
  H(title, { size: 32 }),
  T(sub, { opacity: undefined } as Style),
  wd('price', {}, { align: 'center', marT: 4, marB: 8 }),
  wd('checkout', {}),
  wd('icon-list', { items: TRUST, icon: 'CheckCircle2' }, { marT: 12 }),
])], { padT: 64, padB: 72, ...style }, { maxW: 680 });

export const footer = () => sc([cl(12, [wd('text', { text: '© {name} · সর্বস্বত্ব সংরক্ষিত' }, { align: 'center', size: 13, color: 'muted' })])], { padT: 20, padB: 90 });

export const heroSplit = (o: { badge?: string; title: string; text: string; img?: number; flip?: boolean; style?: Style; titleStyle?: Style }) => sc([
  cl(7, [
    ...(o.badge ? [wd('badge', { text: o.badge, icon: 'Sparkles' })] : []),
    wd('heading', { text: o.title, tag: 'h1' }, { align: 'left', ...o.titleStyle }),
    wd('text', { text: o.text }, { align: 'left', color: 'muted' }),
    wd('price', {}, { align: 'left' }),
    wd('button', { text: 'এখনই অর্ডার করুন', action: 'order', icon: 'ShoppingBag' }, { align: 'left' }),
    wd('icon-list', { items: TRUST.slice(0, 2), icon: 'CheckCircle2' }, { marT: 6 }),
  ], {}, 'center'),
  cl(5, [IMG(o.img ?? 0, { shadow: 2 }, { ratio: '1/1', eager: true })], {}, 'center'),
], { padT: 40, padB: 48, ...o.style }, { reverseM: !!o.flip, name: 'Hero' });

const heroCenter = (o: { title: string; text: string; badge?: string; style?: Style }) => sc([cl(12, [
  ...(o.badge ? [wd('badge', { text: o.badge, icon: 'Flame' }, { align: 'center' })] : []),
  wd('heading', { text: o.title, tag: 'h1' }, { align: 'center' }),
  wd('text', { text: o.text }, { align: 'center', color: 'muted', maxW: 640 }),
  IMG(0, { maxW: 560, shadow: 2 }, { ratio: '1/1', eager: true }),
  wd('price', {}, { align: 'center' }),
  CTA(),
])], { padT: 44, padB: 56, ...o.style }, { maxW: 820, name: 'Hero' });

const heroCover = (o: { title: string; text: string; badge?: string; overlay?: number; style?: Style }) => sc([cl(12, [
  ...(o.badge ? [wd('badge', { text: o.badge, icon: 'Crown' }, { align: 'center' })] : []),
  wd('heading', { text: o.title, tag: 'h1' }, { align: 'center', color: 'white' }),
  wd('text', { text: o.text }, { align: 'center', color: 'white', maxW: 600 }),
  wd('price', {}, { align: 'center', color: 'white' }),
  CTA(),
], {}, 'center')], { bgImage: '{img0}', overlay: o.overlay ?? 55, minH: 560, padT: 90, padB: 90, ...o.style }, { maxW: 760, name: 'Hero' });

const heroVideo = (o: { title: string; text: string; style?: Style }) => sc([cl(12, [
  wd('heading', { text: o.title, tag: 'h1' }, { align: 'center' }),
  wd('text', { text: o.text }, { align: 'center', color: 'muted' }),
  wd('video', { url: '' }),
  wd('price', {}, { align: 'center' }),
  CTA(),
])], { padT: 40, padB: 56, ...o.style }, { maxW: 860, name: 'Hero' });

const gallery = (cols = 3, title = 'আরও কাছ থেকে দেখুন', style: Style = {}) => sc([cl(12, [H(title), wd('gallery', { images: ['{img0}', '{img1}', '{img2}'], ratio: '1/1' }, { cols })])], style);

const t = (x: Partial<LandingTheme>, base: LandingTheme): LandingTheme => ({ ...base, ...x });
const LIGHT: LandingTheme = { bg: '#ffffff', surface: '#f6f7f9', text: '#111827', muted: '#4b5563', accent: '#16a34a', accentText: '#ffffff', deep: '#14532d', font: 'hind', radius: 14 };

export interface Template { key: string; name: string; description: string; theme: LandingTheme; build: () => Section[] }

const ASSET = '/lp-assets/';
const enPrice = (sec: Section): Section => { sec.columns.forEach((c) => c.widgets.forEach((w) => { if (w.type === 'price') w.props.en = true; })); return sec; };
const IVORY = '#fbf8f3';

/** Zabely LuxeSteel: the supplied HTML design (navy + orange). The order form is the shop's own. */
function luxesteelSections(): Section[] {
  const up = (n: number): Style => ({ anim: 'up', animDelay: n });
  const PAD = { padT: 48, padB: 48, padL: 24, padR: 24, m: { padT: 34, padB: 34, padL: 17, padR: 17 } };
  const kicker = (text: string) => wd('text', { text }, { align: 'center', size: 15, weight: 700, color: '#df6414' });
  const h2 = (text: string) => wd('heading', { text, tag: 'h2', fluid: { d: [29, 3.2, 41], m: [25, 6.6, 30] } }, { align: 'center', weight: 700, lineHeight: 1.2, color: 'deep' });
  const lead = (text: string) => wd('text', { text }, { align: 'center', size: 18, lineHeight: 1.55, color: 'muted', maxW: 640, m: { size: 16 } });
  const header = (k: string, t: string, l: string) => cl(12, [kicker(k), h2(t), ...(l ? [lead(l)] : [])], { maxW: 680, marB: 8, gap: 8, anim: 'up' });
  return [
    // Offer countdown: a real daily timer (until midnight Bangladesh time) — edit the widget to use a fixed end date instead
    sc([cl(12, [wd('countdown', { mode: 'daily', variant: 'bar', label: 'আজকের অফার শেষ হতে বাকি', suffix: 'ফ্রি ডেলিভারি সহ {off}% ছাড়' }, {})])],
      { bg: '#FDEBDD', padT: 10, padB: 10, padL: 16, padR: 16, m: { padT: 9, padB: 9, padL: 10, padR: 10 } }, { name: 'Offer countdown bar', maxW: 1180 }),

    // Hero: promise first on a light branded background; offer card under the copy (phones: under the photo, price and button live in the sticky bar)
    sc([
      cl(7, [
        wd('text', { text: '100% স্টেইনলেস স্টিল জুতার র‍্যাক', eyebrow: true }, { align: 'left', size: 24, weight: 700, color: '#B5440A', m: { align: 'center', size: 17 }, ...up(0.05) }),
        wd('heading', { text: 'ঝং ধরবে না, ভাঙবে না', tag: 'h1', hl: true, nowrapM: true, fluid: { d: [44, 5.4, 72], t: [40, 5.6, 56], m: [18, 6.2, 27] } }, { align: 'left', font: 'display', weight: 800, lineHeight: 1.4, color: 'deep', m: { align: 'center' }, ...up(0.13) }),
        wd('heading', { text: 'একবার কিনুন,\nবছরের পর বছর ব্যবহার করুন', tag: 'h2', fluid: { d: [24, 2.5, 32], t: [22, 3.2, 28], m: [19, 5.6, 25] } }, { align: 'left', font: 'display', weight: 700, lineHeight: 1.3, color: 'accent', m: { align: 'center' }, ...up(0.17) }),
        wd('text', { text: 'প্লাস্টিক ভাঙে, রঙ করা মেটালে ঝং ধরে। Zabely LuxeSteel পুরোটাই 100% স্টেইনলেস স্টিলের ৪ লেয়ার র‍্যাক। ৫০–৬০ কেজি ওজন দিয়েও দেখা হয়েছে।' }, { align: 'left', size: 18, lineHeight: 1.65, color: 'muted', maxW: 520, t: { size: 17 }, m: { hide: true }, ...up(0.21) }),
        wd('pricetiles', { variant: 'card', btnText: 'এখনই অর্ডার করুন', note: 'অগ্রিম টাকা লাগবে না। পণ্য হাতে পেয়ে চেক করে টাকা দিন।' }, { align: 'left', marT: 6, m: { hide: true }, ...up(0.29) }),
      ], { gap: 18 }, 'center'),
      cl(5, [
        wd('image', { src: `${ASSET}luxesteel-product.webp`, alt: 'Zabely LuxeSteel চার লেয়ারের স্টেইনলেস স্টিল জুতার র‍্যাক', frame: true, frameTone: 'white', fit: 'contain', orbit: true, caption: '৫০–৬০ কেজি ওজনে টেস্টেড', eager: true, hint: 'Product photo · about 900×900 px · a clean photo on a light background works best' }, { anim: 'up', animDelay: 0.15 }),
        wd('pricetiles', { variant: 'card' }, { hide: true, t: { hide: true }, marT: 8 }),
      ], { gap: 12 }, 'center'),
    ], { deco: 'hero', padT: 56, padB: 64, padL: 24, padR: 24, m: { padT: 22, padB: 28, padL: 17, padR: 17 } }, { name: 'Hero (light branded background)', maxW: 1180, gap: 56 }),

    // Video: paste a YouTube link in the editor (the section stays hidden on the live page until a link is set). Autoplays with sound when it comes into view.
    sc([cl(12, [wd('video', { url: '', autoplay: true, framed: true, caption: '' }, { anim: 'up' })])],
      { bg: '#FFFFFF', padT: 8, padB: 40, padL: 20, padR: 20, m: { padT: 2, padB: 26, padL: 12, padR: 12 } }, { name: 'Video (paste your YouTube link)', maxW: 940 }),

    // Trust: look at it in your hands first, pay only if you like it
    sc([
      header('অর্ডারের আগে নিশ্চিন্ত থাকুন', 'আগে হাতে নিয়ে দেখুন, পছন্দ হলে তবেই টাকা দিন', ''),
      cl(12, [wd('cards', {
        variant: 'info', bigKicker: true, titleSize: 23, mobTitleSize: 20, textSize: 17, mobTextSize: 15, gap: 24, minH: 150,
        items: [
          { kicker: '০১', title: 'পণ্য হাতে পান', text: 'অর্ডারের সময় কোনো অগ্রিম টাকা দিতে হয় না। পণ্য আপনার হাতে পৌঁছালে তবেই পেমেন্টের কথা।' },
          { kicker: '০২', title: 'নিজে চেক করে নিন', text: '100% স্টেইনলেস স্টিলের ফিনিশ, ফ্রেম আর শেলফ নিজের হাতে নেড়েচেড়ে দেখুন। সবকিছু ঠিক আছে কি না যাচাই করুন।' },
          { kicker: '০৩', title: 'পছন্দ হলে তবেই পেমেন্ট', text: 'সব ঠিক থাকলে ডেলিভারি ম্যানকে টাকা দিন।' },
        ],
      }, { cols: 3, m: { cols: 1 } })], { anim: 'up' }),
    ], { deco: 'dots', padT: 72, padB: 72, padL: 24, padR: 24, m: { padT: 40, padB: 40, padL: 17, padR: 17 } }, { name: 'Check it before you pay', maxW: 1180, gap: 20 }),

    // Load test: the big number
    sc([
      cl(6, [
        wd('text', { text: 'লোড টেস্ট' }, { align: 'left', size: 15, weight: 700, color: '#B5440A', m: { align: 'center' } }),
        wd('heading', { text: '৫০–৬০ **কেজি**', tag: 'h2', big: true, fluid: { d: [56, 8, 112], t: [60, 11, 90], m: [52, 17, 76] } }, { align: 'left', weight: 800, lineHeight: 1.05, color: 'deep', m: { align: 'center' }, anim: 'up' }),
        wd('heading', { text: 'ওজন দিয়ে দেখা হয়েছে, র‍্যাক সহজেই সামলে নিয়েছে', tag: 'h3', fluid: { d: [22, 2.4, 30], t: [21, 3, 26], m: [19, 5.6, 24] } }, { align: 'left', weight: 700, lineHeight: 1.3, color: 'deep', m: { align: 'center' } }),
      ], { gap: 8 }, 'center'),
      cl(6, [
        wd('text', { text: 'পুরো কাঠামো 100% স্টেইনলেস স্টিলের, কোথাও প্লাস্টিকের জোড়া নেই। তাই ভারী জুতা আর বুট রাখলেও ভাঙার বা ঝুঁকে পড়ার চিন্তা থাকে না।' }, { align: 'left', size: 19, lineHeight: 1.7, color: 'muted', m: { align: 'center', size: 16 } }),
        wd('stockbar', { variant: 'gauge', percent: 100, left: '০ কেজি', right: '৬০ কেজি পর্যন্ত টেস্টেড' }, { marT: 10 }),
      ], { gap: 22 }, 'center'),
    ], { deco: 'load', padT: 96, padB: 96, padL: 24, padR: 24, m: { padT: 58, padB: 58, padL: 22, padR: 22 } }, { name: 'Load test', maxW: 1180, gap: 64 }),

    // Problem → solution: photos shown in full, labels underneath
    sc([
      header('সমস্যা থেকে সমাধান', 'জুতার র‍্যাক কিনুন একবারই', 'প্লাস্টিক ভাঙে, রঙ করা মেটালে ঝং ধরে — LuxeSteel-এ সেই চিন্তা নেই।'),
      cl(12, [wd('cards', {
        variant: 'overlay', below: true, gap: 20,
        items: [
          { image: `${ASSET}luxesteel-problem.webp`, alt: 'দরজার সামনে অগোছালো জুতা', kicker: 'সমস্যা', title: 'দরজার সামনে জুতার অগোছালো স্তূপ' },
          { image: `${ASSET}luxesteel-solution.webp`, alt: 'গোছানো স্টেইনলেস স্টিল জুতার র‍্যাক', kicker: 'সমাধান', title: 'Zabely LuxeSteel — জুতা রাখুন গুছিয়ে' },
        ],
      }, { cols: 2, m: { cols: 1 } })], { anim: 'up' }),
    ], { bg: IVORY, ...PAD }, { name: 'Problem → solution (photos 900×675 px)', maxW: 1180, gap: 20 }),

    // Why it is strong
    sc([
      header('কেন LuxeSteel', 'মজবুতিই আমাদের আসল বিশেষত্ব', 'বাজারে অনেক র‍্যাক পাওয়া যায়। আমাদেরটা আলাদা কেন, এক নজরে।'),
      cl(12, [wd('cards', {
        variant: 'info', titleSize: 21, mobTitleSize: 17, textSize: 16, mobTextSize: 14, gap: 16, minH: 150,
        items: [
          { kicker: '01 / MATERIAL', title: '100% স্টেইনলেস স্টিল', text: 'ঝং ধরার ভয় নেই, রঙ করারও প্রয়োজন নেই।' },
          { kicker: '02 / LOAD TEST', title: '৫০–৬০ কেজি ওজনে টেস্টেড', text: 'ওজন দিয়ে দেখা হয়েছে — যেমন ছিল তেমনই আছে, ভাঙেনি।' },
          { kicker: '03 / PIPE', title: '০.৮ মিমি পাইপ (SS 201)', text: 'মজবুত ফ্রেম, প্রতিটি লেয়ার আলাদাভাবে Load Test করা।' },
          { kicker: '04 / DESIGN', title: '৪টি ব্যবহারযোগ্য লেয়ার', text: 'পরিবারের সব জুতা গুছিয়ে রাখুন এক জায়গায়।' },
        ],
      }, { cols: 4, t: { cols: 2 }, m: { cols: 2 } })], { anim: 'up' }),
    ], { bg: '#ffffff', ...PAD }, { name: 'Why LuxeSteel', maxW: 1180, gap: 20 }),

    // Comparison with plastic and painted-metal racks
    sc([
      header('তুলনা', 'বাজারের অন্য র‍্যাকের সাথে তুলনা', 'প্লাস্টিক ও রঙ করা মেটালের র‍্যাকের সাথে সরাসরি পার্থক্য।'),
      cl(12, [wd('matrix', {
        heads: ['Zabely LuxeSteel', 'প্লাস্টিক র‍্যাক', 'রঙ করা মেটাল র‍্যাক'],
        rows: [
          { l: '100% স্টেইনলেস স্টিল', a: '+', b: '−', c: '−' },
          { l: 'ঝং / মরিচা প্রতিরোধী', a: '+', b: '+', c: '−' },
          { l: 'সহজে ভাঙে না', a: '+', b: '−', c: '+' },
          { l: 'রঙ / পেইন্টের ঝামেলা নেই', a: '+', b: '+', c: '−' },
          { l: 'বছরের পর বছর টেকে', a: '+', b: '−', c: '−' },
        ],
      }, { maxW: 860, align: 'center' })], { anim: 'up' }),
    ], { bg: IVORY, ...PAD }, { name: 'Comparison', maxW: 1180, gap: 20 }),

    // Questions buyers ask before ordering
    sc([
      header('প্রশ্ন ও উত্তর', 'অর্ডারের আগে যা জানতে চান', ''),
      cl(12, [wd('faq', { items: [
        { q: 'সত্যিই কি 100% স্টেইনলেস স্টিল?', a: 'হ্যাঁ। ফ্রেম ও লেয়ার স্টেইনলেস স্টিলের (SS 201), ০.৮ মিমি পাইপে তৈরি। রঙ করা নয়, তাই রঙ উঠে ঝং ধরার সমস্যা নেই।' },
        { q: 'কতটা ওজন নিতে পারে?', a: 'আমরা ৫০–৬০ কেজি ওজন দিয়ে টেস্ট করেছি। পরেও র‍্যাকটি আগের মতোই ছিল, কোনো সমস্যা হয়নি।' },
        { q: 'ডেলিভারি ও পেমেন্ট কীভাবে?', a: 'সারা বাংলাদেশে হোম ডেলিভারি। ক্যাশ অন ডেলিভারি — পণ্য হাতে পেয়ে টাকা দিন।' },
        { q: 'পছন্দ না হলে কী হবে?', a: 'আমাদের রিটার্ন পলিসি অনুযায়ী ফেরত নেওয়া হবে।' },
      ] }, { maxW: 820, align: 'center' })], { anim: 'up' }),
    ], { bg: '#ffffff', ...PAD }, { name: 'Questions', maxW: 1180, gap: 20 }),

    // Offer strip: light card with the countdown and the order button
    sc([cl(12, [wd('pricetiles', { variant: 'offer', light: true, title: 'অফার শেষ হওয়ার আগেই অর্ডার করুন', sub: 'Zabely LuxeSteel 4-Layer Stainless Steel Shoe Rack', regLabel: 'নিয়মিত মূল্য', btnText: 'এখনই অর্ডার করুন', cdLabel: 'অফার শেষ হতে বাকি', cdMode: 'daily' }, { anim: 'up' })])],
      { deco: 'offer', padT: 60, padB: 60, padL: 24, padR: 24, m: { padT: 36, padB: 36, padL: 17, padR: 17 } }, { name: 'Offer strip', maxW: 1180 }),

    // The order form is the shop's own system
    enPrice(orderSection('অর্ডার করতে নিচের তথ্য দিন', { bg: IVORY })), footer(),
  ];
}

/** Phones are narrow: smaller text and less space than on a computer. */
function phoneSizes(sections: Section[]): Section[] {
  const TEXT: Record<number, number> = { 21: 16, 23: 17, 18: 14, 24: 18 };
  const HEADING: Record<number, number> = { 50: 32, 38: 26, 40: 25, 36: 23 };
  const OTHER: Partial<Record<WidgetType, number>> = { badge: 17, button: 19, 'icon-list': 17, 'icon-box': 16 };
  for (const s of sections) {
    const pad = (s.style.padT ?? 0) <= 10 ? 7 : 18;
    s.style.m = { ...s.style.m, padT: pad, padB: pad };
    for (const w of s.columns.flatMap((c) => c.widgets)) {
      const size = w.type === 'heading' ? HEADING[w.style.size ?? 0] : w.type === 'text' ? TEXT[w.style.size ?? 0] : OTHER[w.type];
      if (size) w.style.m = { ...w.style.m, size };
      if (w.type === 'icon-list') w.style.m = { ...w.style.m, padT: 10, padB: 10, padL: 12, padR: 12 };
    }
  }
  return sections;
}

/** A warm cream-and-orange order page: announcement bars, video, photos, checklist, package choice and the order form. */
function beltSections(): Section[] {
  const NAME = 'বেল্ট সিস্টেম প্রিমিয়াম কন*ডম';
  const card: Style = { bg: 'surface', radius: 24, borderW: 1.5, borderColor: '#FFD3BE', shadow: 2 };
  const pad: Style = { padT: 30, padB: 30, padL: 16, padR: 16 };
  const photo = (src: string, hint: string, style: Style = {}) => wd('image', { src, alt: NAME, hint, fit: 'contain' }, { radius: 16, ...style });
  const order = (text: string) => { const b = CTA(text); b.style.size = 24; return b; };
  const points = [
    'এটির পু*রত্ব মোটা ৬ মিলিমিটার এবং ৭ ইঞ্চি লম্বা।',
    'এই ক*ন*ড*ম টি ৭০০-৮০০ বার বা ৩-৪ বছর ব্যবহার করা যায়।',
    'এই ক*ন*ড*ম টি ব্যবহার করলে আপনার মিলনের স্থায়িত্ব ৩০-৪০ মিনিট পর্যন্ত বাড়িয়ে দিতে পারে।',
    'এই ক*ন*ড*মটির সামনের দিকে ১ ইঞ্চি ভরাট করা আছে। যেটা আপনার পুরু*ষাঙ্গ কে বড় দেখাতে সাহায্য করবে।',
    'এই ক*ন*ড*মটি সব সাইজের পুরুযাঙ্গে ব্যবহার করা যাবে। এটি সিলিকন রাবারের তৈরি — যত টানবেন তত লম্বা হবে।',
    'আপনার পুরু*ষাঙ্গ ছোট হলেও এটি ব্যবহার করতে পারবেন, কারণ এটি আপনার পুরু*ষা*ঙ্গের সঙ্গে চেপে ধরে থাকবে।',
    'ওরিজিনাল থাইল্যান্ডের TPE সিলিকনের তৈরি পণ্য এটি।',
  ];
  return phoneSizes([
    sc([cl(12, [T('সম্পূর্ণ সিক্রেটভাবে ডেলিভারি করা হয়!', { color: 'white', weight: 700, size: 21 })])], { bg: 'deep', padT: 10, padB: 10 }, { name: 'ঘোষণা ১' }),
    sc([cl(12, [T(`জাদুর মতো কাজ করে! এখনই ট্রাই করুন — ${NAME}`, { weight: 700, size: 21 })])], { bg: 'surface', padT: 10, padB: 10 }, { name: 'ঘোষণা ২' }),
    sc([cl(12, [
      wd('video', { url: '', autoplay: true, framed: true, caption: '' }),
      wd('badge', { text: 'সহ*বাস চলবে একটানা ৩০ থেকে ৪০ মিনিট!' }, { align: 'center', size: 24 }),
      H(NAME, { size: 50, weight: 800, color: 'deep', m: { size: 40 } }, 'h1'),
      T('এই কন*ডমটি ব্যবহার করলে আপনার ছোট পুরু*ষা*ঙ্গ লম্বা হবে ৫ থেকে ৭ ইঞ্চি এবং মোটা হবে। এটা আপনার মি*ল*নের সময় ৩০-৪০ মিনিট পর্যন্ত বাড়িয়ে দিতে পারে।', { weight: 700, size: 23, maxW: 640 }),
      T('এটি গর্ভনিরোধ বা যৌনরোগ থেকে সুরক্ষা দেয় না।', { color: 'muted', size: 18 }),
      order('অর্ডার করুন'),
      wd('button', { text: 'কল করুন', action: 'call', href: '', icon: 'Phone', variant: 'outline' }, { align: 'center', size: 24 }),
      photo('{img0}', 'মূল ১ম ছবি', { maxW: 560, shadow: 2 }),
    ])], { padT: 30, padB: 40, padL: 16, padR: 16 }, { maxW: 720, name: 'হিরো ও ভিডিও (ভিডিও লিংক বা MP4 দিন)' }),
    sc([
      cl(6, [
        H(NAME, { align: 'left', size: 38, m: { size: 32 } }),
        T('যাদের গোপ*নাঙ্গ ছোট ও চিকন। ইনস্ট্যান্ট মোটা ও লম্বা করতে চান, বাজারে অনেক মেডি*সিন সেবন করে কোন ফলাফল পাচ্ছেন না — তাদের জন্য ভালো কার্যকরী তাৎক্ষণিক সমাধান আমাদের এই বেল্ট সিস্টেম প্রিমিয়াম কন*ডম।', { align: 'left', size: 23 }),
        wd('button', { text: 'এখনই অর্ডার করুন', action: 'order' }, { align: 'left', size: 24 }),
      ], {}, 'center'),
      cl(6, [photo('', 'মূল ২য় ছবি এখানে দিন')], {}, 'center'),
    ], { ...pad }, { maxW: 900, name: 'ছবি ও বর্ণনা' }),
    sc([cl(12, [
      H(`কেন নিবেন এই ${NAME}?`, { size: 40, m: { size: 32 } }),
      ...points.map((text) => wd('icon-list', { items: [{ text }], icon: 'CheckCircle2' }, { ...card, size: 22, radius: 16, padT: 16, padB: 16, padL: 18, padR: 18 })),
    ])], { ...pad }, { maxW: 720, name: 'কেন নিবেন' }),
    sc([cl(12, [photo('', 'কম্বো / লুব্রিকেন্টসহ ছবি এখানে দিন', { maxW: 620 }), order('এখনই অর্ডার করুন')])], { ...pad }, { maxW: 720, name: 'কম্বো ছবি' }),
    sc([cl(12, [box('ShieldCheck', 'প্রোডাক্ট যেমন দেখিয়েছি তেমনই পাবেন', 'দরকার হইলে প্রোডাক্ট চেক করে ঠিকঠাক থাকলে, অরিজিনাল চায়না প্রোডাক্ট হলে রিসিভ করুন।', { layout: 'row' }, { ...card, size: 21, bg: '#FFF6F1', padT: 18, padB: 18, padL: 18, padR: 18 })])], { ...pad }, { maxW: 720, name: 'ভরসা' }),
    sc([cl(12, [
      H('অর্ডার করতে নিচের ফর্মটি সঠিক তথ্য দিয়ে পূরণ করুন', { size: 36, m: { size: 30 } }),
      T('ক্যাশ অন ডেলিভারি — পণ্য হাতে পেয়ে টাকা দিন', { color: 'deep', weight: 700, size: 24 }),
      wd('checkout', {}),
    ])], { padT: 40, padB: 56, padL: 16, padR: 16 }, { maxW: 680, name: 'অর্ডার ফর্ম' }),
    sc([cl(12, [wd('spacer', { h: 40 })])], { padT: 20, padB: 40 }),
  ]);
}

export const TEMPLATES: Template[] = [
  { key: 'warm-offer', name: 'Warm Offer (প্যাকেজ)', description: 'Cream and orange: announcement bars, video, photos, checklist, package choice and order form.',
    theme: t({ bg: '#FFF9F5', surface: '#ffffff', text: '#1C120E', muted: '#4D3B33', accent: '#E84E1B', accentText: '#ffffff', deep: '#C94212', font: 'lalsalu', radius: 16 }, LIGHT),
    build: beltSections },
  { key: 'classic', name: 'Clean Classic', description: 'Bright, trustworthy layout for any product. Split hero, benefits, gallery, reviews.',
    theme: LIGHT,
    build: () => [
      heroSplit({ badge: 'সীমিত সময়ের অফার', title: '{name} — আপনার প্রতিদিনের সেরা সঙ্গী', text: 'সেরা মান, সুন্দর ডিজাইন আর সাশ্রয়ী দাম। এখনই অর্ডার করুন, ঘরে বসেই পেয়ে যান।' }),
      benefits3([['BadgeCheck', 'সেরা মান', 'প্রতিটি পণ্য যাচাই করে পাঠানো হয়।'], ['Truck', 'দ্রুত ডেলিভারি', 'সারা বাংলাদেশে হোম ডেলিভারি।'], ['Banknote', 'ক্যাশ অন ডেলিভারি', 'পণ্য হাতে পেয়ে টাকা দিন।']]),
      gallery(3), reviews('surface'), faq(), orderSection(), footer()] },
  { key: 'video', name: 'Video First', description: 'A big video up top, then benefits. Best when you have a demo or unboxing clip.',
    theme: t({ bg: '#0b1220', surface: '#121b2e', text: '#f1f5f9', muted: '#94a3b8', accent: '#38bdf8', accentText: '#04121f', deep: '#0c4a6e', dark: true, radius: 16 }, LIGHT),
    build: () => [
      heroVideo({ title: 'দেখুন {name} কীভাবে কাজ করে', text: 'ভিডিওটি দেখুন, তারপর সিদ্ধান্ত নিন। অর্ডার করতে নিচে স্ক্রল করুন।' }),
      sc([cl(12, [H('কেন নেবেন?'), wd('icon-list', { items: [{ text: 'সহজে ব্যবহার করা যায়, কোনো ঝামেলা নেই' }, { text: 'টেকসই ও মজবুত, অনেকদিন চলে' }, { text: 'দামে সাশ্রয়ী, মানে সেরা' }, { text: 'ক্যাশ অন ডেলিভারি সুবিধা' }], icon: 'CheckCircle2' })])], {}, { maxW: 680 }),
      gallery(3, 'ছবিতে দেখুন'), reviews('surface'), faq(), orderSection(), footer()] },
  { key: 'lookbook', name: 'Lookbook', description: 'Elegant serif style with large photos. Great for fashion, bags, accessories.',
    theme: t({ bg: '#faf7f2', surface: '#ffffff', text: '#2a2118', muted: '#6b5d4d', accent: '#9a6b3f', accentText: '#ffffff', deep: '#3b2a1a', font: 'serif', radius: 4 }, LIGHT),
    build: () => [
      heroSplit({ title: '{name}', text: 'ভালো রুচির মানুষের জন্য বিশেষ সংগ্রহ। সরল ডিজাইন, নিখুঁত কারুকাজ।', flip: true, titleStyle: { letterSpacing: 1 } }),
      sc([cl(6, [IMG(1, { radius: 4 }, { ratio: '4/5' })]), cl(6, [H('নিখুঁত খুঁটিনাটি', { align: 'left' }), T('প্রতিটি সেলাই, প্রতিটি ফিনিশিং যত্ন নিয়ে করা। হাতে নিলেই পার্থক্য বুঝবেন।', { align: 'left', color: 'muted' }), CTA('অর্ডার করুন', {})], {}, 'center')]),
      sc([cl(4, [IMG(2, { radius: 4 }, { ratio: '3/4' })]), cl(4, [IMG(0, { radius: 4 }, { ratio: '3/4' })]), cl(4, [IMG(1, { radius: 4 }, { ratio: '3/4' })])], { padT: 8 }, { gap: 14 }),
      reviews(), faq(), orderSection('আপনার কালেকশনে যোগ করুন'), footer()] },
  { key: 'dark', name: 'Midnight Premium', description: 'Dark, luxurious look with a full-bleed cover image and gold accents.',
    theme: t({ bg: '#0a0a0a', surface: '#17140f', text: '#f5efe0', muted: '#b8ad94', accent: '#d4a63a', accentText: '#1a1405', deep: '#2b2108', dark: true, radius: 6 }, LIGHT),
    build: () => [
      heroCover({ badge: 'প্রিমিয়াম কালেকশন', title: '{name}', text: 'যারা সেরাটাই চান, তাদের জন্য।', overlay: 62 }),
      sc([cl(4, [box('Gem', 'প্রিমিয়াম মান', 'সেরা উপাদানে তৈরি।', {}, {})], card()), cl(4, [box('Award', 'নিশ্চিত গুণমান', 'কড়া কোয়ালিটি চেকের পর পাঠানো।')], card()), cl(4, [box('Gift', 'গিফট রেডি', 'সুন্দর প্যাকেজিংয়ে পাবেন।')], card())], {}, { gap: 20 }),
      gallery(3, 'বিস্তারিত'), reviews('surface'), faq(), orderSection('এখনই আপনার করে নিন'), footer()] },
  { key: 'routine', name: 'Easy Steps', description: 'Numbered how-to-use steps. Good for skin care, health and household products.',
    theme: t({ bg: '#fff7f9', surface: '#ffffff', text: '#3a1c28', muted: '#7a5565', accent: '#d9467a', accentText: '#ffffff', deep: '#8a1f48', radius: 22 }, LIGHT),
    build: () => [
      heroCenter({ badge: 'নতুন', title: 'সহজ রুটিনে {name}', text: 'প্রতিদিন মাত্র কয়েক মিনিট, ফলাফল নিজেই দেখুন।' }),
      sc([cl(12, [H('ব্যবহারের নিয়ম')]), ...[['১', 'প্যাকেট খুলুন', 'নির্দেশনা দেখে নিন।'], ['২', 'ব্যবহার করুন', 'প্রতিদিন নিয়ম মেনে ব্যবহার করুন।'], ['৩', 'ফলাফল দেখুন', 'কয়েকদিনেই পার্থক্য বুঝবেন।']].map(([n, a, b]) => cl(4, [wd('heading', { text: n, tag: 'h2' }, { align: 'center', color: 'accent', size: 56 }), box('Sparkles', a, b, {}, { align: 'center' })], card()))], {}, { gap: 18 }),
      sc([cl(6, [IMG(1, {}, { ratio: '1/1' })]), cl(6, [H('কেন {name}?', { align: 'left' }), wd('icon-list', { items: [{ text: 'সহজ ব্যবহার' }, { text: 'নিরাপদ উপাদান' }, { text: 'সাশ্রয়ী দাম' }, { text: 'ঘরে বসে ডেলিভারি' }], icon: 'Heart' })], {}, 'center')]),
      reviews('surface'), faq(), orderSection(), footer()] },
  { key: 'combo', name: 'Flash Offer', description: 'Loud, urgent sale page with countdown and big price. For discounts and combos.',
    theme: t({ bg: '#fff8e1', surface: '#ffffff', text: '#1f1300', muted: '#5b4a1d', accent: '#e11d1d', accentText: '#ffffff', deep: '#7a0a0a', radius: 12 }, LIGHT),
    build: () => [
      sc([cl(12, [wd('badge', { text: 'আজই শেষ হচ্ছে অফার!', icon: 'Flame' }, { align: 'center' }), wd('countdown', { hours: 12 }, { align: 'center' })])], { bg: 'deep', padT: 18, padB: 18, color: 'white' }, { name: 'Offer bar' }),
      heroSplit({ title: 'ফ্ল্যাশ সেল! {name} এখন মাত্র {price}', text: 'নিয়মিত দাম {compare}। অফার শেষ হওয়ার আগেই অর্ডার করুন।', style: {}, titleStyle: { color: 'accent' } }),
      benefits3([['Percent', 'বিশাল ছাড়', 'সীমিত সময়ের জন্য বিশেষ দাম।'], ['Truck', 'দ্রুত ডেলিভারি', 'অর্ডারের পর দ্রুত পাঠানো হয়।'], ['RefreshCcw', 'সহজ রিটার্ন', 'সমস্যা হলে পরিবর্তনের সুযোগ।']]),
      sc([cl(12, [H('স্টক সীমিত, দেরি করবেন না'), CTA('অফারটি লুফে নিন')])], { bg: 'accent', color: 'white' }),
      reviews(), faq(), orderSection('অফার ধরতে এখনই অর্ডার করুন', { bg: 'surface' }), footer()] },
  { key: 'gift', name: 'Gift Box', description: 'Warm, giftable style with soft purple tones. For gifts, toys, decor.',
    theme: t({ bg: '#faf5ff', surface: '#ffffff', text: '#2e1065', muted: '#6b4f9c', accent: '#8b5cf6', accentText: '#ffffff', deep: '#4c1d95', radius: 24 }, LIGHT),
    build: () => [
      heroCenter({ badge: 'উপহারের জন্য সেরা', title: 'প্রিয়জনকে দিন {name}', text: 'ছোট একটি উপহার, বড় একটি হাসি। সুন্দর প্যাকেজিংসহ।' }),
      sc([cl(4, [box('Gift', 'সুন্দর প্যাকেজিং', 'উপহার দেওয়ার জন্য একদম তৈরি।')], card()), cl(4, [box('Heart', 'ভালোবাসার ছোঁয়া', 'প্রিয়জনের মুখে হাসি ফোটান।')], card()), cl(4, [box('Truck', 'সরাসরি ঠিকানায়', 'আপনার প্রিয়জনের ঠিকানায় পাঠান।')], card())], {}, { gap: 20 }),
      gallery(3, 'ছবিতে দেখুন'), reviews('surface'), faq([['অন্য ঠিকানায় পাঠানো যাবে?', 'জি, অর্ডারের সময় প্রাপকের নাম ও ঠিকানা দিলেই হবে।']]), orderSection('উপহারটি অর্ডার করুন'), footer()] },
  { key: 'village', name: 'Natural & Organic', description: 'Earthy greens with a serif headline. For food, herbal and natural products.',
    theme: t({ bg: '#f6f4ea', surface: '#ffffff', text: '#23311c', muted: '#556346', accent: '#4d7c0f', accentText: '#ffffff', deep: '#365314', font: 'serif', radius: 18 }, LIGHT),
    build: () => [
      heroSplit({ badge: '১০০% প্রাকৃতিক', title: 'খাঁটি {name}, সরাসরি উৎস থেকে', text: 'কোনো ভেজাল নেই, কোনো কেমিক্যাল নেই। যা খাঁটি, তাই আপনার ঘরে।', flip: true }),
      sc([cl(3, [box('Leaf', 'প্রাকৃতিক', 'কোনো কেমিক্যাল নেই।')], card()), cl(3, [box('Sprout', 'সরাসরি উৎস', 'কৃষক থেকে আপনার ঘরে।')], card()), cl(3, [box('ShieldCheck', 'ভেজালমুক্ত', 'গুণমান নিশ্চিত।')], card()), cl(3, [box('Truck', 'হোম ডেলিভারি', 'সারা দেশে।')], card())], {}, { gap: 16 }),
      sc([cl(6, [IMG(1, {}, { ratio: '4/3' })]), cl(6, [H('আমাদের কথা', { align: 'left' }), T('আমরা বিশ্বাস করি, ভালো খাবার মানেই সুস্থ জীবন। তাই বেছে বেছে সেরা জিনিসটাই পাঠাই।', { align: 'left', color: 'muted' }), CTA('অর্ডার করুন')], {}, 'center')]),
      reviews('surface'), faq(), orderSection(), footer()] },
  { key: 'beforeafter', name: 'Before & After', description: 'Interactive before/after slider that proves the result. Great for results-driven products.',
    theme: t({ bg: '#f0fdfa', surface: '#ffffff', text: '#042f2e', muted: '#3f6663', accent: '#0d9488', accentText: '#ffffff', deep: '#115e59', radius: 16 }, LIGHT),
    build: () => [
      heroCenter({ badge: 'প্রমাণিত ফলাফল', title: 'ফলাফলই বলে দেবে — {name}', text: 'স্লাইডারটি টেনে নিজেই দেখুন পার্থক্য।' }),
      sc([cl(12, [H('আগে ও পরে'), wd('compare', { before: '{img1}', after: '{img0}', labelBefore: 'আগে', labelAfter: 'পরে', ratio: '4/3' }, { maxW: 640 }), CTA()])], { bg: 'surface' }, { maxW: 760 }),
      benefits3([['Zap', 'দ্রুত ফল', 'অল্প সময়েই পার্থক্য।'], ['ShieldCheck', 'নিরাপদ', 'নিরাপদ উপাদানে তৈরি।'], ['ThumbsUp', 'সন্তুষ্ট কাস্টমার', 'হাজারো মানুষের পছন্দ।']]),
      reviews('surface'), faq(), orderSection(), footer()] },
  { key: 'features', name: 'Spec Sheet', description: 'Feature-grid layout with icons and a clear checklist. For gadgets and tools.',
    theme: t({ bg: '#f8fafc', surface: '#ffffff', text: '#0f172a', muted: '#475569', accent: '#2563eb', accentText: '#ffffff', deep: '#1e3a8a', font: 'sans', radius: 12 }, LIGHT),
    build: () => [
      heroSplit({ badge: 'নতুন মডেল', title: '{name}: যা যা পাচ্ছেন', text: 'আধুনিক ফিচার, মজবুত গঠন আর নির্ভরযোগ্য পারফরম্যান্স।' }),
      sc([cl(12, [H('মূল ফিচারসমূহ')]), ...[['Zap', 'দ্রুত পারফরম্যান্স'], ['Battery', 'দীর্ঘস্থায়ী'], ['Shield', 'মজবুত গঠন'], ['Wrench', 'সহজ ব্যবহার'], ['Award', 'নিশ্চিত মান'], ['Package', 'সম্পূর্ণ প্যাকেজ']].map(([i, ti]) => cl(4, [box(i, ti, 'এখানে এই ফিচারের সংক্ষিপ্ত বিবরণ লিখুন।', { layout: 'row' })], card()))], {}, { gap: 16 }),
      sc([cl(6, [IMG(1, {}, { ratio: '1/1' })]), cl(6, [H('বক্সে যা থাকছে', { align: 'left' }), wd('icon-list', { items: [{ text: '১টি {name}' }, { text: 'ইউজার গাইড' }, { text: 'ওয়ারেন্টি কার্ড' }], icon: 'Check' }), CTA()], {}, 'center')]),
      reviews('surface'), faq(), orderSection(), footer()] },
  { key: 'luxesteel', name: 'Zabely LuxeSteel', description: 'Premium light ad landing page for the 100% stainless-steel rack: offer countdown bar, highlighted promise hero with offer card, check-before-you-pay steps, 50–60 kg load test, problem → solution photos, strength facts, comparison, questions, offer strip, then your order form.',
    theme: t({ bg: '#ffffff', surface: '#ffffff', text: '#1c2b40', muted: '#687487', accent: '#F47721', accentText: '#ffffff', deep: '#10264A', font: 'hind', radius: 22 }, LIGHT),
    build: luxesteelSections },
];

export const BLANK_TEMPLATE: Template = { key: 'blank', name: 'Blank', description: 'Start from an empty page with just the order form.', theme: LIGHT, build: () => [orderSection(), footer()] };

export function contentFromTemplate(key: string): PageContent {
  const tpl = [...TEMPLATES, BLANK_TEMPLATE].find((x) => x.key === key) ?? TEMPLATES[0];
  return { v: 2, theme: JSON.parse(JSON.stringify(tpl.theme)), sections: tpl.build() };
}

/** What each insertable widget starts with. */
export function newWidget(type: WidgetType): Widget {
  switch (type) {
    case 'heading': return wd('heading', { text: 'Your heading', tag: 'h2' }, { align: 'center' });
    case 'text': return wd('text', { text: 'Write your text here. Use **double stars** for bold.' }, {});
    case 'image': return wd('image', { src: '{img0}', alt: '' }, { radius: 12 });
    case 'video': return wd('video', { url: '' });
    case 'button': return wd('button', { text: 'অর্ডার করুন', action: 'order', icon: 'ShoppingBag' }, { align: 'center' });
    case 'icon-box': return box('Star', 'Feature title', 'Short description of this feature.', {}, { align: 'center' });
    case 'icon-list': return wd('icon-list', { items: [{ text: 'First point' }, { text: 'Second point' }, { text: 'Third point' }], icon: 'CheckCircle2' });
    case 'gallery': return wd('gallery', { images: ['{img0}', '{img1}', '{img2}'] }, { cols: 3, ratio: '1/1' });
    case 'review': return wd('review', { name: 'Customer name', place: 'Dhaka', text: 'What the customer said.', stars: 5 });
    case 'faq': return wd('faq', { items: [{ q: 'Question?', a: 'Answer.' }] });
    case 'price': return wd('price', {}, { align: 'center' });
    case 'countdown': return wd('countdown', { hours: 24 }, { align: 'center' });
    case 'badge': return wd('badge', { text: 'New', icon: 'Sparkles' }, { align: 'center' });
    case 'spacer': return wd('spacer', { h: 32 });
    case 'divider': return wd('divider', {});
    case 'compare': return wd('compare', { before: '{img1}', after: '{img0}', labelBefore: 'আগে', labelAfter: 'পরে' });
    case 'checkout': return wd('checkout', {});
    case 'slider': return wd('slider', { items: ['{img0}', '{img1}', '{img2}', '{img0}'].map((image) => ({ image, caption: '' })), autoplay: true, interval: 4, arrows: true, dots: true, gap: 12 }, { cols: 3, ratio: '1/1', m: { cols: 1 } });
    case 'reviews': return wd('reviews', { layout: 'slider', autoplay: false, arrows: true, dots: true, items: REVIEW_ITEMS.map((r) => ({ ...r, photo: '', image: '' })) }, { cols: 3, ratio: '4/3', m: { cols: 1 } });
    case 'marquee': return wd('marquee', { items: [{ text: 'ফ্রি ডেলিভারি' }, { text: 'ক্যাশ অন ডেলিভারি' }, { text: '৭ দিনের রিটার্ন' }], speed: 24 }, { size: 18, bg: 'accent', color: 'accentText', padT: 12, padB: 12 });
    case 'stockbar': return wd('stockbar', { text: 'তাড়াতাড়ি করুন! মাত্র ১২টি বাকি আছে', percent: 22 });
    case 'table': return wd('table', { rows: [{ a: 'উপাদান', b: 'প্রিমিয়াম' }, { a: 'ওজন', b: '৫০০ গ্রাম' }, { a: 'ওয়ারেন্টি', b: '৬ মাস' }] });
    case 'matrix': return wd('matrix', { heads: ['আমাদের র‍্যাক', 'প্লাস্টিক', 'রঙ করা মেটাল'], rows: [{ l: 'মজবুত', a: '+', b: '−', c: '+' }, { l: 'মরিচা প্রতিরোধী', a: '+', b: '+', c: '−' }] }, { maxW: 860, align: 'center' });
    case 'pricetiles': return wd('pricetiles', { variant: 'strip', showDelivery: true }, { align: 'center', maxW: 520 });
    case 'cards': return wd('cards', { dir: 'row', mobDir: 'row', items: [{ image: '{img0}', title: 'Card title', text: 'Short description.' }, { image: '{img1}', title: 'Card title', text: 'Short description.' }] }, { cols: 2, m: { cols: 1 } });
    case 'counter': return wd('counter', { items: [{ value: 5000, suffix: '+', label: 'সন্তুষ্ট কাস্টমার' }, { value: 64, suffix: '', label: 'জেলায় ডেলিভারি' }, { value: 100, suffix: '%', label: 'ক্যাশ অন ডেলিভারি' }] }, { cols: 3, m: { cols: 1 }, align: 'center' });
    case 'steps': return wd('steps', { items: [{ icon: 'ShoppingCart', title: 'অর্ডার করুন', text: 'ফর্মটি পূরণ করে অর্ডার দিন।' }, { icon: 'Phone', title: 'কনফার্মেশন কল', text: 'আমরা কল করে অর্ডার কনফার্ম করব।' }, { icon: 'Truck', title: 'হোম ডেলিভারি', text: 'পণ্য হাতে পেয়ে টাকা দিন।' }], dir: 'row' });
    case 'tabs': return wd('tabs', { items: [{ label: 'বিবরণ', title: 'পণ্যের বিবরণ', text: 'এখানে পণ্যের বিস্তারিত লিখুন।', image: '' }, { label: 'সুবিধা', title: 'মূল সুবিধা', text: 'এখানে সুবিধাগুলো লিখুন।', image: '' }, { label: 'ডেলিভারি', title: 'ডেলিভারি তথ্য', text: 'এখানে ডেলিভারির তথ্য লিখুন।', image: '' }] });
    case 'popup': return wd('popup', { trigger: 'time', delay: 12, title: 'বিশেষ অফার!', text: 'আজই অর্ডার করলে ফ্রি ডেলিভারি।', button: 'অফারটি নিন', image: '', once: true });
    case 'vreviews': return wd('vreviews', { layout: 'slider', shape: '9/16', items: [{ url: '', name: 'কাস্টমারের নাম', text: 'পণ্যটি হাতে পেয়ে খুব ভালো লেগেছে।', poster: '' }, { url: '', name: 'কাস্টমারের নাম', text: '', poster: '' }, { url: '', name: 'কাস্টমারের নাম', text: '', poster: '' }] }, { cols: 3, m: { cols: 1 } });
    case 'html': return wd('html', { code: '<p style="text-align:center">Custom HTML</p>' });
  }
}
export const newSection = (spans: number[] = [12]): Section => sc(spans.map((s) => cl(s, [])), {}, {});
