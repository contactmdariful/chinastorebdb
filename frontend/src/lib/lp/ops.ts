import { uid, type Column, type Device, type PageContent, type Section, type Style, type Widget } from './model';

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
export type Kind = 'section' | 'column' | 'widget';

export function kindOf(c: PageContent, id: string): Kind | null {
  for (const s of c.sections) {
    if (s.id === id) return 'section';
    for (const col of s.columns) { if (col.id === id) return 'column'; if (col.widgets.some((w) => w.id === id)) return 'widget'; }
  }
  return null;
}

/** Sets obj[a][0][b] from "a.0.b". Returns a copy. */
export function setByPath<T>(obj: T, path: string, value: unknown): T {
  const out: any = clone(obj); const keys = path.split('.'); let cur = out;
  for (let i = 0; i < keys.length - 1; i++) { cur[keys[i]] ??= /^\d+$/.test(keys[i + 1]) ? [] : {}; cur = cur[keys[i]]; }
  cur[keys[keys.length - 1]] = value;
  return out;
}

export function updateNode(c: PageContent, id: string, fn: (n: any) => any): PageContent {
  return { ...c, sections: c.sections.map((s) => s.id === id ? fn(s) : { ...s, columns: s.columns.map((col) => col.id === id ? fn(col) : { ...col, widgets: col.widgets.map((w) => w.id === id ? fn(w) : w) }) }) };
}
export const setProps = (c: PageContent, id: string, path: string, value: unknown) => updateNode(c, id, (n) => ({ ...n, props: setByPath(n.props ?? {}, path, value) }));
export const patchStyle = (c: PageContent, id: string, patch: Partial<Style>) => updateNode(c, id, (n) => {
  const style: any = { ...n.style, ...patch };
  for (const k of Object.keys(style)) if (style[k] === undefined || style[k] === '') delete style[k];
  return { ...n, style };
});
/** Edits a style for one device only. Desktop edits the base; tablet / mobile edit that device's own overrides. */
export const patchStyleFor = (c: PageContent, id: string, patch: Partial<Style>, device: Device) => updateNode(c, id, (n) => {
  const clean = (o: any) => { for (const k of Object.keys(o)) if (o[k] === undefined || o[k] === '') delete o[k]; return o; };
  if (device === 'desktop') return { ...n, style: clean({ ...n.style, ...patch }) };
  const key = device === 'tablet' ? 't' : 'm';
  const over = clean({ ...(n.style[key] || {}), ...patch });
  const style: any = { ...n.style, [key]: over };
  if (!Object.keys(over).length) delete style[key];
  return { ...n, style };
});
export const resetDevice = (c: PageContent, id: string, device: Device) => updateNode(c, id, (n) => {
  const style: any = { ...n.style }; delete style[device === 'tablet' ? 't' : 'm']; return { ...n, style };
});
/** The style a device really shows: the base plus that device's own overrides. */
export const effectiveStyle = (s: Style, device: Device): Style => {
  if (device === 'desktop') { const { t, m, ...rest } = s; return rest; }
  const { t, m, ...base } = s; return { ...base, ...(device === 'tablet' ? t : m) };
};
export const patchNode = (c: PageContent, id: string, patch: Record<string, unknown>) => updateNode(c, id, (n) => ({ ...n, ...patch }));

export const fresh = <T extends Section | Column | Widget>(n: T): T => {
  const x: any = clone(n); x.id = uid();
  if (x.columns) x.columns.forEach((c: any, i: number) => (x.columns[i] = fresh(c)));
  if (x.widgets) x.widgets.forEach((w: any, i: number) => (x.widgets[i] = fresh(w)));
  return x;
};

function listOf(c: PageContent, id: string): { arr: any[]; set: (a: any[]) => PageContent } | null {
  if (c.sections.some((s) => s.id === id)) return { arr: c.sections, set: (a) => ({ ...c, sections: a }) };
  for (const s of c.sections) {
    if (s.columns.some((col) => col.id === id)) return { arr: s.columns, set: (a) => updateNode(c, s.id, (n) => ({ ...n, columns: a })) };
    for (const col of s.columns) if (col.widgets.some((w) => w.id === id)) return { arr: col.widgets, set: (a) => updateNode(c, col.id, (n) => ({ ...n, widgets: a })) };
  }
  return null;
}

