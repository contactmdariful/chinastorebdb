import {productionUrl,BROWSER_EVENTS} from '../../../functions/_shared/metaPolicy';
export interface TrackingAdapter {
 permitted:()=>Promise<boolean>;browser:(name:string,data:Record<string,unknown>,id:string)=>void;
 server:(name:string,data:Record<string,unknown>,id:string,url:string)=>Promise<void>;
}
/** Dependency-injected staged coordinator: production-only, no queues replayed after consent grant, no business sends. */
export class MetaCoordinator {
 private navigation:string|null=null;
 private browserOrderIds=new Set<string>();
 constructor(private adapter:TrackingAdapter,private currentUrl:()=>string){}
 async track(name:string,data:Record<string,unknown>,eventId=crypto.randomUUID()):Promise<void>{
  const url=productionUrl(this.currentUrl());
  if(!url||!BROWSER_EVENTS.includes(name as typeof BROWSER_EVENTS[number])||!await this.adapter.permitted())return;
  // Re-read URL/permission after asynchronous consent resolution to prevent navigation/withdrawal races.
  if(productionUrl(this.currentUrl())!==url||!await this.adapter.permitted())return;
  this.adapter.browser(name,data,eventId);
  await this.adapter.server(name,data,eventId,url).catch(()=>{});
 }
 async pageView(navigationId:string){
  if(this.navigation===navigationId)return;this.navigation=navigationId;await this.track('PageView',{});
 }
 async orderPlaced(order:{id:string;total:number;content_ids:string[];num_items:number}){
  const url=productionUrl(this.currentUrl());
  if(!url||this.browserOrderIds.has(order.id)||!await this.adapter.permitted())return;
  if(productionUrl(this.currentUrl())!==url||!await this.adapter.permitted())return;
  this.browserOrderIds.add(order.id);
  this.adapter.browser('OrderPlaced',{value:order.total,currency:'BDT',content_ids:order.content_ids,content_type:'product',num_items:order.num_items,order_id:order.id},`order_${order.id}`);
  // Server copy belongs to committed record, never this browser coordinator.
 }
}
