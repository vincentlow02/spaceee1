import {verifiedGuest} from '@/lib/supabase/server';
import {createVerifiedGenerationJobsRepository} from '@/lib/supabase/generationJobs';
import {persistGeneratedImage} from '@/features/exploration/imagePersistence';
import {readProgressiveSaveTicket} from '@/features/exploration/progressiveSaveTicket';
import {readJsonRequest} from '@/features/exploration/readJsonRequest';
import {createBackendTrace,createGenerationId} from '@/features/exploration/generationTrace';
import {persistentGenerationJobsEnabled} from '@/features/exploration/generationJobsRepository';
import {persistGenerationTrace} from '@/features/exploration/persistGenerationTrace';

export const runtime='nodejs';
export const maxDuration=120;

export async function POST(request) {
  const headers={'Cache-Control':'no-store'};
  let telemetry;
  try {
    const {ticket}=await readJsonRequest(request,48_000);
    const {user,supabase}=await verifiedGuest();
    const data=readProgressiveSaveTicket(ticket,user.id);
    const jobs=await createVerifiedGenerationJobsRepository(user.id);
    const job=await jobs.getForOwner(data.generationId,user.id);
    if (!job || job.abandoned_at) return Response.json({error:'Save unavailable.'},{status:409,headers});
    if (job.status==='saved' && job.history_version_id===data.generationId) {
      return Response.json({serverPersisted:true,imageUrl:`/api/spaces/image?version=${data.generationId}`},{headers});
    }
    // A valid server-issued ticket proves Qwen returned. Storage writes use the
    // generation ID as a unique, non-overwriting key, including if an earlier
    // request is still saving after a disconnected stream.
    if (!['image_generated','save_failed'].includes(job.status)) return Response.json({error:'Save is being checked.'},{status:409,headers});
    const events=[];
    const trace=createBackendTrace(data.generationId,{attemptId:createGenerationId(),sink:event=>{
      events.push(event);
      console.info('spaceee.trace',JSON.stringify(event));
    }});
    const span=trace.span('persistence_retry','persistence_retry.run',{attempt_kind:'storage_only'});
    telemetry={jobs,generationId:data.generationId,ownerId:user.id,events,span};
    const saved=await persistGeneratedImage({supabase,ownerId:user.id,generationId:data.generationId,
      payload:data.payload,snapshot:data.snapshot,baseImageMetadata:data.baseImageMetadata,context:data.context,trace});
    if (!saved?.saved || saved.historyVersionId!==data.generationId || !saved.imageUrl) throw new Error('SAVE_UNCONFIRMED');
    const marked=await jobs.markSaved({generationId:data.generationId,ownerId:user.id,
      historyVersionId:data.generationId,providerCompleted:true});
    if (!marked?.saved) throw new Error('SAVE_UNCONFIRMED');
    span.complete({metadata:{attempt_kind:'storage_only'}});
    trace.record('generation','generation.saved','completed',{metadata:{source:'save_retry'}});
    return Response.json({serverPersisted:true,imageUrl:saved.imageUrl},{headers});
  } catch {
    telemetry?.span.fail('SAVE_RETRY_FAILED',{metadata:{attempt_kind:'storage_only'}});
    return Response.json({error:'Save unavailable.'},{status:503,headers});
  } finally {
    if (telemetry && persistentGenerationJobsEnabled()) await persistGenerationTrace(telemetry.jobs,telemetry);
  }
}
