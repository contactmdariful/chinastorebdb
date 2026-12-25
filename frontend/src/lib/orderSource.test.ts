import { beforeEach, describe, expect, it } from 'vitest';
import { captureVisit, readVisit } from './orderSource';

const loc = (search: string) => ({ search, hostname: 'zabely.com' });

describe('order source capture', () => {
  beforeEach(() => localStorage.clear());
  it('keeps ad tags and only a flag for click ids', () => {
    const v = readVisit('?utm_source=facebook&utm_campaign=Rack%20Sale&ad_id=1203&fbclid=SECRET', '', 'zabely.com', 1)!;
    expect(v).toMatchObject({ utm_source: 'facebook', utm_campaign: 'Rack Sale', ad_id: '1203', fbclid: true });
    expect(JSON.stringify(v)).not.toContain('SECRET');
  });
  it('ignores the own site as referrer and plain visits', () => {
    expect(readVisit('', 'https://zabely.com/shop', 'zabely.com')).toBeNull();
    expect(readVisit('', 'https://www.google.com/', 'zabely.com')?.referrer).toBe('www.google.com');
  });
  it('a tagged visit wins over a later plain referral, a new tagged visit replaces it', () => {
    captureVisit(loc('?utm_source=facebook&ad_id=1'), '', 1000);
    expect(captureVisit(loc(''), 'https://www.google.com/', 2000)?.ad_id).toBe('1');
    expect(captureVisit(loc('?gclid=x'), '', 3000)).toMatchObject({ gclid: true });
    expect(captureVisit(loc(''), '', 4000)?.gclid).toBe(true);
  });
  it('forgets after 30 days', () => {
    captureVisit(loc('?utm_source=facebook'), '', 0);
    expect(captureVisit(loc(''), '', 31 * 86400_000)).toBeNull();
  });
});

import { contactChannel, watchContactClicks } from './orderSource';

describe('contact clicks', () => {
  it('recognises WhatsApp, call and Messenger links only', () => {
    expect(contactChannel('https://wa.me/8801700000000?text=hi')).toBe('whatsapp');
    expect(contactChannel('tel:+8801700000000')).toBe('call');
    expect(contactChannel('https://m.me/zabely')).toBe('messenger');
    expect(contactChannel('https://zabely.com/shop')).toBeNull();
  });
  it('reports a click on a WhatsApp link with the page and source', () => {
    const sent: any[] = [];
    const stop = watchContactClicks((b) => sent.push(b));
    document.body.innerHTML = '<a href="https://wa.me/880"><span id="x">WA</span></a><a href="/shop" id="y">shop</a>';
    document.getElementById('x')!.click();
    document.getElementById('y')!.click();
    stop();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ action: 'contact', channel: 'whatsapp' });
  });
});
