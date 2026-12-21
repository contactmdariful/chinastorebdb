import { describe, it, expect } from 'vitest';
import { livePurchaseState } from './metaPurchaseSend';

const row = (status: string, error_message: string | null = null) => ({ status, error_message, sent_at: null, retry_count: 0 });

describe('Purchase resend availability', () => {
  it('a confirmed order with no Purchase can be sent', () => expect(livePurchaseState('confirmed', '2026-11-22T02:36:31Z', null).state).toBe('not_sent'));
  it('a failed Purchase on a shipped order can be resent', () => expect(livePurchaseState('shipped', '2026-11-22T04:58:07Z', row('failed', '{"error":{"message":"bad token"}}'))).toMatchObject({ state: 'failed', error: 'bad token' }));
  it('an already sent Purchase is never offered again', () => expect(livePurchaseState('delivered', '2026-11-22T05:00:00Z', row('sent')).state).toBe('sent'));
  it('pending, incomplete and cancelled orders are not purchases', () => {
    for (const s of ['pending', 'abandoned', 'cancelled', 'returned']) expect(livePurchaseState(s, '2026-11-22T05:00:00Z', null).state).toBe('not_eligible');
  });
  it('orders placed before 22 Nov (Bangladesh time) are not resent', () => {
    expect(livePurchaseState('shipped', '2026-11-21T08:53:33Z', null).state).toBe('earlier_order');
    expect(livePurchaseState('confirmed', '2026-11-21T18:00:00Z', null).state).toBe('not_sent');
  });
});

describe('resend with customer details', () => {
  const sent = { status: 'sent', error_message: null, sent_at: '2026-11-22T17:00:00Z', retry_count: 0 };
  it('offers the one-time resend when the sent Purchase had no phone', () => {
    expect(livePurchaseState('confirmed', '2026-11-22T10:00:00Z', { ...sent, event_id: 'purchase_x', has_phone: null }).missingCustomerDetails).toBe(true);
  });
  it('never offers it again after the _cd resend', () => {
    expect(livePurchaseState('confirmed', '2026-11-22T10:00:00Z', { ...sent, event_id: 'purchase_x_cd', has_phone: ['h'] }).missingCustomerDetails).toBe(false);
  });
  it('does not offer it when the phone was already sent', () => {
    expect(livePurchaseState('confirmed', '2026-11-22T10:00:00Z', { ...sent, event_id: 'purchase_x', has_phone: ['h'] }).missingCustomerDetails).toBe(false);
  });
});
