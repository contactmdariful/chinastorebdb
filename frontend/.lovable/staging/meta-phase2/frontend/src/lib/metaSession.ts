export class CheckoutSession {
 private id:string|null=null;
 private submitted=false;
 open():{id:string;fresh:boolean} { if(this.id)return {id:this.id,fresh:false};this.id=crypto.randomUUID();return {id:this.id,fresh:true}; }
 submit():{id:string;fresh:boolean} {const session=this.open();const fresh=!this.submitted;this.submitted=true;return {id:session.id,fresh};}
 close(){this.id=null;this.submitted=false;}
}
export function orderPlacedId(orderId:string){return `order_${orderId}`;}
export function purchaseId(orderId:string){return `purchase_${orderId}`;}
