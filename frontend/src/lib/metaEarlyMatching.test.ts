import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
const script=readFileSync('.lovable/staging/meta-phase2/frontend/earlyPixel.js','utf8');
function run(host='chinastorebdb.com',path='/',granted=true,matching=true){
 const storage=new Map<string,string>();const calls:unknown[][]=[];const now=Date.now();
 storage.set('cookie_consent_advertising',JSON.stringify({choice:granted?'granted':'denied',at:now}));
 storage.set('zabely_meta_consent_v2',JSON.stringify({evidence:{advertising:true,matching,withdrawn:false,gpc:false,expires_at:new Date(now+86400_000).toISOString(),notice_version:'zabely-meta-privacy-2026-11-v1'}}));
 storage.set('zb_meta_match_v1',JSON.stringify({at:now,v:{ph:'a'.repeat(64)}}));
 const doc={cookie:'',head:{appendChild:()=>{}},querySelector:()=>null,createElement:()=>({dataset:{}})};
 const win:{fbq?:(...args:unknown[])=>void;__zbMetaEarly?:{pageViewId:string}}={fbq:(...args)=>{calls.push(args);}};
 new Function('window','location','navigator','localStorage','document','crypto',script)(win,{hostname:host,pathname:path,protocol:'https:',search:'?fbclid=test123'},{globalPrivacyControl:false},{getItem:(k:string)=>storage.get(k)||null,setItem:(k:string,v:string)=>storage.set(k,v)},doc,{randomUUID:()=> 'pageview_synthetic_123456'});
 return {calls,storage,doc,win,now};
}
describe('review-only early Pixel landing matching',()=>{
 it('captures test123 with original landing time and a secure 90-day first-party cookie',()=>{
  const r=run();const click=JSON.parse(r.storage.get('zb_fbclid')||'null');
  expect(click.id).toBe('test123');expect(Math.abs(click.at-r.now)).toBeLessThan(100);
  expect(r.doc.cookie).toBe(`_fbc=fb.1.${click.at}.test123; Max-Age=7776000; Path=/; Domain=chinastorebdb.com; SameSite=Lax; Secure`);
  expect(r.calls.at(-1)).toEqual(['track','PageView',{}, {eventID:'pageview_synthetic_123456'}]);
 });
 it('loads stored hashes only with recorded explicit matching permission',()=>{
  expect(run().calls.find(c=>c[0]==='init')?.[2]).toEqual({ph:'a'.repeat(64)});
  expect(run('chinastorebdb.com','/',true,false).calls.find(c=>c[0]==='init')?.[2]).toEqual({});
 });
 it('refusal saves no click identifier and fires nothing',()=>{
  const r=run('chinastorebdb.com','/',false);expect(r.calls).toEqual([]);expect(r.storage.has('zb_fbclid')).toBe(false);expect(r.doc.cookie).toBe('');
 });
 it('preview hosts and admin paths fire no Pixel and write no advertising cookie',()=>{
  for(const [host,path] of [['localhost','/'],['preview.lovableproject.com','/'],['chinastorebdb.com','/admin/orders']]){const r=run(host,path);expect(r.calls).toEqual([]);expect(r.doc.cookie).toBe('');}
 });
});