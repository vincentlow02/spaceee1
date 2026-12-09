import {after} from 'next/server.js';
import {
  GenerationRequestValidationError,
  prepareGenerationRequest,
} from '@/features/exploration/generationRequest';
import { buildGenerationResponsePayload } from '@/features/exploration/generationResponse';
import { executeDirectMaterialGeneration } from '@/features/exploration/directMaterialGenerationExecution';
import { generateQwenImage } from '@/lib/qwenImage';
import { createGenerationTrace, GENERATION_TRACE_HEADER, isGenerationId } from '@/features/exploration/generationTrace';
import { persistentGenerationJobsEnabled } from '@/features/exploration/generationJobsRepository';
import {
  createVerifiedGenerationJobsRepository,
  createSupabaseServiceClient,
} from '@/lib/supabase/generationJobs';
import { verifiedGuest } from '@/lib/supabase/server';
import { persistGeneratedImage, prepareImagePersistenceContext, serverImagePersistenceEnabled } from '@/features/exploration/imagePersistence';
import { captureAppFailure } from '@/lib/monitoring/captureAppFailure';
import { prepareDirectMaterialGeneration } from '@/features/exploration/directMaterialGenerationV1.mjs';
import { generationEventStream } from '@/features/exploration/generationEventStream';
import { createProgressiveSaveTicket } from '@/features/exploration/progressiveSaveTicket';
import { isTrustedDashscopeImageUrl } from '@/lib/spaceImageDownload';
import { isOwner,isSameOrigin } from '@/features/exhibition/sessionSecurity';
import { LATENCY_AUDIT_HEADER, latencyAuditEvents } from '@/features/exploration/latencyAudit';
import {findOwnerExhibitionSession,publishExhibitionPreview} from '@/lib/supabase/exhibitionPreviews';
import {exhibitionPreviewResult} from '@/features/exhibition/previewState';
import {admitGuardedAttempt,exhibitionBroadcastChannel,finishGuardedAttempt,guardianDeploymentEnabled,releaseGuardedOccupancy,requireControllerDevice,reserveGuardedGeneration} from '@/lib/supabase/exhibitionGuardian';
import {
  EXHIBITION_DEADLINE_HEADER,
  exhibitionDeadlineExceeded,
  remainingProviderTimeoutMs,
  resolveExhibitionDeadlineAt,
} from '@/features/exhibition/generationDeadlines';

export const runtime = 'nodejs';
// Keep the platform ceiling above the default non-exhibition 120s provider abort
// so workspace settlement is not cut off. Exhibition enforces a 90s visible
// deadline in-process rather than lowering this shared route limit to 120.
export const maxDuration = 240;
let receivedGenerationRequest=false;

const DEFAULT_EXHIBITION_OUTPUT_SIZE='1248*832';

function exhibitionOutputSize(baselineSize) {
  const size=process.env.SPACEEE_EXHIBITION_OUTPUT_SIZE?.trim() || DEFAULT_EXHIBITION_OUTPUT_SIZE;
  const dimensions=/^([1-9]\d{0,3})\*([1-9]\d{0,3})$/.exec(size);
  if (dimensions) {
    const width=Number(dimensions[1]);
    const height=Number(dimensions[2]);
    const [baselineWidth,baselineHeight]=baselineSize.split('*').map(Number);
    const pixels=width*height;
    if (width*baselineHeight===height*baselineWidth && width<=baselineWidth &&
        pixels>=512**2 && pixels<=2048**2) return size;
  }
  throw Object.assign(new Error('Invalid exhibition output size.'),{code:'INVALID_EXHIBITION_OUTPUT_SIZE'});
}

