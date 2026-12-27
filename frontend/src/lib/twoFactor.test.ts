import { describe, expect, it } from 'vitest';
import { deviceName, outcomeBad, outcomeLabel } from './twoFactor';

describe('two-step helpers', () => {
  it('names a device from its user agent', () => {
    expect(deviceName('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/120 Safari/537.36')).toBe('Chrome on Windows');
    expect(deviceName('Mozilla/5.0 (Linux; Android 13) Chrome/120 Mobile Safari/537.36')).toBe('Chrome on Android');
    expect(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 17) AppleWebKit Safari/605')).toBe('Safari on iOS');
    expect(deviceName(null)).toBe('Unknown device');
  });
  it('labels outcomes and flags the failed ones', () => {
    expect(outcomeLabel('success')).toBe('Signed in');
    expect(outcomeLabel('weird')).toBe('weird');
    expect(['bad_password', 'bad_code', 'locked'].every(outcomeBad)).toBe(true);
    expect(outcomeBad('success')).toBe(false);
  });
});
