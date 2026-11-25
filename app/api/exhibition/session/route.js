import {randomUUID} from 'node:crypto';
import {ownerSession} from '@/lib/supabase/exhibitionSession';
import {requireAdminSession} from '@/lib/supabase/exhibitionAdmin';
import {INITIAL_EXHIBITION_STATE,parseExhibitionState} from '@/features/exhibition/sessionState';
import {digestSecret,isSameOrigin,newPairingSecret} from '@/features/exhibition/sessionSecurity';
import {createGenerationTrace,isGenerationId} from '@/features/exploration/generationTrace';
import {LATENCY_AUDIT_HEADER} from '@/features/exploration/latencyAudit';
import {readJsonRequest} from '@/features/exploration/readJsonRequest';
import {exhibitionResultExpiresAt,readSavedExhibitionResult} from '@/features/exhibition/resultState';
import {readExhibitionPreview} from '@/lib/supabase/exhibitionPreviews';
import {applyExperienceState,exhibitionBroadcastChannel,guardedCurrentGeneration,guardianDeploymentEnabled,refreshExperienceExpiry,requireControllerDevice} from '@/lib/supabase/exhibitionGuardian';
import {isGenerationCandidateMaterial} from '@/lib/materials/materials';

export const runtime='nodejs';
const headers={'Cache-Control':'no-store'};
const reply=(body,status=200)=>Response.json(body,{status,headers});
const authenticationFailure=error=>['OWNER_REQUIRED','SESSION_UNAVAILABLE','ADMIN_REQUIRED'].includes(error?.message);

export async function GET() {
  let owner;
  try {owner=await ownerSession();}
  catch(error) {return authenticationFailure(error)
    ? reply({error:'Owner authentication required.'},401)
    : reply({error:'Session is temporarily unavailable.'},503);}
  try {
    const {ownerId,db}=owner;
    const guarded=guardianDeploymentEnabled();
    const controllerHash=await requireControllerDevice(db,ownerId);
    const read=()=>db.from('exhibition_remote_session')
      .select('session_id,owner_id,state,revision,display_hash,display_expires_at'+(guarded?',experience_id':'')).eq('id',true).eq('owner_id',ownerId).maybeSingle();
    let {data,error}=await read();
    if (error) throw error;
    if (guarded && data && await refreshExperienceExpiry(db,{ownerId,controllerHash,
      sessionId:data.session_id,experienceId:data.experience_id})) {
      ({data,error}=await read());
      if (error) throw error;
    }
    if (!data) return reply({session:null,...(guarded && {guardian:true})});
    const state=parseExhibitionState(data.state);
    const current=state.generationId && await guardedCurrentGeneration(db,data,state.generationId);
    const preview=current && (state.stage==='generation' || state.generationStatus==='preview_ready')
      ? await readExhibitionPreview(db,data,state.generationId) : null;
    const saved=current && !preview && state.generationStatus!=='preview_ready'
      ? await readSavedExhibitionResult(db,ownerId,state.generationId) : null;
    return reply({...(guarded && {guardian:true}),session:{sessionId:data.session_id,state,preview,revision:data.revision,
      ...(guarded && {experienceId:data.experience_id}),
      resultExpiresAt:exhibitionResultExpiresAt(saved?.updated_at),
      paired:Boolean(data.display_hash && Date.parse(data.display_expires_at)>Date.now())}});
  } catch(error) {
    if (error?.message==='CONTROLLER_REQUIRED') return reply({error:'Controller authorization required.',guardian:true},403);
    return reply({error:'Session is temporarily unavailable.'},503);
  }
}

export async function POST(request) {
  if (!isSameOrigin(request)) return reply({error:'Invalid origin.'},403);
  try {
    const {ownerId,db}=await ownerSession();
    await requireAdminSession(db,ownerId);
    const guarded=guardianDeploymentEnabled();
    if (guarded) {
      const pairingCode=newPairingSecret();
      const {data,error}=await db.rpc('issue_guarded_exhibition_pairing',{p_owner:ownerId,p_hash:digestSecret(pairingCode)});
      if (error || !data) throw new Error('SESSION_SETUP_UNAVAILABLE');
      return reply({...data,pairingCode});
    }
    const current=await db.from('exhibition_remote_session').select('state,owner_id,session_id,revision').eq('id',true).maybeSingle();
    if (current.error) throw current.error;
    if (current.data && current.data.owner_id!==ownerId) return reply({error:'Another owner controls this installation.'},409);
    const state=current.data ? parseExhibitionState(current.data.state) : INITIAL_EXHIBITION_STATE;
    const secret=newPairingSecret();
    const sessionId=current.data?.session_id || randomUUID();
    const revision=current.data ? current.data.revision+1 : 0;
    const expires=new Date(Date.now()+5*60_000).toISOString();
    const replacement={
      id:true,owner_id:ownerId,session_id:sessionId,pairing_hash:digestSecret(secret),
      pairing_expires_at:expires,display_hash:null,display_expires_at:null,state,revision,
      updated_at:new Date().toISOString(),
    };
    if (current.data) {
      const updated=await db.from('exhibition_remote_session').update(replacement).eq('id',true)
        .eq('owner_id',ownerId).eq('session_id',current.data.session_id).eq('revision',current.data.revision)
        .select('session_id').maybeSingle();
      if (updated.error) throw updated.error;
      if (!updated.data) return reply({error:'Session changed. Try again.'},409);
    } else {
      const inserted=await db.from('exhibition_remote_session').insert(replacement);
      if (inserted.error?.code==='23505') return reply({error:'Session changed. Try again.'},409);
      if (inserted.error) throw inserted.error;
    }
    return reply({sessionId,pairingCode:secret,expiresAt:expires,state,revision});
  } catch(error) {return authenticationFailure(error)
    ? reply({error:'Owner authentication required.'},401)
    : reply({error:'Unable to create the exhibition session.'},503);}
}

