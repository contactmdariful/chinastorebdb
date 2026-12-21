import {describe,it,expect,vi,beforeEach} from 'vitest';
const invoke=vi.hoisted(()=>vi.fn());
vi.mock('@/integrations/supabase/client',()=>({supabase:{functions:{invoke}}}));
// URLs alone are not permission; mock only the origin guard to exercise consent in jsdom.
vi.mock('./metaPolicy',async()=>{const m=await vi.importActual<typeof import('./metaPolicy')>('./metaPolicy');return {...m,productionUrl:()=> 'https://chinastorebdb.com/'};});
import {configureMetaConsent,saveMetaChoices,advertisingAllowed,observeMetaConsent,checkoutMetaContext} from './metaConsent';
import {NOTICE_VERSION} from './metaPolicy';
const evidence={id:'local-qa',version:1,advertising:true,matching:true,withdrawn:false,gpc:false,notice_version:NOTICE_VERSION,expires_at:'2099-01-01'};
beforeEach(()=>{localStorage.clear();invoke.mockReset();configureMetaConsent(true);});
describe('actual frontend consent integration',()=>{
 it('cannot track merely because storage contains a granted answer',async()=>{
  localStorage.setItem('cookie_consent_advertising',JSON.stringify({choice:'granted',at:Date.now()}));
  configureMetaConsent(false);expect(await advertisingAllowed()).toBe(false);
 });
 it('explicit recorded grant permits events and matching withdrawal persists false',async()=>{
  invoke.mockImplementation(async(_name:string,{body}:{body:{advertising:boolean;matching:boolean}})=>({data:{capability:'a'.repeat(64),evidence:{...evidence,advertising:body.advertising,matching:body.matching,withdrawn:!body.advertising}},error:null}));
  await saveMetaChoices(true,true);expect(await advertisingAllowed()).toBe(true);
  const stop=observeMetaConsent(()=>{});
  await saveMetaChoices(true,false);
  expect(invoke.mock.calls.at(-1)?.[1].body.matching).toBe(false);
  await saveMetaChoices(false,false);expect(await advertisingAllowed()).toBe(false);stop();
 });
 it('failed server record keeps advertisements off without throwing into checkout',async()=>{
  invoke.mockResolvedValue({data:null,error:new Error('offline')});
  expect(await saveMetaChoices(true,true)).toBeNull();expect(await advertisingAllowed()).toBe(false);
 });

 it('Global Privacy Control overrides an explicit grant and is reported to the server as refusal',async()=>{
  invoke.mockImplementation(async(_n:string,{body}:{body:{advertising:boolean;matching:boolean}})=>({data:{capability:'c'.repeat(64),evidence:{...evidence,advertising:body.advertising,matching:body.matching,gpc:true}},error:null}));
  Object.defineProperty(navigator,'globalPrivacyControl',{value:true,configurable:true});
  try{
   await saveMetaChoices(true,true);
   const body=invoke.mock.calls.at(-1)?.[1].body;
   expect(body).toMatchObject({advertising:false,matching:false,gpc:true});
   expect(await advertisingAllowed()).toBe(false);
   expect(await checkoutMetaContext()).toBeNull();
  }finally{Object.defineProperty(navigator,'globalPrivacyControl',{value:undefined,configurable:true});}
 });
 it('a refusal saved in another tab stops tracking immediately and is re-recorded on the server',async()=>{
  invoke.mockImplementation(async(_n:string,{body}:{body:{advertising:boolean;matching:boolean}})=>({data:{capability:'d'.repeat(64),evidence:{...evidence,advertising:body.advertising,matching:body.matching,withdrawn:!body.advertising}},error:null}));
  await saveMetaChoices(true,true);expect(await advertisingAllowed()).toBe(true);
  const stop=observeMetaConsent(()=>{});
  const choiceKey=Object.keys(localStorage).find(k=>k.startsWith('cookie_consent'))!;
  localStorage.setItem(choiceKey,JSON.stringify({...JSON.parse(localStorage.getItem(choiceKey)!),choice:'denied',at:Date.now()}));
  window.dispatchEvent(new StorageEvent('storage',{key:'zabely_meta_consent_v2'}));
  expect(await advertisingAllowed()).toBe(false);
  await vi.waitFor(()=>expect(invoke.mock.calls.at(-1)?.[1].body.advertising).toBe(false));
  expect(await advertisingAllowed()).toBe(false);stop();
 });
 it('checkout carries no advertising context without permission, and no cookies without matching',async()=>{
  expect(await checkoutMetaContext()).toBeNull();
  invoke.mockImplementation(async(_n:string,{body}:{body:{advertising:boolean;matching:boolean}})=>({data:{capability:'e'.repeat(64),evidence:{...evidence,advertising:body.advertising,matching:body.matching}},error:null}));
  document.cookie='_fbp=fb.1.1.local';
  await saveMetaChoices(true,false);
  const ctx=await checkoutMetaContext();
  expect(ctx?.capability).toBe('e'.repeat(64));expect(ctx).not.toHaveProperty('fbp');
 });
 it('matching checkout survives unavailable cookie and local storage without blocking',async()=>{
  invoke.mockImplementation(async(_n:string,{body}:{body:{advertising:boolean;matching:boolean}})=>({data:{capability:'f'.repeat(64),evidence:{...evidence,advertising:body.advertising,matching:body.matching}},error:null}));
  const storage=vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw new Error('storage restricted');});
  const cookie=vi.spyOn(document,'cookie','get').mockImplementation(()=>{throw new Error('cookies unavailable');});
  try {
   expect(await saveMetaChoices(true,true)).not.toBeNull();
   expect(await advertisingAllowed()).toBe(true);
   expect(await checkoutMetaContext()).toMatchObject({capability:'f'.repeat(64),event_source_url:'https://chinastorebdb.com/'});
  } finally { storage.mockRestore();cookie.mockRestore(); }
 });
});
