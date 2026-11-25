import {displaySession} from '@/lib/supabase/exhibitionSession';
import {parseExhibitionState} from '@/features/exhibition/sessionState';
import {readSavedExhibitionResult} from '@/features/exhibition/resultState';
import {LATENCY_AUDIT_HEADER} from '@/features/exploration/latencyAudit';
import {readExhibitionPreview} from '@/lib/supabase/exhibitionPreviews';
import {exhibitionPreviewResponse} from '@/lib/exhibitionPreviewResponse';
import {isGenerationId} from '@/features/exploration/generationTrace';
import {guardedCurrentGeneration,guardianDeploymentEnabled} from '@/lib/supabase/exhibitionGuardian';

export const runtime='nodejs';
export async function GET(request) {
  const headers={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff'};
  try {
    const {db,session}=await displaySession();
    const state=parseExhibitionState(session.state);
    const generationId=state.generationId;
    const params=request && new URL(request.url).searchParams;
    const requestedId=params?.get('generation');
    if (params?.has('download') || (requestedId && !isGenerationId(requestedId))) return new Response(null,{status:400,headers});
    if (guardianDeploymentEnabled() && (!generationId || (requestedId && requestedId!==generationId)
        || !await guardedCurrentGeneration(db,session,generationId))) return new Response(null,{status:404,headers});
    if (requestedId) {
      const preview=await readExhibitionPreview(db,session,requestedId,{includeProvider:true});
      if (preview) return await exhibitionPreviewResponse(request,preview);
      if (params.has('preview')) return new Response(null,{status:410,headers});
    }
    if (!generationId || (requestedId && requestedId!==generationId)) {
      return new Response(null,{status:404,headers});
    }
    const job=await readSavedExhibitionResult(db,session.owner_id,generationId);
    if (!job) return new Response(null,{status:404,headers});
    const version=await db.from('space_generations').select('storage_path,space_id')
      .eq('id',job.history_version_id).maybeSingle();
    if (version.error) throw new Error('SESSION_UNAVAILABLE');
    if (!version.data) return new Response(null,{status:404,headers});
    const expected=`${session.owner_id}/${version.data.space_id}/${job.history_version_id}`;
    if (version.data.storage_path!==expected) return new Response(null,{status:404,headers});
    const audit=request?.headers.get(LATENCY_AUDIT_HEADER)==='1';
    const storageStartedAt=audit ? performance.now() : null;
    const image=await db.storage.from('space-images').download(expected);
    if (audit) headers['X-Spaceee-Storage-Duration-Ms']=String(Math.round(performance.now()-storageStartedAt));
    if (image.error) throw new Error('SESSION_UNAVAILABLE');
    if (!image.data || !['image/png','image/jpeg','image/webp'].includes(image.data.type)) {
      return new Response(null,{status:404,headers});
    }
    return new Response(image.data,{headers:{...headers,'Content-Type':image.data.type}});
  } catch(error) {return new Response(null,{status:error?.message==='PAIRING_REQUIRED'?401:503,headers});}
}
