import {ownerSession} from '@/lib/supabase/exhibitionSession';
import {createAdminSession,requireAdminSession,revokeAdminSession,verifyAdminPassword} from '@/lib/supabase/exhibitionAdmin';
import {allowsPrivateExhibitionRead,isSameOrigin} from '@/features/exhibition/sessionSecurity';
import {readJsonRequest} from '@/features/exploration/readJsonRequest';
import {isGenerationId} from '@/features/exploration/generationTrace';
import {guardianDeploymentEnabled,manageExhibitionDevice} from '@/lib/supabase/exhibitionGuardian';
import {cloudDashboardEnabled} from '@/features/exhibition/cloudDashboard';
export const runtime='nodejs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const failure=error=>['OWNER_REQUIRED','ADMIN_REQUIRED','SESSION_UNAVAILABLE'].includes(error?.message) ? reply({error:'Authentication required.'},401) : reply({error:'Admin access unavailable.'},503);
export async function GET(request) {
  if (!allowsPrivateExhibitionRead(request)) return reply({error:'Invalid origin.'},403);
  try {const {db,ownerId}=await ownerSession();return reply({expiresAt:await requireAdminSession(db,ownerId)});} catch(error) {return failure(error);}
}
export async function POST(request) {
  if(!isSameOrigin(request))return reply({error:'Invalid origin.'},403);
  try {
    const {db,ownerId}=await ownerSession();
    const input=await readJsonRequest(request,1024);
    const {data,error}=await db.rpc('reserve_exhibition_admin_attempt',{p_owner_id:ownerId});
    if(error)throw new Error('ADMIN_UNAVAILABLE');
    if(data!==true)return reply({error:'Please try again later.'},429);
    if(!await verifyAdminPassword(input.password))return reply({error:'Incorrect password.'},401);
    return reply({expiresAt:await createAdminSession(db,ownerId)});
  } catch(error) {return failure(error);}
}
export async function DELETE(request) {
  if(!isSameOrigin(request))return reply({error:'Invalid origin.'},403);
  try {const {db,ownerId}=await ownerSession();await revokeAdminSession(db,ownerId);return reply({ok:true});} catch(error){return failure(error);}
}

export async function PATCH(request) {
  if (cloudDashboardEnabled()||!guardianDeploymentEnabled()) return reply({error:'Not available.'},404);
  if (!isSameOrigin(request)) return reply({error:'Invalid origin.'},403);
  try {
    const {db,ownerId}=await ownerSession();
    await requireAdminSession(db,ownerId);
    const {action,sessionId,experienceId,revision,runtimeVersion}=await readJsonRequest(request,1024);
    if (action==='reset_experience') {
      if (!isGenerationId(sessionId)||!isGenerationId(experienceId)||!Number.isSafeInteger(revision)||revision<0) {
        return reply({error:'A current experience and revision are required.'},400);
      }
      const {data,error}=await db.rpc('reset_guarded_exhibition_experience',{
        p_owner:ownerId,p_session:sessionId,p_experience:experienceId,p_revision:revision,
      });
      if (error) return reply({error:'Experience reset is temporarily unavailable.'},503);
      if (data!==true) return reply({error:'The experience changed. Refresh before trying again.'},409);
      return reply({ok:true});
    }
    if (action==='running') {
      if (typeof runtimeVersion!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(runtimeVersion)
        ||!Number.isFinite(Date.parse(runtimeVersion))) return reply({error:'A current runtime version is required.'},400);
      const {data,error}=await db.rpc('resume_guarded_exhibition_runtime',{p_owner:ownerId,p_expected_updated_at:runtimeVersion});
      if (error) return reply({error:'Runtime unavailable.'},503);
      if (data!==true) return reply({error:'The exhibition state changed. Refresh before trying again.'},409);
      return reply({ok:true,mode:action});
    }
    if (['paused','stopped'].includes(action)) {
      const {data,error}=await db.rpc('set_exhibition_runtime_mode',{p_owner:ownerId,p_mode:action});
      if (error || data!==true) return reply({error:'Runtime unavailable.'},503);
      return reply({ok:true});
    }
    if (!['authorize_controller','revoke_controller','revoke_display'].includes(action)) {
      return reply({error:'Invalid action.'},400);
    }
    await manageExhibitionDevice(db,ownerId,action);
    return reply({ok:true});
  } catch(error) {return failure(error);}
}
