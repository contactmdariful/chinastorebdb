import { describe, expect, it } from 'vitest';
import { fontFaces, usedFonts, FONT_OPTIONS, FONT_STACKS } from './fonts';
import { contentFromTemplate } from './presets';

describe('landing fonts', () => {
  it('a page with only the default fonts loads nothing extra', () => {
    const c = contentFromTemplate('classic'); c.theme.font = 'hind';
    expect(fontFaces(usedFonts(c))).toBe('');
  });
  it('loads only the extra fonts the page uses, Bengali and Latin files', () => {
    const c = contentFromTemplate('classic'); c.theme.font = 'anek';
    c.sections[0].columns[0].widgets[0].style.font = 'galada';
    const css = fontFaces(usedFonts(c));
    expect(css).toContain("font-family:'Anek Bangla'");
    expect(css).toContain('/fonts/galada-bengali-400-v1.woff2');
    expect(css).not.toContain('Tiro Bangla');
  });
  it('the Serif choice really loads a Bengali serif', () => {
    expect(fontFaces(['serif'])).toContain('/fonts/noto-serif-bengali-bengali-400-v1.woff2');
  });
  it('every option has a font stack', () => {
    for (const [k] of FONT_OPTIONS) expect(FONT_STACKS[k]).toBeTruthy();
  });
});
