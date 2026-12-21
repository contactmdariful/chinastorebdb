import { test } from 'node:test';
import assert from 'node:assert/strict';
import { restoreAsyncStylesheets, restoreProductVideoPosters, hoistImagePreloads, stripAppliedTheme } from './prerender-html.mjs';
import { parse } from 'node-html-parser';

const font = 'https://fonts.googleapis.com/css2?family=Inter&amp;display=swap';

test('snapshotted async font stylesheet goes back to non-blocking preload', () => {
  const html = `<link rel="stylesheet" href="${font}" as="style" onload="this.onload=null;this.rel='stylesheet'">`;
  assert.equal(
    restoreAsyncStylesheets(html),
    `<link rel="preload" href="${font}" as="style" onload="this.onload=null;this.rel='stylesheet'">`,
  );
});

test('the app stylesheet without an async loader stays render-blocking', () => {
  const html = '<link rel="stylesheet" crossorigin href="/assets/index-abc.css">';
  assert.equal(restoreAsyncStylesheets(html), html);
});

test('completed font capture restores the handler that cleared itself', () => {
  const captured = `<link rel="stylesheet" href="${font}" as="style">`;
  const out = restoreAsyncStylesheets(captured);
  assert.match(out, /rel="preload"/);
  assert.match(out, /onload="this.onload=null;this.rel='stylesheet'"/);
  assert.equal(restoreAsyncStylesheets(out), out);
  // The JS-disabled fallback is intentionally still a stylesheet.
  const fallback = `<noscript><link rel="stylesheet" href="${font}"></noscript>`;
  assert.equal(restoreAsyncStylesheets(fallback), fallback);
});

test('low-priority async font capture restores non-matching media and application handler', () => {
  const out = restoreAsyncStylesheets(`<link rel="stylesheet" href="${font}" media="all" data-font-async="true">`);
  assert.match(out, /media="print"/);
  assert.match(out, /onload="this.onload=null;this.media='all'"/);
  assert.match(out, /rel="stylesheet"/);
  assert.equal(restoreAsyncStylesheets(out), out);
});

test('hero image preload moves ahead of the app script and stylesheet', async () => {
  const { hoistImagePreloads } = await import('./prerender-html.mjs');
  const pre = '<link rel="preload" as="image" href="/h.jpg" data-hero-preload="true">';
  const html = `<head><meta charset="UTF-8"><script type="module" src="/a.js"></script><link rel="stylesheet" href="/a.css">${pre}</head>`;
  const out = hoistImagePreloads(html);
  assert.equal(out, `<head><meta charset="UTF-8">${pre}<script type="module" src="/a.js"></script><link rel="stylesheet" href="/a.css"></head>`);
});

test('pages without a hero preload are unchanged', async () => {
  const { hoistImagePreloads } = await import('./prerender-html.mjs');
  const html = '<head><meta charset="UTF-8"><script src="/a.js"></script></head>';
  assert.equal(hoistImagePreloads(html), html);
});

test('product poster preload starts before application resources', () => {
  const preload = '<link rel="preload" as="image" href="https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg" data-product-media-preload="true">';
  const out = hoistImagePreloads(`<head><meta charset="UTF-8"><script src="/a.js"></script>${preload}</head>`);
  assert.ok(out.indexOf(preload) < out.indexOf('<script'));
});

test('product photo preload starts before application resources', () => {
  const preload = '<link rel="preload" as="image" href="https://x.supabase.co/storage/v1/render/image/public/p.webp?width=600" data-product-image-preload="true">';
  const out = hoistImagePreloads(`<head><meta charset="UTF-8"><link rel="stylesheet" href="/a.css"><script src="/a.js"></script>${preload}</head>`);
  assert.ok(out.indexOf(preload) < out.indexOf('<link rel="stylesheet"'));
});

test('snapshot ships the poster but no YouTube or Vimeo player requests', () => {
  const html = '<main><h1>Product</h1><div data-product-video><div data-product-video-poster hidden><img src="https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg"></div><div data-product-video-embed><iframe src="https://www.youtube-nocookie.com/embed/abcdefghijk"></iframe></div></div><div data-product-video><div data-product-video-poster hidden></div><div data-product-video-embed><iframe src="https://player.vimeo.com/video/123456789"></iframe></div></div><iframe src="/unrelated"></iframe></main>';
  const out = restoreProductVideoPosters(html);
  const root = parse(out);
  assert.equal(root.querySelectorAll('[data-product-video] iframe').length, 0);
  assert.equal(root.querySelectorAll('[data-product-video-poster][hidden]').length, 0);
  assert.equal(root.querySelector('img')?.getAttribute('src'), 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg');
  assert.equal(root.querySelector('iframe')?.getAttribute('src'), '/unrelated');
  assert.equal(restoreProductVideoPosters(out), out);
});

test('non-video pages stay unchanged and missing posters fail capture safely', () => {
  const html = '<main><h1>Product</h1></main>';
  assert.equal(restoreProductVideoPosters(html), html);
  assert.throws(() => restoreProductVideoPosters('<div data-product-video><div data-product-video-embed></div></div>'), /missing its poster/);
});

test('the theme the snapshot browser applied is not baked into the page', () => {
  const out = stripAppliedTheme('<html lang="bn" class="dark foo" style="--primary: 1 2% 3%;" data-prerendered="true"><body style="x:y"></body></html>');
  assert.equal(out, '<html lang="bn" class="foo" data-prerendered="true"><body style="x:y"></body></html>');
  assert.equal(stripAppliedTheme('<html class="dark">'), '<html>');
});
