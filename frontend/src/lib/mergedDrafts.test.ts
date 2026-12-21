import { describe, expect, it } from 'vitest';
import { isMergedDraft, visibleTrash } from './mergedDrafts';

const draft = {
  id: 'd112', status: 'abandoned', customer_phone: '8801848104166',
  created_at: '2026-11-08T10:00:00.000Z', deleted_at: '2026-11-08T10:03:00.000Z',
};
const realOrder = {
  id: 'o113', status: 'pending', customer_phone: '8801848104166',
  created_at: '2026-11-08T10:03:00.000Z', deleted_at: null,
};

describe('merged incomplete drafts', () => {
  it('hides the draft archived when the same customer placed the real order', () => {
    expect(isMergedDraft(draft, [realOrder])).toBe(true);
    expect(visibleTrash([draft], [realOrder])).toEqual([]);
  });

  it('keeps a draft an admin trashed by hand (no matching new order)', () => {
    const manual = { ...draft, deleted_at: '2026-11-08T15:00:00.000Z' };
    expect(visibleTrash([manual], [realOrder])).toEqual([manual]);
  });

  it('keeps real orders that were deleted', () => {
    const deletedReal = { ...realOrder, id: 'o99', deleted_at: '2026-11-08T10:03:00.000Z' };
    expect(visibleTrash([deletedReal], [realOrder])).toEqual([deletedReal]);
  });

  it('does not match a different customer', () => {
    const other = { ...realOrder, customer_phone: '8801700000000' };
    expect(isMergedDraft(draft, [other])).toBe(false);
  });
});
