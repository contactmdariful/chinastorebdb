import { describe, expect, it } from 'vitest';
import { runReturnPass, steadfastReturnSignal, strongestReturnSignal } from '../../supabase/functions/_shared/courierReturn';

// Real Steadfast tracking texts for order #168 (Nov 2026).
const REAL_168 = [
  'Consignment created by Sender(API).',
  'Consignment has been received without listing at BRAHMANBARIA SADAR.',
  'Consignment sent to B-BARIA WAREHOUSE.  Dispatch ID: 19482958',
  'Consignment has been received at SYLHET WAREHOUSE.',
  'Assigned to rider.',
  'Consignment marked as partially delivered by rider. Note: 150 Taka delivery charge diya return korche customer',
  'Amount has been changed from "3499" to "150"',
  'Consignment has been received at BRAHMANBARIA SADAR.',
  'Consignment has been listed for reversed back.',
];

describe('Steadfast return signals', () => {
  it('reads the real return-list text as "expected"', () => {
    expect(steadfastReturnSignal('Consignment has been listed for reversed back.')).toBe('expected');
    expect(strongestReturnSignal(REAL_168)).toBe('expected');
  });
  it('never treats hub/warehouse receipts or partial delivery as a return', () => {
    for (const t of REAL_168.slice(0, 8)) expect(steadfastReturnSignal(t)).toBeNull();
    expect(steadfastReturnSignal('Consignment has been cancelled by Merchant.')).toBeNull();
  });
  it('recognises merchant receipt wording as "received"', () => {
    expect(steadfastReturnSignal('Return list has been received by merchant.')).toBe('received');
    expect(steadfastReturnSignal('Parcel returned to merchant')).toBe('received');
    expect(steadfastReturnSignal('Merchant confirmed receiving these parcels')).toBe('received');
    expect(strongestReturnSignal([...REAL_168, 'Consignment received by merchant.'])).toBe('received');
  });
});

describe('return pass', () => {
  it('applies the strongest signal once per parcel, skips unreadable ones and same-state repeats', async () => {
    const calls: Array<[string, string]> = [];
    const s = await runReturnPass(
      [{ id: 'a', return_status: 'none' }, { id: 'b', return_status: 'expected' }, { id: 'c', return_status: 'none' }, { id: 'd', return_status: 'expected' }],
      {
        trackings: async (o) => (o.id === 'c' ? null : o.id === 'd' ? [...REAL_168, 'Received by merchant'] : REAL_168),
        signal: async (id, sig) => { calls.push([id, sig]); return { result: 'applied' }; },
      },
    );
    expect(calls).toEqual([['a', 'expected'], ['d', 'received']]);
    expect(s).toEqual({ checked: 4, expected: 1, received: 1, errors: 1 });
  });
});
