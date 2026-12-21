import { describe, expect, it } from 'vitest';
import { DEFAULT_FOOTER_DESIGN, parseFooterDesign } from './footerDesign';

describe('parseFooterDesign', () => {
  it('uses the default for empty or broken values', () => {
    expect(parseFooterDesign(null)).toEqual(DEFAULT_FOOTER_DESIGN);
    expect(parseFooterDesign('{oops')).toEqual(DEFAULT_FOOTER_DESIGN);
    expect(parseFooterDesign('[]')).toEqual(DEFAULT_FOOTER_DESIGN);
  });
  it('keeps valid values and drops invalid ones', () => {
    const d = parseFooterDesign(JSON.stringify({ accent: '#112233', bg: 'red; background:url(x)', showWave: false, payImgH: 9999, payImgHM: 'x', payTitle: 'Pay with' }));
    expect(d.accent).toBe('#112233');
    expect(d.bg).toBe(DEFAULT_FOOTER_DESIGN.bg);
    expect(d.showWave).toBe(false);
    expect(d.payImgH).toBe(160);
    expect(d.payImgHM).toBe(DEFAULT_FOOTER_DESIGN.payImgHM);
    expect(d.payTitle).toBe('Pay with');
  });
});
