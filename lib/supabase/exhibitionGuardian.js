import 'server-only';
import {cookies} from 'next/headers.js';
import {digestSecret,newPairingSecret} from '@/features/exhibition/sessionSecurity';
import {displayBroadcastOptions,displayBroadcastTopic} from '@/features/exhibition/displayBroadcast';

const CONTROLLER_COOKIE='spaceee_exhibition_controller';
const CONTROLLER_TTL_SECONDS=7*24*60*60;
const controllerCookie={httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',path:'/api'};

export function guardianDeploymentEnabled(env=process.env) {
  return env.SPACEEE_EXHIBITION_GUARDIAN==='1';
}

export function exhibitionTopic(displayHash) {
  return displayBroadcastTopic(displayHash,guardianDeploymentEnabled());
}

export function exhibitionBroadcastChannel(db,displayHash) {
  const topic=exhibitionTopic(displayHash);
  return db.channel(topic,displayBroadcastOptions(topic));
}

export async function guardedCurrentGeneration(db,session,generationId) {
  if (!guardianDeploymentEnabled()) return true;
  if (!session?.experience_id || session.state?.generationId!==generationId) return false;
  const {data,error}=await db.from('exhibition_experiences').select('experience_id')
    .eq('experience_id',session.experience_id).eq('session_id',session.session_id)
    .eq('owner_id',session.owner_id).eq('generation_id',generationId)
    .eq('status','active').gt('expires_at',new Date().toISOString()).maybeSingle();
  if (error) throw new Error('EXPERIENCE_STATE_UNAVAILABLE');
  return Boolean(data);
}

function admissionError(status) {
  const code={unauthorized:'CONTROLLER_REQUIRED',paused:'EXHIBITION_PAUSED',stale:'EXPERIENCE_CHANGED',
    budget:'QUOTA_LIMIT_REACHED',duplicate:'GENERATION_DISPATCH_DENIED',occupied:'GENERATION_DISPATCH_DENIED'}[status] || 'EXHIBITION_ADMISSION_UNAVAILABLE';
  return Object.assign(new Error(code),{code});
}

function generationArguments({ownerId,controllerHash,sessionId,experienceId,generationId,snapshot}) {
  return {p_owner:ownerId,p_controller:controllerHash,p_session:sessionId,
    p_experience:experienceId,p_generation:generationId,p_space:snapshot.spaceType,
    p_materials:snapshot.materials.map(material=>material.materialId)};
}

export async function reserveGuardedGeneration(db,input) {
  const {data,error}=await db.rpc('reserve_guarded_exhibition_generation',generationArguments(input));
  if (error) throw admissionError('unavailable');
  if (data==='occupied') return {reserved:false,occupied:true};
  if (data==='duplicate') return {reserved:false,occupied:false};
  if (data!=='reserved') throw admissionError(data);
  return {reserved:true,occupied:false};
}

export async function admitGuardedAttempt(db,input) {
  const {data,error}=await db.rpc('admit_guarded_exhibition_attempt',{
    ...generationArguments(input),p_model:input.model,p_attempt:input.attemptId,
  });
  if (error) throw admissionError('unavailable');
  if (data?.status!=='admitted' || data.attemptId!==input.attemptId) throw admissionError(data?.status);
  return data.attemptId;
}

export async function finishGuardedAttempt(db,{attemptId,generationId,outcome}) {
  for (let retry=0;retry<2;retry++) {
    try {
      const {data,error}=await db.rpc('finish_guarded_exhibition_attempt',{
        p_attempt:attemptId,p_generation:generationId,p_status:outcome.status,
        p_provider_request_id:outcome.requestId ?? null,p_usage:outcome.usage ?? {},
        p_has_response:outcome.hasResponse===true,p_error:outcome.errorCode ?? null,
      });
      if (!error && data===true) return;
    } catch {}
  }
  throw Object.assign(new Error('Exhibition attempt settlement unavailable'),{code:'EXHIBITION_ATTEMPT_STORE_FAILED'});
}

export async function releaseGuardedOccupancy(db,{generationId,reason}) {
  const {data,error}=await db.rpc('release_guarded_exhibition_occupancy',{
    p_generation:generationId,p_reason:reason,
  });
  if (error || data!==true) {
    throw Object.assign(new Error('Exhibition occupancy release unavailable'),{code:'EXHIBITION_OCCUPANCY_RELEASE_FAILED'});
  }
}

export async function verifyControllerHash(db,ownerId,hash,signal) {
  if (!hash) return false;
  const query=db.rpc('exhibition_controller_authorized',{p_owner:ownerId,p_hash:hash});
  const {data,error}=await (signal ? query.abortSignal(signal) : query);
  if (error) throw new Error('CONTROLLER_AUTH_UNAVAILABLE');
  return data===true;
}

export async function requireControllerDevice(db,ownerId) {
  if (!guardianDeploymentEnabled()) return null;
  const hash=digestSecret((await cookies()).get(CONTROLLER_COOKIE)?.value);
  if (!await verifyControllerHash(db,ownerId,hash)) throw new Error('CONTROLLER_REQUIRED');
  return hash;
}

export async function manageExhibitionDevice(db,ownerId,action) {
  const token=action==='authorize_controller' ? newPairingSecret() : null;
  const {data,error}=await db.rpc('manage_exhibition_device',{p_owner:ownerId,p_action:action,p_hash:digestSecret(token)});
  if (error || data!==true) throw new Error('DEVICE_MANAGEMENT_UNAVAILABLE');
  if (token || action==='revoke_controller') {
    (await cookies()).set(CONTROLLER_COOKIE,token || '',{...controllerCookie,maxAge:token ? CONTROLLER_TTL_SECONDS : 0});
  }
}

export async function applyExperienceState(db,{ownerId,controllerHash,sessionId,revision,experienceId,state,endExperience}) {
  const {data,error}=await db.rpc('apply_controlled_exhibition_state',{
    p_owner:ownerId,p_hash:controllerHash,p_session:sessionId,p_revision:revision,p_experience:experienceId,
    p_state:state,p_end:endExperience,
  });
  if (error || !data) throw new Error('EXPERIENCE_STATE_UNAVAILABLE');
  return data;
}

export async function refreshExperienceExpiry(db,{ownerId,controllerHash,sessionId,experienceId}) {
  if (!experienceId) return false;
  const {data,error}=await db.from('exhibition_experiences').select('expires_at').eq('experience_id',experienceId).maybeSingle();
  if (error) throw new Error('EXPERIENCE_STATE_UNAVAILABLE');
  if (!data || Date.parse(data.expires_at)>Date.now()) return false;
  const expired=await db.rpc('expire_controlled_exhibition_state',{
    p_owner:ownerId,p_hash:controllerHash,p_session:sessionId,
  });
  if (expired.error) throw new Error('EXPERIENCE_STATE_UNAVAILABLE');
  return expired.data===true;
}
