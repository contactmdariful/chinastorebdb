import { canTrack, readChoice, onConsentChange, saveChoices, isBangladeshVisitor } from './consent';
import { productionUrl, NOTICE_VERSION, canSend, type ConsentEvidence } from './metaPolicy';
import { supabase } from '@/integrations/supabase/client';
import {normalizeCustomer,type CheckoutCustomer} from './metaBrowserMatching';
import {visitorContext} from './metaVisitorContext';
import {knownClientIpHint} from './clientIpHint';
const KEY='zabely_meta_consent_v2';
export interface ConsentSession { capability:string; evidence:ConsentEvidence }
let session:ConsentSession|null=null;
let generation=0;
let pending:Promise<ConsentSession|null>|null=null;
let matching=false;
let enabled=false;
// Server consent sessions need the staged meta-consent function (Phase 2). Until it is live,
// the browser Pixel follows the visitor's local, region-aware advertising choice.
let serverConsent=true;
let synchronized=false;
let requestedMatching:boolean|undefined;
let savingLocalChoice=false;
// Last resolved local-mode answer, so the synchronous checkout snapshot needs no region request.
let localAllowed=false;
let localBangladesh=false;
const MATCH_CHOICE_KEY='zb_meta_matching_choice_v1';
function localMatchingPreference():boolean|undefined{
 try{const value=JSON.parse(localStorage.getItem(MATCH_CHOICE_KEY)||'null');if(typeof value==='boolean')return value;}catch{}
 return requestedMatching??readSession()?.evidence.matching;
}
function readSession(){try{return JSON.parse(localStorage.getItem(KEY)||'null') as ConsentSession|null;}catch{return null;}}
export function configureMetaConsent(active:boolean,server=true){
 if(enabled!==active||serverConsent!==server){localAllowed=false;localBangladesh=false;requestedMatching=undefined;}
 enabled=active;serverConsent=server;
 try{if(localStorage.getItem('meta_pixel_consent')==='denied'&&readChoice('advertising')===null)saveChoices({advertising:'denied'});}catch{}
}
export function matchingChoice(){
 if(isGpc()||readChoice('advertising')==='denied')return false;
 if(enabled&&!serverConsent){const preference=localMatchingPreference();return localAllowed&&preference!==false&&(localBangladesh||(readChoice('advertising')==='granted'&&preference===true));}
 return readChoice('advertising')==='granted'&&(requestedMatching??(session||readSession())?.evidence.matching)===true;
}
export function isGpc(){return (navigator as Navigator & {globalPrivacyControl?:boolean}).globalPrivacyControl===true||navigator.doNotTrack==='1'||navigator.doNotTrack==='yes';}
export function currentMetaSession(){return session;}
export function metaConsentNeedsServer(){return enabled&&serverConsent;}
export async function advertisingAllowed(){
 if(enabled&&!serverConsent){
  localAllowed=!!productionUrl(window.location.href)&&!isGpc()&&await canTrack('advertising');
  localBangladesh=localAllowed&&await isBangladeshVisitor();
  // Recheck after the asynchronous lookup: a refusal always outranks the default.
  localAllowed=localAllowed&&!isGpc()&&readChoice('advertising')!=='denied';return localAllowed;
 }
 if(!enabled||!synchronized||!productionUrl(window.location.href)||isGpc()||readChoice('advertising')!=='granted')return false;
 const s=session||readSession();
 return !!s&&await canTrack('advertising')&&canSend(s.evidence,s.evidence);
}
export async function syncMetaConsent(match?:boolean):Promise<ConsentSession|null>{
 if(!enabled||!serverConsent||!productionUrl(window.location.href))return null;
 synchronized=false;
 if(match!==undefined){matching=match;requestedMatching=match;}
 if(pending)return pending;
 const revision=generation;
 pending=(async()=>{
  const previous=session||readSession();
  const granted=readChoice('advertising')==='granted'&&!isGpc();
  const {data,error}=await supabase.functions.invoke('meta-consent',{body:{capability:previous?.capability,advertising:granted,matching:granted&&(requestedMatching??previous?.evidence.matching??matching),gpc:isGpc(),notice_version:NOTICE_VERSION}});
  if(error||!data?.capability||revision!==generation)return null;
  session=data;synchronized=true;
  try{localStorage.setItem(KEY,JSON.stringify(data));}catch{/* The current page's server-verified capability works without browser storage. */}
  return session;
 })().catch(()=>null).finally(()=>{pending=null;});
 return pending;
}
export async function saveMetaChoices(advertising:boolean,match:boolean){
 generation++;synchronized=false;session=session||readSession();matching=advertising&&match;requestedMatching=matching;
 try{localStorage.setItem(MATCH_CHOICE_KEY,JSON.stringify(matching));}catch{/* memory preference remains available */}
 savingLocalChoice=true;
 saveChoices({advertising:advertising?'granted':'denied'});
 savingLocalChoice=false;
 // Serialize behind any earlier request, then persist newest refusal before allowing new events.
 if(pending)await pending;
 return syncMetaConsent(matching);
}
export function observeMetaConsent(listener:()=>void){
 const refresh=()=>{
  generation++;synchronized=false;session=null;requestedMatching=serverConsent?readSession()?.evidence.matching:undefined;
  listener();
  void (async()=>{if(pending)await pending;if(serverConsent)await syncMetaConsent();else await advertisingAllowed();listener();})();
 };
 const stop=onConsentChange(()=>{listener();if(!savingLocalChoice)refresh();});
 const storage=(event:StorageEvent)=>{if(event.key===KEY||event.key===MATCH_CHOICE_KEY||event.key===null)refresh();};
 window.addEventListener('storage',storage);
 return ()=>{stop();window.removeEventListener('storage',storage);};
}
/** Synchronous, already-verified snapshot: essential order saving never waits for tracking or region requests. */
export function checkoutMetaContextSnapshot(customer?:CheckoutCustomer){
 if(enabled&&!serverConsent){
  // Same permission as the page's own OrderPlaced copy, so moving it to place-order widens nothing.
  const source=productionUrl(window.location.href);const choice=readChoice('advertising');
  if(!source||isGpc()||choice==='denied'||(choice===null&&!localAllowed))return null;
  return {capability:undefined as string|undefined,event_source_url:source,...visitorContext(),...(knownClientIpHint()?{client_ip_hint:knownClientIpHint()}:{}),...(matchingChoice()&&customer?{matching_fields:normalizeCustomer(customer)}:{})};
 }
 if(!enabled||!synchronized||isGpc()||readChoice('advertising')!=='granted')return null;
 const s=session||readSession();if(!s||!canSend(s.evidence,s.evidence))return null;
 const source=productionUrl(window.location.href);if(!source)return null;
 return {capability:s.capability,event_source_url:source,...(s.evidence.matching?{...visitorContext(),...(knownClientIpHint()?{client_ip_hint:knownClientIpHint()}:{}),...(customer?{matching_fields:normalizeCustomer(customer)}:{})}:{})};
}
export async function checkoutMetaContext(customer?:CheckoutCustomer){
 if(!await advertisingAllowed())return null;
 return checkoutMetaContextSnapshot(customer);
}
