/**
 * WhatsApp connector for ChinaStoreBD.
 *
 * A small long-running process that keeps one WhatsApp "linked device" session open and exposes it to
 * Laravel over a unix socket (no TCP port). Laravel's scheduler starts and restarts it
 * (App\Support\WhatsApp\WhatsApp::watch, every minute); it is bundled to backend/whatsapp/dist/connector.mjs by `npm run build` in this folder.
 *
 * Usage: node connector.mjs <private data dir> <build id>
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import makeWASocket, { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers } from 'baileys';
import pino from 'pino';

const dir = process.argv[2];
const build = process.argv[3] || 'dev';
if (!dir) { console.error('data dir required'); process.exit(2); }
process.umask(0o077);
fs.mkdirSync(dir, { recursive: true });
const authDir = path.join(dir, 'auth');
const sockPath = path.join(dir, 'wa.sock');
const token = fs.readFileSync(path.join(dir, 'token'), 'utf8').trim();
if (token.length < 32) { console.error('token missing'); process.exit(2); }

const logger = pino({ level: 'silent' });
const PAIR_WINDOW_MS = 5 * 60_000;
let sock = null, state = 'idle', qr = null, phone = null, pairUntil = 0, generation = 0, retryTimer = null, failures = 0;

const paired = () => {
  try { return !!JSON.parse(fs.readFileSync(path.join(authDir, 'creds.json'), 'utf8')).me?.id; } catch { return false; }
};
const note = (m) => console.log(new Date().toISOString(), m);

function drop() {
  generation++;
  clearTimeout(retryTimer);
  const s = sock; sock = null; qr = null;
  try { s?.end(undefined); } catch { /* already closed */ }
}

function retryLater() {
  clearTimeout(retryTimer);
  const wait = Math.min(60_000, 2_000 * 2 ** Math.min(failures++, 5));
  retryTimer = setTimeout(open, wait);
}

async function open() {
  drop();
  const mine = generation;
  if (!paired() && Date.now() > pairUntil) { state = 'idle'; return; }
  state = 'connecting';
  try {
    if (!paired()) fs.rmSync(authDir, { recursive: true, force: true });
    const { state: auth, saveCreds } = await useMultiFileAuthState(authDir);
    let version;
    try { ({ version } = await fetchLatestBaileysVersion()); } catch { /* library default */ }
    if (mine !== generation) return;
    const s = makeWASocket({
      auth, logger, ...(version ? { version } : {}),
      browser: Browsers.ubuntu('ChinaStoreBD'),
      markOnlineOnConnect: false, syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
    });
    sock = s;
    s.ev.on('creds.update', saveCreds);
    s.ev.on('connection.update', (u) => {
      if (mine !== generation) return;
      if (u.qr) { qr = u.qr; state = 'qr'; }
      if (u.connection === 'open') {
        state = 'connected'; qr = null; failures = 0; pairUntil = 0;
        phone = (s.user?.id || '').split(/[:@]/)[0] || null;
        note('connected');
      }
      if (u.connection === 'close') {
        const code = u.lastDisconnect?.error?.output?.statusCode;
        note('closed ' + (code ?? 'unknown'));
        sock = null; qr = null;
        if (code === DisconnectReason.loggedOut || code === DisconnectReason.forbidden) {
          generation++;
          fs.rmSync(authDir, { recursive: true, force: true });
          phone = null; pairUntil = 0; state = 'logged_out';
        } else if (code === DisconnectReason.restartRequired) {
          open();
        } else if (paired() || Date.now() < pairUntil) {
          state = 'connecting'; retryLater();
        } else {
          state = 'idle';
        }
      }
    });
  } catch (e) {
    note('open failed: ' + (e?.message || e));
    state = 'connecting'; retryLater();
  }
}

const withTimeout = (p, ms) => {
  let t;
  return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error('timeout')), ms); })]).finally(() => clearTimeout(t));
};

async function send(to, text) {
  if (!/^\d{10,15}$/.test(String(to)) || typeof text !== 'string' || !text || text.length > 4000) return { ok: false, error: 'invalid' };
  const s = sock;
  if (!s || state !== 'connected') return { ok: false, error: 'not_connected' };
  try {
    const found = await withTimeout(s.onWhatsApp(String(to)), 10_000);
    const hit = found?.find((r) => r.exists);
    if (!hit) return { ok: false, error: 'not_on_whatsapp' };
    const m = await withTimeout(s.sendMessage(hit.jid, { text }), 15_000);
    return { ok: true, id: m?.key?.id || null };
  } catch (e) {
    return { ok: false, error: 'send_failed', detail: String(e?.message || e).slice(0, 200) };
  }
}

function body(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 32_768) { reject(new Error('too large')); req.destroy(); } });
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

const sha = (v) => crypto.createHash('sha256').update(String(v)).digest();
const status = () => ({ ok: true, state, qr, phone, build, pid: process.pid });

function quit() {
  drop();
  server.close();
  try { fs.unlinkSync(sockPath); } catch { /* gone */ }
  setTimeout(() => process.exit(0), 300);
}

const server = http.createServer(async (req, res) => {
  const reply = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
  if (!crypto.timingSafeEqual(sha(req.headers['x-token'] || ''), sha(token))) return reply(401, { ok: false });
  try {
    const route = req.method + ' ' + req.url;
    if (route === 'GET /status') return reply(200, status());
    const data = await body(req);
    if (route === 'POST /send') return reply(200, await send(data.to, data.text));
    if (route === 'POST /connect') {
      if (state !== 'connected') { pairUntil = Date.now() + PAIR_WINDOW_MS; failures = 0; if (state !== 'qr') open(); }
      return reply(200, status());
    }
    if (route === 'POST /logout') {
      const s = sock;
      if (s && state === 'connected') { try { await withTimeout(s.logout(), 10_000); } catch { /* unlink locally anyway */ } }
      drop();
      fs.rmSync(authDir, { recursive: true, force: true });
      phone = null; pairUntil = 0; state = 'idle';
      return reply(200, status());
    }
    if (route === 'POST /shutdown') { reply(200, { ok: true }); return quit(); }
    return reply(404, { ok: false });
  } catch {
    return reply(400, { ok: false, error: 'bad_request' });
  }
});

// Only one instance: if something already answers on the socket, leave it alone.
const probe = http.get({ socketPath: sockPath, path: '/status', timeout: 2000 }, (r) => { r.resume(); note('already running'); process.exit(0); });
probe.on('timeout', () => probe.destroy(new Error('timeout')));
probe.once('error', () => {
  try { fs.unlinkSync(sockPath); } catch { /* none */ }
  server.listen(sockPath, () => { note('listening, build ' + build); open(); });
});
process.on('SIGTERM', quit);
process.on('unhandledRejection', (e) => note('unhandled: ' + (e?.message || e)));
