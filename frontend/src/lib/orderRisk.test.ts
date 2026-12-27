import { describe, expect, it } from 'vitest';
import { riskBadgeShown, riskLabel } from './orderRisk';

describe('order risk helpers', () => {
  it('shows a badge only for yellow and red', () => {
    expect(riskBadgeShown(undefined)).toBe(false);
    expect(riskBadgeShown({ level: 'green', reasons: [], advice: '' })).toBe(false);
    expect(riskBadgeShown({ level: 'yellow', reasons: ['x'], advice: 'y' })).toBe(true);
    expect(riskBadgeShown({ level: 'red', reasons: ['x'], advice: 'y' })).toBe(true);
  });
  it('labels levels in plain English', () => {
    expect(riskLabel('red')).toBe('High risk');
    expect(riskLabel('yellow')).toBe('Check');
    expect(riskLabel('green')).toBe('Low risk');
  });
});
