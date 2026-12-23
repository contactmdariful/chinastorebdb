/**
 * Extra landing-page fonts, self-hosted in /fonts. Their @font-face rules are written only into pages that use
 * them, so a page that keeps the default fonts downloads nothing extra.
 */
export type ExtraFont = 'serif' | 'anek' | 'tiro' | 'galada' | 'mina';

const BN = 'U+0951-0952, U+0964-0965, U+0980-09FE, U+1CD0-1CF9, U+200C-200D, U+20B9, U+25CC, U+A8F1';
const LAT = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';

const DEFS: Record<ExtraFont, { family: string; file: string; weights: number[] }> = {
  serif: { family: 'Noto Serif Bengali', file: 'noto-serif-bengali', weights: [400, 700] },
  anek: { family: 'Anek Bangla', file: 'anek-bangla', weights: [400, 600, 800] },
  tiro: { family: 'Tiro Bangla', file: 'tiro-bangla', weights: [400] },
  galada: { family: 'Galada', file: 'galada', weights: [400] },
  mina: { family: 'Mina', file: 'mina', weights: [400, 700] },
};

/** Every font choice a page can make: key → CSS font stack. */
export const FONT_STACKS: Record<string, string> = {
  hind: "'Hind Siliguri','Noto Sans Bengali',system-ui,sans-serif",
  serif: "'Noto Serif Bengali','Playfair Display',Georgia,serif",
  sans: "Inter,system-ui,-apple-system,'Noto Sans Bengali',sans-serif",
  display: "'Baloo Da 2','Hind Siliguri','Noto Sans Bengali',system-ui,sans-serif",
  anek: "'Anek Bangla','Hind Siliguri',system-ui,sans-serif",
  tiro: "'Tiro Bangla','Noto Serif Bengali',Georgia,serif",
  galada: "'Galada','Baloo Da 2','Hind Siliguri',cursive",
  mina: "'Mina','Hind Siliguri',system-ui,sans-serif",
  // Loaded globally by index.css.
  lalsalu: "'Lal Salu','Hind Siliguri','Noto Sans Bengali',system-ui,sans-serif",
};

export const FONT_OPTIONS: [string, string][] = [
  ['hind', 'Hind Siliguri (clean)'], ['lalsalu', 'লাল শালু'], ['display', 'Baloo Da (bold, rounded)'], ['anek', 'Anek Bangla (modern)'], ['mina', 'Mina (soft, friendly)'],
  ['serif', 'Noto Serif Bengali (classic)'], ['tiro', 'Tiro Bangla (book style)'], ['galada', 'Galada (decorative headings)'], ['sans', 'Inter (English)'],
];

/** @font-face rules for the extra fonts a page uses (theme font and any per-item font). */
export function fontFaces(used: Iterable<string | undefined>): string {
  const out: string[] = [];
  for (const k of new Set(used)) {
    const d = k ? DEFS[k as ExtraFont] : undefined;
    if (!d) continue;
    for (const w of d.weights) for (const [sub, range] of [['bengali', BN], ['latin', LAT]] as const) {
      out.push(`@font-face{font-family:'${d.family}';font-style:normal;font-weight:${w};font-display:swap;src:url(/fonts/${d.file}-${sub}-${w}-v1.woff2) format('woff2');unicode-range:${range}}`);
    }
  }
  return out.join('\n');
}

/** Fonts named anywhere in a page's JSON. */
export function usedFonts(content: unknown): string[] {
  const found = new Set<string>();
  JSON.stringify(content ?? {}).replace(/"font":"([a-z]+)"/g, (_m, k: string) => { found.add(k); return ''; });
  return [...found];
}
