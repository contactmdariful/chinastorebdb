import { sha256 } from './metaPayload.ts';
const bytes=(s:string)=>new TextEncoder().encode(s);
export async function hmac(secret:string,message:string):Promise<string>{
 const key=await crypto.subtle.importKey('raw',bytes(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const b=await crypto.subtle.sign('HMAC',key,bytes(message));
 return Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
}
function equal(a:string,b:string){let diff=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)diff|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return diff===0;}
export async function signedRequest(secret:string,headers:Headers,body:string,now=Date.now()){
 const timestamp=headers.get('x-meta-timestamp')||'',nonce=headers.get('x-meta-nonce')||'',sig=headers.get('x-meta-signature')||'';
 if(!secret || !/^\d{13}$/.test(timestamp) || !/^[a-zA-Z0-9-]{16,80}$/.test(nonce)||Math.abs(now-Number(timestamp))>60_000)return null;
 const expected=await hmac(secret,`${timestamp}.${nonce}.${await sha256(body)}`);
 return equal(expected,sig)?{nonce}:null;
}
/** Shape/window pre-check only; the key never leaves the database (verify_meta_wakeup checks HMAC + consumes nonce). */
export interface WakeupClaim {timestamp:string;nonce:string;signature:string;bodyHash:string;}
export async function wakeupClaim(headers:Headers,body:string,now=Date.now()):Promise<WakeupClaim|null>{
 const timestamp=headers.get('x-meta-timestamp')||'',nonce=headers.get('x-meta-nonce')||'',signature=headers.get('x-meta-signature')||'';
 if(!/^\d{13}$/.test(timestamp)||!/^[a-zA-Z0-9-]{16,80}$/.test(nonce)||!/^[a-f0-9]{64}$/.test(signature)||Math.abs(now-Number(timestamp))>60_000)return null;
 return {timestamp,nonce,signature,bodyHash:await sha256(body)};
}
