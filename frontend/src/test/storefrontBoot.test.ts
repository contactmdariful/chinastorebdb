import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BOOT_REUSE_MS, BOOT_TIMEOUT_MS, resetStorefrontBootForTests, startStorefrontBoot, viaBoot } from '@/lib/storefrontBoot';

const payload = {
  site_settings: [{ key: 'k', value: 1 }], banners: [{ id: 'b1' }], footer_settings: null, footer_links: [],
  categories: [{ id: 'c1' }], homepage_sections: [], header_menu: null,
};
const env = { path: '/', webdriver: false };

describe('storefront bootstrap', () => {
  beforeEach(() => { resetStorefrontBootForTests(); vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('answers every covered read from one request while it is pending', async () => {
    const rpc = vi.fn(async () => ({ data: payload, error: null }));
    startStorefrontBoot(rpc, env);
    const net = vi.fn(async () => ['network']);
    const [a, b, c] = await Promise.all([viaBoot('banners', net), viaBoot('categories', net), viaBoot('categories', net)]);
    expect(a).toEqual(payload.banners);
    expect(b).toEqual(payload.categories);
    expect(c).toEqual(payload.categories);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(net).not.toHaveBeenCalled();
  });

  it('keeps null answers (no footer row / no header menu) instead of refetching', async () => {
    startStorefrontBoot(async () => ({ data: payload, error: null }), env);
    const net = vi.fn(async () => 'network');
    expect(await viaBoot('footer_settings', net)).toBeNull();
    expect(await viaBoot('header_menu', net)).toBeNull();
    expect(net).not.toHaveBeenCalled();
  });

  it('uses the original request after the reuse window, so later refreshes stay live', async () => {
    startStorefrontBoot(async () => ({ data: payload, error: null }), env);
    await viaBoot('banners', async () => []);
    vi.advanceTimersByTime(BOOT_REUSE_MS + 1);
    expect(await viaBoot('banners', async () => ['fresh'])).toEqual(['fresh']);
  });

  it('falls back per read when the bootstrap fails, is malformed, or a slice is ambiguous', async () => {
    startStorefrontBoot(async () => ({ data: null, error: { message: 'missing function' } }), env);
    expect(await viaBoot('banners', async () => ['net'])).toEqual(['net']);
    resetStorefrontBootForTests();
    startStorefrontBoot(async () => ({ data: { ...payload, banners: 'x', footer_settings: 'ambiguous' }, error: null }), env);
    expect(await viaBoot('banners', async () => ['net'])).toEqual(['net']);
    expect(await viaBoot('footer_settings', async () => ({ id: 'net' }))).toEqual({ id: 'net' });
    resetStorefrontBootForTests();
    startStorefrontBoot(() => Promise.reject(new Error('offline')), env);
    expect(await viaBoot('categories', async () => ['net'])).toEqual(['net']);
  });

  it('never holds the page on a stuck request', async () => {
    startStorefrontBoot(() => new Promise(() => {}), env);
    const read = viaBoot('banners', async () => ['net']);
    await vi.advanceTimersByTimeAsync(BOOT_TIMEOUT_MS + 1);
    expect(await read).toEqual(['net']);
  });

  it('is not started for admin pages or the prerenderer', async () => {
    const rpc = vi.fn(async () => ({ data: payload, error: null }));
    startStorefrontBoot(rpc, { path: '/admin/orders', webdriver: false });
    startStorefrontBoot(rpc, { path: '/', webdriver: true });
    expect(rpc).not.toHaveBeenCalled();
    expect(await viaBoot('banners', async () => ['net'])).toEqual(['net']);
  });
});

describe('bootstrap SQL returns exactly the columns each original request selects', () => {
  const sql = readFileSync('supabase/migrations/20261126170000_storefront_bootstrap.sql', 'utf8');
  const sliceKeys = (slice: string, alias: string) => {
    const part = sql.split(`'${slice}'`)[1].split(/\n {4}'[a-z_]+', /)[0];
    return [...part.matchAll(new RegExp(`'([a-z_]+)', ${alias}\\.([a-z_]+)`, 'g'))].map(m => { expect(m[1]).toBe(m[2]); return m[1]; }).sort();
  };
  const selectCols = (file: string, table: string) => {
    const src = readFileSync(file, 'utf8');
    const m = src.match(new RegExp(`from\\('${table}'\\)\\s*\\.select\\('([^']+)'\\)`));
    expect(m, `${table} select in ${file}`).toBeTruthy();
    return m![1].split(',').map(s => s.trim()).sort();
  };
  it.each([
    ['banners', 'b', 'src/hooks/useSettings.ts', 'banners'],
    ['footer_settings', 'f', 'src/hooks/useFooterSettings.ts', 'footer_settings'],
    ['footer_links', 'l', 'src/hooks/useFooterSettings.ts', 'footer_links'],
    ['categories', 'c', 'src/lib/categoryRead.ts', 'categories'],
    ['homepage_sections', 'h', 'src/hooks/useHomepageSections.ts', 'homepage_sections'],
  ])('%s', (slice, alias, file, table) => {
    expect(sliceKeys(slice, alias)).toEqual(selectCols(file, table));
  });
  it('keeps the secret settings row out and stays security invoker', () => {
    expect(sql).toContain("s.key <> 'meta_tracking_secrets'");
    expect(sql).toMatch(/security invoker/);
  });
});
