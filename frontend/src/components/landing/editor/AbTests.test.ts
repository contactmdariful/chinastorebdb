import { describe, expect, it } from 'vitest';
import { confidence } from './AbTests';

describe('A/B confidence', () => {
  it('is 0 without visits and low for tiny differences', () => {
    expect(confidence(0, 0, 0, 0)).toBe(0);
    expect(confidence(10, 1000, 11, 1000)).toBeLessThan(50);
  });
  it('is high for a big, well-measured difference', () => {
    expect(confidence(20, 1000, 50, 1000)).toBeGreaterThanOrEqual(95);
  });
});
