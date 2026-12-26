import { describe, expect, it } from 'vitest';
import { change, margin, periodLabel, previousRange } from './financePeriod';

describe('financePeriod', () => {
  it('labels day, week and month', () => {
    expect(periodLabel({ start: '2026-12-26', end: '2026-12-26' }, 'day')).toBe('Sat 26 Dec');
    expect(periodLabel({ start: '2026-12-19', end: '2026-12-25' }, 'week')).toBe('19 Dec – 25 Dec');
    expect(periodLabel({ start: '2026-12-01', end: '2026-12-31' }, 'month')).toBe('Dec 2026');
  });
  it('previous range has the same length and ends the day before', () => {
    expect(previousRange('2026-12-01', '2026-12-31')).toEqual({ from: '2026-10-31', to: '2026-11-30' });
    expect(previousRange('2026-12-26', '2026-12-26')).toEqual({ from: '2026-12-25', to: '2026-12-25' });
  });
  it('margin and change', () => {
    expect(margin(250, 1000)).toBe(25);
    expect(margin(5, 0)).toBeNull();
    expect(change(150, 100)).toBe(50);
    expect(change(50, 0)).toBeNull();
    expect(change(-50, -100)).toBe(50);
  });
});
