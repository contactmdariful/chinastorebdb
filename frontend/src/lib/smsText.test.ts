import { describe, expect, it } from 'vitest';
import { adminOrderSms, advancePaymentSms, cooldownResetSms, lowStockSms, otpSms, paymentFailedSms, riskOrderSms, smsInfo, statusSms, testSms } from './smsText';

const longBn = 'মোহাম্মদ আব্দুল্লাহ আল মামুন চৌধুরী রহমান';
const longEn = 'Mohammad Abdullah Al Mamun Chowdhury Rahman';
const code = 'SFR251118STD1A2B3C4D';
const oneSegmentSiteLast = (r: { text: string; segments: number; fits: boolean }) => {
  expect(r.text.endsWith(' chinastorebdb.com')).toBe(true);
  expect(r.segments).toBe(1);
  expect(r.fits).toBe(true);
};

describe('SMS segment counting', () => {
  it('counts Bangla as UCS-2 with a 70-character single segment', () => {
    expect(smsInfo('অ'.repeat(70))).toMatchObject({ encoding: 'UCS-2', segments: 1 });
    expect(smsInfo('অ'.repeat(71))).toMatchObject({ encoding: 'UCS-2', segments: 2 });
  });
  it('counts plain English as GSM-7 with a 160-character single segment', () => {
    expect(smsInfo('a'.repeat(160))).toMatchObject({ encoding: 'GSM-7', segments: 1 });
    expect(smsInfo('a'.repeat(161)).segments).toBe(2);
  });
  it('treats the taka sign as Unicode, so English texts use Tk', () => {
    expect(smsInfo('৳').encoding).toBe('UCS-2');
    expect(advancePaymentSms({ orderNumber: '130', amount: 500, name: 'Rakib' }).encoding).toBe('GSM-7');
  });
});

describe('every SMS fits one segment and ends with chinastorebdb.com at maximum realistic values', () => {
  for (const lang of ['bn', 'en'] as const) {
    for (const status of ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled', 'returned']) {
      it(`${status} (${lang})`, () => {
        oneSegmentSiteLast(statusSms(status, lang, { name: lang === 'bn' ? longBn : longEn, orderNumber: '999999', trackingCode: code, trackingLink: `https://steadfast.com.bd/t/${code}` }));
        oneSegmentSiteLast(statusSms(status, 'en', { name: longBn, orderNumber: '999999', trackingCode: code }));
      });
    }
  }
  it('admin, payment, account and stock alerts', () => {
    oneSegmentSiteLast(adminOrderSms({ orderNumber: '999999', name: longBn, total: 999999, address: 'বাসা ১২, রোড ৫, মিরপুর ১০, ঢাকা '.repeat(5) }));
    oneSegmentSiteLast(adminOrderSms({ orderNumber: '999999', name: longBn, total: 999999, address: 'x', incomplete: true }));
    oneSegmentSiteLast(riskOrderSms({ orderNumber: '999999', name: longBn, phone: '01712345678', rating: 33, ok: 999, total: 3000 }));
    oneSegmentSiteLast(paymentFailedSms({ orderNumber: '999999', amount: 999999, name: longBn }));
    oneSegmentSiteLast(advancePaymentSms({ orderNumber: '999999', amount: 999999, name: longBn }));
    oneSegmentSiteLast(cooldownResetSms(longBn));
    oneSegmentSiteLast(otpSms('123456'));
    oneSegmentSiteLast(lowStockSms(true, Array.from({ length: 9 }, (_, i) => ({ name: `Zabely LuxeSteel Shoe Organizer Rack ${i} (Default)`, stock: i }))));
    oneSegmentSiteLast(testSms('bn'));
    oneSegmentSiteLast(testSms('en'));
  });
});

describe('essential values are kept, never cut', () => {
  it('keeps the order number, amount and a 20-character tracking code in Bangla', () => {
    expect(statusSms('shipped', 'bn', { orderNumber: '999999', trackingCode: code }).text).toContain(code);
    expect(paymentFailedSms({ orderNumber: '999999', amount: 999999 }).text).toContain('#999999 এর ৳999999');
  });
  it('drops the optional name whole instead of truncating it', () => {
    const text = statusSms('confirmed', 'bn', { name: longBn, orderNumber: '130' }).text;
    expect(text).not.toContain('মোহাম্মদ');
    expect(statusSms('confirmed', 'bn', { name: 'রাকিব', orderNumber: '130' }).text.startsWith('রাকিব, ')).toBe(true);
  });
  it('admin alert always keeps order number and total', () => {
    expect(adminOrderSms({ orderNumber: '999999', name: longBn, total: 999999, address: 'x'.repeat(136) }).text).toBe('New order! #999999 - BDT 999999 chinastorebdb.com');
  });
});
