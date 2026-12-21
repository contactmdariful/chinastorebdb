import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('Steadfast webhook setup shown to admins', () => {
  const ui = readFileSync('src/components/admin/settings/CouriersSettings.tsx', 'utf8');
  const fn = readFileSync('supabase/functions/courier-webhook/index.ts', 'utf8');
  it('the webhook accepts Steadfast only with the courier API Secret as Bearer token', () => {
    expect(fn).toMatch(/safeEqual\(bearer, apiSecret\)/);
  });
  it('the copied Auth Token is that API Secret, never the public site key', () => {
    expect(ui).toMatch(/value=\{courier\.api_secret \|\| 'Not configured'\}/);
    expect(ui).toMatch(/copyToClipboard\(courier\.api_secret, 'Auth Token'\)/);
    expect(ui).not.toMatch(/copyToClipboard\(AUTH_TOKEN/);
  });
  it('the Callback URL names the courier', () => {
    expect(ui).toMatch(/courierWebhookUrl\(courier\.code\)/);
  });
});
