import {
  GenerationTraceEventSchema,
  GENERATION_ATTEMPT_HEADER,
  GENERATION_TRACE_HEADER,
  isGenerationId,
  safeTraceErrorCode,
  safeTraceMetadata,
} from '@/features/exploration/generationTrace';
import {
  persistentGenerationJobsEnabled,
} from '@/features/exploration/generationJobsRepository';
import { createVerifiedGenerationJobsRepository } from '@/lib/supabase/generationJobs';
import { verifiedGuest } from '@/lib/supabase/server';

export const runtime = 'nodejs';

const reply = (data,status=200,headers={}) => Response.json(data,{
  status,headers:{'Cache-Control':'private, no-store',...headers},
});

export async function POST(request) {
  if (!persistentGenerationJobsEnabled()) return reply({error:'Not found.'},404,{'X-Spaceee-Persistent-Jobs':'disabled'});
  const generationId=request.headers.get(GENERATION_TRACE_HEADER);
  const attemptHeader=request.headers.get(GENERATION_ATTEMPT_HEADER);
  const attemptId=attemptHeader && isGenerationId(attemptHeader) ? attemptHeader : null;
  if (!isGenerationId(generationId) || (attemptHeader && !attemptId)) return reply({error:'Invalid trace.'},400);
  if (Number(request.headers.get('content-length')) > 500_000) return reply({error:'Request too large.'},413);

  let body;
  try {body=await request.json();} catch {return reply({error:'Invalid trace events.'},400);}
  if (!Array.isArray(body?.events) || body.events.length > 300) return reply({error:'Invalid trace events.'},400);
  if (JSON.stringify(body).length > 500_000) return reply({error:'Request too large.'},413);

  const events=[];
  for (const candidate of body.events) {
    const parsed=GenerationTraceEventSchema.safeParse(candidate);
    if (!parsed.success || parsed.data.generation_id !== generationId ||
        parsed.data.scope !== 'frontend' || parsed.data.attempt_id !== attemptId) {
      return reply({error:'Invalid trace events.'},400);
    }
    events.push({
      ...parsed.data,
      error_code:parsed.data.status === 'failed' ? safeTraceErrorCode(parsed.data.error_code) : null,
      metadata:safeTraceMetadata(parsed.data.metadata),
    });
  }

  try {
    const {user}=await verifiedGuest();
    const repository=await createVerifiedGenerationJobsRepository(user.id);
    await repository.appendEvents({generationId,ownerId:user.id,events});
    const failedSave=events.find(event=>event.status==='failed' && (
      event.stage==='supabase_preflight' || event.stage==='storage_upload' ||
      event.stage==='supabase_finalize' ||
      event.event_type==='persistence.flow' || event.event_type==='persistence_retry.run'
    ));
    if (failedSave) {
      try {
        await repository.transition({
          generationId,ownerId:user.id,status:'save_failed',
          errorCode:failedSave.error_code || 'CLOUD_SAVE_FAILED',
        });
      } catch(error) {
        console.error('Generation save failure status update failed.',{
          generationId,
          errorCode:/^[A-Z][A-Z0-9_]{0,63}$/.test(error?.code || '') ? error.code : 'JOB_STATUS_UPDATE_FAILED',
        });
      }
    }
    return reply({stored:events.length});
  } catch(error) {
    console.error('Generation event persistence failed.',{
      generationId,
      errorCode:/^[A-Z][A-Z0-9_]{0,63}$/.test(error?.code || '') ? error.code : 'EVENT_PERSISTENCE_FAILED',
    });
    return reply({error:'Generation events are temporarily unavailable.'},503);
  }
}
