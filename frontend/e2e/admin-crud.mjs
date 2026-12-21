/**
 * Admin add/edit/delete audit on the CI copy (sandbox: no SMS/courier/Meta leave the runner).
 * Signs in through the real form, then: categories, brands, products, orders (status, trash, delete),
 * customers. Logs every API write and every failed call or error toast.
 *   BASE=http://127.0.0.1:4173 ADMIN_EMAIL=… ADMIN_PASSWORD=… node e2e/admin-crud.mjs
 */
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://127.0.0.1:4173';
const stamp = Date.now().toString(36);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.route((url) => new URL(url).origin !== BASE, (r) => r.abort());
// meta-capi never leaves: answered here so audit visits never reach Meta as real traffic
await ctx.route((url) => new URL(url).pathname === '/functions/v1/meta-capi', (r) => r.fulfill({ status: 202, contentType: 'application/json', body: '{"success":true,"queued":true}' }));
const tab = await ctx.newPage();
const problems = [];
let writes = [];
tab.on('response', async (r) => {
  const u = new URL(r.url());
  if (u.origin !== BASE || !/^\/(rest|auth|functions|storage)\/v1\//.test(u.pathname)) return;
  const m = r.request().method();
  if (m !== 'GET' && m !== 'HEAD' && m !== 'OPTIONS') writes.push(`${r.status()} ${m} ${u.pathname}`);
  if (r.status() >= 400) {
    let b = '';
    try { b = (await r.text()).slice(0, 200); } catch {}
    problems.push(`API ${r.status()} ${m} ${u.pathname}${u.search.slice(0, 100)} ${b}`);
  }
});
tab.on('pageerror', (e) => problems.push(`PAGE ERROR ${String(e.message).slice(0, 200)}`));
tab.on('dialog', (d) => d.accept());
const toasts = async () => (await tab.locator('[role="status"], [role="alert"], li[data-sonner-toast]').allInnerTexts().catch(() => []))
  .map((t) => t.replace(/\s+/g, ' ').trim()).filter((t) => /error|fail|exist|denied|invalid|wrong|could not|unable/i.test(t));
let n = 0;
async function step(name, fn) {
  writes = [];
  const before = problems.length;
  let result = 'ok';
  try { await fn(); } catch (e) {
    result = 'FAIL ' + String(e.message).split('\n')[0].slice(0, 160);
    const seen = await tab.evaluate(() => ({
      url: location.pathname + location.search,
      labels: [...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')).filter((x, i, a) => a.indexOf(x) === i).slice(0, 40),
      buttons: [...document.querySelectorAll('button')].map((b) => b.innerText.trim()).filter((t) => t && t.length < 40).filter((x, i, a) => a.indexOf(x) === i).slice(0, 50),
      dialogs: document.querySelectorAll('[role=dialog],[role=alertdialog]').length,
    })).catch(() => null);
    console.log('   SEEN ' + JSON.stringify(seen));
  }
  await tab.waitForTimeout(1500);
  for (const t of await toasts()) problems.push(`TOAST [${name}] ${t.slice(0, 200)}`);
  console.log(`STEP ${++n} ${name}: ${result} | writes: ${writes.join(', ') || '-'}${problems.length > before ? ' | NEW PROBLEMS: ' + problems.slice(before).join(' || ') : ''}`);
}
const go = (p) => tab.goto(BASE + p, { waitUntil: 'networkidle', timeout: 45_000 });
const text = async () => tab.evaluate(() => document.body.innerText);
const row = (name) => tab.locator('tr, [data-row], li, .card, div.border').filter({ hasText: name }).last();
const confirmDialog = async () => {
  const d = tab.locator('[role="alertdialog"], [role="dialog"]').last();
  await d.waitFor({ timeout: 8000 });
  await d.locator('button').filter({ hasText: /delete|confirm|yes|remove|continue|apply|update|move|ডিলিট|মুছুন|নিশ্চিত|হ্যাঁ|আপডেট|পরিবর্তন|সরান/i }).last().click();
};

// sign in
await go('/admin/login');
await tab.fill('#email', process.env.ADMIN_EMAIL);
await tab.fill('#password', process.env.ADMIN_PASSWORD);
await tab.click('button[type=submit]');
await tab.waitForURL((u) => !u.pathname.endsWith('/admin/login'), { timeout: 30_000 });
console.log('signed in');

// ---- categories
const cat = `Audit Category ${stamp}`;
await step('category add', async () => {
  await go('/admin/categories');
  await tab.getByRole('button', { name: /Add Category/ }).click();
  await tab.fill('#nameEn', cat);
  await tab.locator('[role="dialog"] button[type="submit"]').click();
  await tab.waitForTimeout(2000);
  if (!(await text()).includes(cat)) throw new Error('new category not in the list');
});
await step('category edit', async () => {
  await go('/admin/categories');
  await row(cat).locator('button').first().click();
  await tab.locator('#nameEn').waitFor({ timeout: 8000 });
  await tab.fill('#nameEn', cat + ' edited');
  await tab.locator('[role="dialog"] button[type="submit"]').click();
  await tab.waitForTimeout(2000);
  if (!(await text()).includes(cat + ' edited')) throw new Error('edit not shown');
});
await step('category delete', async () => {
  await row(cat + ' edited').locator('button').last().click();
  await confirmDialog();
  await tab.waitForTimeout(2000);
  await go('/admin/categories');
  if ((await text()).includes(cat + ' edited')) throw new Error('still listed after delete');
});

// ---- brands
const brand = `Audit Brand ${stamp}`;
await step('brand add', async () => {
  await go('/admin/brands');
  await tab.getByRole('button', { name: /add|new/i }).first().click();
  await tab.getByPlaceholder('e.g., Nike, Samsung').fill(brand);
  await tab.locator('[role="dialog"] button').filter({ hasText: /save|create|add|update/i }).last().click();
  await tab.waitForTimeout(2000);
  if (!(await text()).includes(brand)) throw new Error('new brand not in the list');
});
await step('brand delete', async () => {
  await row(brand).locator('button').last().click();
  await confirmDialog();
  await tab.waitForTimeout(2000);
  await go('/admin/brands');
  if ((await text()).includes(brand)) throw new Error('still listed after delete');
});

// ---- products
const prod = `Audit Product ${stamp}`;
await step('product create', async () => {
  await go('/admin/products/new');
  await tab.fill('#name_en', prod);
  await tab.fill('#cost_price', '500');
  await tab.fill('#price', '999');
  if (await tab.locator('#simple_stock').count()) await tab.fill('#simple_stock', '5');
  await tab.locator('button[type="submit"]').first().click();
  await tab.waitForTimeout(4000);
});
await step('product listed + edit price', async () => {
  await go('/admin/products');
  const search = tab.getByPlaceholder(/search/i).first();
  if (await search.count()) { await search.fill(prod); await tab.waitForTimeout(1500); }
  if (!(await text()).includes(prod)) throw new Error('new product not in the list');
  await tab.getByLabel(`Edit ${prod}`).first().click();
  await tab.locator('#price').waitFor({ timeout: 15000 });
  await tab.fill('#price', '1099');
  await tab.locator('button[type="submit"]').first().click();
  await tab.waitForTimeout(3000);
});
await step('product delete', async () => {
  await go('/admin/products');
  const search = tab.getByPlaceholder(/search/i).first();
  if (await search.count()) { await search.fill(prod); await tab.waitForTimeout(1500); }
  await row(prod).locator('button').last().click();
  await tab.waitForTimeout(500);
  const del = tab.getByRole('menuitem', { name: /delete|ডিলিট|মুছুন/i });
  if (await del.count()) await del.first().click();
  await confirmDialog();
  await tab.waitForTimeout(2000);
  await go('/admin/products');
  if (await search.count()) { await tab.getByPlaceholder(/search/i).first().fill(prod); await tab.waitForTimeout(1500); }
  if ((await text()).includes(prod)) throw new Error('still listed after delete');
});

// ---- orders: change status, move to trash, delete permanently
const selectFirstOrder = async () => {
  await go('/admin/orders');
  const box = tab.locator('[aria-label^="Select order "]').first();
  await box.waitFor({ timeout: 15000 });
  const label = await box.getAttribute('aria-label');
  await box.click();
  return label.replace('Select order ', '');
};
let orderNo = '';
await step('order status change (Change Status)', async () => {
  orderNo = await selectFirstOrder();
  await tab.getByRole('button', { name: /Change Status|স্ট্যাটাস/ }).first().click();
  const d = tab.locator('[role="dialog"], [role="alertdialog"]').last();
  await d.waitFor({ timeout: 8000 });
  await d.locator('button[role="combobox"]').first().click();
  await tab.getByRole('option').filter({ hasText: /cancel/i }).first().click();
  await d.locator('button').filter({ hasText: /update|apply|save|confirm|change/i }).last().click();
  await tab.waitForTimeout(3000);
  console.log(`   order #${orderNo}`);
});
await step('order → trash', async () => {
  orderNo = await selectFirstOrder();
  await tab.getByRole('button', { name: /^(Delete|ডিলিট)$/ }).first().click();
  await confirmDialog();
  await tab.waitForTimeout(3000);
  console.log(`   order #${orderNo}`);
});
await step('trash → delete permanently', async () => {
  await go('/admin/orders');
  await tab.getByRole('tab', { name: /Trash/ }).click();
  await tab.waitForTimeout(2500);
  await tab.locator('[aria-label="Select order"]').first().click();
  await tab.getByRole('button', { name: /স্থায়ীভাবে মুছুন/ }).click();
  await confirmDialog();
  await tab.waitForTimeout(3000);
});

// ---- customers: move one to trash
await step('customer delete', async () => {
  await go('/admin/customers');
  await tab.locator('tbody tr').first().waitFor({ timeout: 15000 });
  await tab.locator('tbody tr').first().locator('button').last().click();
  await confirmDialog();
  await tab.waitForTimeout(2500);
});

// ---- a few settings saves
await step('settings: SMS tab save', async () => {
  await go('/admin/settings?tab=sms');
  await tab.getByRole('button', { name: /save/i }).first().click();
  await tab.waitForTimeout(2500);
});
await step('settings: couriers tab', async () => { await go('/admin/settings?tab=couriers'); });
await step('settings: meta tab', async () => { await go('/admin/settings?tab=meta'); });

console.log(`\nDONE ${problems.length} problem(s)`);
for (const p of problems) console.log('PROBLEM ' + p);
await browser.close();
