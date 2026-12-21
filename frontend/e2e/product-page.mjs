/**
 * Product page audit on the CI copy (throwaway data).
 * Admin: key benefits + a buyer review with district are added to the shoe rack.
 * Phone (375×812): price, trust row and order bar on the first screen; badges, price and order bar open the
 * order form; no keyboard pop-up; Bangla errors; Bangla digits in the phone; full-screen gallery; Clarity
 * funnel events. Then free delivery is switched off in Settings and badge, FAQ, checkout and the saved order
 * all follow. Last, an order from the Facebook in-app browser with storage blocked.
 *   BASE=… ADMIN_EMAIL=… ADMIN_PASSWORD=… OUT=… node e2e/product-page.mjs
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:4173';
const OUT = (process.env.OUT || '/tmp/product-page') + '/shots';
mkdirSync(OUT, { recursive: true });
const problems = [];
const browser = await chromium.launch();
const FB_UA = 'Mozilla/5.0 (Linux; Android 13; SM-A145F Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.6099.230 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/447.0.0.37.106;]';

async function ctxFor(viewport, opts = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: viewport.width < 800 ? 2 : 1, isMobile: viewport.width < 800, hasTouch: viewport.width < 800, ...opts });
  await ctx.route((url) => new URL(url).origin !== BASE, (r) => r.abort());
  await ctx.route((url) => new URL(url).pathname === '/functions/v1/meta-capi', (r) => r.fulfill({ status: 202, contentType: 'application/json', body: '{"success":true}' }));
  // Record Clarity calls (the real tag only loads on chinastorebdb.com).
  await ctx.addInitScript(() => { window.__cl = []; window.clarity = (...a) => window.__cl.push(a); });
  const tab = await ctx.newPage();
  tab.on('pageerror', (e) => problems.push(`PAGE ERROR ${tab.url().replace(BASE, '')} ${String(e.message).slice(0, 200)}`));
  tab.on('response', async (r) => {
    const u = new URL(r.url());
    if (u.origin === BASE && /^\/(rest|auth|functions|storage)\/v1\//.test(u.pathname) && r.status() >= 400) {
      let b = ''; try { b = (await r.text()).slice(0, 160); } catch {}
      problems.push(`API ${r.status()} ${r.request().method()} ${u.pathname}${u.search.slice(0, 100)} ${b}`);
    }
  });
  return { ctx, tab };
}
async function step(tab, name, fn) {
  let res = 'ok';
  try { await fn(); } catch (e) {
    res = 'FAIL ' + String(e.message).split('\n').slice(0, 3).join(' | ').slice(0, 400); problems.push(`[${name}] ${res}`);
    await tab.screenshot({ path: `${OUT}/fail-${name.replace(/[^a-z0-9]+/gi, '-').slice(0, 40)}.png` }).catch(() => {});
  }
  console.log(`STEP ${name}: ${res}`);
}
const authed = (tab, path, init = {}) => tab.evaluate(async ({ path, init }) => {
  const key = Object.keys(localStorage).find((k) => k.includes('auth-token'));
  const token = key ? JSON.parse(localStorage.getItem(key)).access_token : '';
  const res = await fetch(path, { ...init, headers: { 'content-type': 'application/json', apikey: 'x', authorization: `Bearer ${token}`, prefer: 'return=representation', ...(init.headers || {}) } });
  return { status: res.status, body: await res.json().catch(() => null) };
}, { path, init });

// ---- admin
const admin = await ctxFor({ width: 1366, height: 900 });
let product;
{
  const { tab } = admin;
  await tab.goto(BASE + '/admin/login', { waitUntil: 'networkidle' });
  await tab.fill('#email', process.env.ADMIN_EMAIL);
  await tab.fill('#password', process.env.ADMIN_PASSWORD);
  await tab.click('button[type=submit]');
  await tab.waitForURL((u) => !u.pathname.endsWith('/admin/login'), { timeout: 30_000 });
  product = await tab.evaluate(async () => {
    const r = await fetch('/rest/v1/products?select=id,slug,name_en,price,compare_price,free_shipping&is_active=eq.true&order=price.desc&limit=30', { headers: { apikey: 'x' } });
    const rows = await r.json();
    return rows.find((x) => /স্টেইনলেস|Shoe/i.test(x.name_en)) || rows[0];
  });
  console.log('product:', product.name_en, '/', product.slug, product.price, product.compare_price, 'free:', product.free_shipping);

  await step(tab, 'admin: key benefits', async () => {
    await tab.goto(`${BASE}/admin/products/${product.id}/edit`, { waitUntil: 'load' });
    await tab.waitForSelector('#highlights', { timeout: 20_000 });
    await tab.fill('#highlights', '১০০% স্টেইনলেস স্টিল, মরিচা ধরে না\n৪ লেয়ার, মোট প্রায় ১৬ জোড়া\nসম্পূর্ণ জোড়া লাগানো অবস্থায় আসে');
    await tab.locator('button[type=submit]').first().click();
    await tab.waitForTimeout(4000);
    const r = await authed(tab, `/rest/v1/products?select=highlights&id=eq.${product.id}`);
    if ((r.body?.[0]?.highlights || []).length !== 3) throw new Error('highlights not saved: ' + JSON.stringify(r.body));
  });
  await step(tab, 'admin: add a buyer review', async () => {
    await tab.goto(`${BASE}/admin/reviews`, { waitUntil: 'load' });
    await tab.getByRole('button', { name: 'Add review' }).click();
    await tab.getByRole('combobox', { name: 'Product' }).click();
    await tab.getByRole('option', { name: product.name_en }).click();
    await tab.fill('#rv-name', 'রহিম উদ্দিন');
    await tab.fill('#rv-district', 'গাজীপুর');
    await tab.fill('#rv-text', 'মজবুত র‍্যাক, ভালো লেগেছে।');
    await tab.screenshot({ path: `${OUT}/admin-add-review.png` });
    await tab.getByRole('button', { name: 'Publish review' }).click();
    await tab.waitForTimeout(2000);
    const r = await tab.evaluate(async (id) => (await (await fetch(`/rest/v1/product_reviews?select=customer_name,district&product_id=eq.${id}`, { headers: { apikey: 'x' } })).json()), product.id);
    if (!r.some((x) => x.district === 'গাজীপুর')) throw new Error('review not public: ' + JSON.stringify(r));
  });
}

let other;
await step(admin.tab, 'admin: quantity offer and a suggested product', async () => {
  const { tab } = admin;
  other = await tab.evaluate(async (id) => (await (await fetch(`/rest/v1/products?select=id,slug,name_en,price&is_active=eq.true&id=neq.${id}&order=price.asc&limit=1`, { headers: { apikey: 'x' } })).json())[0], product.id);
  await tab.goto(`${BASE}/admin/products/${product.id}/edit`, { waitUntil: 'load' });
  await tab.waitForSelector('[data-quantity-tiers-editor]', { timeout: 20_000 });
  // the benefits saved earlier must still be in the form (loading must not blank them)
  if (!(await tab.inputValue('#highlights')).includes('স্টেইনলেস')) throw new Error('benefits not loaded into the form');
  await tab.getByRole('button', { name: 'Add offer' }).click();
  await tab.getByLabel('From quantity').fill('2');
  await tab.getByLabel('Price for each item').fill(String(product.price - 200));
  await tab.getByLabel('Search products to suggest').fill(other.name_en.slice(0, 12));
  await tab.getByRole('checkbox', { name: other.name_en }).click();
  const tierVals = () => tab.evaluate(() => [...document.querySelectorAll('[data-quantity-tiers-editor] input')].map((i) => i.value).join('/') + ' forms=' + document.querySelectorAll('form[data-form-instance]').length + ' w=' + innerWidth);
  console.log('  t0:', await tierVals());
  // Watch for a few seconds: does the form get replaced (new instance) or its offer rows emptied?
  const watch = [];
  for (let i = 0; i < 12; i++) {
    watch.push(await tab.evaluate(() => (document.querySelector('form[data-form-instance]')?.getAttribute('data-form-instance') || 'none') + ':' + document.querySelectorAll('[data-quantity-tiers-editor] input').length + (document.querySelector('[data-cross-sell-picker] [data-state="checked"]') ? 'c' : '')));
    await tab.waitForTimeout(250);
  }
  console.log('  watch:', watch.join(' '));
  console.log('  editor before save:', JSON.stringify(await tab.evaluate(() => ({ tiers: document.querySelector('[data-quantity-tiers-editor]')?.innerText.slice(0, 200), inputs: [...document.querySelectorAll('[data-quantity-tiers-editor] input')].map((i) => i.value), url: location.pathname }))));
  await tab.screenshot({ path: `${OUT}/admin-offers.png`, fullPage: true });
  console.log('  after screenshot:', await tierVals());
  const netLog = [];
  const onResp = (r) => { const u = r.url(); if (r.request().method() !== 'GET' && /\/(rest|functions)\/v1\//.test(u)) netLog.push(`${r.request().method()} ${u.replace(/^.*\/v1\//, '').slice(0, 80)} ${r.status()}${/products\?/.test(u) && r.request().method() === 'PATCH' ? ' body=' + (() => { try { const j = JSON.parse(r.request().postData() || '{}'); return JSON.stringify({ quantity_tiers: j.quantity_tiers, cross_sell_ids: j.cross_sell_ids, price: j.price }); } catch { return '?'; } })() : ''}`); };
  tab.on('response', onResp);
  const submit = tab.locator('button[type=submit]').first();
  console.log('  submit button:', await submit.innerText(), await submit.isEnabled());
  const probe = () => tab.evaluate(() => ({ form: document.querySelector('form[data-form-instance]')?.getAttribute('data-form-instance'), inputs: [...document.querySelectorAll('[data-quantity-tiers-editor] input')].map((i) => i.value) }));
  console.log('  before click:', JSON.stringify(await probe()));
  await submit.click();
  console.log('  right after click:', JSON.stringify(await probe()));
  await tab.waitForTimeout(3000);
  console.log('  after submit:', netLog.join(' | '), '| toasts:', (await tab.locator('[data-sonner-toast]').allInnerTexts()).join(' / ').slice(0, 300));
  tab.off('response', onResp);
  // Saving can take a while on CI: wait up to 20 s for the row to change.
  let r;
  for (let i = 0; i < 10; i++) {
    await tab.waitForTimeout(2000);
    r = await authed(tab, `/rest/v1/products?select=quantity_tiers,cross_sell_ids,highlights&id=eq.${product.id}`);
    if (r.body?.[0]?.quantity_tiers?.length) break;
  }
  console.log('  saved:', JSON.stringify(r.body));
  if (r.body?.[0]?.quantity_tiers?.[0]?.qty !== 2 || r.body?.[0]?.cross_sell_ids?.[0] !== other.id || (r.body?.[0]?.highlights || []).length !== 3) throw new Error('offer not saved');
});

await step(admin.tab, 'admin: choose the main photo and the photo order', async () => {
  const { tab } = admin;
  await tab.goto(`${BASE}/admin/products/${product.id}/edit`, { waitUntil: 'load' });
  await tab.waitForSelector('[data-image-order]', { timeout: 20_000 });
  const before = await authed(tab, `/rest/v1/product_images?select=image_url,sort_order&product_id=eq.${product.id}&order=sort_order`);
  const urls = (before.body || []).map((r) => r.image_url);
  if (urls.length < 2) { console.log('  (one photo only, skipped)'); return; }
  await tab.getByRole('button', { name: 'Set image 2 as main' }).click();
  await tab.screenshot({ path: `${OUT}/admin-image-order.png` });
  await tab.locator('button[type=submit]').first().click();
  let after;
  for (let i = 0; i < 10; i++) {
    await tab.waitForTimeout(2000);
    after = await authed(tab, `/rest/v1/product_images?select=image_url,sort_order&product_id=eq.${product.id}&order=sort_order`);
    if (after.body?.[0]?.image_url === urls[1]) break;
  }
  const got = (after.body || []).map((r) => r.image_url);
  if (got[0] !== urls[1] || got[1] !== urls[0] || got.length !== urls.length) throw new Error('photo order not saved: ' + JSON.stringify(got.map((u) => u.slice(-24))));
  // Put the original main photo back so the rest of the run sees the usual page.
  await tab.reload({ waitUntil: 'load' });
  await tab.waitForSelector('[data-image-order]', { timeout: 20_000 });
  await tab.getByRole('button', { name: 'Set image 2 as main' }).click();
  await tab.locator('button[type=submit]').first().click();
  await tab.waitForTimeout(4000);
});

await step(admin.tab, 'admin: a coupon', async () => {
  const { tab } = admin;
  await tab.goto(`${BASE}/admin/coupons`, { waitUntil: 'load' });
  await tab.getByRole('button', { name: 'New coupon' }).click();
  await tab.fill('#cp-code', 'TEST10');
  await tab.fill('#cp-value', '10');
  await tab.fill('#cp-max', '300');
  await tab.getByRole('button', { name: 'Save coupon' }).click();
  await tab.getByText('TEST10').first().waitFor({ timeout: 8000 });
  await tab.screenshot({ path: `${OUT}/admin-coupons.png` });
});

const PHONE = { width: 375, height: 812 };
async function openProduct(tab, query = '') {
  await tab.goto(`${BASE}/product/${product.slug}${query}`, { waitUntil: 'networkidle' });
  await tab.waitForSelector('[data-order-source="price_box"]', { timeout: 20_000 });
}
async function closeCheckout(tab) {
  await tab.keyboard.press('Escape');
  await tab.waitForTimeout(400);
}

// ---- phone
{
  const { ctx, tab } = await ctxFor(PHONE);
  await openProduct(tab);
  await tab.waitForTimeout(1500);
  await tab.screenshot({ path: `${OUT}/phone-first-screen.png` });

  await step(tab, 'phone: price and order bar on the first screen, no bottom menu on the product page', async () => {
    const r = await tab.evaluate(() => {
      const box = (s) => document.querySelector(s)?.getBoundingClientRect();
      const bar = box('[data-product-sticky-bar]');
      const nav = document.querySelector('[data-mobile-nav]')?.getBoundingClientRect();
      const fab = document.querySelector('[data-mobile-nav] a[href="/cart"] > span')?.getBoundingClientRect();
      return { price: box('[data-order-source="price_box"]')?.bottom, barTop: bar?.top, barBottom: bar?.bottom, navTop: Math.min(nav?.top ?? 1e9, fab?.top ?? 1e9), h: innerHeight };
    });
    console.log('  first screen:', JSON.stringify(r));
    if (r.navTop < 1e9) throw new Error('bottom menu must be hidden on the product page (owner, Dec 2026)');
    if (!r.barTop || r.barTop > r.h) throw new Error('order bar not visible');
    if (r.barBottom > r.h + 1) throw new Error('order bar is cut off at the bottom of the screen');
    if (!(r.price <= r.barTop)) throw new Error('price below the fold');
    const thumbs = await tab.locator('button[aria-label^="Show product image"]:visible').count();
    if (thumbs < 2) throw new Error('gallery thumbnails missing on the phone');
    const chat = await tab.evaluate(() => {
      const c = document.querySelector('[data-testid="chat-launcher"]')?.getBoundingClientRect();
      const bar = document.querySelector('[data-product-sticky-bar]')?.getBoundingClientRect();
      return { has: !!c, chatBottom: c?.bottom, barTop: bar?.top, h: innerHeight };
    });
    if (!chat.has) throw new Error('live-chat button must be on screen from the start on phones (owner, Dec 2026)');
    if (chat.chatBottom > chat.barTop + 1) throw new Error('live-chat button overlaps the order bar');
  });
  await step(tab, 'phone: order bar fits on every phone width', async () => {
    for (const width of [320, 360, 375, 390, 412, 430]) {
      await tab.setViewportSize({ width, height: 800 });
      await tab.waitForTimeout(300);
      const bad = await tab.evaluate(() => {
        const bar = document.querySelector('[data-product-sticky-bar]');
        const btn = bar.querySelector('[data-order-source="sticky_bar"]').getBoundingClientRect();
        const b = bar.getBoundingClientRect();
        const out = [];
        for (const el of bar.querySelectorAll('span, img')) {
          const r = el.getBoundingClientRect();
          if (!r.width || el.closest('button')) continue;
          if (r.right > btn.left - 2) out.push(`${el.textContent.trim() || el.tagName} runs under the button`);
          if (r.left < b.left - 1) out.push(`${el.textContent.trim() || el.tagName} cut on the left`);
        }
        const label = bar.querySelector('[data-order-source="sticky_bar"]');
        if (label.scrollWidth > label.clientWidth + 1 || btn.right > b.right + 1) out.push('button text cut');
        return out;
      });
      if (bad.length) throw new Error(`${width}px: ${bad.join(', ')}`);
      if (width === 360) await tab.screenshot({ path: `${OUT}/phone-360-bar.png` });
    }
    await tab.setViewportSize(PHONE);
  });
  await step(tab, 'phone: price and savings in English digits', async () => {
    const t = await tab.locator('[data-order-source="price_box"]').innerText();
    console.log('  price box:', t.replace(/\n/g, ' '));
    if (!t.includes(`৳${Math.round(product.price).toLocaleString('en-US')}`)) throw new Error('price not "৳2,999" style');
    if (product.compare_price > product.price) {
      const want = `Save ৳${Math.round(product.compare_price - product.price).toLocaleString('en-US')}`;
      if (!t.includes(want)) throw new Error(`savings should be ${want}`);
    }
  });
  for (const [name, sel] of [['offer badge', '[data-order-source="badge"]'], ['price box', '[data-order-source="price_box"]'], ['order button', '[data-order-source="inline"]'], ['order bar', '[data-order-source="sticky_bar"]']]) {
    await step(tab, `phone: ${name} opens the order form`, async () => {
      if (sel.includes('sticky_bar')) {
        const clipped = await tab.evaluate(() => {
          const bar = document.querySelector('[data-product-sticky-bar]');
          const b = bar.getBoundingClientRect();
          return [...bar.querySelectorAll('span, p, button')].filter((el) => { const r = el.getBoundingClientRect(); return r.height > 0 && (r.top < b.top - 1 || r.bottom > b.bottom + 1 || r.right > b.right + 1 || el.scrollWidth > el.clientWidth + 1); }).map((el) => el.textContent.trim().slice(0, 30));
        });
        if (clipped.length) throw new Error('order bar cuts off: ' + clipped.join(' | '));
        await tab.screenshot({ path: `${OUT}/phone-sticky-bar.png` });
      }
      await tab.locator(sel).first().click();
      await tab.getByRole('button', { name: /অর্ডার কনফার্ম করুন/ }).waitFor({ timeout: 5000 });
      const focused = await tab.evaluate(() => document.activeElement?.tagName);
      if (focused === 'INPUT' || focused === 'TEXTAREA') throw new Error('a field was focused on open (keyboard would pop up)');
      await closeCheckout(tab);
    });
  }
  await step(tab, 'phone: form errors in Bangla, Bangla digits accepted', async () => {
    await tab.locator('[data-order-source="price_box"]').click();
    if (product.compare_price > product.price) {
      // The order summary shows the regular price, the offer discount and what the customer saves.
      const summary = await tab.locator('[data-order-summary]').innerText();
      console.log('  summary:', summary.replace(/\n/g, ' | '));
      const save = `৳${Math.round(product.compare_price - product.price).toLocaleString('en-US')}`;
      if (!summary.includes('রেগুলার মূল্য') || !summary.includes(save)) throw new Error('order summary lacks regular price / discount ' + save);
    }
    await tab.getByRole('button', { name: /অর্ডার কনফার্ম করুন/ }).click();
    await tab.getByText('আপনার নাম লিখুন').waitFor({ timeout: 4000 });
    await tab.getByText(/সঠিক মোবাইল নম্বর দিন/).waitFor({ timeout: 4000 });
    await tab.screenshot({ path: `${OUT}/phone-form-errors.png` });
    await tab.getByPlaceholder('01XXXXXXXXX').fill('০১৭১২৩৪৫৬৭৮');
    await tab.waitForTimeout(300);
    if (await tab.getByText(/সঠিক মোবাইল নম্বর দিন/).count()) throw new Error('Bangla-digit phone rejected');
    await closeCheckout(tab);
  });
  await step(tab, 'phone: full-screen gallery with next photo', async () => {
    await tab.getByRole('button', { name: 'Enlarge product image' }).click();
    const dialog = tab.getByRole('dialog');
    await dialog.waitFor({ timeout: 4000 });
    if (await dialog.getByRole('button', { name: 'পরের ছবি' }).count()) {
      const counter = dialog.getByText(/^\d+ \/ \d+$/);
      const before = await counter.innerText();
      await dialog.getByRole('button', { name: 'পরের ছবি' }).click();
      await tab.waitForTimeout(300);
      const after = await counter.innerText();
      console.log('  gallery:', before, '→', after);
      if (before === after) throw new Error('next photo did not change');
    }
    await tab.screenshot({ path: `${OUT}/phone-gallery.png` });
    await closeCheckout(tab);
  });
  await step(tab, 'phone: Clarity funnel events', async () => {
    const calls = await tab.evaluate(() => window.__cl.map((c) => c.join(':')));
    console.log('  clarity calls:', [...new Set(calls)].join(', ').slice(0, 600));
    for (const want of ['event:order_button_click', 'set:order_source:badge', 'set:order_source:price_box', 'set:order_source:sticky_bar', 'event:order_form_open',
      'event:order_form_submit', 'event:order_form_error', 'event:order_form_start', 'event:gallery_open']) {
      if (!calls.includes(want)) throw new Error('missing ' + want);
    }
  });
  await step(tab, 'phone: sections below the first screen', async () => {
    for (let y = 0; y < 25; y++) { await tab.mouse.wheel(0, 700); await tab.waitForTimeout(200); }
    await tab.waitForTimeout(1500);
    const text = await tab.evaluate(() => document.body.innerText);
    // Details / delivery / reviews: one panel open at a time, content from Admin and Settings.
    const panel = (id) => tab.locator(`[data-panel="${id}"]`);
    await panel('details').getByRole('button').click();
    await panel('details').getByText('মরিচা ধরে না').first().waitFor({ timeout: 4000 });
    await panel('delivery').getByRole('button').click();
    await tab.waitForTimeout(300);
    if (await panel('details').getAttribute('data-state') !== 'closed') throw new Error('details stayed open when delivery opened');
    await panel('delivery').getByText('ডেলিভারির সময় পণ্য দেখে নিন').first().waitFor({ timeout: 4000 });
    await panel('reviews').getByRole('button').first().click();
    await panel('reviews').getByText('গাজীপুর').waitFor({ timeout: 8000 });
    await tab.screenshot({ path: `${OUT}/phone-info-panels.png`, fullPage: true });
    if (text.includes('অর্ডারের নিশ্চয়তা')) throw new Error('trust row should be gone');
    if (/মাসের মধ্যে|দিনের মধ্যে ফেরত/.test(text)) throw new Error('a return period in days is promised');
    const overflow = await tab.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 2) throw new Error(`page ${overflow}px wider than the screen`);
    await tab.screenshot({ path: `${OUT}/phone-full.png`, fullPage: true });
  });
  await ctx.close();
}

// ---- quantity offer, suggestion, and adding to the order just placed
{
  const { ctx, tab } = await ctxFor(PHONE);
  await openProduct(tab, '?coupon=test10');
  await step(tab, 'phone: quantity offer, coupon link, suggestion, order and add after ordering', async () => {
    await tab.locator('[data-quantity-offer="2"]').click();
    for (let y = 0; y < 8; y++) { await tab.mouse.wheel(0, 500); await tab.waitForTimeout(150); }
    await tab.locator(`[data-cross-sell="${other.id}"]`).waitFor({ timeout: 8000 }); // suggestion shown
    await tab.screenshot({ path: `${OUT}/phone-offer-and-suggestion.png`, fullPage: true });
    await tab.locator('[data-order-source="sticky_bar"]').click();
    await tab.getByPlaceholder('আপনার নাম লিখুন').fill('অফার পরীক্ষা');
    await tab.getByPlaceholder('01XXXXXXXXX').fill('01712345671');
    await tab.getByPlaceholder('বাসা, রোড, এলাকা, জেলা').fill('বাসা ৫, রোড ২, উত্তরা, ঢাকা');
    await tab.getByRole('radio', { name: 'ঢাকার ভিতরে' }).click();
    const label = await tab.getByRole('button', { name: /অর্ডার কনফার্ম করুন/ }).innerText();
    console.log('  confirm:', label, '|', await tab.locator('[data-coupon-line]').innerText());
    await tab.getByRole('button', { name: /অর্ডার কনফার্ম করুন/ }).click();
    await tab.waitForURL((u) => u.pathname.startsWith('/order-success'), { timeout: 30_000 });
    const order = await authed(admin.tab, '/rest/v1/orders?select=id,subtotal,total,order_items(product_id,quantity,product_price)&customer_name=eq.' + encodeURIComponent('অফার পরীক্ষা'));
    const o = order.body?.[0];
    console.log('  order:', JSON.stringify(o));
    const main = o.order_items.find((i) => i.product_id === product.id);
    if (main.quantity !== 2 || Number(main.product_price) !== product.price - 200) throw new Error('quantity offer price not used');
    const disc = (await authed(admin.tab, `/rest/v1/orders?select=discount_amount,discount_note&id=eq.${o.id}`)).body?.[0];
    console.log('  coupon on order:', JSON.stringify(disc));
    if (disc.discount_note !== 'Coupon TEST10' || !(Number(disc.discount_amount) > 0)) throw new Error('coupon not applied');
    // Right after ordering: add the suggested product to the same order.
    await tab.locator(`[data-after-order="${other.id}"]`).click();
    await tab.getByText('যোগ হয়েছে').first().waitFor({ timeout: 10_000 });
    await tab.screenshot({ path: `${OUT}/phone-order-success.png`, fullPage: true });
    const after = (await authed(admin.tab, `/rest/v1/orders?select=total,order_items(product_id)&id=eq.${o.id}`)).body?.[0];
    console.log('  after adding:', JSON.stringify(after));
    if (!after.order_items.some((i) => i.product_id === other.id) || !(Number(after.total) > Number(o.total))) throw new Error('not added to the order');
  });
  await ctx.close();
}

// ---- desktop
{
  const { ctx, tab } = await ctxFor({ width: 1366, height: 900 });
  await openProduct(tab);
  await tab.waitForTimeout(1500);
  await tab.screenshot({ path: `${OUT}/desktop-product-top.png` });
  await step(tab, 'desktop: order button opens the form', async () => {
    await tab.locator('[data-order-source="inline"]').click();
    await tab.getByRole('button', { name: /অর্ডার কনফার্ম করুন/ }).waitFor({ timeout: 5000 });
    await closeCheckout(tab);
  });
  await ctx.close();
}

// ---- free delivery switched off in Settings
await step(admin.tab, 'settings: free delivery off', async () => {
  const { tab } = admin;
  await tab.goto(BASE + '/admin/settings?tab=shipping', { waitUntil: 'load' });
  const sw = tab.locator('#free-delivery-enabled');
  await sw.waitFor({ timeout: 15_000 });
  if ((await sw.getAttribute('aria-checked')) === 'true') await sw.click();
  await tab.fill('#inside-dhaka', '80');
  await tab.fill('#outside-dhaka', '130');
  await tab.getByRole('button', { name: 'Save Shipping Rates' }).click();
  await tab.waitForTimeout(2000);
  const v = await tab.evaluate(async () => (await (await fetch('/rest/v1/site_settings?select=value&key=eq.shipping_rates', { headers: { apikey: 'x' } })).json())[0]?.value);
  console.log('  shipping_rates:', JSON.stringify(v));
  if (v?.free_delivery_enabled !== false) throw new Error('not saved');
});
{
  const { ctx, tab } = await ctxFor(PHONE);
  await openProduct(tab);
  await step(tab, 'free delivery off: page and checkout follow', async () => {
    // (The product's own description text is the owner's; badge and order bar come from Settings.)
    const shown = await tab.evaluate(() => [document.querySelector('[data-product-sticky-bar]'), ...document.querySelectorAll('[data-order-source="badge"]')]
      .map((el) => el?.textContent || '').join(' | '));
    if (shown.includes('ফ্রি')) throw new Error('badge / order bar still say free delivery: ' + shown);
    await tab.locator('[data-panel="delivery"]').getByRole('button').click();
    await tab.getByText('ঢাকার ভিতরে ৳80, ঢাকার বাইরে ৳130').first().waitFor({ timeout: 4000 });
    await tab.locator('[data-order-source="inline"]').click();
    const btn = tab.getByRole('button', { name: /অর্ডার কনফার্ম করুন/ });
    await btn.waitFor({ timeout: 5000 });
    const label = await btn.innerText();
    console.log('  confirm button:', label);
    if (!label.replace(/,/g, '').includes(String(product.price + 130))) throw new Error('outside-Dhaka total should include ৳130');
    await tab.screenshot({ path: `${OUT}/phone-checkout-charged.png` });
    await closeCheckout(tab);
  });
  await ctx.close();
}

// ---- Facebook in-app browser, storage blocked: the order still goes through
{
  const { ctx, tab } = await ctxFor(PHONE, { userAgent: FB_UA });
  await ctx.addInitScript(() => {
    for (const k of ['localStorage', 'sessionStorage']) {
      try { Object.defineProperty(window, k, { configurable: true, get() { throw new DOMException('blocked', 'SecurityError'); } }); } catch {}
    }
  });
  await step(tab, 'Facebook in-app, no storage: order succeeds with the zone charge', async () => {
    await openProduct(tab);
    await tab.locator('[data-order-source="inline"]').click();
    await tab.getByPlaceholder('আপনার নাম লিখুন').fill('পরীক্ষা অর্ডার');
    await tab.getByPlaceholder('01XXXXXXXXX').fill('01712345679');
    await tab.getByPlaceholder('বাসা, রোড, এলাকা, জেলা').fill('বাসা ১২, রোড ৩, মিরপুর, ঢাকা');
    await tab.getByRole('radio', { name: 'ঢাকার ভিতরে' }).click();
    await tab.getByRole('button', { name: /অর্ডার কনফার্ম করুন/ }).click();
    await tab.waitForURL((u) => u.pathname.startsWith('/order-success'), { timeout: 30_000 });
    await tab.waitForTimeout(1500);
    await tab.screenshot({ path: `${OUT}/fb-order-success.png` });
    const calls = await tab.evaluate(() => window.__cl.map((c) => c.join(':')));
    if (!calls.includes('event:order_success') || !calls.includes('upgrade:order_success')) throw new Error('order_success not sent to Clarity');
    const order = await authed(admin.tab, '/rest/v1/orders?select=order_number,shipping_cost,total,customer_phone&customer_name=eq.' + encodeURIComponent('পরীক্ষা অর্ডার'));
    console.log('  saved order:', JSON.stringify(order.body));
    if (Number(order.body?.[0]?.shipping_cost) !== 80) throw new Error('inside-Dhaka order should pay ৳80');
  });
  await ctx.close();
}

await browser.close();
console.log(`\nPROBLEMS (${problems.length})`);
for (const p of [...new Set(problems)]) console.log(' -', p);
