import { sanitizedResponse } from './metaPolicy.ts';
import { permitsMetaTest, type VerifiedMetaTestScope } from './metaTestScope.ts';
export interface TransportResult { success:boolean; http_status:number; retryable:boolean; retry_after_ms:number; response:Record<string,unknown>; category?:MetaFailure; }
/**
 * Approved transport = the Lovable connector gateway for the project's linked Meta ads connection:
 *   POST https://connector-gateway.lovable.dev/meta_ads/<graph version>/<dataset id>/events
 *   Authorization: Bearer <LOVABLE_API_KEY>   X-Connection-Api-Key: <connection key returned when linking>
 * The gateway supplies Meta authentication; no Meta access token is held, read or sent by this code.
 * Version and connection-key env name come from the linked connection's configuration/secrets tools.
 */
export const META_GATEWAY_BASE='https://connector-gateway.lovable.dev/meta_ads';
export interface TransportConfig { lovableApiKey:string; connectionKey:string; graphVersion:string; datasetId:string; testMode:boolean; testEventCode?:string; }
export type MetaFailure='none'|'transient'|'rate_limited'|'auth_or_permission'|'invalid_request'|'not_received'|'network'|'configuration';
export function capiRoute(version:string,datasetId:string):string|null{
 return /^v\d{2}\.\d$/.test(version)&&/^\d{6,20}$/.test(datasetId)?`/${version}/${datasetId}/events`:null;
}
const RATE_LIMIT_CODES=new Set([4,17,32,341,613]);
const TRANSIENT_CODES=new Set([1,2,368]);
/** Graph error-handling guide: transient 1/2/368 + is_transient; throttling 4/17/32/341/613/80000-80014; token 190/102; permission 3/10/200-299; invalid 100. */
export function classifyMetaResponse(status:number,raw:unknown,retryAfter:string|null,now=Date.now()):{success:boolean;retryable:boolean;retry_after_ms:number;category:MetaFailure;response:Record<string,unknown>}{
 const safe=sanitizedResponse(raw);
 const parsed=retryAfter?(/^\d+$/.test(retryAfter)?Number(retryAfter)*1000:Math.max(0,Date.parse(retryAfter)-now)):NaN;
 const wait=(min:number)=>Math.max(min,Number.isFinite(parsed)?parsed:min);
 const code=typeof safe.error_code==='number'?safe.error_code:null;
 if(status>=200&&status<300&&typeof safe.events_received==='number'&&safe.events_received>=1)return {success:true,retryable:false,retry_after_ms:0,category:'none',response:safe};
 if(status>=200&&status<300)return {success:false,retryable:true,retry_after_ms:wait(60_000),category:'not_received',response:safe};
 if(status===429||(code!==null&&(RATE_LIMIT_CODES.has(code)||(code>=80000&&code<=80014))))return {success:false,retryable:true,retry_after_ms:wait(15*60_000),category:'rate_limited',response:safe};
 if(safe.transient===true||(code!==null&&TRANSIENT_CODES.has(code))||(code===null&&status>=500))return {success:false,retryable:true,retry_after_ms:wait(60_000),category:'transient',response:safe};
 // Token/permission problems need an operator fix; retry later within the bounded budget so a fixed connection can still deliver.
 if(status===401||status===403||code===190||code===102||code===3||code===10||(code!==null&&code>=200&&code<=299))return {success:false,retryable:true,retry_after_ms:wait(15*60_000),category:'auth_or_permission',response:safe};
 // Invalid parameters (code 100, stale event_time, malformed payload) do not improve on retry.
 return {success:false,retryable:false,retry_after_ms:0,category:'invalid_request',response:safe};
}
export async function sendMeta(payload:unknown,config:TransportConfig,fetcher:typeof fetch=fetch,testScope?:VerifiedMetaTestScope):Promise<TransportResult> {
 const route=capiRoute(config.graphVersion,config.datasetId);
 // Global configuration alone must never redirect real traffic to Test Events.
 // The production worker supplies no test scope, so test-mode jobs fail closed.
 if ((config.testMode && !permitsMetaTest(testScope)) || (!config.testMode && testScope !== undefined))
  return {success:false,http_status:0,retryable:false,retry_after_ms:0,response:{test_scope_rejected:true},category:'configuration'};
 if(!config.lovableApiKey || !config.connectionKey || !route || (config.testMode && !config.testEventCode))
  return {success:false,http_status:0,retryable:false,retry_after_ms:0,response:{configuration_missing:true},category:'configuration'};
 try {
  const body={data:[payload],partner_agent:'lovable',...(config.testMode?{test_event_code:config.testEventCode}: {})};
  const r=await fetcher(META_GATEWAY_BASE+route,{method:'POST',headers:{Authorization:`Bearer ${config.lovableApiKey}`,'X-Connection-Api-Key':config.connectionKey,'Content-Type':'application/json'},body:JSON.stringify(body),signal:typeof AbortSignal.timeout==='function'?AbortSignal.timeout(8000):undefined});
  const raw=await r.json().catch(()=>({}));
  const c=classifyMetaResponse(r.status,raw,r.headers.get('retry-after'));
  return {success:c.success,http_status:r.status,retryable:c.retryable,retry_after_ms:c.retry_after_ms,response:c.response,category:c.category};
 } catch {
  // Timeout = unknown outcome. Retrying the same event_id relies on Meta deduplication (verify in Test Events).
  return {success:false,http_status:0,retryable:true,retry_after_ms:60_000,response:{transport_failure:true},category:'network'};
 }
}
