import { describe, expect, it } from 'vitest';
import { contentFromTemplate, TEMPLATES } from './presets';

describe('warm offer template', () => {
  const content = contentFromTemplate('warm-offer');
  const widgets = content.sections.flatMap((s) => s.columns.flatMap((c) => c.widgets));
  it('is offered first-class with one order form and a video slot that autoplays', () => {
    expect(TEMPLATES.some((t) => t.key === 'warm-offer')).toBe(true);
    expect(widgets.filter((w) => w.type === 'checkout')).toHaveLength(1);
    expect(widgets.find((w) => w.type === 'video')?.props.autoplay).toBe(true);
  });
  it('tells the buyer it is not a condom', () => {
    expect(JSON.stringify(content)).toContain('এটি কনডম নয়');
  });
});
