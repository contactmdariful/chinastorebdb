import {describe,it,expect,vi,beforeEach} from 'vitest';
const invoke=vi.hoisted(()=>vi.fn());
vi.mock('@/integrations/supabase/client',()=>({supabase:{functions:{invoke}}}));
vi.mock('./metaPolicy',async()=>{const m=await vi.importActual<typeof import('./metaPolicy')>('./metaPolicy');return {...m,productionUrl:()=> 'https://chinastorebdb.com/'};});
import {configureMetaConsent,saveMetaChoices,advertisingAllowed,metaConsentNeedsServer,checkoutMetaContextSnapshot} from './metaConsent';
// Browser Pixel on, Phase 2 server consent off: the live setup until Phase 2 is activated.
beforeEach(()=>{localStorage.clear();invoke.mockReset();configureMetaConsent(true,false);});
describe('browser Pixel without the Phase 2 consent server',()=>{
 it('allows tracking after the visitor presses Accept, without calling the server',async()=>{
  const r=await saveMetaChoices(true,false);
  expect(await advertisingAllowed()).toBe(true);
  expect(invoke).not.toHaveBeenCalled();
  expect(r).toBeNull();expect(metaConsentNeedsServer()).toBe(false); // banner must not show a save error
 });
 it('stays off after Reject',async()=>{
  await saveMetaChoices(false,false);
  expect(await advertisingAllowed()).toBe(false);
 });
 it('stays off when the Pixel switch is off',async()=>{
  configureMetaConsent(false,false);
  localStorage.setItem('cookie_consent_advertising',JSON.stringify({choice:'granted',at:Date.now()}));
  expect(await advertisingAllowed()).toBe(false);
 });
 it('hands the checkout page URL to the order step only when the page itself may send OrderPlaced',async()=>{
  await saveMetaChoices(true,false);
  expect(checkoutMetaContextSnapshot()).toMatchObject({capability:undefined,event_source_url:'https://chinastorebdb.com/',external_id:expect.any(String),fbp:expect.stringMatching(/^fb\.1\./)});
  await saveMetaChoices(false,false);
  expect(checkoutMetaContextSnapshot()).toBeNull();
 });
});
