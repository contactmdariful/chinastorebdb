import { describe, expect, it } from 'vitest';
import { buildSteadfastTrackingView, trackingStatusKind } from '../../.lovable/staging/courier-ops-3c-ext/functions/_shared/steadfastTrackingView';
import { historyFixture } from '../../.lovable/staging/courier-ops-3c-ext/tests/fixtures/steadfastHistory';

describe('staged truthful tracking presentation (not wired to live viewer)', () => {
  it('out for delivery is not delivered just because it contains deliver', () => {
    expect(trackingStatusKind('out_for_delivery')).toBe('out_for_delivery');
  });
  it('approval-pending delivery is not final delivered', () => {
    expect(trackingStatusKind('delivered_approval_pending')).toBe('awaiting_approval');
  });
  it('partial delivery is distinct from complete delivery', () => {
    expect(trackingStatusKind('partial_delivered')).toBe('partial_delivered');
  });
  it('unknown delivery text never becomes a final state', () => {
    expect(trackingStatusKind('delivery_problem_at_unknown_hub')).toBe('unknown');
  });
  it('bare pending remains pending, not picked or in transit', () => {
    expect(trackingStatusKind('pending')).toBe('pending');
  });
  it('a status-only response does not fabricate a timeline or courier timestamp', () => {
    const view = buildSteadfastTrackingView('delivered', { delivery_status: 'delivered' }, 'synthetic-parcel-1');
    expect(view).toMatchObject({ statusKind: 'delivered', currentStatusTimestamp: null, historyAvailable: false, history: { events: [], result: 'rejected' } });
  });
  it('courier cancellation is return expected, not physical warehouse receipt', () => {
    expect(trackingStatusKind('cancelled')).toBe('return_expected');
  });
  it('provider history stays separate from current status and never claims provider verification', () => {
    const view = buildSteadfastTrackingView('pending', historyFixture, 'synthetic-parcel-1');
    expect(view).toMatchObject({ statusKind: 'pending', historyAvailable: true, providerVerified: false });
    expect(view.history.events[0]?.stage).toBeNull();
    expect(view.history.events[0]?.providerEventAt).toBeNull();
  });
});