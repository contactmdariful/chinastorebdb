import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  BookingProviderError, classifyBookingError, classifyBookingSuccess, redactSummary, runBooking, type BookingDeps,
} from '../../.lovable/staging/lifecycle-phase3c/functions/_shared/courierBooking';
import { isFollowUpDue, lifecycleLabel, lifecycleStage } from '@/lib/orderStage';
import { WORK_STAGES } from '@/lib/workStages';
import { bookingToast } from '@/lib/lifecycleActions';
import { LIFECYCLE_3C_ENABLED } from '@/lib/lifecycleFeature';
import { SALE_STATUSES } from '@/lib/orderLifecycle';

const queue = (key: string) => {
  const stage = WORK_STAGES.find((s) => s.key === key);
  if (!stage) throw new Error(`Missing work stage ${key}`);
  return stage.match;
};

describe('booking outcome classification', () => {
  it('a consignment ID is required for booked', () => {
    expect(classifyBookingSuccess({ consignment_id: 'CN1', tracking_code: 'T1' }).state).toBe('booked');
    expect(classifyBookingSuccess({ consignment_id: '', tracking_code: 'T1' }).state).toBe('uncertain');
  });
  it('definite 4xx rejections fail; timeouts, 5xx, 409 and 429 are uncertain', () => {
    expect(classifyBookingError(new BookingProviderError('bad phone', 422, 'request')).state).toBe('failed');
    expect(classifyBookingError(new BookingProviderError('no creds', null, 'preflight')).state).toBe('failed');
    for (const s of [500, 502, 503, 409, 429, 408]) expect(classifyBookingError(new BookingProviderError('x', s, 'request')).state).toBe('uncertain');
    expect(classifyBookingError(Object.assign(new Error('signal timed out'), { name: 'TimeoutError' })).state).toBe('uncertain');
    expect(classifyBookingError(new TypeError('network')).state).toBe('uncertain');
  });
  it('stored summaries never contain phone numbers or tokens', () => {
    const s = redactSummary('Invalid recipient 01712345678 token=abc123 <html>x</html>');
    expect(s).not.toContain('01712345678');
    expect(s).not.toContain('abc123');
  });
});

function deps(overrides: Partial<BookingDeps> = {}) {
  const d: BookingDeps = {
    begin: vi.fn(async () => ({ result: 'started' as const, attempt_id: 'a1', total: 990, cod: 990 })),
    call: vi.fn(async () => ({ consignment_id: 'CN9', tracking_code: 'TR9' })),
    finish: vi.fn(async () => ({ result: 'recorded' })),
    ...overrides,
  };
  return d;
}

describe('runBooking', () => {
  it('books once and sends the server total to the courier', async () => {
    const d = deps();
    expect(await runBooking(d)).toEqual({ outcome: 'booked', consignmentId: 'CN9', trackingCode: 'TR9', idempotent: false });
    expect(d.call).toHaveBeenCalledWith(990);
    expect(d.finish).toHaveBeenCalledWith(expect.objectContaining({ state: 'booked', consignmentId: 'CN9' }));
  });
  it('sends the server Courier COD (total minus confirmed advance), not the order total', async () => {
    const d = deps({ begin: vi.fn(async () => ({ result: 'started' as const, attempt_id: 'a1', total: 1500, cod: 1000 })) });
    await runBooking(d);
    expect(d.call).toHaveBeenCalledWith(1000);
  });
  it('without a valid server COD nothing is sent to the courier', async () => {
    for (const cod of [undefined, 'x', -5]) {
      const d = deps({ begin: vi.fn(async () => ({ result: 'started' as const, attempt_id: 'a1', total: 1500, cod: cod as number })) });
      expect((await runBooking(d)).outcome).toBe('failed');
      expect(d.call).not.toHaveBeenCalled();
      expect(d.finish).toHaveBeenCalledWith(expect.objectContaining({ state: 'failed', summary: 'invalid_courier_cod' }));
    }
  });
  it('already booked returns the existing consignment without calling the courier', async () => {
    const d = deps({ begin: vi.fn(async () => ({ result: 'already_booked' as const, consignment_id: 'CN1', tracking_code: null })) });
    expect((await runBooking(d)).outcome).toBe('booked');
    expect(d.call).not.toHaveBeenCalled();
  });
  it('open uncertain or in-flight attempts block a new courier request', async () => {
    const d = deps({ begin: vi.fn(async () => ({ result: 'rejected' as const, reason: 'booking_uncertain' })) });
    expect(await runBooking(d)).toEqual({ outcome: 'rejected', reason: 'booking_uncertain' });
    expect(d.call).not.toHaveBeenCalled();
  });
  it('timeout is recorded as uncertain and never retried', async () => {
    const d = deps({ call: vi.fn(async () => { throw Object.assign(new Error('timed out'), { name: 'TimeoutError' }); }) });
    expect((await runBooking(d)).outcome).toBe('uncertain');
    expect(d.call).toHaveBeenCalledTimes(1);
    expect(d.finish).toHaveBeenCalledWith(expect.objectContaining({ state: 'uncertain' }));
  });
  it('a provider answer that cannot be saved is reported as uncertain, not booked', async () => {
    const d = deps({ finish: vi.fn(async () => ({ result: 'failed' })) });
    expect((await runBooking(d)).outcome).toBe('uncertain');
  });
  it('definite rejection is reported as failed', async () => {
    const d = deps({ call: vi.fn(async () => { throw new BookingProviderError('invalid address', 400, 'request'); }) });
    expect((await runBooking(d)).outcome).toBe('failed');
  });
});

