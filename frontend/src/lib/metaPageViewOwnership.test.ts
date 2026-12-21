import {beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const state=vi.hoisted(()=>({invoke:vi.fn(async(..._args:unknown[])=>({data:{},error:null}))}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{functions:{invoke:state.invoke}}}));
vi.mock('./metaConsent',()=>({advertisingAllowed:async()=>true,matchingChoice:()=>true,currentMetaSession:()=>null,configureMetaConsent:vi.fn(),observeMetaConsent:()=>()=>{},syncMetaConsent:vi.fn()}));
vi.mock('./metaPolicy',async load=>({...await load<typeof import('./metaPolicy')>(),productionUrl:()=> 'https://chinastorebdb.com/order-success'}));
vi.mock('./metaPixelLoader',()=>({scheduleMetaPixelLoad:()=>()=>{}}));
const script=readFileSync('index.html','utf8').split('/* Early Meta Pixel:')[1]?.split('</script>')[0];
if(!script)throw new Error('Early Pixel loader absent');
const earlyScript='/* Early Meta Pixel:'+script;
type Early={fired:boolean;claimed:boolean;pageViewId:string;path:string;pixel:string;serverSent?:boolean;view?:{id:string;sent:boolean}|null};
const relays:Array<Record<string,unknown>>=[];
function early(){
 let finish:((value:Response)=>void)|undefined;
 const fakeDocument={cookie:'',createElement:()=>({dataset:{}}),getElementsByTagName:()=>[{parentNode:{insertBefore:()=>{}}}]};
 const scope:Record<string,unknown>={window,document:fakeDocument,location:{hostname:'chinastorebdb.com',protocol:'https:',pathname:location.pathname,search:'?fbclid=test123&utm_campaign=c1&phone=1',href:'https://chinastorebdb.com'+location.pathname+'?fbclid=test123&utm_campaign=c1&phone=1'},navigator:{userAgent:'test'},localStorage,sessionStorage,setTimeout,Promise,crypto,URL,URLSearchParams,Date,Math,JSON,encodeURIComponent,fetch:(url:string,init?:{body?:string})=>{if(url.includes('ipify'))return Promise.resolve(new Response('{"ip":"2400:c600:1:2::3"}'));if(url==='/cdn-cgi/trace')return new Promise<Response>(resolve=>{finish=resolve;});relays.push(JSON.parse(init?.body||'{}'));return Promise.resolve(new Response('{}'));}};
 // fbq is a window alias in a real browser, while this VM has its own globals.
 Object.defineProperty(scope,'fbq',{get:()=>window.fbq});
 runInNewContext(earlyScript,scope);
 const e=(window as unknown as {__zbMetaEarly:Early}).__zbMetaEarly;
 const release=async()=>{finish?.(new Response('h=chinastorebdb.com\nloc=BD\n'));await Promise.resolve();await Promise.resolve();await Promise.resolve();};
 return {e,release};
}
beforeEach(()=>{relays.length=0;(window as unknown as {__zbPixel?:string}).__zbPixel='1111111111111111';Reflect.deleteProperty(window,'__zbView');Reflect.deleteProperty(window,'__zbGeo');vi.resetModules();localStorage.clear();sessionStorage.clear();state.invoke.mockClear();Reflect.deleteProperty(window,'__zbMetaEarly');Reflect.deleteProperty(window,'fbq');Reflect.deleteProperty(window,'_fbq');});
async function setup(){const p=await import('./metaPixel');p.setMetaConfig({pixel_id:'1111111111111111',browser_pixel_enabled:true,server_capi_enabled:true,debug_enabled:false});return p;}
describe('one browser/server PageView pair per navigation',()=>{
 it('stays silent when the server wrote no Pixel into the page (browser Pixel off or a static page)',()=>{
  Reflect.deleteProperty(window,'__zbPixel');
  const {e}=early();
  expect(e).toBeUndefined();expect(window.fbq).toBeUndefined();expect(relays).toHaveLength(0);
 });
 it('claims a pending early loader before the router sends, preventing a late duplicate',async()=>{
  const {e,release}=early();const p=await setup();p.trackNavigation('success-1');p.trackNavigation('success-1');expect(e.claimed).toBe(true);
  await vi.waitFor(()=>expect(state.invoke).toHaveBeenCalledTimes(1));await release();
  expect(e.fired).toBe(false);
  const browser=window.fbq.queue.filter(call=>call[1]==='PageView');expect(browser).toHaveLength(1);
  const body=(state.invoke.mock.calls[0]?.[1] as {body:Record<string,unknown>}).body;
  expect(body.event_id).toBe((browser[0][3] as {eventID:string}).eventID);expect(body.event_source_url).toBe('https://chinastorebdb.com/order-success');
 });
 it('adopts an already-fired early event and sends only its same-ID server partner',async()=>{
  const {e,release}=early();await release();await vi.waitFor(()=>expect(e.fired).toBe(true));
  // The snippet sent the server copy itself (same ID); the router sends nothing more for this landing.
  expect(e.serverSent).toBe(true);
  await vi.waitFor(()=>expect(relays.length).toBeGreaterThan(0));
  expect(relays[0].client_ip_hint).toBe('2400:c600:1:2::3');
  expect(relays.filter(r=>r.event_name==='PageView').map(r=>r.event_id)).toEqual([e.pageViewId]);
  expect(relays[0].event_source_url).toBe('https://chinastorebdb.com'+location.pathname+'?fbclid=test123&utm_campaign=c1');
  expect((relays[0].user_data as Record<string,unknown>).fbc).toMatch(/^fb\.1\.\d+\.test123$/);
  const p=await setup();p.trackNavigation('early-1');p.trackNavigation('early-1');await new Promise(r=>setTimeout(r,50));
  expect(state.invoke).not.toHaveBeenCalled();
  expect(window.fbq.queue.filter(call=>call[1]==='PageView')).toHaveLength(1);
 });
 it('sends ViewContent from the snippet on a product landing, once, and the page then skips it',async()=>{
  (window as unknown as {__zbView:unknown}).__zbView={id:'p-1',name:'Rack',price:2999,path:location.pathname};
  (window as unknown as {__zbGeo:string}).__zbGeo='BD';
  const {e}=early();
  expect(e.fired).toBe(true);
  const vc=window.fbq.queue.filter(call=>call[1]==='ViewContent');expect(vc).toHaveLength(1);
  expect(vc[0][2]).toMatchObject({content_ids:['p-1'],content_type:'product',value:2999,currency:'BDT'});
  await vi.waitFor(()=>expect(relays.filter(r=>r.event_name==='ViewContent')).toHaveLength(1));
  const relayed=relays.filter(r=>r.event_name==='ViewContent');
  expect(relayed[0].event_id).toBe((vc[0][3] as {eventID:string}).eventID);
  const p=await setup();
  expect(p.claimEarlyProductView('p-2')).toBe(false);
  expect(p.claimEarlyProductView('p-1')).toBe(true);
  expect(p.claimEarlyProductView('p-1')).toBe(false); // a later view of the same product is sent by the page
 });
 it.each(['ViewContent','InitiateCheckout','CheckoutFormComplete'])('keeps %s event names, IDs and stable identifiers on both copies',async name=>{
  const p=await setup();await p.trackMetaEvent(name,{}, {eventId:'complete_synthetic',customer:{name:'Mary Jane Smith',phone:'01712345678',address:'Cumilla'}});
  const body=(state.invoke.mock.calls[0]?.[1] as {body:Record<string,unknown>;}).body;
  expect(body).toMatchObject({event_name:name,event_id:'complete_synthetic',user_data:{ph:'8801712345678',ct:'cumilla',external_id:expect.any(String),fbp:expect.any(String)}});
  expect(window.fbq.queue.find(call=>call[1]===name)?.[3]).toEqual({eventID:'complete_synthetic'});
  const init=window.fbq.queue.find(call=>call[0]==='init'&&(call[2] as Record<string,unknown>).ph==='8801712345678');
  expect((init?.[2] as Record<string,unknown>).external_id).toBe((body.user_data as Record<string,unknown>).external_id);
  expect(Math.abs(Date.now()/1000-Number(body.event_time))).toBeLessThan(3);
 });
});