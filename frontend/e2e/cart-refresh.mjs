/**
 * A cart saved days ago (old price, Supabase image) must show today's price and image.
 * Nothing is ordered; meta-capi is answered in the browser.
 *   BASE=https://chinastorebdb.com node e2e/cart-refresh.mjs
 */
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'https://chinastorebdb.com';
const [p] = await (await fetch(`${BASE}/rest/v1/products?select=id,slug,name_en,price&is_active=eq.true&order=created_at.desc&limit=1`, { headers: { apikey: 'x' } })).json();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
await ctx.route((u) => new URL(u).origin !== BASE, (r) => r.abort());
await ctx.route((u) => new URL(u).pathname === '/functions/v1/meta-capi', (r) => r.fulfill({ status: 202, body: '{}' }));
await ctx.addInitScript(([id, name]) => {
  if (!sessionStorage.getItem('seeded')) {
    localStorage.setItem('mf_cart_v1', JSON.stringify([{ productId: id, productName: name + ' (old)', price: 99999, quantity: 1, imageUrl: 'https://zouuffgvmiekphfuoqay.supabase.co/storage/v1/object/public/product-images/old.webp' }]));
    sessionStorage.setItem('seeded', '1');
  }
}, [p.id, p.name_en]);
const tab = await ctx.newPage();
await tab.goto(`${BASE}/cart`, { waitUntil: 'networkidle' });
await tab.waitForTimeout(3000);
const cart = JSON.parse(await tab.evaluate(() => localStorage.getItem('mf_cart_v1') || '[]'));
const text = (await tab.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ');
console.log(`product ${p.slug}: store price ${p.price}`);
console.log(`saved cart now: price=${cart[0]?.price} name_ok=${cart[0]?.productName === p.name_en} image=${(cart[0]?.imageUrl || '').slice(0, 60)}`);
console.log(`page shows old price 99999: ${/99,?999/.test(text) ? 'YES (bad)' : 'no'}; shows store price: ${text.includes(String(Math.round(p.price))) ? 'yes' : 'NO'}`);
console.log(cart[0]?.price === Number(p.price) && !/supabase\.co/.test(cart[0]?.imageUrl || '') ? 'RESULT OK' : 'RESULT FAIL');
await browser.close();
