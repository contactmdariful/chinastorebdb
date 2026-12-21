import {useEffect} from 'react';
import {useLocation} from 'react-router-dom';
import {useMetaTrackingConfig} from './useMetaTrackingConfig';
import {setMetaConfig,trackNavigation,trackMetaEvent,syncMetaConsent} from '@/lib/metaPixel';
export const useMetaTracking=()=>{
 const {data:config}=useMetaTrackingConfig();const location=useLocation();
 useEffect(()=>{
  let active=true;setMetaConfig(config??null);
  const key=location.key+location.pathname;
  if(config?.phase2_enabled)void syncMetaConsent().then(()=>{if(active)trackNavigation(key);});
  else if(config)trackNavigation(key);
  return ()=>{active=false;};
 },[config,location.key,location.pathname]);
 return {trackEvent:trackMetaEvent};
};
