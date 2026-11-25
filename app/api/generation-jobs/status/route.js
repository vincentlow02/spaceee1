import {createSupabaseServiceClient,createVerifiedGenerationJobsRepository} from '@/lib/supabase/generationJobs';
import {verifiedGuest} from '@/lib/supabase/server';
import {createBackendTrace,GENERATION_TRACE_HEADER,isGenerationId} from '@/features/exploration/generationTrace';
import {reconcileSavedGeneration} from '@/features/exploration/reconcileSavedGeneration';
import {persistentGenerationJobsEnabled} from '@/features/exploration/generationJobsRepository';
import {persistGenerationTrace} from '@/features/exploration/persistGenerationTrace';
import {isOwner} from '@/features/exhibition/sessionSecurity';
import {findOwnerExhibitionSession,readExhibitionPreview} from '@/lib/supabase/exhibitionPreviews';
import {exhibitionPreviewResult} from '@/features/exhibition/previewState';
import {guardedCurrentGeneration,guardianDeploymentEnabled,requireControllerDevice} from '@/lib/supabase/exhibitionGuardian';

export const runtime='nodejs';

const reply=(data,status=200,headers={})=>Response.json(data,{
  status,headers:{'Cache-Control':'private, no-store',...headers},
});

export async function GET(request) {
  const generationId=new URL(request.url).searchParams.get('generation_id');
  if(!isGenerationId(generationId))return reply({error:'Invalid generation ID.'},400);
  try {
    const {user,supabase}=await verifiedGuest();
    const guarded=guardianDeploymentEnabled();
    const exhibition=guarded || request.headers.get('X-Spaceee-Exhibition-Control')==='1';
    if (exhibition && !isOwner(user,process.env.SPACEEE_EXHIBITION_OWNER_ID)) {
      return reply({error:'Owner authorization required.'},403);
    }
    if (guarded) {
      const db=createSupabaseServiceClient();
      await requireControllerDevice(db,user.id);
      const session=await findOwnerExhibitionSession(db,user.id);
      if (!await guardedCurrentGeneration(db,session,generationId)) {
        return reply({generationId,errorCode:'GENERATION_NOT_FOUND'},404);
      }
    }
    const jobs=await createVerifiedGenerationJobsRepository(user.id);
    let job=await jobs.getForOwner(generationId,user.id);
    if(!job)return reply({generationId,error:'Generation not found.',errorCode:'GENERATION_NOT_FOUND'},404);
    if (job.abandoned_at) {
      const reservationPending=!job.exhibition_release && ['running','image_generated','needs_review'].includes(job.status);
      return reply({generationId,status:'abandoned',terminal:!reservationPending,reservationPending},200,{
        [GENERATION_TRACE_HEADER]:generationId,'X-Spaceee-Persistent-Jobs':'enabled',
      });
    }
    if (job.exhibition_release?.reason==='preview_ready') {
      if (!exhibition) return reply({generationId,status:'image_generated',terminal:false});
      const db=createSupabaseServiceClient();
      const session=await findOwnerExhibitionSession(db,user.id);
      const preview=session && await readExhibitionPreview(db,session,generationId);
      return reply(preview
        ? {generationId,status:'preview_ready',terminal:true,preview,result:exhibitionPreviewResult(preview)}
        : {generationId,status:'failed',terminal:true,errorCode:'PREVIEW_EXPIRED'},200,
      {[GENERATION_TRACE_HEADER]:generationId,'X-Spaceee-Persistent-Jobs':'enabled'});
    }
    const before=job.status;
    const reconcileStarted=performance.now();
    job=await reconcileSavedGeneration({supabase,jobs,job,generationId,ownerId:user.id});
    if (before!=='saved' && job.status==='saved') {
      const trace=createBackendTrace(generationId);
      const event=trace.record('generation','generation.saved','completed',{metadata:{source:'status_recovery'}});
      const recovery=trace.record('persistence','persistence.reconciled','completed',{
        durationMs:performance.now()-reconcileStarted,metadata:{source:'status_recovery'},
      });
      if (persistentGenerationJobsEnabled()) {
        await persistGenerationTrace(jobs,{generationId,ownerId:user.id,events:[event,recovery].filter(Boolean)});
      }
    }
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
    if(error.message==='CONTROLLER_REQUIRED') return reply({error:'Controller authorization required.'},403);
    console.error('Generation status lookup failed.',{
      generationId,
      errorCode:/^[A-Z][A-Z0-9_]{0,63}$/.test(error?.code || '')?error.code:'GENERATION_STATUS_UNAVAILABLE',
    });
    return reply({error:'Generation status is temporarily unavailable.'},503);
  }
}
