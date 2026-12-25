import { describe, expect, it } from 'vitest';
import { earlierOrders, phoneKey } from './customerLookup';
import { districtInAddress } from '@/hooks/useReturningPrefill';

describe('returning customers', () => {
  it('one key for every way a number is written', () => {
    for (const p of ['01712345678', '8801712345678', '+880 1712-345678', '০১৭১২৩৪৫৬৭৮']) expect(phoneKey(p)).toBe('1712345678');
    expect(phoneKey('12345')).toBeNull();
    expect(phoneKey('0171234567899999')).toBeNull();
  });
  it('the order being shown is not an earlier order', () => {
    expect(earlierOrders({ orders: 3, delivered: 2, failed: 0, last_order_at: null }, 'pending')).toBe(2);
    expect(earlierOrders({ orders: 3, delivered: 2, failed: 0, last_order_at: null }, 'abandoned')).toBe(3);
    expect(earlierOrders(undefined, 'pending')).toBe(0);
  });
  it('finds the district in a saved address (the last one written)', () => {
    expect(districtInAddress('Zindabazar, Sylhet')).toBe('সিলেট');
    expect(districtInAddress('বাসা ৫, মিরপুর, ঢাকা')).toBe('ঢাকা');
    expect(districtInAddress('Dhaka road, Cumilla')).toBe('কুমিল্লা');
    expect(districtInAddress('House 1')).toBeNull();
  });
});
