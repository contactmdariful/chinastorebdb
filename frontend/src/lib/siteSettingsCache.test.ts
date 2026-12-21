import { describe, it, expect, beforeEach } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { rememberSiteSettings, seedSiteSettings } from './siteSettingsCache';

describe('site settings are ready before the first frame', () => {
  beforeEach(() => { localStorage.clear(); document.body.innerHTML = ''; });

  it('uses the settings carried by the server-made page', () => {
    const el = document.createElement('script');
    el.id = '__SETTINGS_BOOTSTRAP__'; el.type = 'application/json';
    el.textContent = JSON.stringify({ rows: [{ key: 'site_info', value: { name_en: 'Z' } }], ts: Date.now() });
    document.body.appendChild(el);
    const qc = new QueryClient();
    seedSiteSettings(qc);
    expect(qc.getQueryData(['site-settings-all'])).toEqual({ site_info: { name_en: 'Z' } });
  });

  it('falls back to the copy kept from the last visit and revalidates it', () => {
    rememberSiteSettings({ theme_config: { primary: '1 1% 1%' } });
    const qc = new QueryClient();
    seedSiteSettings(qc);
    expect(qc.getQueryData(['site-settings-all'])).toEqual({ theme_config: { primary: '1 1% 1%' } });
    expect(qc.getQueryState(['site-settings-all'])?.isInvalidated).toBe(true);
  });

  it('ignores a broken or empty cache', () => {
    localStorage.setItem('zb-site-settings-v1', '{nope');
    const qc = new QueryClient();
    seedSiteSettings(qc);
    expect(qc.getQueryData(['site-settings-all'])).toBeUndefined();
  });
});
