import {createVerifiedGenerationJobsRepository} from '@/lib/supabase/generationJobs';
import {verifiedGuest} from '@/lib/supabase/server';
import {GENERATION_TRACE_HEADER,isGenerationId} from '@/features/exploration/generationTrace';

export const runtime='nodejs';

const reply=(data,status=200,headers={})=>Response.json(data,{
  status,headers:{'Cache-Control':'private, no-store',...headers},
});

export async function GET(request) {
  const generationId=new URL(request.url).searchParams.get('generation_id');
  if(!isGenerationId(generationId))return reply({error:'Invalid generation ID.'},400);
  try {
    const {user,supabase}=await verifiedGuest();
    const jobs=await createVerifiedGenerationJobsRepository(user.id);
    const job=await jobs.getForOwner(generationId,user.id);
    if(!job)return reply({generationId,error:'Generation not found.',errorCode:'GENERATION_NOT_FOUND'},404);
    let result=null;
    if(job.status==='saved'&&job.history_version_id){
      const {data:version,error}=await supabase.from('space_generations')
        .select('id,spatial_plan').eq('id',job.history_version_id).maybeSingle();
      if(error)throw error;
      if(version)result={
        imageUrl:`/api/spaces/image?version=${version.id}`,
        spatialPlan:version.spatial_plan,serverPersisted:true,
      };
    }
    return reply({
      generationId,status:job.status,progress:null,errorCode:job.error_code,result,
      terminal:['saved','save_failed','failed','needs_review'].includes(job.status),
    },200,{[GENERATION_TRACE_HEADER]:generationId,'X-Spaceee-Persistent-Jobs':'enabled'});
  } catch(error) {
    if(error.message==='SESSION_UNAVAILABLE'){
      return reply({error:'Your guest session is unavailable. Please retry.',errorCode:'SESSION_UNAVAILABLE'},401);
    }
    console.error('Generation status lookup failed.',{
      generationId,
      errorCode:/^[A-Z][A-Z0-9_]{0,63}$/.test(error?.code || '')?error.code:'GENERATION_STATUS_UNAVAILABLE',
    });
    return reply({error:'Generation status is temporarily unavailable.'},503);
  }
}