export async function PUT(request) {
  const receivedAt=performance.now();
  if (!isSameOrigin(request)) return reply({error:'Invalid origin.'},403);
  try {
    const {ownerId,db}=await ownerSession();
    const input=await readJsonRequest(request,4096);
    if (!isGenerationId(input.sessionId) || !Number.isSafeInteger(input.revision) || input.revision<0) return reply({error:'Invalid session.'},400);
    const state=parseExhibitionState(input.state);
    const guarded=guardianDeploymentEnabled();
    if (guarded && ((input.experienceId!==null && !isGenerationId(input.experienceId)) ||
        (input.endExperience!==undefined && typeof input.endExperience!=='boolean') ||
        state.materialIds.some(id=>!isGenerationCandidateMaterial(id)))) {
      return reply({error:'Invalid experience.'},400);
    }
    const latencyEvents=[];
    const audit=state.stage==='result' && request.headers.get(LATENCY_AUDIT_HEADER)==='1'
      ? createGenerationTrace({generationId:state.generationId,scope:'backend',sink:event=>latencyEvents.push(event)}) : null;
    let resultExpiresAt=null;
    if (!guarded && state.stage==='result') {
      if (state.generationStatus==='preview_ready') {
        const preview=await readExhibitionPreview(db,{session_id:input.sessionId,owner_id:ownerId},state.generationId);
        if (!preview || preview.spaceType!==state.spaceType ||
            !state.materialIds.every((id,index)=>id===preview.materialIds[index])) {
          return reply({error:'Preview is not available.'},409);
        }
      } else {
        const saved=await readSavedExhibitionResult(db,ownerId,state.generationId);
        if (!saved) return reply({error:'Result is not saved.'},409);
        resultExpiresAt=exhibitionResultExpiresAt(saved.updated_at);
      }
    }
    let experienceId;
    let result;
    if (guarded) {
      const controllerHash=await requireControllerDevice(db,ownerId);
      const next=await applyExperienceState(db,{ownerId,controllerHash,sessionId:input.sessionId,revision:input.revision,
        experienceId:input.experienceId,state,endExperience:input.endExperience===true});
      if (next.status==='unauthorized') return reply({error:'Controller authorization required.'},403);
      if (next.status==='conflict') return reply({error:'Experience changed. Reconnect before updating.'},409);
      if (next.status==='invalid') return reply({error:'Invalid experience transition.'},422);
      if (next.status==='stopped') return reply({error:'The exhibition is stopped.'},423);
      if (next.status!=='ok') return reply({error:'Exhibition is unavailable.'},503);
      experienceId=next.experienceId;
      result={data:{state:next.state,revision:next.revision,display_hash:next.displayHash}};
    } else result=await db.from('exhibition_remote_session').update({
      state,revision:input.revision+1,updated_at:new Date().toISOString(),
    }).eq('id',true).eq('owner_id',ownerId).eq('session_id',input.sessionId).eq('revision',input.revision)
      .select('state,revision,display_hash').maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) return reply({error:'Session changed. Reconnect before updating.'},409);
    audit?.record('response','latency.result_state_written','completed',{durationMs:performance.now()-receivedAt});
    if (result.data.display_hash) {
      // Notifications carry no state or credentials. Polling remains the recovery path.
      const broadcast=audit?.span('response','latency.result_broadcast');
      try {
        const outcome=await exhibitionBroadcastChannel(db,result.data.display_hash)
          .httpSend('changed',{revision:result.data.revision},{timeout:750});
        if (outcome?.success) broadcast?.complete();
        else broadcast?.fail('BROADCAST_FAILED');
      } catch(error) { broadcast?.fail(error?.name==='AbortError' ? 'BROADCAST_TIMEOUT' : 'BROADCAST_FAILED'); }
    }
    return reply({state:result.data.state,revision:result.data.revision,resultExpiresAt,
      ...(guarded && {experienceId}),...(audit && {latencyEvents})});
  } catch(error) {
    if (/^INVALID_/.test(error?.message || '')) return reply({error:'Invalid exhibition state.'},400);
    if (error?.message==='CONTROLLER_REQUIRED') return reply({error:'Controller authorization required.'},403);
    if (authenticationFailure(error)) return reply({error:'Owner authentication required.'},401);
    return reply({error:'Unable to update the exhibition session.'},503);
  }
}
