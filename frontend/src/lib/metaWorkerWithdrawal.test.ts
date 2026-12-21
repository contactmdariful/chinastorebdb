import {describe,it,expect,vi} from 'vitest';
import {drainMeta,type Job} from '../../.lovable/staging/meta-phase2/functions/_shared/metaWorker';
import {NOTICE_VERSION} from './metaPolicy';
const now=Date.parse('2026-11-20T10:00:00Z');
const c={id:'local',version:1,advertising:true,matching:true,withdrawn:false,gpc:false,notice_version:NOTICE_VERSION,expires_at:'2099-01-01'};
const job:Job={id:'localjob',event_name:'Purchase',event_id:'purchase_local',occurred_at:'2026-11-20T09:59:00Z',source_url:'https://chinastorebdb.com/',custom_data:{value:3499,currency:'BDT'},consent:c,mode:'test',attempts:1,lease_token:'locallease'};
const ctx={latest:c,matching:{client_ip_address:'192.0.2.1',client_user_agent:'Synthetic QA'},orderStatus:'confirmed',deleted:false,enabled:true};
describe('delayed Purchase immediate pre-send guard',()=>{
 it('withdrawal between hashing and dispatch sends nothing',async()=>{
  const send=vi.fn();const context=vi.fn().mockResolvedValueOnce(ctx).mockResolvedValueOnce({...ctx,latest:{...c,version:2,withdrawn:true}});
  await drainMeta({claim:async()=>[job],context,finish:async()=>true},send,now);expect(send).not.toHaveBeenCalled();
 });
 it('cancellation between hashing and dispatch sends nothing',async()=>{
  const send=vi.fn();const context=vi.fn().mockResolvedValueOnce(ctx).mockResolvedValueOnce({...ctx,orderStatus:'cancelled'});
  await drainMeta({claim:async()=>[job],context,finish:async()=>true},send,now);expect(send).not.toHaveBeenCalled();
 });
});
