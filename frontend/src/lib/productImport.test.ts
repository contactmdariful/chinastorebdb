import { describe, expect, it } from 'vitest';
import { attention, type ImportItem } from './productImport';

describe('product import helpers', () => {
  it('shows problems and rows with notes, not the clean ones', () => {
    const items: ImportItem[] = [
      { line: 2, name: 'A', action: 'create', messages: [] },
      { line: 3, name: 'B', action: 'update', messages: ['Stock is not changed'] },
      { line: 4, name: '', action: 'error', messages: ['Name is required'] },
    ];
    expect(attention(items).map((i) => i.line)).toEqual([3, 4]);
  });
});
