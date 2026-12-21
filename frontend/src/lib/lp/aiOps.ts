import type { AiOp } from '@/lib/landingAi';
import type { PageContent } from './model';
import { duplicateNode, kindOf, moveSectionTo, patchStyleFor, removeNode, setProps } from './ops';

const short = (v: unknown, n = 80) => String(v ?? '').replace(/\s+/g, ' ').slice(0, n);

/** A compact description of the page for the assistant: ids, types, main text and the style keys it may change. */
export function outlineOf(c: PageContent) {
  const pick = (s: Record<string, any>) => Object.fromEntries(Object.entries(s).filter(([k, v]) => !['t', 'm'].includes(k) && v !== undefined && typeof v !== 'object'));
  return c.sections.map((s) => ({
    id: s.id, name: s.name || '', style: pick(s.style),
    columns: s.columns.map((col) => ({
      id: col.id, span: col.span,
      widgets: col.widgets.map((w) => ({ id: w.id, type: w.type, text: short(w.props.text ?? w.props.title ?? w.props.name ?? ''), style: pick(w.style), ...(w.style.m ? { mobile: pick(w.style.m) } : {}) })),
    })),
  }));
}

/** Plain-language lines for the preview list. */
export function describeOps(c: PageContent, ops: AiOp[]): string[] {
  const name = (id: string) => {
    for (const s of c.sections) {
      if (s.id === id) return `section “${s.name || short(id, 6)}”`;
      for (const col of s.columns) for (const w of col.widgets) if (w.id === id) return `${w.type}${w.props.text ? ` “${short(w.props.text, 28)}”` : ''}`;
    }
    return id;
  };
  return ops.map((o) => {
    switch (o.op) {
      case 'style': return `Change ${name(o.id)} (${o.device}): ${Object.entries(o.patch).map(([k, v]) => `${k} → ${v}`).join(', ')}`;
      case 'props': return `Edit ${name(o.id)}: ${Object.entries(o.patch).map(([k, v]) => `${k} → “${short(v, 40)}”`).join(', ')}`;
      case 'move_section': return `Move ${name(o.id)} to position ${o.to + 1}`;
      case 'remove': return `Remove ${name(o.id)}`;
      case 'duplicate': return `Duplicate ${name(o.id)}`;
    }
  });
}

/** Applies the assistant's edits, skipping any that point at something that is not on the page. One call = one undo step. */
export function applyAiOps(c: PageContent, ops: AiOp[]): { content: PageContent; applied: number; skipped: number } {
  let cur = c, applied = 0, skipped = 0;
  for (const o of ops) {
    const kind = kindOf(cur, (o as any).id);
    if (!kind) { skipped++; continue; }
    if (o.op === 'style') cur = patchStyleFor(cur, o.id, o.patch as any, o.device);
    else if (o.op === 'props' && kind === 'widget') { for (const [k, v] of Object.entries(o.patch)) cur = setProps(cur, o.id, k, v); }
    else if (o.op === 'move_section' && kind === 'section') cur = moveSectionTo(cur, o.id, Number(o.to) || 0);
    else if (o.op === 'remove') cur = removeNode(cur, o.id);
    else if (o.op === 'duplicate') cur = duplicateNode(cur, o.id).content;
    else { skipped++; continue; }
    applied++;
  }
  return { content: cur, applied, skipped };
}
