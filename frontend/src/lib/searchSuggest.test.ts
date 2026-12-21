import { describe, expect, it } from 'vitest';
import { rankSuggestions } from './searchSuggest';

describe('rankSuggestions', () => {
  it('puts names that start with the text first, then word starts, then the rest', () => {
    const rows = [{ name: 'Car Massager' }, { name: 'Electric Massager' }, { name: 'Massager Pro' }, { name: 'Stool' }];
    expect(rankSuggestions(rows, 'mass').map((r) => r.name)).toEqual(['Massager Pro', 'Car Massager', 'Electric Massager', 'Stool']);
  });
  it('keeps the original order inside a group', () => {
    const rows = [{ name: 'B shoe' }, { name: 'A shoe' }];
    expect(rankSuggestions(rows, 'shoe').map((r) => r.name)).toEqual(['B shoe', 'A shoe']);
  });
});