export async function POST(request) {
  const receivedAt=performance.now();
  const instanceUse=receivedGenerationRequest ? 'reused_module' : 'first_in_module';
  receivedGenerationRequest=true;
  const requestId = request.headers.get(GENERATION_TRACE_HEADER);
  if (process.env.SPACEEE_EXHIBITION_GENERATION_PAUSED==='1') {
    return Response.json({status:'failed',errorCode:'EXHIBITION_PAUSED',error:'New generations are temporarily paused.'},{
      status:503,headers:{'Cache-Control':'no-store',...(isGenerationId(requestId) && {[GENERATION_TRACE_HEADER]:requestId})},
    });
  }
  const streamed=isGenerationId(requestId) && request.headers.get('Accept')?.includes('application/x-ndjson');
  const auditLatency=streamed && request.headers.get(LATENCY_AUDIT_HEADER)==='1';
  const guarded=guardianDeploymentEnabled();
  if (guarded && !isSameOrigin(request)) return Response.json({status:'failed',errorCode:'ORIGIN_REQUIRED'},{status:403});
  const exhibition=guarded || request.headers.get('X-Spaceee-Exhibition-Control')==='1';
  const exhibitionDeadlineAt=exhibition
    ? resolveExhibitionDeadlineAt(request.headers.get(EXHIBITION_DEADLINE_HEADER))
    : null;
  let previewDb,previewSession,deferPreviewWork,controllerHash;
  if (exhibition) {
    const tasks=[];
    try {
      after(()=>Promise.allSettled(tasks.map(task=>task())));
      deferPreviewWork=task=>tasks.push(task);
    } catch {}
  }

  // Both flows prepare the same material snapshot.
  const prepareNewRequest = body => {
    const prepared = prepareGenerationRequest(body, { requireSpaceType: true });
    if (guarded && !isGenerationId(body.experienceId)) {
      throw new GenerationRequestValidationError('A valid exhibition experience is required.');
    }
    const snapshot = { ...prepared.snapshot };
    delete snapshot.referenceMode;
    snapshot.referenceMode = 'B';
    return { ...prepared, snapshot,...(guarded && {experienceId:body.experienceId}) };
  };

  const traceEvents = [];
  const execute = onPreview => executeDirectMaterialGeneration(request, {
    GenerationRequestValidationError,
    prepareGenerationRequest: prepareNewRequest,
    verifiedGuest: async () => {
      const guest=await verifiedGuest();
      if ((process.env.SPACEEE_EXHIBITION_OWNER_ID || exhibition) &&
          !isOwner(guest.user,process.env.SPACEEE_EXHIBITION_OWNER_ID)) {
        throw new Error('OWNER_REQUIRED');
      }
      return guest;
    },
    ...(guarded && {
      reserveExhibitionGeneration:input=>reserveGuardedGeneration(previewDb,{
        ...input,controllerHash,sessionId:previewSession.session_id,
      }),
      admitExhibitionAttempt:input=>admitGuardedAttempt(previewDb,{
        ...input,controllerHash,sessionId:previewSession.session_id,
      }),
      finishExhibitionAttempt:input=>finishGuardedAttempt(previewDb,input),
      releaseExhibitionOccupancy:input=>releaseGuardedOccupancy(previewDb,input),
    }),
    ...(exhibition && {
      getProviderTimeoutMs:()=>remainingProviderTimeoutMs(exhibitionDeadlineAt),
      exhibitionDeadlineExceeded:()=>exhibitionDeadlineExceeded(exhibitionDeadlineAt),
    }),
    createTrace: generationId => createGenerationTrace({
      generationId,
      scope: 'backend',
      sink: event => {
        traceEvents.push(event);
        console.info('spaceee.trace', JSON.stringify(event));
      },
    }),
    getTraceEvents: () => traceEvents,
    isPersistentJobsEnabled: persistentGenerationJobsEnabled,
    requireGenerationLifecycle: true,
    requireImagePersistence: true,
    prepareImagePersistenceContext,
    prepareDirectMaterialGeneration: async snapshot => {
      const direct=await prepareDirectMaterialGeneration({
        spaceType: snapshot.spaceType,
        materialIds: snapshot.materials.map(material => material.materialId),
      });
      if (exhibition && direct.status==='ready') {
        const parameters=direct.request.parameters;
        parameters.size=exhibitionOutputSize(parameters.size);
      }
      return direct;
    },
    createGenerationJobsRepository: createVerifiedGenerationJobsRepository,
    generateQwenImage,
    buildGenerationResponsePayload,
    persistImageResult: serverImagePersistenceEnabled() ? persistGeneratedImage : null,
    onPreview,
    ...(exhibition && {
      deferPreviewWork,
      prepareExhibitionPreview:async ownerId=>{
        previewDb=createSupabaseServiceClient();
        if (guarded) controllerHash=await requireControllerDevice(previewDb,ownerId);
        const [session,availability]=await Promise.all([
          findOwnerExhibitionSession(previewDb,ownerId),
          previewDb.from('exhibition_previews').select('generation_id').limit(0),
        ]);
        if (!session || availability.error) throw new Error('EXHIBITION_PREVIEW_UNAVAILABLE');
        previewSession=session;
      },
      publishExhibitionPreview:async ({generationId,snapshot,payload,trace,experienceId})=>{
        if (exhibitionDeadlineExceeded(exhibitionDeadlineAt)) {
          throw Object.assign(new Error('Exhibition generation timed out before publish.'),{code:'EXHIBITION_DEADLINE_EXCEEDED'});
        }
        const preview=await publishExhibitionPreview(previewDb,previewSession,generationId,snapshot,payload.imageUrl,experienceId);
        if (preview.displayHash) {
          const notify=async()=>{
            const span=auditLatency ? trace.span('response','latency.preview_broadcast') : null;
            try {
              const outcome=await exhibitionBroadcastChannel(previewDb,preview.displayHash)
                .httpSend('changed',{revision:preview.revision},{timeout:750});
              if (outcome?.success) span?.complete();
              else span?.fail('BROADCAST_FAILED');
            } catch { span?.fail('BROADCAST_FAILED'); }
          };
          if (deferPreviewWork) deferPreviewWork(notify);
          // A failed or unavailable notification is recovered by the display poll.
        }
        return exhibitionPreviewResult(preview);
      },
    }),
    latencyAudit:auditLatency ? {receivedAt,instanceUse} : null,
  });
  if (streamed) {
    return generationEventStream(async send => {
      const response=await execute(async data => {
        if (!isTrustedDashscopeImageUrl(data.payload?.imageUrl)) return;
        const ticket=createProgressiveSaveTicket(data);
        send({type:'preview_ready',generationId:requestId,imageUrl:data.payload.imageUrl,ticket,at:Date.now()});
        console.info('spaceee.timing',JSON.stringify({generationId:requestId,event:'preview_sent',at:Date.now()}));
        send({type:'saving',generationId:requestId,at:Date.now()});
      });
      if (auditLatency) {
        try { send({type:'latency_audit',generationId:requestId,events:latencyAuditEvents(traceEvents)}); } catch {}
      }
      return response;
    },requestId);
  }
  return execute();
}
