import {displaySession,ownerSession} from '@/lib/supabase/exhibitionSession';
import {guardianDeploymentEnabled,requireControllerDevice} from '@/lib/supabase/exhibitionGuardian';
import {isSameOrigin} from '@/features/exhibition/sessionSecurity';
import {readJsonRequest} from '@/features/exploration/readJsonRequest';

export const runtime='nodejs';
const reply=status=>new Response(null,{status,headers:{'Cache-Control':'private, no-store'}});
const allowed=new Set(['healthy','degraded','disconnected','unknown']);

export async function POST(request) {
  if (process.env.SPACEEE_EXHIBITION_HEALTH_TRACKING!=='1'||!guardianDeploymentEnabled()) return reply(404);
  if (!isSameOrigin(request)) return reply(403);
  let input;
  try {input=await readJsonRequest(request,1024);}
  catch {return reply(400);}
  const role=input?.role;
  if (!['controller','display','scanner'].includes(role)) return reply(400);
  try {
    let db,owner,session;
    if (role==='controller') {
      const controller=await ownerSession();
      db=controller.db;
      owner=controller.ownerId;
      await requireControllerDevice(db,owner);
      const {data,error}=await db.from('exhibition_remote_session').select('session_id').eq('id',true).eq('owner_id',owner).maybeSingle();
      if(error) return reply(503);
      session=data?.session_id;
    } else {
      const paired=await displaySession();
      db=paired.db;
      owner=paired.session.owner_id;
      session=paired.session.session_id;
    }
    if (!session) return reply(401);
    const signals=role==='controller'?{controller:'healthy'}
      :role==='display'?{display:'healthy',sync:input.socket==='connected'?'healthy':'degraded'}
      :{camera:input.camera,model:input.model};
    if (Object.values(signals).some(status=>!allowed.has(status))) return reply(400);
    const stored=await db.rpc('record_exhibition_heartbeat',{p_owner:owner,p_session:session,p_signals:signals});
    return reply(stored.error?503:204);
  } catch(error) {
    return reply(['OWNER_REQUIRED','SESSION_UNAVAILABLE','CONTROLLER_REQUIRED','PAIRING_REQUIRED'].includes(error?.message)?401:503);
  }
}