export function moveNode(c: PageContent, id: string, dir: 'up' | 'down'): PageContent {
  const l = listOf(c, id); if (!l) return c;
  const i = l.arr.findIndex((n) => n.id === id), j = dir === 'up' ? i - 1 : i + 1;
  if (j < 0 || j >= l.arr.length) return c;
  const a = [...l.arr]; [a[i], a[j]] = [a[j], a[i]]; return l.set(a);
}
export function duplicateNode(c: PageContent, id: string): { content: PageContent; newId: string } {
  const l = listOf(c, id); if (!l) return { content: c, newId: id };
  const i = l.arr.findIndex((n) => n.id === id), copy = fresh(l.arr[i]);
  const a = [...l.arr]; a.splice(i + 1, 0, copy); return { content: l.set(a), newId: copy.id };
}
export function removeNode(c: PageContent, id: string): PageContent {
  const l = listOf(c, id); if (!l) return c;
  if (l.arr.length === 1 && kindOf(c, id) === 'column') return c; // a section keeps at least one column
  return l.set(l.arr.filter((n) => n.id !== id));
}
export function insertWidget(c: PageContent, colId: string, index: number, w: Widget): PageContent {
  return updateNode(c, colId, (col) => { const a = [...col.widgets]; a.splice(Math.min(index, a.length), 0, w); return { ...col, widgets: a }; });
}
export function moveWidget(c: PageContent, id: string, colId: string, index: number): PageContent {
  let w: Widget | undefined; let from = -1, fromCol = '';
  for (const s of c.sections) for (const col of s.columns) { const i = col.widgets.findIndex((x) => x.id === id); if (i >= 0) { w = col.widgets[i]; from = i; fromCol = col.id; } }
  if (!w) return c;
  const without = removeNode(c, id);
  const idx = fromCol === colId && from < index ? index - 1 : index;
  return insertWidget(without, colId, idx, w);
}
export function addSection(c: PageContent, s: Section, afterId?: string | null): PageContent {
  const at = afterId ? c.sections.findIndex((x) => x.id === afterId) : -1;
  const a = [...c.sections]; a.splice(at >= 0 ? at + 1 : a.length, 0, s); return { ...c, sections: a };
}
/** The section a node belongs to. */
export function sectionOf(c: PageContent, id: string): Section | null {
  return c.sections.find((s) => s.id === id || s.columns.some((col) => col.id === id || col.widgets.some((w) => w.id === id))) ?? null;
}
/** Re-spreads a section's columns to `spans`, keeping existing widgets (extra widgets go to the last column). */
export function setColumnSpans(c: PageContent, sectionId: string, spans: number[]): PageContent {
  return updateNode(c, sectionId, (s: Section) => {
    const cols: Column[] = spans.map((span, i) => s.columns[i] ? { ...s.columns[i], span } : { id: uid(), span, widgets: [], style: {} });
    const extra = s.columns.slice(spans.length).flatMap((x) => x.widgets);
    if (extra.length) cols[cols.length - 1] = { ...cols[cols.length - 1], widgets: [...cols[cols.length - 1].widgets, ...extra] };
    return { ...s, columns: cols };
  });
}

/** Undo / redo history for the editor. */
export interface History { past: PageContent[]; present: PageContent; future: PageContent[] }
export const hist = {
  init: (c: PageContent): History => ({ past: [], present: c, future: [] }),
  push: (h: History, c: PageContent): History => (c === h.present ? h : { past: [...h.past.slice(-60), h.present], present: c, future: [] }),
  undo: (h: History): History => (h.past.length ? { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] } : h),
  redo: (h: History): History => (h.future.length ? { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) } : h),
};

/** A copy of a section with new ids everywhere, ready to insert (saved blocks, pasted sections). */
export const freshSection = (s: Section): Section => fresh(s);
export function moveSectionTo(c: PageContent, id: string, to: number): PageContent {
  const from = c.sections.findIndex((s) => s.id === id); if (from < 0) return c;
  const a = [...c.sections]; const [s] = a.splice(from, 1);
  a.splice(Math.max(0, Math.min(a.length, to)), 0, s);
  return { ...c, sections: a };
}
