import {describe,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({invoke:vi.fn(async(..._args:unknown[])=>({data:{},error:null}))}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{functions:{invoke:state.invoke}}}));
vi.mock('./metaConsent',()=>({advertisingAllowed:async()=>true,matchingChoice:()=>true,currentMetaSession:()=>null,configureMetaConsent:vi.fn(),observeMetaConsent:()=>()=>{},syncMetaConsent:vi.fn()}));
vi.mock('./metaPolicy',async load=>({...await load<typeof import('./metaPolicy')>(),productionUrl:()=> 'https://chinastorebdb.com/product/x'}));
vi.mock('./metaPixelLoader',()=>({scheduleMetaPixelLoad:()=>()=>{}}));

// The product page renders on its first frame (product in the page HTML), before the tracking settings
// arrive. ViewContent asked for then must wait for them, not be dropped (Dec 2026: ads showed landing page
// views without ViewContent).
describe('events asked for before the tracking settings arrive', () => {
  it('ViewContent waits and is sent once the settings are known', async () => {
    const p = await import('./metaPixel');
    const sent = p.trackMetaEvent('ViewContent', { content_ids: ['x'], value: 2999, currency: 'BDT' }, { eventId: 'vc_1' });
    await new Promise((r) => setTimeout(r, 20));
    expect(state.invoke).not.toHaveBeenCalled();
    p.setMetaConfig({ pixel_id: '1111111111111111', browser_pixel_enabled: true, server_capi_enabled: true, debug_enabled: false } as never);
    expect(await sent).toBe(true);
    const body = (state.invoke.mock.calls[0]?.[1] as { body: Record<string, unknown> }).body;
    expect(body).toMatchObject({ event_name: 'ViewContent', event_id: 'vc_1' });
    expect(window.fbq.queue.some((c) => c[1] === 'ViewContent')).toBe(true);
  });
});
