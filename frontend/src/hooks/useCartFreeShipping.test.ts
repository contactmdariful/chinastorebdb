import { describe, it, expect } from 'vitest';
import { isCartFreeShipping } from './useCartFreeShipping';

describe('free shipping rule', () => {
  it('is free when every product is free-shipping', () => {
    expect(isCartFreeShipping(['a', 'b'], new Set(['a', 'b']))).toBe(true);
  });
  it('charges delivery when any product is not free-shipping', () => {
    expect(isCartFreeShipping(['a', 'b'], new Set(['a']))).toBe(false);
  });
  it('is not free for an empty cart', () => {
    expect(isCartFreeShipping([], new Set())).toBe(false);
  });
});
