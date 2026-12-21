import { describe, expect, it } from 'vitest';
import { BD_DISTRICTS, withDistrict, zoneForDistrict } from './bdDistricts';

describe('bdDistricts', () => {
  it('lists 64 districts', () => expect(BD_DISTRICTS).toHaveLength(64));
  it('Dhaka is inside, everything else outside', () => {
    expect(zoneForDistrict('ঢাকা')).toBe('inside_dhaka');
    expect(zoneForDistrict('সিলেট')).toBe('outside_dhaka');
  });
  it('adds the district only when missing', () => {
    expect(withDistrict('বাসা ১, রোড ২', 'সিলেট')).toBe('বাসা ১, রোড ২, সিলেট');
    expect(withDistrict('House 1, Sylhet', 'সিলেট')).toBe('House 1, Sylhet');
    expect(withDistrict('বাসা ১', null)).toBe('বাসা ১');
  });
});
