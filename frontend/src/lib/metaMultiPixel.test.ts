import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { extraBrowserPixels } from '@/hooks/useMetaTrackingConfig';

const html = readFileSync('index.html', 'utf8');
const early = html.slice(html.indexOf('(function(){try{\n /* The Pixel comes from'), html.indexOf('}catch(e){}})();', html.indexOf('/* The Pixel comes from')) + '}catch(e){}})();'.length);

function runEarly(extra: unknown) {
  const calls: unknown[][] = [];
  const spy = (...a: unknown[]) => { calls.push(a); };
  (globalThis as any).fbq = spy;
  const store = new Map<string, string>([['cookie_consent_advertising', JSON.stringify({ choice: 'granted', at: Date.now() })]]);
  const win: any = { fbq: spy, __zbPixel: '111111111', __zbPixels: extra, __zbGeo: 'BD' };
  const doc = { cookie: '', createElement: () => ({ dataset: {} }), getElementsByTagName: () => [{ parentNode: { insertBefore() {} } }] };
  const fetchStub = vi.fn(() => Promise.reject(new Error('offline')));
  new Function('window', 'location', 'navigator', 'localStorage', 'document', 'fetch', 'sessionStorage', early)(
    win, { hostname: 'chinastorebdb.com', pathname: '/', protocol: 'https:', search: '', href: 'https://chinastorebdb.com/' }, { userAgent: 'x' },
    { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) }, doc, fetchStub, { getItem: () => null, setItem() {} });
  return calls;
}

describe('multiple Meta Pixels', () => {
  afterEach(() => { delete (globalThis as any).fbq; });
  it('the early page script starts the extra Pixels before the first PageView, so it reaches all of them', () => {
    const calls = runEarly(['222222222', 'bad', '111111111']);
    const inits = calls.filter((c) => c[0] === 'init').map((c) => c[1]);
    expect(inits).toEqual(['111111111', '222222222']);
    const pv = calls.findIndex((c) => c[0] === 'track' && c[1] === 'PageView');
    expect(pv).toBeGreaterThan(calls.findIndex((c) => c[0] === 'init' && c[1] === '222222222'));
  });
  it('without extra Pixels the early script does exactly what it did before', () => {
    const calls = runEarly(undefined);
    expect(calls.filter((c) => c[0] === 'init').map((c) => c[1])).toEqual(['111111111']);
  });
  it('config keeps only valid browser Pixels that are not the main one', () => {
    expect(extraBrowserPixels([{ id: '222222222' }, { id: '333333333', browser: false }, { id: '111111111' }, { id: 'x1' }, { id: '222222222' }], '111111111')).toEqual(['222222222']);
    expect(extraBrowserPixels(undefined, '1')).toEqual([]);
  });
});

import { checkExtraPixels } from '@/components/admin/settings/ExtraPixels';
describe('additional Pixel settings', () => {
  it('refuses bad, duplicate or main Pixel IDs', () => {
    expect(checkExtraPixels([{ id: '222222222', browser: true, server: true }], '111111111')).toBeNull();
    expect(checkExtraPixels([{ id: '111111111', browser: true, server: true }], '111111111')).toMatch(/main Pixel/);
    expect(checkExtraPixels([{ id: '2222', browser: true, server: true }], '1')).toMatch(/digits/);
    expect(checkExtraPixels([{ id: '222222222', browser: true, server: true }, { id: '222222222', browser: true, server: true }], '1')).toMatch(/twice/);
  });
});
