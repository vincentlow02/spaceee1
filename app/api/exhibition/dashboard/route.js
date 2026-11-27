import {ownerSession} from '@/lib/supabase/exhibitionSession';
import {requireAdminSession} from '@/lib/supabase/exhibitionAdmin';
import {readExhibitionDashboard} from '@/lib/supabase/exhibitionDashboard';
import {guardianDeploymentEnabled} from '@/lib/supabase/exhibitionGuardian';
import {allowsPrivateExhibitionRead} from '@/features/exhibition/sessionSecurity';
import {cloudDashboardEnabled} from '@/features/exhibition/cloudDashboard';
import {isUuid} from '@/features/exploration/cloudContract';

export const runtime='nodejs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie, Sec-Fetch-Site'}});

export async function GET(request) {
  if (process.env.NODE_ENV!=='development' && process.env.SPACEEE_ADMIN_DASHBOARD_ENABLED!=='1') return reply({},404);
  if (!allowsPrivateExhibitionRead(request)) return reply({error:'Invalid origin.'},403);
  const cloudDashboard=cloudDashboardEnabled();
  if (cloudDashboard&&!isUuid(process.env.SPACEEE_EXHIBITION_OWNER_ID)) {
    return reply({error:'The candidate data source is awaiting configuration.',code:'OWNER_NOT_CONFIGURED'},503);
  }
  try {
    const {db,ownerDb,ownerId}=await ownerSession();
    if (!process.env.SPACEEE_ADMIN_PASSWORD_HASH) throw new Error('ADMIN_NOT_CONFIGURED');
    const expiresAt=await requireAdminSession(db,ownerId);
    const dashboard=await readExhibitionDashboard({db,ownerDb,ownerId,cloudDashboard});
    return reply({dashboard:{...dashboard,controls:!cloudDashboard&&guardianDeploymentEnabled()&&dashboard.coverage.runtime&&dashboard.coverage.events},expiresAt});
  } catch(error) {
    if (error?.message==='SESSION_UNAVAILABLE') return reply({error:'Sign in with the exhibition owner account.',code:'SIGN_IN'},401);
    if (error?.message==='OWNER_REQUIRED') return reply({error:'This account does not own the exhibition.',code:'OWNER_REQUIRED'},403);
    if (error?.message==='ADMIN_REQUIRED') return reply({error:'Unlock administrator access to view live data.',code:'ADMIN_REQUIRED'},401);
    const code=error?.message==='EXHIBITION_NOT_CONFIGURED' ? 'OWNER_NOT_CONFIGURED'
      : error?.message==='ADMIN_NOT_CONFIGURED' ? 'ADMIN_NOT_CONFIGURED' : 'DASHBOARD_UNAVAILABLE';
    return reply({error:'Dashboard data is temporarily unavailable.',code},503);
  }
}
