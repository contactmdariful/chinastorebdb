import {BROWSER_EVENTS,productionOrigin,productionUrl,safeCustomData} from './metaPolicy.ts';
import {wakeupClaim,type WakeupClaim} from './metaAuth.ts';
import {normalizeMatching} from './metaMatching.ts';
const json=(body:unknown,status=200,origin?:string)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json',...(origin?{'Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Allow-Headers':'authorization,content-type,x-meta-capability,apikey,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS'}:{})}});
export interface BrowserDependencies {
 // Must resolve opaque capability hash through service-only storage; expiry/latest consent and rate/replay checks in one transaction.
 authorize:(capability:string,eventId:string,eventName:string)=>Promise<boolean>;
 enqueue:(event:Record<string,unknown>)=>Promise<void>;
}
export function browserHandler(deps:BrowserDependencies){return async(req:Request)=>{
 const origin=req.headers.get('origin');
 if(!productionOrigin(origin))return json({error:'origin_rejected'},403);
 if(req.method==='OPTIONS')return json({},200,origin||undefined);
 if(req.method!=='POST')return json({error:'method_rejected'},405,origin||undefined);
 try {
  const raw=await req.text();if(raw.length>16000)return json({error:'payload_too_large'},413,origin||undefined);
  const b=JSON.parse(raw),url=productionUrl(b.event_source_url);
  if(!BROWSER_EVENTS.includes(b.event_name)||!url||new URL(url).origin!==origin||typeof b.event_id!=='string'||!/^[-a-zA-Z0-9_]{16,100}$/.test(b.event_id))return json({error:'event_rejected'},400,origin||undefined);
  const cap=req.headers.get('x-meta-capability')||'';
  if(cap.length<32||cap.length>256||!await deps.authorize(cap,b.event_id,b.event_name))return json({error:'unauthorized'},401,origin||undefined);
  // Validate designated matching fields; request adapter supplies trusted IP/UA,
  // and storage checks recorded permission before keeping any customer identifiers.
  const fields=b.matching_fields&&typeof b.matching_fields==='object'?b.matching_fields:{};
  const visitor=b.user_data&&typeof b.user_data==='object'?b.user_data:{};
  const matching=normalizeMatching({...fields,external_id:visitor.external_id,fbp:visitor.fbp,fbc:visitor.fbc,hashed_fields:b.hashed_matching});
  await deps.enqueue({event_name:b.event_name,event_id:b.event_id,event_source_url:url,custom_data:safeCustomData(b.custom_data),matching_context:matching});
  return json({accepted:true},202,origin||undefined);
 }catch{return json({error:'event_unavailable'},503,origin||undefined);}
};}
// Database-verified wakeups: cron/pg_net signs with a Vault key; this function never holds that key.
export interface InternalDependencies {verify:(claim:WakeupClaim)=>Promise<boolean>;drain:()=>Promise<unknown>;afterDrain?:()=>Promise<void>;}
export function internalHandler(deps:InternalDependencies){return async(req:Request)=>{
 if(req.method!=='POST')return json({error:'method_rejected'},405);
 try{
  const body=await req.text();if(body.length>1000)return json({error:'payload_too_large'},413);
  const claim=await wakeupClaim(req.headers,body);
  if(!claim||!await deps.verify(claim))return json({error:'unauthorized'},401);
  const result=await deps.drain();
  // Unschedule the retry tick once drained; scheduling failures never undo sent/acknowledged work.
  try{await deps.afterDrain?.();}catch{/* reconcile retried on next enqueue or tick */}
  return json(result);
 }catch{return json({error:'worker_unavailable'},503);}
};}
export function retiredPurchaseHandler(authorize:()=>Promise<boolean>){return async()=>{
 if(!await authorize())return json({error:'unauthorized'},401);
 return json({status:'read_only',reason:'Purchases belong to the order transition outbox. Manual sending is unavailable.'},410);
};}
