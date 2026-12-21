import {useState} from 'react';
import {useLocation,Link} from 'react-router-dom';
import {readChoice,saveChoices} from '@/lib/consent';
import {saveMetaChoices,matchingChoice,isGpc,metaConsentNeedsServer} from '@/lib/metaConsent';
import {Button} from '@/components/ui/button';
import {Switch} from '@/components/ui/switch';
// Compatibility export for existing privacy links: navigates, never opens a popup.
export const openCookieSettings=()=>{window.location.assign('/privacy/advertising');};
export default function AdvertisingPreferences(){
 const location=useLocation();
 const [analytics,setAnalytics]=useState(()=>readChoice('analytics')==='granted'),[advertising,setAdvertising]=useState(()=>readChoice('advertising')==='granted'),[matching,setMatching]=useState(()=>matchingChoice()),[saving,setSaving]=useState(false),[error,setError]=useState(false),[saved,setSaved]=useState(false);
 const save=async(a:boolean,ad:boolean,m:boolean)=>{
  setSaving(true);saveChoices({analytics:a?'granted':'denied'});
  const result=await saveMetaChoices(ad,m);setSaving(false);const failed=!result&&metaConsentNeedsServer();setError(failed);setSaved(!failed);
 };
 if(/^\/admin(?:\/|$)/.test(location.pathname))return null;
 return <section lang="en" aria-label="Advertising preferences" className="space-y-4 border-t border-border py-6">
 <h2 className="text-lg font-semibold">Advertising preferences</h2>
 <p className="text-sm text-muted-foreground">Necessary checkout, delivery and transactional messages remain available. Advertising is optional.</p>
 <div className="flex justify-between py-2"><span>Necessary</span><span className="text-muted-foreground">Always on</span></div>
 {[{label:'Analytics, provided by Microsoft Clarity',value:analytics,set:setAnalytics},{label:'Advertising, provided by Meta',value:advertising,set:setAdvertising},{label:'Personal customer matching, provided by Meta',value:matching,set:setMatching}].map(row=><label key={row.label} className="flex items-center justify-between gap-4 py-2 text-sm"><span>{row.label}</span><Switch aria-label={row.label} checked={!isGpc()&&row.value} disabled={isGpc()||saving||(row.set===setMatching&&!advertising)} onCheckedChange={row.set}/></label>)}
 <p className="text-sm text-muted-foreground">Optional matching shares securely hashed supported customer identifiers and original visitor information with Meta for advertising measurement and optimization. It does not require cookies. Turning it off stops further matching. {isGpc()?'Your browser privacy signal applies; optional tracking is off.':''}</p>
 <Link to="/privacy/advertising" className="underline text-sm">Bangla privacy notice</Link>
 {error&&<p role="alert" className="text-destructive text-sm">Personal matching remains off until the server can record your permission. Checkout is unaffected.</p>}
 <div className="flex flex-wrap gap-3"><Button disabled={saving} onClick={()=>void save(analytics,advertising,advertising&&matching)}>{saving?'Saving…':'Save preferences'}</Button><Button variant="outline" disabled={saving} onClick={()=>{setAnalytics(false);setAdvertising(false);setMatching(false);void save(false,false,false);}}>Withdraw optional permissions</Button></div>
 {saved&&<p role="status" className="text-sm text-muted-foreground">Your preferences have been saved.</p>}
 </section>;
}
