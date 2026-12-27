import {supabase} from '@/integrations/supabase/client';
import {advertisingAllowed,matchingChoice,currentMetaSession,configureMetaConsent,observeMetaConsent,syncMetaConsent} from './metaConsent';
import {BROWSER_EVENTS,productionUrl,safeCustomData} from './metaPolicy';
import {scheduleMetaPixelLoad} from './metaPixelLoader';
import {normalizeCustomer,readStoredMatching,hashFields,storeMatching,clearStoredMatching,type CheckoutCustomer} from './metaBrowserMatching';
import {visitorContext,clearVisitorContext} from './metaVisitorContext';
import {clientIpHintSettled,clientIpHintWithin,knownClientIpHint} from './clientIpHint';
export const META_STANDARD_EVENTS=['PageView','ViewContent','Search','AddToCart','InitiateCheckout','Subscribe'] as const;
export interface MetaTrackingPublicConfig {pixel_id:string;browser_pixel_enabled:boolean;server_capi_enabled:boolean;debug_enabled:boolean;site_url?:string;phase2_enabled?:boolean;extra_pixel_ids?:string[];}
export interface TrackEventOptions {eventSourceUrl?:string;eventId?:string;serverOnly?:boolean;customer?:CheckoutCustomer;}
type Fbq=((...args:unknown[])=>void)&{callMethod?:(...args:unknown[])=>void;queue:unknown[][];push?:Fbq;loaded:boolean;version:string};
declare global {interface Window {fbq:Fbq;_fbq:Fbq;}}
let config:MetaTrackingPublicConfig|null=null;
let initialized=false;
let initializing:Promise<void>|null=null;
let cancelPixelLoad:(()=>void)|undefined;
let pixelScriptInserted=false;
let pixelLoadGeneration=0;
let pixelQueue:Fbq|undefined;
let submittedMatching:Record<string,string>|null=null;
let appliedMatching='';
let matchingGeneration=0;
let browserMatchingRevoked=false;
/** Additional Pixels: initialized next to the main one, so every fbq('track') also reaches them (same eventID). */
function extraIds():string[]{return (config?.extra_pixel_ids||[]).filter((x)=>/^\d{5,30}$/.test(x)&&x!==config?.pixel_id).slice(0,5);}
function initExtras(n:Fbq,matching:Record<string,unknown>){for(const x of extraIds()){n('set','autoConfig',false,x);n('init',x,matching,{agent:'lovable'});}}
function captureMatching(customer?:CheckoutCustomer){
 if(customer&&matchingChoice())submittedMatching=normalizeCustomer(customer);
}
function eventMatching():Record<string,unknown>{
 if(!matchingChoice())return {};
 return submittedMatching?{matching_fields:{...submittedMatching,external_id:visitorContext().external_id}}:{hashed_matching:readStoredMatching()||{}};
}
function initializeMatching(){
 if(!matchingChoice()||!initialized||!config?.browser_pixel_enabled||browserMatchingRevoked)return;
 const values=submittedMatching?{...submittedMatching,external_id:visitorContext().external_id}:readStoredMatching();
 if(!values||!Object.keys(values).length)return;
 const signature=JSON.stringify(values);if(signature===appliedMatching)return;
 window.fbq('init',config.pixel_id,values,{agent:'lovable'});for(const x of extraIds())window.fbq('init',x,values,{agent:'lovable'});appliedMatching=signature;
}
/** Called only after successful saving, detached from the order result. Persist hashes, never plain customer fields. */
export async function rememberCompletedCustomer(customer:CheckoutCustomer){
 try{
  if(!await advertisingAllowed()||!matchingChoice())return;
  const generation=matchingGeneration;
  const plain={...normalizeCustomer(customer),external_id:String(visitorContext().external_id||'')};
  const hashes=await hashFields(plain);
  if(generation===matchingGeneration&&await advertisingAllowed()&&matchingChoice())storeMatching(hashes);
 }catch{console.warn('Meta matching persistence unavailable');}
}
// Own one queue for the page. Restore the global aliases before handing
// control to Meta, without discarding events or initializing a second pixel.
function ensurePixelQueue():Fbq{
 if(!pixelQueue){
  const n=((...args:unknown[])=>{if(n.callMethod)n.callMethod.apply(n,args);else n.queue.push(args);}) as Fbq;
  n.queue=[];n.push=n;n.loaded=true;n.version='2.0';
  (n as unknown as Record<string,unknown>).disablePushState=true;
  (n as unknown as Record<string,unknown>).allowDuplicatePageViews=false;
  pixelQueue=n;
 }
 window.fbq=pixelQueue;window._fbq=pixelQueue;
 return pixelQueue;
}
function cancelDeferredPixel(){pixelLoadGeneration++;cancelPixelLoad?.();cancelPixelLoad=undefined;}
let observer: (()=>void)|undefined;
export function isAdminPath(){return /^\/admin(?:\/|$)/.test(window.location.pathname);}
// Events asked for before the tracking settings arrived (the product page now renders on its first frame,
// before the settings request returns): they wait here, briefly, instead of being dropped.
const CONFIG_WAIT_MS=15_000;
let configWaiters:Array<()=>void>=[];
function waitForConfig():Promise<boolean>{
 if(config)return Promise.resolve(true);
 return new Promise((resolve)=>{
  const done=()=>{clearTimeout(t);resolve(!!config);};
  const t=setTimeout(()=>{configWaiters=configWaiters.filter((w)=>w!==done);resolve(false);},CONFIG_WAIT_MS);
  configWaiters.push(done);
 });
}
export function setMetaConfig(value:MetaTrackingPublicConfig|null){
 config=value;
 if(value){const w=configWaiters;configWaiters=[];for(const f of w)f();}configureMetaConsent(value?.phase2_enabled===true||value?.browser_pixel_enabled===true,value?.phase2_enabled===true);
 try{if(value)value.browser_pixel_enabled?localStorage.removeItem('zb_meta_pixel_off'):localStorage.setItem('zb_meta_pixel_off','1');}catch{/* optional */}
 if(!value?.browser_pixel_enabled){cancelDeferredPixel();}
 if(!observer)observer=observeMetaConsent(()=>{
  cancelDeferredPixel();
  if(!matchingChoice()){
   matchingGeneration++;submittedMatching=null;clearStoredMatching(false);clearVisitorContext();
   // Meta retains init identifiers: suppress browser hits until a fresh page instance,
   // rather than pretending empty re-init erases previously accepted matching.
   if(appliedMatching)browserMatchingRevoked=true;
  }
  if(window.fbq){window.fbq.queue=[];window.fbq('consent','revoke');}
  // A fresh "Accept" re-grants and records the current page view once.
  if(navigation)trackNavigation(navigation);
 });
}
function deferPixelScript(pixelId:string){
 if(pixelScriptInserted||cancelPixelLoad)return;
 const generation=pixelLoadGeneration;
 cancelPixelLoad=scheduleMetaPixelLoad(async()=>{
  cancelPixelLoad=undefined;
  // Recheck consent, configuration and navigation after the deferred wait.
  if(!config?.browser_pixel_enabled||config.pixel_id!==pixelId||!productionUrl(window.location.href)||!await advertisingAllowed())return;
  if(generation!==pixelLoadGeneration||pixelScriptInserted||!config?.browser_pixel_enabled||config.pixel_id!==pixelId||!productionUrl(window.location.href))return;
  ensurePixelQueue(); // Must be synchronous, before appendChild can execute fbevents.js.
  const script=document.createElement('script');script.async=true;script.src='https://connect.facebook.net/en_US/fbevents.js';script.dataset.fbPixel='true';
  document.head.appendChild(script);pixelScriptInserted=true;
 });
}
async function initializePixel(pixelId:string){
 if(!config?.browser_pixel_enabled||!await advertisingAllowed()||!/^\d{5,30}$/.test(pixelId)||!productionUrl(window.location.href))return;
 const early=(window as unknown as {__zbMetaEarly?:{pixel:string;fired:boolean}}).__zbMetaEarly;
 if(!initialized&&early?.fired&&early.pixel===pixelId&&window.fbq){pixelQueue=window.fbq;initialized=true;pixelScriptInserted=true;
  // the early script started the Pixels the server listed; start any it did not have
  const done=(window as unknown as {__zbPixels?:unknown}).__zbPixels;const had=Array.isArray(done)?done.map(String):[];
  for(const x of extraIds())if(!had.includes(x)){window.fbq('set','autoConfig',false,x);window.fbq('init',x,{external_id:visitorContext().external_id},{agent:'lovable'});}
  return;}
 if(initialized){ensurePixelQueue()('consent','grant');deferPixelScript(pixelId);return;}
 const n=ensurePixelQueue();
 // Our router sends each PageView (shared ID with the server copy); Meta's automatic
 // history-change PageViews (ob3_… IDs) would have no server twin and count twice.
 n('consent','grant');n('set','autoConfig',false,pixelId);n('init',pixelId,{external_id:visitorContext().external_id}, {agent:'lovable'});
 initExtras(n,{external_id:visitorContext().external_id});
 // Preserve immediate event queueing and server dispatch; defer only the download.
 if(!await advertisingAllowed()){n.queue=[];return;}
 initialized=true;deferPixelScript(pixelId);
}
export async function initMetaPixel(pixelId:string){
 if(initializing)return initializing;
 initializing=initializePixel(pixelId).finally(()=>{initializing=null;});return initializing;
}
export function metaCommand(name:string){return (META_STANDARD_EVENTS as readonly string[]).includes(name)?'track':'trackCustom';}
export async function trackMetaEvent(name:string,data:Record<string,unknown>={},options:TrackEventOptions={}):Promise<boolean>{
 try{
 const source=productionUrl(options.eventSourceUrl||window.location.href);
 if(!source||!BROWSER_EVENTS.includes(name as typeof BROWSER_EVENTS[number])||!await waitForConfig()||!config||!await advertisingAllowed())return false;
 captureMatching(options.customer);
 const id=options.eventId||crypto.randomUUID();
 await initMetaPixel(config.pixel_id);
 if(!await advertisingAllowed()||!productionUrl(window.location.href))return false;
 const custom=safeCustomData(data);
 const eventTime=Math.floor(Date.now()/1000);
 initializeMatching();
 if(config.browser_pixel_enabled&&initialized&&!options.serverOnly&&!browserMatchingRevoked)window.fbq(metaCommand(name),name,custom,{eventID:id});
 const session=currentMetaSession();
 const browserSent=config.browser_pixel_enabled&&initialized&&!options.serverOnly&&!browserMatchingRevoked;
 if(config.server_capi_enabled&&(name!=='PageView'||browserSent||options.serverOnly||!config.browser_pixel_enabled)){
  // Same event_id as the browser pixel so Meta deduplicates; consent already checked above.
  const headers=config.phase2_enabled&&session?.evidence.matching?{'x-meta-capability':session.capability}:undefined;
  // The phone's IPv6 goes with the server copy (the Pixel copy above is already sent and never waits). Waits for the lookup
  // only until it has answered once this session; a phone with no IPv6, or a lookup that failed, costs at most 1.2 s once.
  const ipHint=knownClientIpHint()??(clientIpHintSettled()?null:await clientIpHintWithin(1200));
  await supabase.functions.invoke('meta-capi',{headers,body:{...(ipHint?{client_ip_hint:ipHint}:{}),event_name:name,event_id:id,event_time:eventTime,event_source_url:source,client_user_agent:navigator.userAgent,user_data:{...browserIds(),...(matchingChoice()?submittedMatching||{}:{})},...eventMatching(),custom_data:custom}}).catch(()=>{console.warn('Meta event delivery unavailable');});
 }
 return true;
 }catch{console.warn('Meta event unavailable');return false;}
}
/** For page-view events that must not be lost: if the first attempt could not send (settings or consent not ready yet), try once more shortly after, with the same event ID so Meta never counts it twice. */
export async function trackMetaEventOnce(name:string,data:Record<string,unknown>={},options:TrackEventOptions={}):Promise<boolean>{
 const eventId=options.eventId||crypto.randomUUID(),url=window.location.pathname;
 if(await trackMetaEvent(name,data,{...options,eventId}))return true;
 await new Promise(r=>setTimeout(r,2500));
 return window.location.pathname===url?trackMetaEvent(name,data,{...options,eventId}):false;
}
const orders=new Set<string>();
/** OrderPlaced after the order is saved: browser + server copy share event_id order_<id>; value is the server total. */
export async function trackSavedOrder(order:{orderId:string;orderNumber?:string;total:number;contentIds?:string[];numItems?:number;sourceUrl?:string;customer?:CheckoutCustomer;serverOwned?:boolean;purchase?:boolean}){
 try{
  const source=productionUrl(order.sourceUrl||window.location.href);
  if(!source||!await waitForConfig()||!config||orders.has(order.orderId)||!Number.isFinite(order.total)||!await advertisingAllowed())return;
  captureMatching(order.customer);
  const id=`order_${order.orderId}`;
  try{const done=JSON.parse(sessionStorage.getItem('zb_meta_orders')||'[]') as string[];if(done.includes(id))return;sessionStorage.setItem('zb_meta_orders',JSON.stringify([...done,id].slice(-20)));}catch{/* memory guard below */}
  orders.add(order.orderId);
  await initMetaPixel(config.pixel_id);
  if(!await advertisingAllowed()||!productionUrl(window.location.href))return;
  initializeMatching();
  const custom={order_id:order.orderNumber||order.orderId,value:order.total,currency:'BDT',content_ids:order.contentIds||[],num_items:order.numItems||0,content_type:'product'};
  if(config.browser_pixel_enabled&&initialized&&!browserMatchingRevoked)window.fbq('trackCustom','OrderPlaced',custom,{eventID:id});
  // Manual Purchase control off: the browser copy of Purchase; the server sends the same event id.
  if(order.purchase&&config.browser_pixel_enabled&&initialized&&!browserMatchingRevoked)window.fbq('track','Purchase',custom,{eventID:`purchase_${order.orderId}`});
  // One server copy only: Phase 2's outbox or place-order (serverOwned) sends it; the page is the fallback.
  if(config.server_capi_enabled&&!config.phase2_enabled&&!order.serverOwned)await supabase.functions.invoke('meta-capi',{body:{event_name:'OrderPlaced',event_id:id,event_time:Math.floor(Date.now()/1000),event_source_url:source,client_user_agent:navigator.userAgent,user_data:{...browserIds(),...(matchingChoice()?submittedMatching||{}:{})},...eventMatching(),custom_data:custom}}).catch(()=>{console.warn('Meta order event delivery unavailable');});
 }catch{console.warn('Meta order event unavailable');}
}
/** Unhashed browser identifiers: _fbp/_fbc when present, else fbc built from the saved click (click time, not send time). */
export function browserIds():Record<string,string>{
 const out:Record<string,string>={};
 try{
  for(const [k,v] of Object.entries(visitorContext()))if(typeof v==='string')out[k]=v;
 }catch{/* optional */}
 return out;
}
let navigation:string|undefined,sentNavigation:string|undefined,inflightNavigation:string|undefined;
// One PageView per navigation; a page viewed before consent is recorded once consent is given.
let earlyUsed=false;
type EarlyMeta={pageViewId:string;path:string;fired:boolean;claimed?:boolean;serverSent?:boolean;view?:{id:string;productId:string;path:string;sent:boolean;claimed:boolean}|null};
const earlyMeta=()=>(window as unknown as {__zbMetaEarly?:EarlyMeta}).__zbMetaEarly;
export function trackNavigation(key:string){
 navigation=key;if(sentNavigation===key||inflightNavigation===key)return;
 const early=earlyMeta();
 // Claim synchronously, before region/config promises settle. An early loader still
 // waiting on its lookup must not fire a second browser PageView after React does.
 if(early&&!early.fired)early.claimed=true;
 const reuse=!earlyUsed&&early?.fired&&early.path===window.location.pathname;
 if(reuse)earlyUsed=true;
 // The HTML snippet already sent this landing PageView, browser and server copy (same ID).
 if(reuse&&early?.serverSent){sentNavigation=key;return;}
 inflightNavigation=key;
 void trackMetaEvent('PageView',{},reuse&&early?{eventId:early.pageViewId,serverOnly:true}:{}).then(ok=>{if(ok)sentNavigation=key;}).finally(()=>{if(inflightNavigation===key)inflightNavigation=undefined;});
}
/** True when the HTML snippet already sent ViewContent (browser + server) for this landing on this product; claims it once. */
export function claimEarlyProductView(productId:string):boolean{
 const v=earlyMeta()?.view;
 if(!v||!v.sent||v.claimed||v.productId!==productId||v.path!==window.location.pathname)return false;
 v.claimed=true;return true;
}
export {syncMetaConsent};
// Operational WhatsApp formatting only; this does not transmit to Meta.
export function normalizeBdPhone(raw:string):string {
 const digits=raw.replace(/\D/g,'');
 if(digits.startsWith('880'))return digits;
 if(digits.startsWith('0'))return '880'+digits.slice(1);
 if(digits.startsWith('1'))return '880'+digits;
 return digits;
}
