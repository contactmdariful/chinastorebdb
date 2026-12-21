import { afterEach, describe, expect, it, vi } from 'vitest';
import { clarityEvent, contactClickEvent, sessionTagsFromUrl, trackOrderButton } from './clarityEvents';

afterEach(() => { delete (window as { clarity?: unknown }).clarity; });

describe('Clarity funnel events', () => {
  it('does nothing when Clarity is not loaded', () => {
    expect(() => clarityEvent('order_form_open')).not.toThrow();
  });
  it('tags the order source, then sends the event', () => {
    const fn = vi.fn();
    (window as { clarity?: unknown }).clarity = fn;
    trackOrderButton('badge');
    expect(fn.mock.calls).toEqual([['set', 'order_source', 'badge'], ['event', 'order_button_click']]);
  });
  it('reads UTM tags and marks ad traffic', () => {
    expect(sessionTagsFromUrl('https://chinastorebdb.com/product/x?utm_source=facebook&utm_campaign=rack&fbclid=abc'))
      .toEqual({ utm_source: 'facebook', utm_campaign: 'rack', ad_traffic: 'yes' });
    expect(sessionTagsFromUrl('https://chinastorebdb.com/')).toEqual({});
  });
  it('recognises contact links', () => {
    expect(contactClickEvent('tel:01700000000')).toBe('call_click');
    expect(contactClickEvent('https://wa.me/8801700000000')).toBe('whatsapp_click');
    expect(contactClickEvent('https://m.me/zabelyofficial')).toBe('messenger_click');
    expect(contactClickEvent('/shop')).toBeNull();
  });
});
