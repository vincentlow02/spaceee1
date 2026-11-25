import {ownerSession} from '@/lib/supabase/exhibitionSession';
import {findOwnerExhibitionSession,readExhibitionPreview} from '@/lib/supabase/exhibitionPreviews';
import {exhibitionPreviewResponse} from '@/lib/exhibitionPreviewResponse';
import {isGenerationId} from '@/features/exploration/generationTrace';
import {guardedCurrentGeneration,requireControllerDevice} from '@/lib/supabase/exhibitionGuardian';

export const runtime='nodejs';

export async function GET(request) {
  const fail=status=>new Response(null,{status,headers:{'Cache-Control':'private, no-store'}});
  const params=new URL(request.url).searchParams;
  const generationId=params.get('generation');
  if (!isGenerationId(generationId)) return fail(400);
  try {
    const {ownerId,db}=await ownerSession();
    await requireControllerDevice(db,ownerId);
    const session=await findOwnerExhibitionSession(db,ownerId);
    if (!await guardedCurrentGeneration(db,session,generationId)) return fail(410);
    const preview=session && await readExhibitionPreview(db,session,generationId,{includeProvider:true});
    if (!preview) return fail(410);
    return await exhibitionPreviewResponse(request,preview);
  } catch (error) {
    return fail(['OWNER_REQUIRED','SESSION_UNAVAILABLE','CONTROLLER_REQUIRED'].includes(error?.message) ? 401 : 503);
  }
}
