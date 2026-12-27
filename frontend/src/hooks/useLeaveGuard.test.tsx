import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useLeaveGuard } from './useLeaveGuard';

const link = (href: string, attrs: Record<string, string> = {}) => {
  const a = document.createElement('a');
  a.href = href;
  Object.entries(attrs).forEach(([k, v]) => a.setAttribute(k, v));
  document.body.appendChild(a);
  return a;
};
// The guard stops a held-back click before it reaches the page; otherwise the click gets to window, where it is cancelled so jsdom does not navigate.
const click = (el: Element, init: MouseEventInit = {}) => {
  let reached = false;
  const seen = (ev: Event) => { reached = true; ev.preventDefault(); };
  window.addEventListener('click', seen);
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init }));
  window.removeEventListener('click', seen);
  return { defaultPrevented: !reached };
};

describe('useLeaveGuard', () => {
  it('holds back an internal link while active and goes on when told to', () => {
    const blocked = vi.fn(); const go = vi.fn();
    renderHook(() => useLeaveGuard(true, blocked, go));
    const e = click(link('/admin/orders'));
    expect(e.defaultPrevented).toBe(true);
    expect(blocked).toHaveBeenCalledTimes(1);
    blocked.mock.calls[0][0]();
    expect(go).toHaveBeenCalledWith('/admin/orders');
  });
  it('lets through external links, new-tab clicks, downloads and the same page', () => {
    const blocked = vi.fn();
    renderHook(() => useLeaveGuard(true, blocked, vi.fn()));
    expect(click(link('https://example.com/x')).defaultPrevented).toBe(false);
    expect(click(link('/admin/orders'), { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(click(link('/f.pdf', { download: '' })).defaultPrevented).toBe(false);
    expect(click(link('/x', { target: '_blank' })).defaultPrevented).toBe(false);
    expect(click(link(window.location.pathname + window.location.search)).defaultPrevented).toBe(false);
    expect(blocked).not.toHaveBeenCalled();
  });
  it('does nothing while inactive', () => {
    const blocked = vi.fn();
    renderHook(() => useLeaveGuard(false, blocked, vi.fn()));
    expect(click(link('/admin/customers')).defaultPrevented).toBe(false);
    expect(blocked).not.toHaveBeenCalled();
  });
});
