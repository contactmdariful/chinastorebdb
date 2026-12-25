import {forwardRef,useEffect,useState} from 'react';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {FunctionsHttpError} from '@supabase/supabase-js';
import {supabase} from '@/integrations/supabase/client';
import {Card,CardHeader,CardTitle,CardDescription,CardContent} from '@/components/ui/card';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Button} from '@/components/ui/button';
import {Switch} from '@/components/ui/switch';
import {useToast} from '@/hooks/use-toast';
import ExtraPixels from './ExtraPixels';

type Config={pixel_id:string;dataset_id:string;test_event_code:string;browser_pixel_enabled:boolean;server_capi_enabled:boolean;debug_enabled:boolean;phase2_enabled:boolean;purchase_customer_matching:boolean;purchase_on_confirm:boolean;site_url:string};
const defaults:Config={pixel_id:'',dataset_id:'',test_event_code:'',browser_pixel_enabled:false,server_capi_enabled:false,debug_enabled:false,phase2_enabled:false,purchase_customer_matching:false,purchase_on_confirm:true,site_url:'https://chinastorebdb.com'};
const str=(v:unknown)=>typeof v==='string'?v:'';

const MetaTrackingSettings=forwardRef<HTMLDivElement>((_,ref)=>{
 const [config,setConfig]=useState(defaults);const [raw,setRaw]=useState<Record<string,unknown>>({});
 const [token,setToken]=useState('');const [justSaved,setJustSaved]=useState<Date|null>(null);const [testResult,setTestResult]=useState<string|null>(null);
 const qc=useQueryClient();const {toast}=useToast();
 const saved=useQuery({queryKey:['admin-meta-public-config'],queryFn:async()=>{
  const {data,error}=await supabase.from('site_settings').select('value').eq('key','meta_tracking_config').maybeSingle();
  if(error)throw error;return (data?.value||{}) as Record<string,unknown>;
 }});
 // Only existence and date are read: the filter runs on the server, so the token value never comes back to the browser.
 const fetchTokenStatus=async()=>{
  const {data,error}=await supabase.from('site_settings').select('updated_at').eq('key','meta_tracking_secrets').not('value->>capi_access_token','is',null).neq('value->>capi_access_token','').maybeSingle();
  if(error)throw error;return data as {updated_at:string}|null;
 };
 const tokenRow=useQuery({queryKey:['admin-meta-token-status'],queryFn:fetchTokenStatus,staleTime:0});
 useEffect(()=>{if(saved.data){const r=saved.data;setRaw(r);setConfig({...defaults,pixel_id:str(r.pixel_id),dataset_id:str(r.dataset_id),test_event_code:str(r.test_event_code),site_url:str(r.site_url)||defaults.site_url,
  browser_pixel_enabled:r.browser_pixel_enabled===true,server_capi_enabled:r.server_capi_enabled===true,debug_enabled:r.debug_enabled===true,phase2_enabled:r.phase2_enabled===true,purchase_customer_matching:r.purchase_customer_matching===true,purchase_on_confirm:r.purchase_on_confirm!==false});}},[saved.data]);
 const save=useMutation({mutationFn:async()=>{
  for(const [n,v] of [['Pixel ID',config.pixel_id],['Dataset ID',config.dataset_id]] as const)if(v&&!/^\d{5,30}$/.test(v))throw new Error(`${n} must contain 5–30 digits`);
  if(config.test_event_code&&!/^[A-Za-z0-9_-]{2,40}$/.test(config.test_event_code))throw new Error('Test Event Code looks invalid');
  // Keep any other stored fields so saving never wipes existing settings.
  const fresh=await supabase.from('site_settings').select('value').eq('key','meta_tracking_config').maybeSingle();
  const latest=(fresh.data?.value as Record<string,unknown>|undefined)||raw;
  const {error}=await supabase.from('site_settings').upsert({key:'meta_tracking_config',value:{...latest,...config}},{onConflict:'key'});if(error)throw error;
  const t=token.replace(/\s+/g,'');
  if(t){
   if(!/^[A-Za-z0-9]{40,}$/.test(t))throw new Error('Access token looks invalid — copy it again from Events Manager → Settings → Conversions API → Generate access token');
   const {error:e2}=await supabase.from('site_settings').upsert({key:'meta_tracking_secrets',value:{capi_access_token:t}},{onConflict:'key'});if(e2)throw e2;
   // Read back from the server so "saved" is only shown when the token is really stored.
   const after=await fetchTokenStatus();if(!after)throw new Error('Access token was not saved. Check your admin access and try again.');
   return {tokenSaved:true};
  }
  return {tokenSaved:false};
 },onSuccess:r=>{setToken('');if(r.tokenSaved)setJustSaved(new Date());void qc.invalidateQueries({queryKey:['admin-meta-public-config']});void qc.invalidateQueries({queryKey:['admin-meta-token-status']});void qc.invalidateQueries({queryKey:['site-settings-all']});toast({title:r.tokenSaved?'Meta settings and access token saved':'Meta settings saved'});},
 onError:e=>toast({title:(e as Error).message,variant:'destructive'})});
 const test=useMutation({mutationFn:async()=>{
  const {data,error}=await supabase.functions.invoke('meta-capi',{body:{event_name:'PageView',event_id:`admin_test_${crypto.randomUUID()}`,event_source_url:config.site_url,custom_data:{}}});
  if(error){const d=error instanceof FunctionsHttpError?await error.context.text():error.message;throw new Error(d);}
  return data as {success?:boolean;status?:number;message?:string;error?:string;reason?:string;meta_response?:{events_received?:number;error?:{message?:string}}};
 },onSuccess:d=>{
  if(d?.success)setTestResult(`Meta accepted the test event (${d.meta_response?.events_received??0} received). Check Events Manager → Test Events.`);
  else setTestResult(`Not sent: ${d?.meta_response?.error?.message||d?.error||d?.message||d?.reason||'unknown reason'}`);
 },onError:e=>setTestResult(`Failed: ${(e as Error).message}`)});
 const tokenSaved=!!tokenRow.data;
 const serverReady=config.server_capi_enabled&&!!config.pixel_id&&tokenSaved;
 return <Card ref={ref}><CardHeader><CardTitle>Meta Pixel & Conversions API</CardTitle><CardDescription>Production domains: chinastorebdb.com and www.chinastorebdb.com</CardDescription></CardHeader><CardContent className="space-y-5">
 <div className="space-y-2"><Label htmlFor="meta-pixel-id">Pixel ID</Label><Input id="meta-pixel-id" inputMode="numeric" value={config.pixel_id} onChange={e=>setConfig({...config,pixel_id:e.target.value.trim()})}/></div>
 <div className="space-y-2"><Label htmlFor="meta-dataset-id">Dataset ID (optional — uses Pixel ID if empty)</Label><Input id="meta-dataset-id" inputMode="numeric" value={config.dataset_id} onChange={e=>setConfig({...config,dataset_id:e.target.value.trim()})}/></div>
 <div className="space-y-2"><Label htmlFor="meta-token">Conversions API Access Token</Label>
  <Input id="meta-token" name="meta-capi-token" type="password" autoComplete="new-password" data-1p-ignore data-lpignore="true" spellCheck={false} placeholder={tokenSaved?'Saved — enter a new token only to replace it':'Paste token from Events Manager → Settings → Conversions API'} value={token} onChange={e=>setToken(e.target.value)}/>
  <p className="text-sm text-muted-foreground">{tokenRow.isLoading?'Checking…':tokenRow.isError?'Could not check the token. Reload the page.':tokenSaved?`✓ Token saved on the server${tokenRow.data?.updated_at?` (last updated ${new Date(tokenRow.data.updated_at).toLocaleString()})`:''}. For security it is never shown again — the empty box is normal.`:'No token saved yet. Paste it and press Save settings.'}</p>
  {justSaved&&<p className="text-sm text-primary font-medium" role="status">New access token saved at {justSaved.toLocaleTimeString()}.</p>}
  {token&&<p className="text-sm text-muted-foreground">Press Save settings to store this token.</p>}</div>
 <div className="space-y-2"><Label htmlFor="meta-test-code">Test Event Code (optional)</Label><Input id="meta-test-code" placeholder="TEST12345" value={config.test_event_code} onChange={e=>setConfig({...config,test_event_code:e.target.value.trim()})}/>
  <p className="text-sm text-muted-foreground">While filled, server events go to Test Events only. Clear it when testing is finished.</p></div>
 <label className="flex items-center justify-between">Browser Pixel<Switch checked={config.browser_pixel_enabled} onCheckedChange={v=>setConfig({...config,browser_pixel_enabled:v})}/></label>
 <label className="flex items-center justify-between">Server CAPI<Switch checked={config.server_capi_enabled} onCheckedChange={v=>setConfig({...config,server_capi_enabled:v})}/></label>
 <label className="flex items-center justify-between gap-3">Send hashed customer details (phone, name, area)<Switch checked={config.purchase_customer_matching} onCheckedChange={v=>setConfig({...config,purchase_customer_matching:v})}/></label>
 <div className="rounded-md border p-3 space-y-1">
  <label className="flex items-center justify-between gap-3 font-medium">Purchase ম্যানুয়াল কন্ট্রোল<Switch checked={config.purchase_on_confirm} onCheckedChange={v=>setConfig({...config,purchase_on_confirm:v})}/></label>
  <p className="text-sm text-muted-foreground">{config.purchase_on_confirm
   ?'চালু: আপনি অর্ডার কনফার্ম করলে তবেই Purchase যায়, শুধু সার্ভার থেকে।'
   :'বন্ধ: অর্ডার প্লেস হলেই Purchase যায়, ব্রাউজার ও সার্ভার দুটো থেকে। কনফার্ম করলে OrderConfirmed যায়। সন্দেহজনক অর্ডার ও ২৪ ঘণ্টায় একই নম্বরের দ্বিতীয় অর্ডার কনফার্মের পর যায়।'}</p>
  <p className="text-xs text-muted-foreground">বদলানোর পর Save settings চাপুন।</p>
 </div>
 <label className="flex items-center justify-between">Debug mode<Switch checked={config.debug_enabled} onCheckedChange={v=>setConfig({...config,debug_enabled:v})}/></label>
 <p className="text-sm">Server status: <span className={serverReady?'text-primary font-medium':'text-destructive font-medium'}>{serverReady?'Ready':!config.server_capi_enabled?'Server CAPI is off':!config.pixel_id?'Pixel ID missing':'Access token missing'}</span></p>
 <ExtraPixels mainPixel={config.pixel_id}/>
 <div className="flex flex-wrap gap-2">
  <Button disabled={save.isPending||saved.isLoading} onClick={()=>save.mutate()}>{save.isPending?'Saving…':'Save settings'}</Button>
  <Button variant="outline" disabled={test.isPending||!serverReady||!saved.data?.test_event_code||save.isPending} title={!saved.data?.test_event_code?'Save a Test Event Code first':undefined} onClick={()=>test.mutate()}>{test.isPending?'Sending…':'Send test event'}</Button>
 </div>
 {!saved.data?.test_event_code&&<p className="text-sm text-muted-foreground">Test button needs a saved Test Event Code so nothing reaches your live reports.</p>}
 {testResult&&<p className="text-sm" role="status">{testResult}</p>}
 </CardContent></Card>;
});
MetaTrackingSettings.displayName='MetaTrackingSettings';export default MetaTrackingSettings;
