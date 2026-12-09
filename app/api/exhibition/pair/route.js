import {cookies} from 'next/headers.js';
import {createSupabaseServiceClient} from '@/lib/supabase/generationJobs';
import {DISPLAY_COOKIE,digestSecret,isSameOrigin,newPairingSecret} from '@/features/exhibition/sessionSecurity';
import {readJsonRequest} from '@/features/exploration/readJsonRequest';
import {guardianDeploymentEnabled} from '@/lib/supabase/exhibitionGuardian';

export const runtime='nodejs';
export async function POST(request) {
  const headers={'Cache-Control':'no-store'};
  if (!isSameOrigin(request)) return Response.json({error:'Invalid origin.'},{status:403,headers});
  try {
    const {code}=await readJsonRequest(request,1024);
    const hash=digestSecret(code);
    if (!hash) return Response.json({error:'Invalid pairing code.'},{status:400,headers});
    const db=createSupabaseServiceClient();
    const token=newPairingSecret();
    const guarded=guardianDeploymentEnabled();
    const response=guarded ? await db.rpc('claim_guarded_exhibition_pairing',{
      p_hash:hash,p_display_hash:digestSecret(token),
    }) : await db.from('exhibition_remote_session').update({display_hash:digestSecret(token),
      display_expires_at:new Date(Date.now()+86400_000).toISOString()})
      .eq('id',true).eq('pairing_hash',hash).is('display_hash',null)
      .gt('pairing_expires_at',new Date().toISOString()).select('session_id').maybeSingle();
    if (response.error) throw new Error('SESSION_UNAVAILABLE');
    const sessionId=guarded ? response.data : response.data?.session_id;
    if (!sessionId) return Response.json({error:'Pairing code is invalid or expired.'},{status:403,headers});
    (await cookies()).set(DISPLAY_COOKIE,`${sessionId}.${token}`,{
      httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',path:'/api/exhibition',maxAge:86400,
    });
    return Response.json({paired:true},{headers});
  } catch {return Response.json({error:'Pairing is unavailable.'},{status:503,headers});}
}
