/**
 * Profile audit on the CI copy: My Profile (details, photo, password) and Team → Edit profile.
 * Signs in through the real form, saves through the real buttons, and checks what the server returns.
 *   BASE=http://127.0.0.1:4173 ADMIN_EMAIL=… ADMIN_PASSWORD=… OUT=/tmp/x node e2e/admin-profile.mjs
 */
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const BASE = process.env.BASE || 'http://127.0.0.1:4173';
const OUT = (process.env.OUT || '/tmp/admin-profile') + '/shots';
mkdirSync(OUT, { recursive: true });
const problems = [];
const results = [];

// 64×64 orange PNG for the photo upload
function png() {
  const w = 64, h = 64;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set([234, 106, 22], y * (w * 3 + 1) + 1 + x * 3);
  const crc = (b) => { let c = ~0; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const photo = `${OUT}/../photo.png`;
writeFileSync(photo, png());

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
await ctx.route((url) => new URL(url).origin !== BASE, (r) => r.abort());
await ctx.route((url) => new URL(url).pathname === '/functions/v1/meta-capi', (r) => r.fulfill({ status: 202, contentType: 'application/json', body: '{"success":true}' }));
const tab = await ctx.newPage();
tab.on('pageerror', (e) => problems.push(`PAGE ERROR ${String(e.message).slice(0, 200)}`));
const calls = [];
tab.on('response', async (r) => {
  const u = new URL(r.url());
  if (u.origin !== BASE || !/^\/(rest|auth|functions|storage)\/v1\//.test(u.pathname)) return;
  let body = '';
  if (u.pathname.startsWith('/functions/v1/manage-team') || r.status() >= 400) { try { body = (await r.text()).slice(0, 220); } catch {} }
  const line = `${r.status()} ${r.request().method()} ${u.pathname} ${body}`;
  calls.push(line);
  if (r.status() >= 400) problems.push('API ' + line);
});
const toastText = async () => (await tab.locator('li[data-sonner-toast]').allInnerTexts().catch(() => [])).map((t) => t.replace(/\s+/g, ' ').trim()).join(' | ');
async function step(name, fn, expect400 = false) {
  calls.length = 0;
  const before = problems.length;
  let res = 'ok';
  try { await fn(); } catch (e) { res = 'FAIL ' + String(e.message).split('\n')[0].slice(0, 200); problems.push(`[${name}] ${res}`); }
  await tab.waitForTimeout(1200);
  if (expect400) for (let i = problems.length - 1; i >= before; i--) if (problems[i].startsWith('API 400 POST /functions/v1/manage-team')) problems.splice(i, 1);
  const line = `STEP ${name}: ${res} | toasts: ${await toastText() || '-'} | calls: ${calls.filter((c) => !c.includes(' GET /rest')).join(' ; ') || '-'}`;
  results.push(line);
  console.log(line);
}
const field = (label) => tab.getByLabel(label, { exact: true });

await tab.goto(BASE + '/admin/login', { waitUntil: 'networkidle' });
await tab.fill('#email', process.env.ADMIN_EMAIL);
await tab.fill('#password', process.env.ADMIN_PASSWORD);
await tab.click('button[type=submit]');
await tab.waitForURL((u) => !u.pathname.endsWith('/admin/login'), { timeout: 30_000 });

await step('header menu → My Profile', async () => {
  await tab.getByRole('button', { name: 'Account menu' }).click();
  await tab.getByRole('menuitem', { name: 'My Profile' }).click();
  await tab.waitForURL((u) => u.pathname === '/admin/profile', { timeout: 10_000 });
  await field('Full Name').waitFor({ timeout: 15_000 });
});

await step('save details', async () => {
  await field('Full Name').fill('Audit Admin');
  await field('Phone Number').fill('01799924600');
  await field('Designation').fill('Admin');
  await field('Emergency Contact').fill('01799924600');
  await field('Address').fill('Dhaka');
  await field('Notes').fill('profile audit');
  await tab.getByRole('button', { name: 'Save Changes' }).click();
  await tab.getByText('Profile saved').waitFor({ timeout: 10_000 });
  await tab.reload({ waitUntil: 'networkidle' });
  await field('Designation').waitFor();
  const kept = [await field('Full Name').inputValue(), await field('Designation').inputValue(), await field('Address').inputValue()];
  if (kept.join('|') !== 'Audit Admin|Admin|Dhaka') throw new Error('after reload: ' + kept.join('|'));
  const header = await tab.getByRole('button', { name: 'Account menu' }).innerText();
  if (!header.includes('Audit Admin')) throw new Error('header still shows: ' + header.replace(/\s+/g, ' '));
});

await step('empty name refused', async () => {
  await field('Full Name').fill('  ');
  await tab.getByRole('button', { name: 'Save Changes' }).click();
  await tab.getByText('Name cannot be empty').waitFor({ timeout: 5000 });
  await field('Full Name').fill('Audit Admin');
});

await step('upload photo', async () => {
  await tab.locator('input[type=file]').setInputFiles(photo);
  await tab.getByText('Photo updated').waitFor({ timeout: 20_000 });
  const src = await tab.locator('main img').first().getAttribute('src');
  if (!src || !src.includes('/team-avatars/')) throw new Error('avatar src ' + src);
  const r = await tab.request.get(src.startsWith('http') ? src : BASE + src);
  if (r.status() !== 200) throw new Error('photo answers ' + r.status());
});
await tab.screenshot({ path: `${OUT}/my-profile.png`, fullPage: true });

await step('wrong current password refused', async () => {
  await field('Current password').fill('definitely-wrong');
  await field('New password').fill('NewPass123');
  await field('Repeat new password').fill('NewPass123');
  await tab.getByRole('button', { name: 'Change Password' }).click();
  await tab.getByText('Current password is wrong').waitFor({ timeout: 8000 });
}, true);

await step('change password and back', async () => {
  await field('Current password').fill(process.env.ADMIN_PASSWORD);
  await tab.getByRole('button', { name: 'Change Password' }).click();
  await tab.getByText('Password changed').waitFor({ timeout: 8000 });
  await field('Current password').fill('NewPass123');
  await field('New password').fill(process.env.ADMIN_PASSWORD);
  await field('Repeat new password').fill(process.env.ADMIN_PASSWORD);
  await tab.getByRole('button', { name: 'Change Password' }).click();
  await tab.waitForTimeout(2500);
  if ((await field('Current password').inputValue()) !== '') throw new Error('second change did not succeed');
});

await step('Team → edit own profile (full form)', async () => {
  await tab.goto(BASE + '/admin/team', { waitUntil: 'networkidle' });
  await tab.locator('tr', { hasText: 'Audit Admin' }).first().locator('td').first().getByRole('button').click();
  const d = tab.locator('[role=dialog]');
  await d.waitFor();
  await d.getByLabel('Full Name').fill('Audit Admin 2');
  await d.getByLabel('Designation').fill('Owner');
  await d.getByLabel('Address').fill('Mirpur, Dhaka');
  await d.getByLabel('Emergency Contact').fill('01700000000');
  await d.getByLabel('Notes').fill('edited from Team');
  await d.getByRole('button', { name: 'Save Changes' }).click();
  await tab.getByText('Profile updated successfully').waitFor({ timeout: 10_000 });
  await tab.waitForTimeout(1500);
  await tab.screenshot({ path: `${OUT}/team-edit.png` });
  await tab.keyboard.press('Escape');
  await tab.waitForTimeout(800);
  const row = await tab.locator('tr', { hasText: 'Audit Admin 2' }).first().innerText();
  if (!row.includes('Owner')) throw new Error('team list row: ' + row.replace(/\s+/g, ' '));
});

await step('cannot deactivate yourself', async () => {
  const r = await tab.evaluate(async () => {
    const key = Object.keys(localStorage).find((k) => k.includes('auth-token'));
    const token = key ? JSON.parse(localStorage.getItem(key)).access_token : '';
    const me = JSON.parse(atob(token.split('.')[1])).sub;
    const res = await fetch('/functions/v1/manage-team', { method: 'POST', headers: { 'content-type': 'application/json', apikey: 'x', authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'update', user_id: me, is_active: false }) });
    return `${res.status} ${await res.text()}`;
  });
  if (!r.startsWith('400')) throw new Error(r);
}, true);

await browser.close();
console.log(`\nPROBLEMS (${problems.length})`);
for (const p of problems) console.log(' -', p);
