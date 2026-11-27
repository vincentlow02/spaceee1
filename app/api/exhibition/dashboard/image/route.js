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
  const params=new URL(request.url).searchParams;
  const generationId=params.get('generation');
  const versionId=params.get('version');
  if (params.size!==1||!isGenerationId(generationId??versionId)) return fail(400);
  try {
    const {db,ownerDb,ownerId}=await ownerSession();
    await requireAdminSession(db,ownerId);
    if (versionId) {
      const {data:version,error}=await ownerDb.from('space_generations').select('space_id,storage_path').eq('id',versionId).maybeSingle();
      if (error) return fail(503);
      if (!version||version.storage_path!==ownerId+'/'+version.space_id+'/'+versionId) return fail(404);
      const {data:image,error:storageError}=await ownerDb.storage.from('space-images').download(version.storage_path);
      if (storageError||!image) return fail(404);
      return new Response(image,{headers:{'Cache-Control':'private, no-store','Content-Type':image.type,'X-Content-Type-Options':'nosniff'}});
    }
    const session=await findOwnerExhibitionSession(db,ownerId);
    if (session?.state?.stage!=='result'||session.state.generationId!==generationId||
      !await guardedCurrentGeneration(db,session,generationId)) return fail(410);
    const preview=await readExhibitionPreview(db,session,generationId,{includeProvider:true});
    return preview?await exhibitionPreviewResponse(request,preview):fail(410);
  } catch(error) {
    return fail(['OWNER_REQUIRED','SESSION_UNAVAILABLE','ADMIN_REQUIRED'].includes(error?.message)?401:503);
  }
}
