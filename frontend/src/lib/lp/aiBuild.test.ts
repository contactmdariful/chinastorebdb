import { describe, expect, it } from 'vitest';
import { pageFromCopy } from './aiBuild';
import { allWidgets, auditPage } from './audit';

const a = { headline: 'খাঁটি মধু', subheadline: 'সরাসরি বাগান থেকে', badge: 'নতুন', benefits: [1, 2, 3, 4].map((i) => ({ icon: i === 4 ? 'NotAnIcon' : 'Leaf', title: `সুবিধা ${i}`, text: 'বিবরণ' })), features: [{ title: 'ক', text: 'খ' }], cta: 'অর্ডার করুন', offer_line: 'আজ বিশেষ ছাড়', urgency_line: 'সীমিত স্টক', trust: ['ক্যাশ অন ডেলিভারি'] };
const b = { steps: [{ title: 'ফর্ম পূরণ', text: 'নাম ও ঠিকানা দিন' }], faq: [{ q: 'ডেলিভারি?', a: '২-৪ দিন' }], closing_title: 'আজই নিন', closing_text: 'অপেক্ষা নয়', seo_title: 't', seo_description: 'd' };

describe('pageFromCopy', () => {
  it('builds an orderable page with an h1, the copy and no invented reviews', () => {
    const c = pageFromCopy(a, b, 'classic');
    expect(c.v).toBe(2);
    const ws = allWidgets(c);
    expect(ws.some((w) => w.type === 'heading' && w.props.tag === 'h1' && w.props.text === 'খাঁটি মধু')).toBe(true);
    expect(ws.some((w) => w.type === 'checkout')).toBe(true);
    expect(ws.some((w) => w.type === 'review' || w.type === 'reviews')).toBe(false);
    expect(auditPage(c, { product_id: 'p', seo_title: 't', seo_description: 'd' }).filter((i) => i.level === 'error')).toEqual([]);
  });
  it('replaces unknown icons and splits benefits in rows of three', () => {
    const c = pageFromCopy(a, b);
    const boxes = allWidgets(c).filter((w) => w.type === 'icon-box' && /^সুবিধা/.test(w.props.title));
    expect(boxes).toHaveLength(4);
    expect(boxes[3].props.icon).toBe('Sparkles');
    expect(c.sections.filter((s) => s.name === 'Benefits')).toHaveLength(2);
  });
  it('works with minimal copy', () => {
    const c = pageFromCopy({ ...a, benefits: [], features: [], offer_line: '', urgency_line: '', trust: [] }, { ...b, steps: [], faq: [], closing_title: '' });
    expect(allWidgets(c).some((w) => w.type === 'checkout')).toBe(true);
  });
});
