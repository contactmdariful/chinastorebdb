import { describe, expect, it } from 'vitest';
import { auditPage } from './audit';
import { contentFromTemplate, newSection, newWidget } from './presets';
import { addSection, insertWidget } from './ops';

const good = { product_id: 'p1', seo_title: 't', seo_description: 'd', mode: 'builder' as const };

describe('auditPage', () => {
  it('a template with a product and SEO has no errors', () => {
    const items = auditPage(contentFromTemplate('classic'), good);
    expect(items.filter((i) => i.level === 'error')).toEqual([]);
  });
  it('flags a missing product, order form and empty page', () => {
    const c = { ...contentFromTemplate('classic'), sections: [] };
    const texts = auditPage(c, { mode: 'builder' }).map((i) => i.text).join('|');
    expect(texts).toMatch(/No product/);
    expect(texts).toMatch(/page is empty/);
    expect(texts).toMatch(/order form/);
    expect(texts).toMatch(/SEO title/);
  });
  it('flags missing alt text and empty headings', () => {
    let c = { ...contentFromTemplate('classic'), sections: [] as any[] };
    const s = newSection([12]);
    c = addSection(c, s);
    c = insertWidget(c, s.columns[0].id, 0, newWidget('image'));
    c = insertWidget(c, s.columns[0].id, 1, { ...newWidget('heading'), props: { text: '', tag: 'h2' } });
    const t = auditPage(c, good).map((i) => i.text).join('|');
    expect(t).toMatch(/no description/);
    expect(t).toMatch(/empty/);
    expect(t).toMatch(/H1/);
  });
  it('custom HTML pages only need a product and SEO', () => {
    const items = auditPage({ ...contentFromTemplate('classic'), sections: [] }, { ...good, mode: 'html' });
    expect(items).toEqual([]);
  });
});
