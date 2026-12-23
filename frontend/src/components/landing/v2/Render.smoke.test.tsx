import { describe, expect, it, vi } from 'vitest';
import { render, fireEvent, screen, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Render from './Render';
import { MOCK_PRODUCT } from '../editor/TemplatePreview';
import { newWidget, TEMPLATES, contentFromTemplate, sc, cl } from '@/lib/lp/presets';
import { WIDGET_LABELS, type PageContent, type WidgetType } from '@/lib/lp/model';

const wrap = (ui: any) => <QueryClientProvider client={new QueryClient()}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>;
const page = (c: PageContent['sections']): PageContent => ({ ...contentFromTemplate('blank'), sections: c });

(globalThis as any).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
describe('landing renderer smoke', () => {
  const errs = vi.spyOn(console, 'error').mockImplementation(() => {});
  for (const type of Object.keys(WIDGET_LABELS) as WidgetType[]) {
    for (const edit of [false, true]) {
      it(`${type} renders (${edit ? 'editor' : 'public'})`, () => {
        errs.mockClear();
        const c = page([sc([cl(12, [newWidget(type)])])]);
        const hooks = edit ? { onSelect() {}, onText() {}, onAction() {}, onDrop() {} } : undefined;
        const { container } = render(wrap(<Render content={c} product={MOCK_PRODUCT} edit={hooks} checkout={() => <div>form</div>} />));
        expect(container.querySelector('.lp-root')).toBeTruthy();
        expect(errs.mock.calls.map((x) => String(x[0]).slice(0, 160)).filter((m) => !m.includes("Router") && !m.includes("parse CSS"))).toEqual([]);
      });
    }
  }
  for (const t of TEMPLATES) {
    it(`template ${t.key} renders`, () => {
      errs.mockClear();
      const { container } = render(wrap(<Render content={contentFromTemplate(t.key)} product={MOCK_PRODUCT} checkout={() => <div>form</div>} />));
      expect(container.querySelectorAll('[data-lp]').length + container.querySelectorAll('section,div').length).toBeGreaterThan(5);
      expect(errs.mock.calls.map((x) => String(x[0]).slice(0, 160)).filter((m) => !m.includes("Router") && !m.includes("parse CSS"))).toEqual([]);
    });
  }

  it('tabs switch their panel when tapped', () => {
    const c = page([sc([cl(12, [newWidget('tabs')])])]);
    render(wrap(<Render content={c} product={MOCK_PRODUCT} />));
    expect(screen.getByText('পণ্যের বিবরণ')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'ডেলিভারি' }));
    expect(screen.getByText('ডেলিভারি তথ্য')).toBeTruthy();
    expect(screen.queryByText('পণ্যের বিবরণ')).toBeNull();
  });
  it('steps show every step in order', () => {
    const c = page([sc([cl(12, [newWidget('steps')])])]);
    const { container } = render(wrap(<Render content={c} product={MOCK_PRODUCT} />));
    expect(container.textContent).toMatch(/অর্ডার করুন.*কনফার্মেশন কল.*হোম ডেলিভারি/);
  });
  it('counter shows its final number in the editor (no animation)', () => {
    const c = page([sc([cl(12, [newWidget('counter')])])]);
    const { container } = render(wrap(<Render content={c} product={MOCK_PRODUCT} edit={{ onSelect() {}, onText() {}, onAction() {}, onDrop() {} }} />));
    expect(container.textContent).toContain((5000).toLocaleString('bn-BD'));
  });
  it('popup opens after its delay on the live page, closes with the x, and stays closed for the visit', () => {
    vi.useFakeTimers(); sessionStorage.clear();
    const w = newWidget('popup'); w.props.delay = 2;
    const c = page([sc([cl(12, [w])])]);
    render(wrap(<Render content={c} product={MOCK_PRODUCT} />));
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => { vi.advanceTimersByTime(2500); });
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Close'));
    expect(screen.queryByRole('dialog')).toBeNull();
    const again = render(wrap(<Render content={c} product={MOCK_PRODUCT} />));
    act(() => { vi.advanceTimersByTime(3000); });
    expect(again.queryByRole('dialog')).toBeNull();
    vi.useRealTimers();
  });

  it('gallery photos open full screen and arrows move between them', () => {
    const c = page([sc([cl(12, [newWidget('gallery')])])]);
    const { container } = render(wrap(<Render content={c} product={MOCK_PRODUCT} />));
    fireEvent.click(container.querySelectorAll('img.lp-zoomable')[0]);
    expect(screen.getByText('1 / 3')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Next'));
    expect(screen.getByText('2 / 3')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByText('2 / 3')).toBeNull();
  });
  it('stagger and parallax reach the page', () => {
    const g = newWidget('icon-list'); g.style.stagger = true;
    const s = sc([cl(12, [g])], { bgImage: 'https://x/y.jpg', parallax: true });
    const { container } = render(wrap(<Render content={page([s])} product={MOCK_PRODUCT} />));
    expect(container.querySelector('[data-stg]')).toBeTruthy();
    expect(container.innerHTML).toContain('background-attachment: fixed');
  });

  it('video reviews load the player only after play is tapped', () => {
    const w = newWidget('vreviews'); w.props.items = [{ url: 'https://youtu.be/dQw4w9WgXcQ', name: 'Rahim' }];
    const { container } = render(wrap(<Render content={page([sc([cl(12, [w])])])} product={MOCK_PRODUCT} />));
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.querySelector('img')?.getAttribute('src')).toContain('i.ytimg.com/vi/dQw4w9WgXcQ');
    fireEvent.click(screen.getByLabelText('Play video review by Rahim'));
    expect(container.querySelector('iframe')?.getAttribute('src')).toContain('youtube-nocookie.com/embed/dQw4w9WgXcQ');
  });
});
