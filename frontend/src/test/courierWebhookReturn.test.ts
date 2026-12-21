import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const src = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/courier-webhook/index.ts'), 'utf8');

describe('courier-webhook return handling', () => {
  it('only tracking_update messages from a verified, matching consignment can move a return', () => {
    const verify = src.indexOf('if (!isValid)');
    const tracking = src.indexOf('notification_type || "") === "tracking_update"');
    const signal = src.indexOf('courier_return_signal');
    expect(verify).toBeGreaterThan(0);
    expect(tracking).toBeGreaterThan(verify);
    expect(signal).toBeGreaterThan(tracking);
    expect(src.slice(tracking, signal)).toContain('order.consignment_id === cid');
  });
  it('auth hints never store the token: only fixed labels reach the log', () => {
    expect(src).toContain('AUTH_HINTS.includes(data.auth_hint ?? "")');
    expect(src).toMatch(/const AUTH_HINTS = \["no_token", "no_secret_saved", "token_is_api_key", "token_is_site_key", "token_mismatch"\]/);
    expect(src).not.toMatch(/auth_hint:\s*(bearer|token)\b/);
  });
});
