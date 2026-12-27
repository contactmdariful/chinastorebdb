import { describe, expect, it } from 'vitest';
import { bannerColumns, bannerPlacementLabel, safeLink, sectionSettings, sectionType } from './homepageSections';

describe('home page sections', () => {
  it('knows the row types an admin can add and ignores anything else', () => {
    expect(sectionType({ settings: { type: 'banner_row' } })).toBe('banner_row');
    expect(sectionType({ settings: { type: 'rich_text' } })).toBe('rich_text');
    expect(sectionType({ settings: { type: 'category_products', category_slug: 'a' } })).toBe('category_products');
    expect(sectionType({ settings: { type: 'script' } })).toBeNull();
    expect(sectionType({ settings: null })).toBeNull();
    expect(sectionType({ settings: [] })).toBeNull();
    expect(sectionSettings({ settings: 'x' })).toBeNull();
  });
  it('keeps banner columns between 1 and 3', () => {
    expect(bannerColumns({ columns: 3 })).toBe(3);
    expect(bannerColumns({ columns: 2 })).toBe(2);
    expect(bannerColumns({ columns: 9 })).toBe(1);
    expect(bannerColumns(null)).toBe(1);
  });
  it('only lets our own paths and http(s) links through', () => {
    expect(safeLink('/shop')).toBe('/shop');
    expect(safeLink(' https://example.com/a ')).toBe('https://example.com/a');
    expect(safeLink('javascript:alert(1)')).toBeNull();
    expect(safeLink('//evil.com')).toBeNull();
    expect(safeLink('')).toBeNull();
  });
  it('an old banner without a placement is a slider banner', () => {
    expect(bannerPlacementLabel(null)).toMatch(/slider/i);
    expect(bannerPlacementLabel('home_strip')).toMatch(/row 1/i);
  });
});
