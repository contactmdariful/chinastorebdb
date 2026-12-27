import { describe, expect, it } from 'vitest';
import { formatBytes } from './backups';

describe('backup helpers', () => {
  it('formats file sizes', () => {
    expect(formatBytes(500)).toBe('1 KB');
    expect(formatBytes(2_500_000)).toBe('2.5 MB');
    expect(formatBytes(3_200_000_000)).toBe('3.2 GB');
  });
});
