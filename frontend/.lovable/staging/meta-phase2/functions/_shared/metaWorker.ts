import { buildPayload, type EventSnapshot, type MatchingContext } from './metaPayload.ts';
import { nextAttempt, canMatch, type ConsentEvidence } from './metaPolicy.ts';
import { normalizeMatching } from './metaMatching.ts';
import type { TransportResult } from './metaTransport.ts';
export interface Job extends EventSnapshot {id:string;lease_token:string;attempts:number;mode:'live'|'test';}
export interface JobContext { latest:ConsentEvidence; matching:MatchingContext; orderStatus:string; deleted:boolean; enabled:boolean; }
export interface WorkerStore {
 claim:()=>Promise<Job[]>;
 context:(job:Job)=>Promise<JobContext|null>;
 finish:(job:Job,result:TransportResult|{skipped:string})=>Promise<boolean>;
}
export async function drainMeta(store:WorkerStore,send:(payload:unknown,mode:'live'|'test')=>Promise<TransportResult>,now=Date.now()) {
 let acknowledged=0,skipped=0,failed=0;
 for(const job of await store.claim()) {
  try {
   const ctx=await store.context(job);
   // claims have already consumed one attempt; do not spend a fourth network call after a lease crash.
   if(!ctx || !ctx.enabled || !nextAttempt(job.attempts-1,job.occurred_at,now)) {
    await store.finish(job,{skipped:'ineligible_or_expired'}); skipped++; continue;
   }
   if(ctx.deleted || (job.event_name==='Purchase' && !['confirmed','shipped','delivered'].includes(ctx.orderStatus))) {
    await store.finish(job,{skipped:'order_no_longer_eligible'}); skipped++; continue;
   }
   const payload=await buildPayload(job,ctx.latest,ctx.matching,now);
   if(!payload) {await store.finish(job,{skipped:'consent_or_matching_context'});skipped++;continue;}
   // Re-read after asynchronous hashing; withdrawal/cancellation during payload preparation must suppress sends.
   const fresh=await store.context(job);
   if(!fresh||!fresh.enabled||fresh.deleted||(job.event_name==='Purchase'&&!['confirmed','shipped','delivered'].includes(fresh.orderStatus))){await store.finish(job,{skipped:'pre_send_state_changed'});skipped++;continue;}
   // Do not hash again after the final permission read: that creates another
   // async withdrawal window. Changed identity snapshots fail closed.
   if(!canMatch(job.consent,fresh.latest,now)) {await store.finish(job,{skipped:'pre_send_consent_changed'});skipped++;continue;}
   if(JSON.stringify(normalizeMatching(ctx.matching))!==JSON.stringify(normalizeMatching(fresh.matching))) {
    await store.finish(job,{skipped:'pre_send_context_changed'});skipped++;continue;
   }
   const result=await send(payload,job.mode);
   const saved=await store.finish(job,result);
   if(result.success && saved) acknowledged++; else failed++;
  } catch {
   // Never log raw exception text/URLs. A failed finish is recovered by lease expiry without inventing a new ID.
   failed++;
  }
 }
 return {acknowledged,skipped,failed};
}
