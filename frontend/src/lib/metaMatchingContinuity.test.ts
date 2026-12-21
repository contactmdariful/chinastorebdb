import {beforeEach,describe,expect,it,vi} from 'vitest';
import {normalizeCustomer,splitName,districtFromAddress,hashFields,readStoredMatching,storeMatching,MATCH_KEY} from './metaBrowserMatching';
import {visitorContext,validBrowserId,CLICK_MAX_AGE_MS} from './metaVisitorContext';
import {browserHandler} from '../../.lovable/staging/meta-phase2/functions/_shared/metaHandlers';
import {buildPayload,sha256} from '../../.lovable/staging/meta-phase2/functions/_shared/metaPayload';
import {draftMetaContext} from '../../.lovable/staging/meta-phase2/functions/_shared/metaDraftContext';
import {NOTICE_VERSION} from './metaPolicy';
const now=Date.now();
const evidence={id:'synthetic-consent',version:1,advertising:true,matching:true,withdrawn:false,gpc:false,notice_version:NOTICE_VERSION,expires_at:new Date(now+86400_000).toISOString()};
const customer={name:'  Mary Jane Smith  ',phone:'০১৭১২৩৪৫৬৭৮',address:'Synthetic street, Cumilla',shippingZone:'outside_dhaka'};
const plain:Record<string,string>={...normalizeCustomer(customer),external_id:'synthetic-visitor'};
const visitor={fbp:`fb.1.${now-2000}.123456789`,fbc:`fb.1.${now-1000}.test123`,client_ip_address:'192.0.2.10',client_user_agent:'Original synthetic visitor'};
beforeEach(()=>localStorage.clear());
describe('matching continuity without business changes',()=>{
 it('normalizes Bangladesh phone to the exact Meta digits format',()=>expect(plain.ph).toBe('8801712345678'));
 it('normalizes and splits name consistently for both transports',()=>expect(splitName(customer.name)).toEqual({fn:'mary',ln:'smith'}));
 it('derives district and division only from a named district',()=>expect(plain).toMatchObject({ct:'cumilla',st:'chattogram',country:'bd'}));
 it('inside Dhaka zone supplies Dhaka; outside Dhaka alone invents no city',()=>{
  expect(normalizeCustomer({shippingZone:'inside_dhaka'})).toMatchObject({ct:'dhaka',st:'dhaka'});
  expect(normalizeCustomer({shippingZone:'outside_dhaka'})).not.toHaveProperty('ct');
 });
 it('ambiguous district names do not become a guessed city',()=>expect(districtFromAddress('Dhaka and Cumilla')).toBeUndefined());
 for(const event_name of ['CheckoutFormComplete','OrderPlaced','Purchase'] as const){
  it(`${event_name} carries identical hashes and original un-hashed visitor IDs`,async()=>{
   const id=event_name==='OrderPlaced'?'order_synthetic':event_name==='Purchase'?'purchase_synthetic':'cfc_synthetic';
   const payload=await buildPayload({event_name,event_id:id,occurred_at:new Date(now-500).toISOString(),source_url:'https://chinastorebdb.com/product/rack',custom_data:{value:3499,currency:'BDT'},consent:evidence},evidence,{...plain,...visitor},now);
   for(const k of ['ph','fn','ln','ct','st','country','external_id'] as const)expect(payload?.user_data[k]).toEqual([await sha256(plain[k])]);
   expect(payload?.user_data).toMatchObject(visitor);
   expect(payload?.event_source_url).toBe('https://chinastorebdb.com/product/rack');expect(payload?.event_id).toBe(id);
  });
 }
 it('returning customer hashes are not hashed a second time on the server',async()=>{
  const hashes=await hashFields(plain);storeMatching(hashes);
  expect(readStoredMatching()).toEqual(hashes);
  expect(localStorage.getItem(MATCH_KEY)).not.toContain('8801712345678');
  expect(localStorage.getItem(MATCH_KEY)).not.toContain('mary');
  const payload=await buildPayload({event_name:'InitiateCheckout',event_id:'ic_synthetic',occurred_at:new Date(now-500).toISOString(),source_url:'https://chinastorebdb.com/checkout',custom_data:{},consent:evidence},evidence,{hashed_fields:readStoredMatching()||{},...visitor},now);
  expect(payload?.user_data.ph).toEqual([hashes.ph]);
 });
 it('rejects stale, future and malformed saved click IDs; accepts test123',()=>{
  expect(validBrowserId(visitor.fbc,now)).toBe(visitor.fbc);
  expect(validBrowserId(`fb.1.${now-CLICK_MAX_AGE_MS}.test123`,now)).toBeUndefined();
  expect(validBrowserId(`fb.1.${now+1}.test123`,now)).toBeUndefined();
  expect(validBrowserId('fb.1.1.fake',now)).toBeUndefined();
 });
 it('saved click time survives later page navigation and cookie restrictions',()=>{
  localStorage.setItem('zb_fbclid',JSON.stringify({id:'test123',at:now-1000}));
  const cookies=vi.spyOn(document,'cookie','get').mockImplementation(()=>{throw new Error('disabled');});
  try{expect(visitorContext(now).fbc).toBe(visitor.fbc);expect(visitorContext(now+5000).fbc).toBe(visitor.fbc);}finally{cookies.mockRestore();}
 });
 it('backend accepts only designated matching data, ignoring forged IP/UA and custom contact fields',async()=>{
  let queued:Record<string,unknown>|undefined;
  const response=await browserHandler({authorize:async()=>true,enqueue:async e=>{queued=e;}})(new Request('https://backend.invalid',{method:'POST',headers:{origin:'https://chinastorebdb.com','x-meta-capability':'a'.repeat(64)},body:JSON.stringify({event_name:'CheckoutFormComplete',event_id:'cfc_synthetic_123456',event_source_url:'https://chinastorebdb.com/checkout',matching_fields:plain,user_data:{...visitor,external_id:plain.external_id},custom_data:{phone:plain.ph}})}));
  expect(response.status).toBe(202);expect(queued?.matching_context).toMatchObject({ph:plain.ph,ct:'cumilla',external_id:'synthetic-visitor',fbp:visitor.fbp,fbc:visitor.fbc});
  expect(queued?.matching_context).not.toHaveProperty('client_ip_address');expect(queued?.matching_context).not.toHaveProperty('client_user_agent');expect(queued?.custom_data).not.toHaveProperty('phone');
 });
 it('checkout snapshot derives city on the server and retains original visitor identity',async()=>{
  const ctx=await draftMetaContext(new Request('https://backend.invalid',{headers:{origin:'https://chinastorebdb.com','user-agent':visitor.client_user_agent}}),{name:customer.name,phone:customer.phone,address:customer.address,shipping_zone:customer.shippingZone,meta_context:{capability:'a'.repeat(64),event_source_url:'https://chinastorebdb.com/product/rack',external_id:plain.external_id,fbp:visitor.fbp,fbc:visitor.fbc,matching_fields:{ct:'wrong'}}});
  expect(ctx?.matching_fields).toMatchObject({ph:plain.ph,fn:'mary',ln:'smith',ct:'cumilla',st:'chattogram',country:'bd'});
  expect(ctx).toMatchObject({external_id:'synthetic-visitor',fbp:visitor.fbp,fbc:visitor.fbc,client_user_agent:visitor.client_user_agent});
 });
 it('withdrawal suppresses complete matching as well as cookies',async()=>{
  expect(await buildPayload({event_name:'Purchase',event_id:'purchase_synthetic',occurred_at:new Date(now-500).toISOString(),source_url:'https://chinastorebdb.com/checkout',custom_data:{},consent:evidence},{...evidence,matching:false},{...plain,...visitor},now)).toBeNull();
 });
});