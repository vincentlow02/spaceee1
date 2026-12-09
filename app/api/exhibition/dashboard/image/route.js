import {ownerSession} from '@/lib/supabase/exhibitionSession';
import {requireAdminSession} from '@/lib/supabase/exhibitionAdmin';
import {findOwnerExhibitionSession,readExhibitionPreview} from '@/lib/supabase/exhibitionPreviews';
import {guardedCurrentGeneration} from '@/lib/supabase/exhibitionGuardian';
import {exhibitionPreviewResponse} from '@/lib/exhibitionPreviewResponse';
import {isGenerationId} from '@/features/exploration/generationTrace';
import {allowsPrivateExhibitionRead} from '@/features/exhibition/sessionSecurity';

export const runtime='nodejs';
const fail=status=>new Response(null,{status,headers:{'Cache-Control':'private, no-store'}});

export async function GET(request) {
  if (process.env.NODE_ENV!=='development'&&process.env.SPACEEE_ADMIN_DASHBOARD_ENABLED!=='1') return fail(404);
  if (!allowsPrivateExhibitionRead(request)) return fail(403);
  const generationId=new URL(request.url).searchParams.get('generation');
  if (!isGenerationId(generationId)) return fail(400);
  try {
    const {db,ownerId}=await ownerSession();
    await requireAdminSession(db,ownerId);
    const session=await findOwnerExhibitionSession(db,ownerId);
    if (session?.state?.stage!=='result'||session.state.generationId!==generationId||
      !await guardedCurrentGeneration(db,session,generationId)) return fail(410);
    const preview=await readExhibitionPreview(db,session,generationId,{includeProvider:true});
    return preview?await exhibitionPreviewResponse(request,preview):fail(410);
  } catch(error) {
    return fail(['OWNER_REQUIRED','SESSION_UNAVAILABLE','ADMIN_REQUIRED'].includes(error?.message)?401:503);
  }
}
