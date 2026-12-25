// Bundles the WhatsApp connector into one file so the server needs only a Node.js binary (no npm install there).
import { build } from 'esbuild';
import { cpSync, rmSync } from 'node:fs';

const out = '../backend/whatsapp/dist';
rmSync(out, { recursive: true, force: true });
await build({
  entryPoints: ['connector.mjs'],
  outfile: `${out}/connector.mjs`,
  bundle: true, platform: 'node', format: 'esm', target: 'node20', logLevel: 'warning',
  external: ['sharp', 'jimp', 'link-preview-js', 'qrcode-terminal', 'audio-decode', 'pino-pretty'],
  banner: { js: "import { createRequire as __cr } from 'node:module'; import { fileURLToPath as __fu } from 'node:url'; import { dirname as __dn } from 'node:path'; const require = __cr(import.meta.url); const __filename = __fu(import.meta.url); const __dirname = __dn(__filename);" },
});
// baileys-core loads its WebAssembly from a `wasm/` folder next to the running file.
cpSync('node_modules/baileys-core/dist/wasm', `${out}/wasm`, { recursive: true });
console.log('whatsapp connector bundled');
