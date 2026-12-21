import { parse } from 'node-html-parser';

/**
 * A browser snapshot serialises the DOM *after* async stylesheets finished
 * loading, so `<link rel="preload" as="style" onload="…rel='stylesheet'">`
 * is captured as a plain render-blocking `rel="stylesheet"`. Restore the
 * preload form so shipped HTML keeps fonts off the critical render path.
 */
export function restoreAsyncStylesheets(html) {
  return html.replace(/<link\b[^>]*>/gi, (tag) => {
    // A non-matching media stylesheet avoids competing at preload priority
    // with the LCP image. Capture must not turn it into a blocking stylesheet.
    if (/\bdata-font-async(?:\s|=|>)/i.test(tag)) {
      let out = /\bmedia="[^"]*"/i.test(tag)
        ? tag.replace(/\bmedia="[^"]*"/i, 'media="print"')
        : tag.replace(/^<link\b/i, '<link media="print"');
      const handler = 'onload="this.onload=null;this.media=\'all\'"';
      out = /\bonload="[^"]*"/i.test(out)
        ? out.replace(/\bonload="[^"]*"/i, handler)
        : out.replace(/^<link\b/i, `<link ${handler}`);
      return out;
    }
    // The handler clears itself on load, so completed captures no longer
    // contain onload. Identify our async font link by its origin + as=style.
    const fontLink = /\bhref="https:\/\/fonts\.googleapis\.com\//i.test(tag) && /\bas="style"/i.test(tag);
    if (!fontLink && !/\bonload="[^"]*rel\s*=\s*'stylesheet'[^"]*"/i.test(tag)) return tag;
    if (!/\brel="stylesheet"/i.test(tag)) return tag;
    let out = tag.replace(/\brel="stylesheet"/i, 'rel="preload"');
    if (!/\bas="style"/i.test(out)) out = out.replace(/^<link\b/i, '<link as="style"');
    if (!/\bonload=/i.test(out)) out = out.replace(/^<link\b/i, '<link onload="this.onload=null;this.rel=\'stylesheet\'"');
    return out;
  });
}

/**
 * The hero preload is added by a React effect, so the snapshot places it at
 * the end of <head>, after the app script and stylesheets. Move it right
 * after <meta charset> so the banner download starts first on slow mobiles.
 */
export function hoistImagePreloads(html) {
  const re = /<link\b[^>]*\b(?:data-hero-preload|data-product-media-preload|data-product-image-preload)\b[^>]*>/gi;
  const tags = html.match(re);
  if (!tags) return html;
  const without = html.replace(re, '');
  const anchor = without.match(/<meta\b[^>]*charset[^>]*>/i);
  if (!anchor) return html;
  const at = anchor.index + anchor[0].length;
  return without.slice(0, at) + tags.join('') + without.slice(at);
}

/** Keep captured players inert, even if a capture happens after idle. */
export function restoreProductVideoPosters(html) {
  if (!html.includes('data-product-video')) return html;
  const root = parse(html);
  for (const video of root.querySelectorAll('[data-product-video]')) {
    const poster = video.querySelector('[data-product-video-poster]');
    if (!poster) throw new Error('Product video snapshot is missing its poster');
    poster.removeAttribute('hidden');
    video.querySelectorAll('[data-product-video-embed]').forEach(embed => embed.remove());
  }
  return root.toString();
}

/**
 * The browser that takes the snapshot has already applied the theme: its colours sit in <html style="--primary:…">
 * and a dark theme adds class="dark". Baked into the page, they would show the colours of build day until the app
 * runs. Drop them: the live colours come from /theme-vars (and the saved copy of the dark flag), on every visit.
 */
export function stripAppliedTheme(html) {
  return html.replace(/<html\b[^>]*>/i, (tag) => tag
    .replace(/\sstyle="[^"]*"/i, '')
    .replace(/\sclass="([^"]*)"/i, (m, c) => {
      const rest = c.split(/\s+/).filter((x) => x && x !== 'dark').join(' ');
      return rest ? ` class="${rest}"` : '';
    }));
}
