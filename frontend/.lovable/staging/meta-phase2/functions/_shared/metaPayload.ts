import { canMatch, canSend, productionUrl, type ConsentEvidence, type MetaEventName } from './metaPolicy.ts';
import { normalizeMatching, validMetaBrowserId, HASHED_FIELDS, type MatchingContext } from './metaMatching.ts';
export type { MatchingContext } from './metaMatching.ts';
export async function sha256(value: string): Promise<string> {
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}
export interface EventSnapshot { event_name:MetaEventName; event_id:string; occurred_at:string; source_url:string; custom_data:Record<string,unknown>; consent:ConsentEvidence; }
export async function buildPayload(event:EventSnapshot, latest:ConsentEvidence, context:MatchingContext, now=Date.now()) {
 const source=productionUrl(event.source_url);
 const occurred = Date.parse(event.occurred_at);
 if (!source || !Number.isFinite(occurred) || occurred > now || now-occurred >= 7*24*60*60_000 || !canSend(event.consent,latest,now)) return null;
 const matched=canMatch(event.consent,latest,now);
 if (!matched) return null;
 const normalized = normalizeMatching(context);
 if (normalized.db) {
   const birth = Date.parse(`${normalized.db.slice(0,4)}-${normalized.db.slice(4,6)}-${normalized.db.slice(6)}T00:00:00Z`);
   const cutoff = new Date(now); cutoff.setUTCFullYear(cutoff.getUTCFullYear()-13);
   if (birth > cutoff.getTime()) return null; // Known children are never sent to Meta.
 }
 // Website UA must belong to the original visitor. IP is optional: never substitute staff request IP/UA.
 if (!normalized.client_user_agent) return null;
 const data:Record<string,unknown>={client_user_agent:normalized.client_user_agent};
 if(normalized.client_ip_address) data.client_ip_address=normalized.client_ip_address;
 const fbp=validMetaBrowserId(context.fbp,now);if(fbp)data.fbp=fbp;
 const fbc=validMetaBrowserId(context.fbc,now);if(fbc)data.fbc=fbc;
 if(normalized.fbclid&&normalized.click_observed_at&&normalized.click_observed_at<=now&&now-normalized.click_observed_at<90*24*60*60_000){
   data.fbc=`fb.1.${normalized.click_observed_at}.${normalized.fbclid}`;
 }
 for (const key of ['ph','em','fn','ln','ct','st','zp','country','external_id','db','ge'] as const) {
   const value=normalized[key]; if(value) data[key]=[await sha256(value)];
 }
 for(const key of HASHED_FIELDS){const hash=normalized.hashed_fields?.[key];if(!data[key]&&hash)data[key]=[hash];}
 if(!data.ph&&!data.em&&!data.external_id&&!data.fbc&&!normalized.client_ip_address)return null;
 return {event_name:event.event_name,event_id:event.event_id,event_time:Math.floor(Date.parse(event.occurred_at)/1000),action_source:'website',event_source_url:source,user_data:data,custom_data:event.custom_data};
}
