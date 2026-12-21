import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  allowed: true,
  gate: undefined as Promise<boolean> | undefined,
  source: 'https://chinastorebdb.com/product/test' as string | null,
  load: undefined as (() => Promise<void>) | undefined,
  consentChanged: undefined as (() => void) | undefined,
  invoke: vi.fn(async () => ({ data: {}, error: null })),
  cancel: vi.fn(),
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: mocks.invoke } } }));
vi.mock('./metaConsent', () => ({
  advertisingAllowed: async () => mocks.gate ?? mocks.allowed,
  configureMetaConsent: vi.fn(), currentMetaSession: () => null, syncMetaConsent: vi.fn(),
  matchingChoice: () => false,
  observeMetaConsent: (cb: () => void) => { mocks.consentChanged = cb; return () => {}; },
}));
vi.mock('./metaPolicy', async importOriginal => ({
  ...await importOriginal<typeof import('./metaPolicy')>(), productionUrl: () => mocks.source,
}));
vi.mock('./metaPixelLoader', () => ({ scheduleMetaPixelLoad: (cb: () => Promise<void>) => {
  mocks.load = cb; return mocks.cancel;
} }));

describe('Deferred Meta download preserves tracking rules', () => {
  beforeEach(() => {
    vi.resetModules(); vi.clearAllMocks(); mocks.allowed = true; mocks.gate = undefined;
    mocks.source = 'https://chinastorebdb.com/product/test'; mocks.load = undefined;
    document.querySelectorAll('[data-fb-pixel]').forEach(s => s.remove());
  });
  afterEach(() => { document.querySelectorAll('[data-fb-pixel]').forEach(s => s.remove()); });
  async function setup() {
    const pixel = await import('./metaPixel');
    pixel.setMetaConfig({ pixel_id: '1234567890', browser_pixel_enabled: true, server_capi_enabled: true, debug_enabled: false });
    return pixel;
  }
  it('queues events immediately and sends the same server ID without waiting for the script', async () => {
    const pixel = await setup();
    await pixel.trackMetaEvent('ViewContent', { content_ids: ['item-1'] }, { eventId: 'view-1' });
    expect(document.querySelector('[data-fb-pixel]')).toBeNull();
    expect(window.fbq.queue).toContainEqual(['track', 'ViewContent', expect.any(Object), { eventID: 'view-1' }]);
    expect(mocks.invoke).toHaveBeenCalledWith('meta-capi', expect.objectContaining({ body: expect.objectContaining({ event_name: 'ViewContent', event_id: 'view-1' }) }));
    await mocks.load?.();
    expect(document.querySelectorAll('[data-fb-pixel]')).toHaveLength(1);
    await pixel.trackMetaEvent('AddToCart', {}, { eventId: 'cart-1' });
    expect(document.querySelectorAll('[data-fb-pixel]')).toHaveLength(1);
  });
  it('does not load or report events without advertising consent', async () => {
    const pixel = await setup(); mocks.allowed = false;
    expect(await pixel.trackMetaEvent('PageView')).toBe(false);
    expect(mocks.load).toBeUndefined(); expect(mocks.invoke).not.toHaveBeenCalled();
  });
  it('restores the original queued global synchronously before script insertion', async () => {
    const pixel = await setup();
    await pixel.trackMetaEvent('ViewContent', {}, { eventId: 'view-global-1' });
    const queue = window.fbq;
    Reflect.deleteProperty(window, 'fbq');
    Reflect.deleteProperty(window, '_fbq');
    const append = document.head.appendChild.bind(document.head);
    const spy = vi.spyOn(document.head, 'appendChild').mockImplementation(node => {
      expect(window.fbq).toBe(queue);
      expect(window._fbq).toBe(queue);
      expect(queue.queue).toContainEqual(['track', 'ViewContent', { content_ids: [], content_type: 'product' }, { eventID: 'view-global-1' }]);
      return append(node);
    });
    try { await mocks.load?.(); } finally { spy.mockRestore(); }
    expect(queue.queue.filter(e => e[0] === 'init')).toHaveLength(1);
    expect(document.querySelectorAll('[data-fb-pixel]')).toHaveLength(1);
  });
  it('rechecks consent and clears queued events after withdrawal', async () => {
    const pixel = await setup(); await pixel.trackMetaEvent('PageView', {}, { eventId: 'page-1' });
    mocks.allowed = false; mocks.consentChanged?.(); await mocks.load?.();
    expect(mocks.cancel).toHaveBeenCalled();
    expect(document.querySelector('[data-fb-pixel]')).toBeNull();
    expect(window.fbq.queue).not.toContainEqual(['track', 'PageView', expect.anything(), { eventID: 'page-1' }]);
  });
  it('does not insert a deferred script after navigation to a non-public page', async () => {
    const pixel = await setup(); await pixel.trackMetaEvent('PageView');
    mocks.source = null; await mocks.load?.();
    expect(document.querySelector('[data-fb-pixel]')).toBeNull();
  });
  it('fences withdrawal while the deferred consent check is still resolving', async () => {
    const pixel = await setup(); await pixel.trackMetaEvent('PageView');
    let resolve: ((allowed: boolean) => void) | undefined;
    mocks.gate = new Promise<boolean>(done => { resolve = done; });
    const loading = mocks.load?.();
    mocks.allowed = false; mocks.consentChanged?.(); resolve?.(true);
    await loading;
    expect(document.querySelector('[data-fb-pixel]')).toBeNull();
  });
  it('does not insert the script after the browser pixel is disabled', async () => {
    const pixel = await setup(); await pixel.trackMetaEvent('PageView');
    pixel.setMetaConfig(null); await mocks.load?.();
    expect(document.querySelector('[data-fb-pixel]')).toBeNull();
  });
  it('never creates a browser Purchase and preserves authoritative OrderPlaced identity', async () => {
    const pixel = await setup();
    expect(await pixel.trackMetaEvent('Purchase', {}, { eventId: 'purchase-order-1' })).toBe(false);
    expect(mocks.invoke).not.toHaveBeenCalled();
    await pixel.trackSavedOrder({ orderId: 'order-1', orderNumber: '172', total: 3499 });
    await pixel.trackSavedOrder({ orderId: 'order-1', orderNumber: '172', total: 3499 });
    expect(window.fbq.queue.filter(e => e[1] === 'OrderPlaced')).toEqual([
      ['trackCustom', 'OrderPlaced', expect.objectContaining({ value: 3499 }), { eventID: 'order_order-1' }],
    ]);
  });
  it('sends one browser Pixel OrderPlaced but no second server copy when place-order owns it', async () => {
    const pixel = await setup();
    await pixel.trackSavedOrder({ orderId: 'order-2', orderNumber: '173', total: 3499, serverOwned: true });
    expect(window.fbq.queue.filter(e => e[1] === 'OrderPlaced')).toEqual([
      ['trackCustom', 'OrderPlaced', expect.objectContaining({ value: 3499 }), { eventID: 'order_order-2' }],
    ]);
    expect(mocks.invoke).not.toHaveBeenCalledWith('meta-capi', expect.anything());
  });
  it('keeps the page server copy when place-order did not send one', async () => {
    const pixel = await setup();
    await pixel.trackSavedOrder({ orderId: 'order-3', orderNumber: '174', total: 3499 });
    const sent = mocks.invoke.mock.calls.filter(c => (c as unknown[])[0] === 'meta-capi');
    expect(sent).toHaveLength(1);
    expect((sent[0] as unknown as [string, { body: { event_name: string; event_id: string } }])[1].body).toMatchObject({ event_name: 'OrderPlaced', event_id: 'order_order-3' });
  });
});