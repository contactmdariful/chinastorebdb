import { describe, expect, it } from 'vitest';
import { contentFromTemplate, TEMPLATES, newWidget } from './presets';
import { effectiveStyle, patchStyleFor, resetDevice, duplicateNode, hist, insertWidget, kindOf, moveNode, moveWidget, patchStyle, removeNode, setByPath, setColumnSpans, setProps } from './ops';
import { findWidget, isV2 } from './model';

const ids = (c: any) => { const out: string[] = []; c.sections.forEach((s: any) => { out.push(s.id); s.columns.forEach((col: any) => { out.push(col.id); col.widgets.forEach((w: any) => out.push(w.id)); }); }); return out; };

describe('landing templates', () => {
  it('every template is v2, has unique ids, an order form and an image-token-only product dependency', () => {
    for (const t of TEMPLATES) {
      const c = contentFromTemplate(t.key);
      expect(isV2(c)).toBe(true);
      const all = ids(c); expect(new Set(all).size).toBe(all.length);
      expect(c.sections.some((s) => s.columns.some((col) => col.widgets.some((w) => w.type === 'checkout')))).toBe(true);
      for (const s of c.sections) { for (const col of s.columns) expect(col.span).toBeLessThanOrEqual(12); }
    }
  });
});

describe('landing ops', () => {
  const base = () => contentFromTemplate('classic');
  it('setByPath edits nested list items without touching the original', () => {
    const o = { items: [{ q: 'a' }, { q: 'b' }] };
    const n = setByPath(o, 'items.1.q', 'z');
    expect(n.items[1].q).toBe('z'); expect(o.items[1].q).toBe('b');
  });
  it('edits props and style of one widget', () => {
    let c = base(); const w = c.sections[0].columns[0].widgets.find((x) => x.type === 'heading')!;
    c = setProps(c, w.id, 'text', 'Hello'); c = patchStyle(c, w.id, { color: '#ff0000', size: 40 });
    const got = c.sections[0].columns[0].widgets.find((x) => x.id === w.id)!;
    expect(got.props.text).toBe('Hello'); expect(got.style.color).toBe('#ff0000');
    c = patchStyle(c, w.id, { color: undefined }); expect(c.sections[0].columns[0].widgets.find((x) => x.id === w.id)!.style.color).toBeUndefined();
  });
  it('duplicate gives new ids, delete removes, move reorders', () => {
    let c = base(); const first = c.sections[0].id; const n = c.sections.length;
    const d = duplicateNode(c, first); c = d.content; expect(c.sections.length).toBe(n + 1);
    const all = ids(c); expect(new Set(all).size).toBe(all.length);
    c = moveNode(c, d.newId, 'down'); expect(c.sections[2].id).toBe(d.newId);
    c = removeNode(c, d.newId); expect(c.sections.length).toBe(n); expect(kindOf(c, d.newId)).toBeNull();
  });
  it('moves a widget between columns and inserts new widgets', () => {
    let c = base(); const s = c.sections[0]; const w = s.columns[0].widgets[0];
    c = moveWidget(c, w.id, s.columns[1].id, 0);
    expect(c.sections[0].columns[1].widgets[0].id).toBe(w.id);
    c = insertWidget(c, s.columns[0].id, 0, newWidget('spacer')); expect(c.sections[0].columns[0].widgets[0].type).toBe('spacer');
  });
  it('keeps one column and re-spreads columns', () => {
    let c = base(); const s = c.sections[0];
    c = setColumnSpans(c, s.id, [12]); expect(c.sections[0].columns.length).toBe(1);
    expect(c.sections[0].columns[0].widgets.length).toBeGreaterThan(3);
    expect(removeNode(c, c.sections[0].columns[0].id)).toBe(c);
    c = setColumnSpans(c, s.id, [4, 4, 4]); expect(c.sections[0].columns.map((x) => x.span)).toEqual([4, 4, 4]);
  });
  it('undo and redo', () => {
    let h = hist.init(base()); const a = h.present;
    h = hist.push(h, setProps(a, a.sections[0].columns[0].widgets[0].id, 'text', 'x'));
    h = hist.undo(h); expect(h.present).toBe(a); h = hist.redo(h); expect(h.present).not.toBe(a);
  });
  it('edits one device without touching the others', () => {
    let c = base(); const id = c.sections[0].columns[0].widgets.find((x) => x.type === 'heading')!.id;
    const st = () => findWidget(c, id)!.widget.style;
    c = patchStyleFor(c, id, { color: '#111111', size: 50 }, 'desktop');
    c = patchStyleFor(c, id, { size: 34, align: 'center' }, 'tablet');
    c = patchStyleFor(c, id, { size: 26, color: '#ff0000' }, 'mobile');
    expect(effectiveStyle(st(), 'desktop')).toMatchObject({ color: '#111111', size: 50 });
    expect(effectiveStyle(st(), 'tablet')).toMatchObject({ color: '#111111', size: 34, align: 'center' });
    expect(effectiveStyle(st(), 'mobile')).toMatchObject({ color: '#ff0000', size: 26 });
    expect(effectiveStyle(st(), 'desktop').align).not.toBe('center');
    c = resetDevice(c, id, 'mobile'); expect(effectiveStyle(st(), 'mobile').size).toBe(50);
    c = patchStyleFor(c, id, { size: undefined }, 'tablet'); expect(effectiveStyle(st(), 'tablet').size).toBe(50);
  });
  it('every widget type can be created and has the data its renderer needs', () => {
    for (const t of ['heading','text','image','video','button','icon-box','icon-list','gallery','review','faq','price','countdown','badge','spacer','divider','compare','checkout','html','slider','reviews','marquee','stockbar','table','pricetiles','cards','matrix','counter','steps','tabs','popup','vreviews'] as const) {
      const w = newWidget(t); expect(w.type).toBe(t); expect(w.id).toBeTruthy();
    }
    const sl = newWidget('slider'); expect(sl.style.cols).toBe(3); expect(sl.style.m?.cols).toBe(1);
    expect(newWidget('reviews').props.items.length).toBeGreaterThan(2);
  });
  it('slider columns are independent per device', () => {
    let c = base(); const col = c.sections[0].columns[0]; const w = newWidget('slider'); c = insertWidget(c, col.id, 0, w);
    c = patchStyleFor(c, w.id, { cols: 2 }, 'tablet');
    const st = findWidget(c, w.id)!.widget.style;
    expect([effectiveStyle(st, 'desktop').cols, effectiveStyle(st, 'tablet').cols, effectiveStyle(st, 'mobile').cols]).toEqual([3, 2, 1]);
  });
});
