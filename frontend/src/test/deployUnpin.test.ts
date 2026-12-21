import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

describe('latest publish is served', () => {
  const html = readFileSync('index.html', 'utf8');
  it('drops the host deployment-pin cookie before anything else runs', () => {
    const script = html.match(/<script data-deploy-unpin>([\s\S]*?)<\/script>/)?.[1];
    expect(script).toBeTruthy();
    expect(html.indexOf('data-deploy-unpin')).toBeLessThan(html.indexOf('type="module"'));
    document.cookie = '__dpl=psr2.old-deployment; path=/';
    new Function(script!)();
    expect(document.cookie).not.toContain('__dpl=');
  });
});
