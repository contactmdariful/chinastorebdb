/**
 * Accounting audit on the CI copy: report numbers, courier payment file (preview → save), order profit panel,
 * manual courier charge, product packaging field; desktop + mobile screenshots.
 *   BASE=http://127.0.0.1:4173 ADMIN_EMAIL=… ADMIN_PASSWORD=… OUT=/tmp/x node e2e/accounting.mjs
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:4173';
const OUT = (process.env.OUT || '/tmp/accounting') + '/shots';
mkdirSync(OUT, { recursive: true });
const problems = [];

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
await ctx.route((url) => new URL(url).origin !== BASE, (r) => r.abort());
await ctx.route((url) => new URL(url).pathname === '/functions/v1/meta-capi', (r) => r.fulfill({ status: 202, contentType: 'application/json', body: '{"success":true}' }));
const tab = await ctx.newPage();
tab.on('pageerror', (e) => problems.push(`PAGE ERROR ${String(e.message).slice(0, 200)}`));
tab.on('response', async (r) => {
  const u = new URL(r.url());
  if (u.origin === BASE && /^\/(rest|auth|functions)\/v1\//.test(u.pathname) && r.status() >= 400) {
    let body = ''; try { body = (await r.text()).slice(0, 200); } catch {}
    problems.push(`API ${r.status()} ${r.request().method()} ${u.pathname} ${body}`);
  }
});
async function step(name, fn) {
  let res = 'ok';
  try { await fn(); } catch (e) {
    res = 'FAIL ' + String(e.message).split('\n').slice(0, 3).join(' | ').slice(0, 400); problems.push(`[${name}] ${res}`);
    await tab.screenshot({ path: `${OUT}/fail-${name.replace(/[^a-z0-9]+/gi, '-').slice(0, 40)}.png`, fullPage: true }).catch(() => {});
  }
  await tab.waitForTimeout(800);
  console.log(`STEP ${name}: ${res}`);
}
const api = (path, init = {}) => tab.evaluate(async ({ path, init }) => {
  const key = Object.keys(localStorage).find((k) => k.includes('auth-token'));
  const token = key ? JSON.parse(localStorage.getItem(key)).access_token : '';
  const res = await fetch(path, { ...init, headers: { 'content-type': 'application/json', apikey: 'x', authorization: `Bearer ${token}`, ...(init.headers || {}) } });
  return { status: res.status, body: await res.json().catch(() => null) };
}, { path, init });

await tab.goto(BASE + '/admin/login', { waitUntil: 'networkidle' });
await tab.fill('#email', process.env.ADMIN_EMAIL);
await tab.fill('#password', process.env.ADMIN_PASSWORD);
await tab.click('button[type=submit]');
await tab.waitForURL((u) => !u.pathname.endsWith('/admin/login'), { timeout: 30_000 });

let before;
await step('report: last 3 months', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const r = await api('/rest/v1/rpc/admin_finance_report', { method: 'POST', body: JSON.stringify({ _from: '2025-01-01', _to: today }) });
  if (r.status !== 200) throw new Error(JSON.stringify(r));
  before = r.body;
  const { orders, config, expenses_by_category, ...totals } = before;
  console.log('ALL-TIME', JSON.stringify(totals));
  const check = Math.round((before.order_profit + before.return_loss + before.other_income - before.expenses) * 100) / 100;
  if (Math.abs(check - before.net_profit) > 0.02) throw new Error(`net profit mismatch ${check} vs ${before.net_profit}`);
});

await step('accounting page (desktop)', async () => {
  await tab.goto(BASE + '/admin/accounting', { waitUntil: 'networkidle' });
  await tab.getByText('How the profit is counted').waitFor({ timeout: 20_000 });
  await tab.getByRole('button', { name: '3 months' }).click();
  await tab.waitForTimeout(2500);
  await tab.screenshot({ path: `${OUT}/accounting-desktop.png`, fullPage: true });
});

let sample = [];
await step('payment file: preview and save', async () => {
  const r = await api('/rest/v1/orders?select=id,order_number,consignment_id,total,shipping_cost&status=eq.delivered&consignment_id=not.is.null&order=created_at.desc&limit=3');
  sample = r.body || [];
  if (sample.length === 0) throw new Error('no delivered order with a consignment');
  const csv = ['Order ID,Tracking Code,Invoice,Delivery Status,COD Amount,Shipping Charge,COD Charge,Payment Status,Delivery Time',
    ...sample.map((o, i) => `${o.consignment_id},,${i === 0 ? o.id : ''},Delivered,${o.total},${[175, 155, 195][i]},${(o.total / 100).toFixed(2)},Paid,2026-11-28 01:23:07 pm`),
    '999999999,SFRX,,Delivered,100,80,1,Paid,'].join('\n');
  const file = `${OUT}/../payment-SFC-1234.csv`;
  writeFileSync(file, csv);
  await tab.setInputFiles('input[aria-label="Courier payment file"]', file);
  await tab.getByText(`${sample.length} of ${sample.length + 1} parcels matched`).waitFor({ timeout: 15_000 });
  await tab.screenshot({ path: `${OUT}/statement-preview.png`, fullPage: true });
  await tab.getByRole('button', { name: `Save charges for ${sample.length} orders` }).click();
  await tab.getByText(`Saved courier charges for ${sample.length} orders`).waitFor({ timeout: 15_000 });
  const o = await api(`/rest/v1/rpc/admin_order_finance`, { method: 'POST', body: JSON.stringify({ _order_id: sample[0].id }) });
  if (o.body?.courier_charge !== 175 || o.body?.courier_charge_source !== 'statement') throw new Error('order finance ' + JSON.stringify(o.body));
});

await step('order page: profit panel and manual charge', async () => {
  await tab.goto(`${BASE}/admin/orders?q=${sample[0].order_number}`, { waitUntil: 'networkidle' });
  await tab.waitForTimeout(2000);
  const r = await api(`/rest/v1/rpc/staff_set_courier_charge`, { method: 'POST', body: JSON.stringify({ _order_id: sample[1].id, _courier_charge: 160 }) });
  if (r.status !== 200 || r.body.courier_charge_source !== 'manual') throw new Error(JSON.stringify(r));
});

await step('order page opens as a full page with customer, items and bill first', async () => {
  const r = await api('/rest/v1/order_items?select=*,products:product_id(product_images(image_url))&limit=1');
  if (r.status !== 200 || !r.body?.length) throw new Error(JSON.stringify(r).slice(0, 200));
  await tab.setViewportSize({ width: 1366, height: 900 });
  await tab.goto(BASE + '/admin/orders', { waitUntil: 'networkidle' });
  await tab.locator('table tbody tr').first().waitFor({ timeout: 20_000 });
  await tab.locator('table tbody tr').first().getByRole('button', { name: /^More actions for order/ }).click();
  await tab.getByRole('menuitem', { name: 'View details' }).click();
  await tab.waitForURL(/\/admin\/orders\/[0-9a-f-]{36}$/, { timeout: 10_000 });
  await tab.getByRole('heading', { name: /^Order #/ }).waitFor({ timeout: 15_000 });
  await tab.getByText('Order Items').first().waitFor({ timeout: 15_000 });
  await tab.waitForTimeout(2500);
  const text = await tab.locator('main').innerText();
  if (/Could not load the items/.test(text)) throw new Error('items failed to load');
  const pos = (t) => text.indexOf(t);
  const order = ['Customer', 'Order Items', 'Order Summary'].map(pos);
  if (order.some((p) => p < 0)) throw new Error('missing a section: ' + order.join(','));
  await tab.screenshot({ path: `${OUT}/order-page-desktop.png`, fullPage: true });
  // Reload works (a real page, not a pop-up), back returns to the list.
  await tab.reload({ waitUntil: 'networkidle' });
  await tab.getByRole('heading', { name: /^Order #/ }).waitFor({ timeout: 15_000 });
  await tab.setViewportSize({ width: 390, height: 844 });
  await tab.waitForTimeout(1500);
  const overflow = await tab.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 2) throw new Error(`order page mobile overflow ${overflow}px`);
  await tab.screenshot({ path: `${OUT}/order-page-mobile.png`, fullPage: true });
  await tab.setViewportSize({ width: 1366, height: 900 });
  await tab.getByRole('button', { name: 'Back to orders' }).click();
  await tab.waitForURL((u) => u.pathname === '/admin/orders', { timeout: 10_000 });
});

await step('orders: ⋮ menu, quick edit, label and invoice', async () => {
  await tab.setViewportSize({ width: 1366, height: 900 });
  await tab.goto(BASE + '/admin/orders', { waitUntil: 'networkidle' });
  const row = tab.locator('table tbody tr').filter({ hasText: 'CID' }).first();
  await row.waitFor({ timeout: 20_000 });
  const cid = (await row.locator('button[title="Copy consignment ID"]').innerText()).trim();
  // Quick edit from the customer name
  await row.locator('button[title^="Quick edit"]').click();
  const qe = tab.getByRole('dialog');
  await qe.getByText(/Quick edit · #/).waitFor({ timeout: 10_000 });
  await qe.getByText('Items').first().waitFor();
  await tab.waitForTimeout(1500);
  await tab.screenshot({ path: `${OUT}/quick-edit.png` });
  await tab.keyboard.press('Escape');
  // Label from the ⋮ menu
  await row.getByRole('button', { name: /^More actions for order/ }).click();
  await tab.getByRole('menuitem', { name: 'Print parcel label' }).click();
  await tab.getByRole('dialog').getByText('60 × 70 mm').click();
  const [label] = await Promise.all([ctx.waitForEvent('page'), tab.getByRole('dialog').getByRole('button', { name: /^Print label/ }).click()]);
  await label.waitForFunction(() => document.querySelector('.label .barcode svg'), null, { timeout: 15_000 });
  await label.evaluate(() => { window.print = () => {}; });
  const txt = await label.innerText('body');
  if (!txt.includes(cid)) throw new Error('label has no consignment ID');
  if (!/x\d+/.test(txt)) throw new Error('label has no item quantity');
  const fits = await label.evaluate(() => [...document.querySelectorAll('.label')].every((l) => l.dataset.fit === '1'));
  if (!fits) throw new Error('label text overflows');
  await label.screenshot({ path: `${OUT}/label-60x70.png`, fullPage: true });
  await label.close();
  // Bulk labels for two booked orders
  const booked = tab.locator('table tbody tr').filter({ hasText: 'CID' });
  await booked.nth(0).getByRole('checkbox').click();
  await booked.nth(1).getByRole('checkbox').click();
  await tab.getByRole('button', { name: 'Print Labels' }).click();
  await tab.getByRole('dialog').getByText('2 × 3 in').click();
  const [bulk] = await Promise.all([ctx.waitForEvent('page'), tab.getByRole('dialog').getByRole('button', { name: /^Print 2 labels/ }).click()]);
  await bulk.waitForFunction(() => document.querySelectorAll('.label .barcode svg').length === 2, null, { timeout: 15_000 });
  await bulk.evaluate(() => { window.print = () => {}; });
  if (!(await bulk.evaluate(() => [...document.querySelectorAll('.label')].every((l) => l.dataset.fit === '1')))) throw new Error('bulk label text overflows');
  await bulk.screenshot({ path: `${OUT}/labels-bulk-2x3.png`, fullPage: true });
  await bulk.close();
  // Invoice from the menu
  await row.getByRole('button', { name: /^More actions for order/ }).click();
  const [inv] = await Promise.all([ctx.waitForEvent('page'), tab.getByRole('menuitem', { name: 'Print / download invoice' }).click()]);
  await inv.waitForFunction(() => document.querySelector('.print-invoice'), null, { timeout: 15_000 });
  await inv.evaluate(() => { window.print = () => {}; });
  await inv.screenshot({ path: `${OUT}/invoice.png`, fullPage: true });
  await inv.close();
});

await step('admin shows a changed price without reload', async () => {
  const p = (await api('/rest/v1/products?select=id,name_en,price&is_active=eq.true&order=created_at.desc&limit=1')).body[0];
  await tab.setViewportSize({ width: 1366, height: 900 });
  await tab.goto(BASE + '/admin/products', { waitUntil: 'networkidle' });
  await tab.waitForTimeout(1500);
  const newPrice = Number(p.price) + 7;
  const r = await api(`/rest/v1/products?id=eq.${p.id}`, { method: 'PATCH', body: JSON.stringify({ price: newPrice }) });
  if (r.status >= 300) throw new Error('patch ' + r.status);
  await tab.waitForTimeout(6000); // older than the admin cache window (5 s)
  // Leave and come back inside the app (no reload): the list must show the database's price.
  await tab.evaluate(() => { history.pushState({}, '', '/admin/orders'); dispatchEvent(new PopStateEvent('popstate')); });
  await tab.waitForTimeout(1500);
  await tab.goBack();
  await tab.waitForURL((u) => u.pathname === '/admin/products');
  await tab.getByText(newPrice.toLocaleString('en-US')).first().or(tab.getByText(String(newPrice)).first()).waitFor({ timeout: 10_000 });
  await api(`/rest/v1/products?id=eq.${p.id}`, { method: 'PATCH', body: JSON.stringify({ price: p.price }) });
});

await step('sidebar: Incomplete → All Orders → Trash → All Orders without reload', async () => {
  await tab.goto(BASE + '/admin/orders?tab=abandoned', { waitUntil: 'networkidle' });
  await tab.getByRole('heading', { name: 'Incomplete Orders' }).waitFor({ timeout: 20_000 });
  const nav = tab.locator('aside, [data-sidebar="sidebar"]').first();
  await nav.getByRole('link', { name: 'All Orders', exact: true }).click();
  await tab.waitForURL((u) => u.pathname === '/admin/orders' && !u.search.includes('tab='), { timeout: 10_000 });
  await tab.getByRole('heading', { name: 'Orders', exact: true }).waitFor({ timeout: 10_000 });
  await nav.getByRole('link', { name: 'Trash', exact: true }).click();
  await tab.waitForURL((u) => u.search.includes('tab=trash'), { timeout: 10_000 });
  await tab.goBack();
  await tab.getByRole('heading', { name: 'Orders', exact: true }).waitFor({ timeout: 10_000 });
  await nav.getByRole('link', { name: 'Incomplete' }).click();
  await tab.getByRole('heading', { name: 'Incomplete Orders' }).waitFor({ timeout: 10_000 });
  await nav.getByRole('link', { name: 'New Orders', exact: true }).click();
  await tab.waitForURL((u) => u.search.includes('stage=new'), { timeout: 10_000 });
  await tab.getByRole('heading', { name: 'Orders', exact: true }).waitFor({ timeout: 10_000 });
});

for (const width of [1366, 1280, 1920]) {
  await step(`orders list fits at ${width}px`, async () => {
    await tab.setViewportSize({ width, height: 900 });
    await tab.goto(BASE + '/admin/orders', { waitUntil: 'networkidle' });
    await tab.locator('table').first().waitFor({ timeout: 20_000 });
    await tab.getByText('Total for the orders on this page').waitFor({ timeout: 20_000 });
    await tab.waitForTimeout(2500);
    const m = await tab.evaluate(() => {
      const t = document.querySelector('table');
      const w = t.parentElement;
      return { cols: [...t.querySelectorAll('thead th')].map((th) => `${(th.textContent || '').trim().slice(0, 12)}=${Math.round(th.getBoundingClientRect().width)}`).join(' '),
        table: t.scrollWidth, box: w.clientWidth, page: document.documentElement.scrollWidth - window.innerWidth,
        profit: [...document.querySelectorAll('td')].filter((td) => /Profit/.test(td.textContent || '')).length };
    });
    console.log(`  ${width}: table ${m.table} / box ${m.box}, page overflow ${m.page}, rows with profit ${m.profit} | ${m.cols}`);
    await tab.screenshot({ path: `${OUT}/orders-${width}.png` });
    if (m.table > m.box + 2) throw new Error(`table wider than its box (${m.table} > ${m.box})`);
    if (m.page > 2) throw new Error(`page scrolls sideways ${m.page}px`);
    if (!m.profit) throw new Error('no profit shown in the list');
  });
}
await tab.setViewportSize({ width: 1366, height: 900 });

await step('product form: packaging field', async () => {
  const p = await api('/rest/v1/products?select=id&limit=1');
  await tab.goto(`${BASE}/admin/products/${p.body[0].id}/edit`, { waitUntil: 'networkidle' });
  await tab.getByLabel('Packaging & other ৳').waitFor({ timeout: 15_000 });
  await tab.getByLabel('Packaging & other ৳').scrollIntoViewIfNeeded();
  await tab.screenshot({ path: `${OUT}/product-pricing.png` });
});

await step('reports P&L', async () => {
  await tab.goto(BASE + '/admin/reports', { waitUntil: 'networkidle' });
  await tab.getByText('How the profit is counted').waitFor({ timeout: 20_000 });
  await tab.screenshot({ path: `${OUT}/reports-pnl.png`, fullPage: true });
});

await step('dashboard today profit', async () => {
  await tab.goto(BASE + '/admin', { waitUntil: 'networkidle' });
  await tab.getByText("Today's profit").waitFor({ timeout: 20_000 });
});

await step('orders list (mobile)', async () => {
  await tab.setViewportSize({ width: 390, height: 844 });
  await tab.goto(BASE + '/admin/orders', { waitUntil: 'networkidle' });
  await tab.getByText('Total for the orders on this page').waitFor({ timeout: 20_000 });
  await tab.waitForTimeout(2000);
  const overflow = await tab.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 2) problems.push(`orders mobile overflow ${overflow}px`);
  await tab.screenshot({ path: `${OUT}/orders-mobile.png` });
});

await step('accounting page (mobile)', async () => {
  await tab.setViewportSize({ width: 390, height: 844 });
  await tab.goto(BASE + '/admin/accounting', { waitUntil: 'networkidle' });
  await tab.getByText('How the profit is counted').waitFor({ timeout: 20_000 });
  await tab.waitForTimeout(1500);
  const overflow = await tab.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 2) problems.push(`mobile overflow ${overflow}px`);
  await tab.screenshot({ path: `${OUT}/accounting-mobile.png`, fullPage: true });
});

await browser.close();
console.log(`\nPROBLEMS (${problems.length})`);
for (const p of problems) console.log(' -', p);
