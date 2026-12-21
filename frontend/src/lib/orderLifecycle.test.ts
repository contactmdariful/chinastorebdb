import { describe, expect, it } from 'vitest';
import { DEFAULT_SMS_NOTIFY_STATUSES } from './orderLifecycle';

describe('order SMS lifecycle', () => {
  it('includes customer submitted, confirmed, shipped, delivered, cancelled and returned notifications', () => {
    expect(DEFAULT_SMS_NOTIFY_STATUSES).toEqual(['pending', 'confirmed', 'shipped', 'delivered', 'cancelled', 'returned']);
  });
});