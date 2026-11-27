import 'server-only';
import {cookies} from 'next/headers';
import {verifiedGuest} from './server';
import {createSupabaseServiceClient} from './generationJobs';
import {DISPLAY_COOKIE,digestSecret,isOwner} from '../../features/exhibition/sessionSecurity';
import {exhibitionTopic,guardianDeploymentEnabled} from './exhibitionGuardian.js';

export async function ownerSession() {
  const {user,supabase:ownerDb}=await verifiedGuest();
  if (!process.env.SPACEEE_EXHIBITION_OWNER_ID) throw new Error('EXHIBITION_NOT_CONFIGURED');
  if (!isOwner(user,process.env.SPACEEE_EXHIBITION_OWNER_ID)) throw new Error('OWNER_REQUIRED');
  return {ownerId:user.id,ownerDb,db:createSupabaseServiceClient()};
}

export async function displaySession() {
  const cookie=(await cookies()).get(DISPLAY_COOKIE)?.value || '';
  const [sessionId,token,...rest]=cookie.split('.');
  const hash=digestSecret(token);
  if (rest.length || !hash || !/^[0-9a-f-]{36}$/i.test(sessionId || '')) throw new Error('PAIRING_REQUIRED');
  const db=createSupabaseServiceClient();
  const result=await db.from('exhibition_remote_session')
    .select('session_id,owner_id,state,revision,display_hash,display_expires_at'+(guardianDeploymentEnabled()?',experience_id':'')).eq('id',true).eq('session_id',sessionId).eq('display_hash',hash)
    .gt('display_expires_at',new Date().toISOString()).maybeSingle();
  if (result.error) throw new Error('SESSION_UNAVAILABLE');
  if (!result.data) throw new Error('PAIRING_REQUIRED');
  return {db,session:result.data,topic:exhibitionTopic(hash)};
}
