import {describe,it,expect} from 'vitest';
import {applyCartAddition} from './cartAddition';
import {productionUrl,purchaseTransition,canSend,NOTICE_VERSION} from './metaPolicy';
const item={productId:'rack',productName:'Rack',price:3499,quantity:3};
describe('integrated Meta business rules',()=>{
 it('single quantity duplicate is a no-op',()=>{const original=[{...item,quantity:1}];expect(applyCartAddition(original,item,true)).toEqual({items:original,added:0});});
 it('single quantity new item emits one unit',()=>{expect(applyCartAddition([],item,true).added).toBe(1);});
 it('normal merge emits only positive added quantity',()=>{const r=applyCartAddition([item],{...item,quantity:2},false);expect(r.added).toBe(2);expect(r.items[0].quantity).toBe(5);});
 it('preview and admin URLs cannot be rewritten into production',()=>{for(const u of ['http://localhost:8080','https://zabelycom.lovable.app/','https://chinastorebdb.com/admin/orders','https://chinastorebdb.com:888/'])expect(productionUrl(u)).toBeNull();});
 it('genuine website confirmations include verified recovered incomplete orders',()=>{expect(purchaseTransition('pending','confirmed',false,false,false,true)).toBe(true);expect(purchaseTransition('abandoned','confirmed',false,false,false,true)).toBe(true);expect(purchaseTransition('abandoned','confirmed',false,false,false,false)).toBe(false);});
 it('newest withdrawal blocks a delayed accepted event',()=>{const c={id:'x',version:1,advertising:true,matching:true,withdrawn:false,gpc:false,notice_version:NOTICE_VERSION,expires_at:'2099-01-01'};expect(canSend(c,{...c,version:2,withdrawn:true})).toBe(false);});
});
