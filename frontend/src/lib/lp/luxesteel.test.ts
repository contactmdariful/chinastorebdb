import { describe, expect, it } from 'vitest';
import { contentFromTemplate } from './presets';
import { isV2, type PageContent } from './model';

const widgets = (c: PageContent) => c.sections.flatMap((s) => s.columns.flatMap((col) => col.widgets));

describe('LuxeSteel template (premium light design)', () => {
  const c = contentFromTemplate('luxesteel');
  it('is a valid v2 page that fits the saved-size limit', () => {
    expect(isV2(c)).toBe(true);
    expect(JSON.stringify(c).length).toBeLessThan(600_000);
  });
  it('starts with a real daily countdown bar and has the new sections', () => {
    const cd = widgets(c).find((w) => w.type === 'countdown')!;
    expect(cd.props).toMatchObject({ mode: 'daily', variant: 'bar' });
    expect(c.sections.map((s) => s.style.deco).filter(Boolean)).toEqual(['hero', 'dots', 'load', 'offer']);
    expect(widgets(c).some((w) => w.type === 'stockbar' && w.props.variant === 'gauge')).toBe(true);
  });
  it('highlights the promise, keeps it on one line on phones, and shows 100% in English digits', () => {
    const h1 = widgets(c).find((w) => w.type === 'heading' && w.props.tag === 'h1')!;
    expect(h1.props).toMatchObject({ hl: true, nowrapM: true });
    const all = JSON.stringify(c);
    expect(all).not.toContain('১০০%');
    expect(all).toContain('৫০–৬০');
  });
  it('shows the offer card on desktop and a phone copy under the photo (never both on one device)', () => {
    const cards = widgets(c).filter((w) => w.type === 'pricetiles' && w.props.variant === 'card');
    expect(cards).toHaveLength(2);
    const desk = cards.find((w) => w.style.hide);
    expect(desk?.style.t?.hide).toBe(true);
    expect(cards.find((w) => !w.style.hide)?.style.m?.hide).toBe(true);
  });
  it('has an empty autoplay video section right after the hero', () => {
    const i = c.sections.findIndex((s) => s.style.deco === 'hero');
    const v = c.sections[i + 1].columns[0].widgets[0];
    expect(v.type).toBe('video');
    expect(v.props).toMatchObject({ url: '', autoplay: true });
  });
});
