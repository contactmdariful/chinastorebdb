export const CONSENT_REGIONS=new Set('AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB CH CA'.split(' '));
export interface PrivacyChoice { advertising:'granted'|'denied'|null; matching:boolean; gpc:boolean; withdrawn:boolean; }
export function privacyDecision(country:string|null,choice:PrivacyChoice){
 const required=!country||country==='XX'||country==='T1'||CONSENT_REGIONS.has(country);
 const refused=choice.gpc||choice.withdrawn||choice.advertising==='denied';
 const advertising=!refused&&(choice.advertising==='granted'||(!required&&choice.advertising===null));
 return {requiresAnswer:required&&!refused&&choice.advertising===null,advertising,matching:advertising&&choice.matching,essential:true};
}
