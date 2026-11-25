import {createSupabaseServiceClient} from '@/lib/supabase/generationJobs';
import {readExhibitionDownloadToken} from '@/lib/exhibitionDownloadToken';
import {isSameOrigin} from '@/features/exhibition/sessionSecurity';
import {readJsonRequest} from '@/features/exploration/readJsonRequest';

export const runtime='nodejs';
const reply=status=>new Response(null,{status,headers:{'Cache-Control':'private, no-store'}});
const allowed=new Set(['souvenir_opened','souvenir_save_triggered']);

export async function POST(request) {
  if (process.env.SPACEEE_EXHIBITION_DASHBOARD_EVENTS!=='1') return reply(404);
  if (!isSameOrigin(request)) return reply(403);
  let input;
  try {input=await readJsonRequest(request,4096);}
  catch {return reply(400);}
  if (!allowed.has(input?.event)||typeof input?.token!=='string') return reply(400);
  const authorization=readExhibitionDownloadToken(input.token);
  if (!authorization) return reply(410);
  try {
    const {error}=await createSupabaseServiceClient().rpc('record_exhibition_souvenir_event',{
      p_owner:authorization.ownerId,p_session:authorization.sessionId,p_generation:authorization.generationId,p_event:input.event,
    });
    return reply(error?503:204);
  } catch {return reply(503);}
}
