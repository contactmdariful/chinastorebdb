import { describe, expect, it } from 'vitest';
import { slugify, slugOr } from './slugify';

describe('slugify', () => {
  it('keeps English words and digits', () => {
    expect(slugOr('Belt Premium (5 inch)', 'product')).toBe('belt-premium-5-inch');
  });
  it('never returns an empty slug for a Bangla-only name', () => {
    expect(slugify('৫ ইঞ্চি – প্রিমিয়াম')).toBe('');
    expect(slugOr('৫ ইঞ্চি – প্রিমিয়াম', 'product')).toMatch(/^product-[a-z0-9]+$/);
  });
});
