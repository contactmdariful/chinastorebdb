import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeSpaShells, SPA_SHELL_ROUTES } from './spa-shell.mjs';

test('private/transactional routes receive only the original shell, without changing the homepage snapshot', () => {
  const dist = mkdtempSync(join(tmpdir(), 'zabely-shell-'));
  const shell = '<head><script src="/assets/app.js"></script></head><body><div id="root"></div></body>';
  try {
    writeFileSync(join(dist, 'index.html'), '<h1>Homepage snapshot</h1>');
    writeSpaShells(dist, shell);
    for (const route of SPA_SHELL_ROUTES) assert.equal(readFileSync(join(dist, route, 'index.html'), 'utf8'), shell);
    assert.equal(readFileSync(join(dist, '__app-shell.html'), 'utf8'), shell);
    assert.equal(readFileSync(join(dist, 'index.html'), 'utf8'), '<h1>Homepage snapshot</h1>');
  } finally { rmSync(dist, { recursive: true, force: true }); }
});