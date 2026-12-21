import { describe, expect, it } from 'vitest';
import { formatProductDescription, hasPublishedReviews } from './productDescription';

describe('published review visibility', () => {
  it('hides the section when there are 0 reviews', () => {
    expect(hasPublishedReviews(0)).toBe(false);
  });
  it('shows the section when there is 1 published review', () => {
    expect(hasPublishedReviews(1)).toBe(true);
  });
});

describe('product description data preservation', () => {
  it('retains specification values, including colons inside values', () => {
    const input = '<h2>Specifications</h2><ul><li>Height: 30 inches</li><li>Model: Rack: 4</li></ul>';
    const doc = new DOMParser().parseFromString(formatProductDescription(input), 'text/html');
    expect(Array.from(doc.querySelectorAll('td')).map(td => td.textContent)).toEqual(['30 inches', 'Rack: 4']);
  });
  it('preserves unlabeled facts rather than dropping them during conversion', () => {
    const input = '<h2>Specifications</h2><ul><li>Steel</li><li>Height: 30 inches</li></ul>';
    const doc = new DOMParser().parseFromString(formatProductDescription(input), 'text/html');
    expect(doc.body.textContent).toContain('Steel');
    expect(doc.body.textContent).toContain('30 inches');
  });
  it('removes executable content and unsafe event handlers', () => {
    const output = formatProductDescription('<script>alert(1)</script><img src="x" onerror="alert(1)"><p>Details</p>');
    expect(output).not.toContain('<script');
    expect(output).not.toContain('onerror');
  });
});