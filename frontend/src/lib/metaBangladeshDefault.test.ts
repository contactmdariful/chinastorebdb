import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const invoke=vi.hoisted(()=>vi.fn());
vi.mock('@/integrations/supabase/client',()=>({supabase:{functions:{invoke}}}));
vi.mock('./metaPolicy',async load=>({...await load<typeof import('./metaPolicy')>(),productionUrl:()=> 'https://chinastorebdb.com/product/qa'}));
const customer={name:'Mary Jane Smith',phone:'০১৭১২৩৪৫৬৭৮',address:'Synthetic road, Cumilla',shippingZone:'outside_dhaka'};
beforeEach(()=>{
 vi.resetModules();localStorage.clear();invoke.mockReset();
 class SyntheticAbortSignal extends AbortSignal { static timeout(){return new AbortController().signal;} }
 vi.stubGlobal('AbortSignal',SyntheticAbortSignal);
});
afterEach(()=>{vi.unstubAllGlobals();Object.defineProperty(navigator,'globalPrivacyControl',{value:undefined,configurable:true});Object.defineProperty(navigator,'doNotTrack',{value:undefined,configurable:true});});
async function setup(country:string,host=location.hostname){
 vi.stubGlobal('fetch',vi.fn(async()=>new Response(`h=${host}\nloc=${country}\n`)));
 const consent=await import('./metaConsent');consent.configureMetaConsent(true,false);return consent;
}
describe('owner-approved Bangladesh matching default',()=>{
 it('allows Bangladesh matching without an explicit choice and normalizes checkout fields',async()=>{
  const c=await setup('BD');expect(await c.advertisingAllowed()).toBe(true);expect(c.matchingChoice()).toBe(true);
  expect(c.checkoutMetaContextSnapshot(customer)).toMatchObject({event_source_url:'https://chinastorebdb.com/product/qa',external_id:expect.any(String),fbp:expect.stringMatching(/^fb\.1\./),matching_fields:{ph:'8801712345678',fn:'mary',ln:'smith',ct:'cumilla',st:'chattogram',country:'bd'}});
  expect(invoke).not.toHaveBeenCalled();expect(localStorage.getItem('cookie_consent_advertising')).toBeNull();
 });
 it('keeps Bangladesh advertising refusal off',async()=>{
  const c=await setup('BD');await c.saveMetaChoices(false,false);expect(await c.advertisingAllowed()).toBe(false);expect(c.checkoutMetaContextSnapshot(customer)).toBeNull();
 });
 it('preserves an explicit matching refusal while permitted events retain visitor IDs',async()=>{
  const c=await setup('BD');await c.saveMetaChoices(true,false);expect(await c.advertisingAllowed()).toBe(true);expect(c.matchingChoice()).toBe(false);
  expect(c.checkoutMetaContextSnapshot(customer)).toMatchObject({external_id:expect.any(String),fbp:expect.any(String)});expect(c.checkoutMetaContextSnapshot(customer)).not.toHaveProperty('matching_fields');
 });
 it.each(['DE','GB','CH','CA','XX','T1'])('keeps %s default advertising and matching off',async country=>{
  const c=await setup(country);expect(await c.advertisingAllowed()).toBe(false);expect(c.matchingChoice()).toBe(false);expect(c.checkoutMetaContextSnapshot(customer)).toBeNull();
 });
 it('does not infer Bangladesh from a proxy or failed location lookup',async()=>{
  const c=await setup('BD','wrong.example');expect(await c.advertisingAllowed()).toBe(false);expect(c.matchingChoice()).toBe(false);
 });
 it('does not extend the Bangladesh matching default to other allowed countries',async()=>{
  const c=await setup('US');expect(await c.advertisingAllowed()).toBe(true);expect(c.matchingChoice()).toBe(false);
 });
 it.each(['gpc','dnt'])('honors %s even over a saved advertising grant',async signal=>{
  const c=await setup('BD');await c.saveMetaChoices(true,true);Object.defineProperty(navigator,signal==='gpc'?'globalPrivacyControl':'doNotTrack',{value:signal==='gpc'?true:'1',configurable:true});
  expect(await c.advertisingAllowed()).toBe(false);expect(c.matchingChoice()).toBe(false);expect(c.checkoutMetaContextSnapshot(customer)).toBeNull();
 });
});