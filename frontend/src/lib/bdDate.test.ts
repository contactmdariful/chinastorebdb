import { describe, it, expect } from 'vitest';
import { format, startOfDay, endOfDay, bdDayStartIso, bdDayEndIso, applyBangladeshTimeForDisplay } from './bdDate';

// Run under any device zone (CI uses UTC): results must always follow Bangladesh time (UTC+6).
describe('Bangladesh time', () => {
  const lateNightBd = new Date('2026-11-21T19:30:00Z'); // 22 Nov, 01:30 in Bangladesh
  it('shows the Bangladesh date and time', () => expect(format(lateNightBd, 'yyyy-MM-dd HH:mm')).toBe('2026-11-22 01:30'));
  it('a Bangladesh day starts at 18:00 UTC the evening before', () => {
    expect(startOfDay(lateNightBd).toISOString()).toBe('2026-11-21T18:00:00.000Z');
    expect(endOfDay(lateNightBd).toISOString()).toBe('2026-11-22T17:59:59.999Z');
  });
  it('report date ranges use Bangladesh day boundaries', () => {
    expect(new Date(bdDayStartIso('2026-11-22')).toISOString()).toBe('2026-11-21T18:00:00.000Z');
    expect(new Date(bdDayEndIso('2026-11-22')).toISOString()).toBe('2026-11-22T17:59:59.999Z');
  });
  it('displayed times use Bangladesh time', () => {
    applyBangladeshTimeForDisplay();
    expect(lateNightBd.toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })).toBe('01:30');
  });
});