describe('staged courier function', () => {
  const src = readFileSync('.lovable/staging/lifecycle-phase3c/functions/courier/index.ts', 'utf8');
  it('booking never sets the order to Shipped', () => {
    expect(src).not.toMatch(/status:\s*"shipped"/);
    expect(src).toContain('begin_courier_booking');
    expect(src).toContain('finish_courier_booking');
  });
  it('every provider create call has a timeout', () => {
    expect(src.match(/signal: AbortSignal\.timeout\(BOOKING_TIMEOUT_MS\)/g)?.length).toBe(3);
  });
});

describe('lifecycle stages and queues', () => {
  it('Calling / Waiting for Call keep the real status Pending', () => {
    expect(lifecycleLabel({ status: 'pending', call_status: 'calling' })).toBe('Calling');
    expect(lifecycleLabel({ status: 'pending', call_status: 'waiting_for_call' })).toBe('Waiting for Call');
    expect(SALE_STATUSES).not.toContain('pending');
  });
  it('legacy third-call decisions remain retryable follow-ups, never a sale', () => {
    expect(lifecycleStage({ status: 'pending', call_status: 'needs_decision' })).toBe('waiting_for_call');
    expect(queue('follow_up')({ status: 'pending', call_status: 'needs_decision' })).toBe(true);
    expect(queue('to_book')({ status: 'pending', call_status: 'needs_decision' })).toBe(false);
  });
  it('booked Confirmed orders are Waiting for Pickup, not Shipped', () => {
    expect(lifecycleStage({ status: 'confirmed', booking_status: 'booked' })).toBe('waiting_for_pickup');
    expect(queue('awaiting_pickup')({ status: 'confirmed', booking_status: 'booked' })).toBe(true);
    expect(queue('to_book')({ status: 'confirmed', booking_status: 'booked' })).toBe(false);
    expect(queue('in_transit')({ status: 'confirmed', booking_status: 'booked' })).toBe(false);
  });
  it('failed and unclear bookings appear in Booking issues, not To book', () => {
    for (const b of ['failed', 'uncertain', 'booking']) {
      expect(queue('booking_issues')({ status: 'confirmed', booking_status: b })).toBe(true);
      expect(queue('to_book')({ status: 'confirmed', booking_status: b })).toBe(false);
    }
    expect(queue('to_book')({ status: 'confirmed', booking_status: 'not_booked' })).toBe(true);
  });
  it('follow-up queue holds waiting and needs-decision orders; due time respected', () => {
    const future = new Date(Date.now() + 3600_000).toISOString();
    expect(queue('follow_up')({ status: 'pending', call_status: 'waiting_for_call' })).toBe(true);
    expect(queue('new')({ status: 'pending', call_status: 'waiting_for_call' })).toBe(false);
    expect(isFollowUpDue({ status: 'pending', call_status: 'waiting_for_call', follow_up_at: future })).toBe(false);
    expect(isFollowUpDue({ status: 'pending', call_status: 'needs_decision' })).toBe(true);
  });
  it('partial delivered and cancelled orders have their own queues', () => {
    expect(queue('partial')({ status: 'partial_delivered' })).toBe(true);
    expect(queue('cancelled')({ status: 'cancelled' })).toBe(true);
  });
  it('booking toast only reports booked with a consignment ID', () => {
    expect(bookingToast({ success: true, outcome: 'booked', consignment_id: 'C' }).destructive).toBe(false);
    expect(bookingToast({ success: false, outcome: 'uncertain' }).destructive).toBe(true);
    expect(bookingToast({ success: true, outcome: 'booked' }).destructive).toBe(true);
  });
  it('feature stays off until production promotion', () => {
    expect(LIFECYCLE_3C_ENABLED).toBe(false);
  });
});
