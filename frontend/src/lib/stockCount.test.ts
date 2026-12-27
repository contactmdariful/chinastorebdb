import { describe, expect, it } from 'vitest';
import { countDiffs, invalidEntries, onHand, parseCounted } from './stockCount';

const vs = [
  { id: 'a', label: 'Stool', stock: 10, held: 2 },
  { id: 'b', label: 'Rack', stock: 4, held: 0 },
  { id: 'c', label: 'Belt', stock: 0, held: 0 },
];

describe('stock count', () => {
  it('counts held units as on the shelf', () => expect(onHand(vs[0])).toBe(12));
  it('parses only whole numbers from zero up', () => {
    expect(parseCounted('7')).toBe(7);
    expect(parseCounted(' 0 ')).toBe(0);
    for (const bad of ['', '  ', '-1', '2.5', 'abc', '1e9', undefined]) expect(parseCounted(bad)).toBeNull();
  });
  it('lists only counted lines that differ, against on-hand', () => {
    const d = countDiffs(vs, { a: '12', b: '3', c: '' });
    expect(d).toEqual([{ variant_id: 'b', counted: 3, expected: 4, label: 'Rack', diff: -1 }]);
    expect(countDiffs(vs, { a: '9' })[0]).toMatchObject({ diff: -3, expected: 12 });
  });
  it('flags unusable entries', () => expect(invalidEntries(vs, { a: 'x', b: '2', c: '-3' })).toBe(2));
});
