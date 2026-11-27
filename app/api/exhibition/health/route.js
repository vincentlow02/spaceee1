import {timingSafeEqual} from 'node:crypto';
import {EXHIBITION_HEALTH_CHECK} from '@/features/exhibition/exhibitionHealth';
import {digestSecret} from '@/features/exhibition/sessionSecurity';
import {isUuid} from '@/features/exploration/cloudContract';
import {guardianDeploymentEnabled} from '@/lib/supabase/exhibitionGuardian';
import {readExhibitionHealth} from '@/lib/supabase/exhibitionHealth';
import {createSupabaseServiceClient} from '@/lib/supabase/generationJobs';

export const runtime='nodejs';
const headers={'Cache-Control':'private, no-store','Vary':'Authorization','X-Content-Type-Options':'nosniff'};

export async function GET(request) {
  const expected=digestSecret(process.env.SPACEEE_EXHIBITION_HEALTH_TOKEN);
  if (!expected) return new Response(null,{status:404,headers});
  const token=/^Bearer (\S+)$/i.exec(request.headers.get('authorization')??'')?.[1];
  const actual=digestSecret(token);
  if (!actual||!timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(actual,'hex'))) {
    return new Response(null,{status:401,headers});
  }

  const owner=process.env.SPACEEE_EXHIBITION_OWNER_ID;
  const imagePath=process.env.SPACEEE_EXHIBITION_HEALTH_IMAGE_PATH;
  const parts=imagePath?.split('/');
  const configured=guardianDeploymentEnabled()
    && process.env.SPACEEE_EXHIBITION_HEALTH_TRACKING==='1'&&process.env.SPACEEE_ADMIN_DASHBOARD_ENABLED==='1'
    && isUuid(owner)&&parts?.length===3&&parts[0]===owner&&parts.every(isUuid);
  let issues=['configuration_unavailable'];
  if (configured) {
    try {
      const db=createSupabaseServiceClient({signal:AbortSignal.timeout(4500)});
      issues=await readExhibitionHealth(db,owner,imagePath);
    } catch {
      issues=['database_unavailable'];
    }
  }
  return Response.json({
    check:EXHIBITION_HEALTH_CHECK,healthy:issues.length===0,issues,
    generationPaused:process.env.SPACEEE_EXHIBITION_GENERATION_PAUSED==='1',
  },{status:issues.length?503:200,headers});
}
