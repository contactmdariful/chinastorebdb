/**
 * One real test order through the live checkout on a phone-sized screen, then the success page and
 * Track Order. Outside hosts are blocked in the browser (no Pixel from the runner); the server still
 * does everything it does for a real order (SMS, Meta OrderPlaced).
 *   BASE=https://chinastorebdb.com PHONE=01XXXXXXXXX node e2e/live-order.mjs
 */
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'https://chinastorebdb.com';
const PHONE = process.env.PHONE;
if (!/^01\d{9}$/.test(PHONE || '')) { console.log('PHONE must be 01XXXXXXXXX'); process.exit(1); }
const origin = new URL(BASE).origin;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await ctx.route((url) => new URL(url).origin !== origin, (r) => r.abort());
const tab = await ctx.newPage();
const api = [];
tab.on('response', async (r) => {
  const u = new URL(r.url());
  if (u.origin === origin && /^\/functions\/v1\//.test(u.pathname)) {
    let body = '';
    try { body = (await r.text()).slice(0, 300); } catch {}
    api.push(`${r.status()} ${u.pathname} ${body}`);
  }
});
tab.on('pageerror', (e) => console.log('PAGE ERROR', String(e.message).slice(0, 200)));
const step = (s) => console.log(`STEP ${s}`);

const prods = await (await fetch(`${BASE}/rest/v1/products?select=slug,name_en&is_active=eq.true&order=created_at.desc&limit=20`, { headers: { apikey: 'x' } })).json();
let opened = false;
for (const p of prods) {
  await tab.goto(`${BASE}/product/${p.slug}`, { waitUntil: 'networkidle', timeout: 45_000 });
  const btn = tab.getByRole('button', { name: 'এখনই অর্ডার করুন' }).first();
  if (!(await btn.isVisible().catch(() => false)) || !(await btn.isEnabled().catch(() => false))) continue;
  await btn.click();
  if (await tab.locator('#product-checkout-form').isVisible({ timeout: 8000 }).catch(() => false)) {
    step(`checkout opened for "${p.name_en}" (/product/${p.slug})`);
    opened = true;
    break;
  }
  // a color/size may have to be picked first: choose the first option and try again
  const opt = tab.locator('[role="radiogroup"] button, button[aria-pressed]').first();
  if (await opt.isVisible().catch(() => false)) {
    await opt.click().catch(() => {});
    await btn.click().catch(() => {});
    if (await tab.locator('#product-checkout-form').isVisible({ timeout: 8000 }).catch(() => false)) {
      step(`checkout opened for "${p.name_en}" after picking an option`);
      opened = true;
      break;
    }
  }
}
if (!opened) { console.log('RESULT FAIL could not open checkout on any product'); await browser.close(); process.exit(1); }

const form = tab.locator('#product-checkout-form');
await form.locator('input[name="name"]').fill('TEST ORDER (Claude) - please cancel');
await form.locator('input[name="phone"]').fill(PHONE);
await form.locator('input[name="address"]').fill('Test order from the server switch-over check - cancel this order');
await tab.locator('#shipping-zone button').first().click();
step('form filled');
await tab.locator('button[type="submit"][form="product-checkout-form"]').click();
await tab.waitForURL(/\/order-success/, { timeout: 60_000 }).catch(() => {});
const url = tab.url();
const orderNo = new URL(url).searchParams.get('order');
await tab.waitForTimeout(1500);
const text = (await tab.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ');
console.log(`STEP success page: ${url.replace(/&k=.*/, '&k=…')}`);
console.log(`STEP success page text: ${text.slice(0, 300)}`);
for (const a of api) console.log(`API ${a}`);

if (orderNo) {
  await tab.goto(`${BASE}/track-order`, { waitUntil: 'networkidle' });
  await tab.locator('input[placeholder="01XXXXXXXXX"]').fill(PHONE);
  await tab.locator('input[placeholder="01XXXXXXXXX"]').locator('xpath=ancestor::form[1]').locator('button[type="submit"]').click();
  await tab.waitForTimeout(5000);
  const t = (await tab.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ');
  console.log(`STEP track order shows the order: ${t.includes(orderNo) ? 'yes' : 'NO'} — ${t.slice(t.indexOf(orderNo) - 40, t.indexOf(orderNo) + 120)}`);
}
console.log(orderNo ? `RESULT OK order ${orderNo}` : 'RESULT FAIL no order number');
await browser.close();
