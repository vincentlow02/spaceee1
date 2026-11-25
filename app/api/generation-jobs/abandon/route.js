import {verifiedGuest} from '@/lib/supabase/server';
import {createSupabaseServiceClient,createVerifiedGenerationJobsRepository} from '@/lib/supabase/generationJobs';
import {isGenerationId} from '@/features/exploration/generationTrace';
import {JsonRequestError,readJsonRequest} from '@/features/exploration/readJsonRequest';
import {isOwner,isSameOrigin} from '@/features/exhibition/sessionSecurity';
import {guardianDeploymentEnabled,requireControllerDevice} from '@/lib/supabase/exhibitionGuardian';

export const runtime='nodejs';
const reply=(body,status)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});

export async function POST(request) {
  if (!isSameOrigin(request)) return reply({error:'Invalid origin.'},403);
  try {
    const {generationId}=await readJsonRequest(request,2048);
    if (!isGenerationId(generationId)) return reply({error:'Invalid generation.'},400);
    const {user}=await verifiedGuest();
    const guarded=guardianDeploymentEnabled();
    if ((guarded || process.env.SPACEEE_EXHIBITION_OWNER_ID || request.headers.get('X-Spaceee-Exhibition-Control')==='1') &&
        !isOwner(user,process.env.SPACEEE_EXHIBITION_OWNER_ID)) {
      return reply({error:'Owner authorization required.'},403);
    }
    if (guarded) {
      const db=createSupabaseServiceClient();
      const hash=await requireControllerDevice(db,user.id);
      const {data,error}=await db.rpc('dismiss_guarded_exhibition_generation',{
        p_owner:user.id,p_controller:hash,p_generation:generationId,
      });
      if (error) throw new Error('DISMISSAL_UNAVAILABLE');
      return data===true ? reply({abandoned:true},200) : reply({error:'Controller authorization required.'},403);
    }
    const jobs=await createVerifiedGenerationJobsRepository(user.id);
    await jobs.abandon({generationId,ownerId:user.id});
    return reply({abandoned:true},200);
  } catch(error) {
    if (error instanceof JsonRequestError) return reply({error:'Invalid generation.'},error.status);
    if (error?.message==='SESSION_UNAVAILABLE') return reply({error:'Authentication required.'},401);
    if (error?.message==='CONTROLLER_REQUIRED') return reply({error:'Controller authorization required.'},403);
    return reply({error:'Unable to record dismissal.'},503);
  }
}
