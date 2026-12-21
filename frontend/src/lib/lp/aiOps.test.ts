import { describe, expect, it } from 'vitest';
import { applyAiOps, describeOps, outlineOf } from './aiOps';
import { contentFromTemplate } from './presets';
import { allWidgets } from './audit';

describe('assistant edits', () => {
  const c = contentFromTemplate('classic');
  const h = allWidgets(c).find((w) => w.type === 'heading')!;
  it('applies style (per device), props and section moves, skipping unknown ids', () => {
    const r = applyAiOps(c, [
      { op: 'style', id: h.id, device: 'mobile', patch: { size: 22 } },
      { op: 'props', id: h.id, patch: { text: 'নতুন শিরোনাম' } },
      { op: 'move_section', id: c.sections[1].id, to: 0 },
      { op: 'remove', id: 'does-not-exist' },
    ]);
    expect(r.applied).toBe(3);
    expect(r.skipped).toBe(1);
    const w = allWidgets(r.content).find((x) => x.id === h.id)!;
    expect(w.style.m?.size).toBe(22);
    expect(w.style.size).toBe(h.style.size);
    expect(w.props.text).toBe('নতুন শিরোনাম');
    expect(r.content.sections[0].id).toBe(c.sections[1].id);
    expect(c.sections[0].id).not.toBe(c.sections[1].id); // original untouched
  });
  it('outline and descriptions are compact and readable', () => {
    const o = outlineOf(c);
    expect(o.length).toBe(c.sections.length);
    expect(JSON.stringify(o).length).toBeLessThan(60000);
    expect(describeOps(c, [{ op: 'remove', id: h.id }])[0]).toMatch(/^Remove heading/);
  });
});
