import {beforeEach,describe,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({allowed:true,matching:true,invoke:vi.fn(async(..._args:unknown[])=>({data:{},error:null})),changed:undefined as (()=>void)|undefined}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{functions:{invoke:state.invoke}}}));
vi.mock('./metaConsent',()=>({advertisingAllowed:async()=>state.allowed,matchingChoice:()=>state.matching,currentMetaSession:()=>({capability:'a'.repeat(64),evidence:{matching:true}}),configureMetaConsent:vi.fn(),syncMetaConsent:vi.fn(),observeMetaConsent:(cb:()=>void)=>{state.changed=cb;return ()=>{};}}));
vi.mock('./metaPolicy',async load=>({...await load<typeof import('./metaPolicy')>(),productionUrl:(s:unknown)=>String(s).startsWith('https://chinastorebdb.com/')?String(s).split('?')[0]:'https://chinastorebdb.com/product/rack'}));
vi.mock('./metaPixelLoader',()=>({scheduleMetaPixelLoad:()=>()=>{}}));
const customer={name:'Mary Jane Smith',phone:'01712345678',address:'Synthetic street, Cumilla',shippingZone:'outside_dhaka'};
describe('browser matching precedes event dispatch',()=>{
 beforeEach(()=>{vi.resetModules();state.allowed=true;state.matching=true;state.invoke.mockClear();localStorage.clear();sessionStorage.clear();Reflect.deleteProperty(window,'__zbMetaEarly');});
 async function pixel(){const m=await import('./metaPixel');m.setMetaConfig({pixel_id:'1111111111111111',browser_pixel_enabled:true,server_capi_enabled:true,debug_enabled:false,phase2_enabled:true});return m;}
 it('valid submission initializes normalized matching BEFORE CheckoutFormComplete and OrderPlaced',async()=>{
  const p=await pixel();
  await p.trackMetaEvent('CheckoutFormComplete',{}, {eventId:'cfc_synthetic_123456',customer,eventSourceUrl:'https://chinastorebdb.com/product/rack'});
  await p.trackSavedOrder({orderId:'synthetic',orderNumber:'172',total:3499,customer,sourceUrl:'https://chinastorebdb.com/product/rack'});
  const q=window.fbq.queue;const init=q.findIndex(e=>e[0]==='init'&&(e[2] as Record<string,unknown>)?.ph==='8801712345678');
  expect(init).toBeGreaterThan(-1);
  expect(q[init][2]).toMatchObject({ph:'8801712345678',fn:'mary',ln:'smith',ct:'cumilla',st:'chattogram',country:'bd',external_id:expect.any(String)});
  expect(q.findIndex(e=>e[1]==='CheckoutFormComplete')).toBeGreaterThan(init);
  expect(q.findIndex(e=>e[1]==='OrderPlaced')).toBeGreaterThan(init);
  const body=state.invoke.mock.calls[0]?.[1] as unknown as {body:Record<string,unknown>};
  expect(body.body).toMatchObject({event_id:'cfc_synthetic_123456',matching_fields:{ph:'8801712345678',ct:'cumilla'},event_source_url:'https://chinastorebdb.com/product/rack'});
  expect(state.invoke).toHaveBeenCalledTimes(1); // server OrderPlaced belongs only to durable outbox
 });
 it('returning customer hashes initialize ViewContent, AddToCart and InitiateCheckout',async()=>{
  const {hashFields,storeMatching,normalizeCustomer}=await import('./metaBrowserMatching');const hashes=await hashFields({...normalizeCustomer(customer),external_id:'synthetic-visitor'});storeMatching(hashes);
  const p=await pixel();for(const n of ['ViewContent','AddToCart','InitiateCheckout'])await p.trackMetaEvent(n);
  expect(window.fbq.queue.find(e=>e[0]==='init'&&(e[2] as Record<string,unknown>)?.ph===hashes.ph)?.[2]).toEqual(hashes);
  for(const call of state.invoke.mock.calls)expect((call[1] as unknown as {body:{hashed_matching:unknown}}).body.hashed_matching).toEqual(hashes);
 });
 it('new visitors and matching refusal do not initialize contact fields',async()=>{
  const p=await pixel();state.matching=false;await p.trackMetaEvent('CheckoutFormComplete',{}, {customer});
  expect(window.fbq.queue.filter(e=>e[0]==='init').every(e=>!('ph' in (e[2] as Record<string,unknown>)))).toBe(true);
 });
 it('tracking exceptions are swallowed without propagating into checkout',async()=>{
  const p=await pixel();state.invoke.mockRejectedValueOnce(new Error('synthetic failure'));
  await expect(p.trackMetaEvent('CheckoutFormComplete',{}, {customer})).resolves.toBe(true);
 });
 it('withdrawal stops browser events with retained init data and clears device matching',async()=>{
  const p=await pixel();await p.trackMetaEvent('CheckoutFormComplete',{}, {customer});
  state.matching=false;state.changed?.();await p.trackMetaEvent('ViewContent',{}, {eventId:'after-withdrawal'});
  expect(window.fbq.queue.some(e=>e[1]==='ViewContent'&&(e[3] as {eventID?:string})?.eventID==='after-withdrawal')).toBe(false);
  expect(localStorage.getItem('zb_meta_match_v1')).toBeNull();
 });
});