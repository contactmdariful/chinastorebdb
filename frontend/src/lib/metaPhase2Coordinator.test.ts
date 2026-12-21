import {describe,it,expect,vi} from 'vitest';
import {MetaCoordinator} from '../../.lovable/staging/meta-phase2/frontend/src/lib/metaCoordinator';
import {browserHandler} from '../../.lovable/staging/meta-phase2/functions/_shared/metaHandlers';
describe('staged Meta sender guards',()=>{
 it('preview never calls browser or server',async()=>{
  const browser=vi.fn(),server=vi.fn(async()=>{});
  const c=new MetaCoordinator({permitted:async()=>true,browser,server},()=> 'http://localhost:8080/');
  await c.track('AddToCart',{});await c.orderPlaced({id:'1',total:3499,content_ids:['rack'],num_items:1});
  expect(browser).not.toHaveBeenCalled();expect(server).not.toHaveBeenCalled();
 });
 it('same event ID is used for both copies and navigation is not duplicated',async()=>{
  const browser=vi.fn((_name:string,_data:Record<string,unknown>,_id:string)=>{}),server=vi.fn(async(_name:string,_data:Record<string,unknown>,_id:string,_url:string)=>{});
  const c=new MetaCoordinator({permitted:async()=>true,browser,server},()=> 'https://chinastorebdb.com/');
  await c.pageView('nav1');await c.pageView('nav1');
  expect(browser).toHaveBeenCalledTimes(1);expect(server).toHaveBeenCalledTimes(1);
  expect(browser.mock.calls[0][2]).toBe(server.mock.calls[0][2]);
 });
 it('OrderPlaced uses DB amount and browser only with stable ID',async()=>{
  const browser=vi.fn(),server=vi.fn(async()=>{});
  const c=new MetaCoordinator({permitted:async()=>true,browser,server},()=> 'https://chinastorebdb.com/product/rack');
  const order={id:'abc',total:3499,content_ids:['rack'],num_items:1};
  await c.orderPlaced(order);await c.orderPlaced(order);
  expect(browser).toHaveBeenCalledWith('OrderPlaced',expect.objectContaining({value:3499,currency:'BDT'}),'order_abc');
  expect(browser).toHaveBeenCalledTimes(1);expect(server).not.toHaveBeenCalled();
 });
 it('generic endpoint rejects caller Purchase before authorization or enqueue',async()=>{
  const authorize=vi.fn(async()=>true),enqueue=vi.fn(async()=>{});
  const r=await browserHandler({authorize,enqueue})(new Request('https://backend.test/meta-capi',{method:'POST',headers:{origin:'https://chinastorebdb.com'},body:JSON.stringify({event_name:'Purchase',event_id:'purchase_abc123456',event_source_url:'https://chinastorebdb.com/'})}));
  expect(r.status).toBe(400);expect(authorize).not.toHaveBeenCalled();expect(enqueue).not.toHaveBeenCalled();
 });
});