import { describe, expect, it } from 'vitest';
import { formatWeight, fromPrice, hasOwnPrices, isNoSize, pickVariant, sizeOptions, variantPrice, type OptionVariant } from './variantOptions';

const kg: OptionVariant = { stock: 5, price: 900, size: { name: '1 kg', sort_order: 2 } };
const half: OptionVariant = { stock: 0, price: 480, size: { name: '500 g', sort_order: 1 } };

describe('variantOptions', () => {
  it('picks the pack by size and uses its own price', () => {
    const v = pickVariant([kg, half], '500 g', null);
    expect(v).toBe(half);
    expect(variantPrice(1000, v)).toBe(480);
    expect(variantPrice(1000, { stock: 1 })).toBe(1000);
  });

  it('prefers the exact colour and size, and lets a variant without them match anything', () => {
    const plain: OptionVariant = { stock: 3 };
    const red: OptionVariant = { stock: 2, color: { name: 'Red' } };
    expect(pickVariant([plain, red], null, 'red')).toBe(red);
    expect(pickVariant([plain, red], 'Default', null)).toBe(plain);
    expect(pickVariant([red], null, 'Blue')).toBeNull();
    expect(pickVariant([kg], '2 kg', null)).toBeNull();
  });

  it('treats Default and empty as no size', () => {
    expect(isNoSize('Default')).toBe(true);
    expect(isNoSize('')).toBe(true);
    expect(isNoSize('42')).toBe(false);
  });

  it('lists sizes in order with stock added up, ignoring other colours', () => {
    const list = sizeOptions([
      { stock: 2, price: 500, size: { name: 'M', sort_order: 2 }, color: { name: 'Red' } },
      { stock: 4, price: 450, size: { name: 'M', sort_order: 2 }, color: { name: 'Blue' } },
      { stock: 1, size: { name: 'S', sort_order: 1 }, color: { name: 'Red' } },
    ], 'Red');
    expect(list).toEqual([
      { name: 'S', sortOrder: 1, stock: 1, price: null },
      { name: 'M', sortOrder: 2, stock: 2, price: 500 },
    ]);
  });

  it('shows the lowest price among variants that are in stock', () => {
    expect(hasOwnPrices([kg, half])).toBe(true);
    expect(hasOwnPrices([{ stock: 1 }])).toBe(false);
    expect(fromPrice(1000, [kg, half])).toBe(900);
    expect(fromPrice(1000, [{ stock: 0 }])).toBe(1000);
  });

  it('writes weights the way a shopkeeper would', () => {
    expect(formatWeight(1000)).toBe('1 kg');
    expect(formatWeight(2000)).toBe('2 kg');
    expect(formatWeight(250)).toBe('250 g');
    expect(formatWeight(1500)).toBe('1.5 kg');
    expect(formatWeight(null)).toBe('');
  });
});
