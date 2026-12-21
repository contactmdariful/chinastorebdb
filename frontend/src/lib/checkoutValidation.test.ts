import { describe, expect, it } from 'vitest';
import {
  checkoutSchema,
  classifyCheckoutError,
  DEFAULT_SHIPPING_ZONE,
  resolveShippingZone,
  isValidCheckoutPhone,
  normalizeCheckoutPhone,
  orderedInvalidFields,
} from './checkoutValidation';

describe('checkout phone', () => {
  it('accepts a number typed with Bangla digits', () => {
    expect(normalizeCheckoutPhone('০১৭১২৩৪৫৬৭৮')).toBe('01712345678');
    expect(isValidCheckoutPhone('০১৭১২৩৪৫৬৭৮')).toBe(true);
  });

  it('accepts spaces, dashes and +880', () => {
    expect(isValidCheckoutPhone('017-1234 5678')).toBe(true);
    expect(normalizeCheckoutPhone('+880 1712-345678')).toBe('01712345678');
    expect(normalizeCheckoutPhone('৮৮০১৭১২৩৪৫৬৭৮')).toBe('01712345678');
    expect(isValidCheckoutPhone('+880 1712-345678')).toBe(true);
  });

  it('rejects numbers that are too short', () => {
    expect(isValidCheckoutPhone('0171234567')).toBe(false);
  });
});

describe('checkout form', () => {
  it('requires an address of at least 10 characters', () => {
    const base = { name: 'রহিম', phone: '01712345678', notes: '' };
    expect(checkoutSchema.safeParse({ ...base, address: 'শেরপুর' }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...base, address: 'শেরপুর সদর, শেরপুর' }).success).toBe(true);
  });

  it('reports every missing field at once, delivery area included', () => {
    expect(orderedInvalidFields(['address'], true)).toEqual(['address', 'shipping_zone']);
    expect(orderedInvalidFields([], true)).toEqual(['shipping_zone']);
  });
});

describe('checkout server errors', () => {
  it('treats a slow connection as retryable, not a generic failure', () => {
    const slow = new Error('Confirmation is taking longer than expected. Please retry; your order will not be duplicated.');
    expect(classifyCheckoutError(slow)).toBe('network');
  });

  it('recognises out-of-stock', () => {
    expect(classifyCheckoutError({ errorCode: 'OUT_OF_STOCK', message: 'Insufficient stock for X' })).toBe('out_of_stock');
  });
});

describe('delivery area default', () => {
  it('never leaves the delivery area empty, defaulting to outside Dhaka', () => {
    expect(DEFAULT_SHIPPING_ZONE).toBe('outside_dhaka');
    expect(resolveShippingZone(null)).toBe('outside_dhaka');
    expect(resolveShippingZone(undefined)).toBe('outside_dhaka');
  });

  it('keeps the customer’s own choice', () => {
    expect(resolveShippingZone('inside_dhaka')).toBe('inside_dhaka');
  });
});
