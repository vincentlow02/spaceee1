import 'server-only';
import {parseExhibitionState} from '@/features/exhibition/sessionState';
import {isTrustedDashscopeImageUrl} from '@/lib/spaceImageDownload';
import {guardianDeploymentEnabled} from './exhibitionGuardian.js';

export async function findOwnerExhibitionSession(db,ownerId) {
  const {data,error}=await db.from('exhibition_remote_session')
    .select('session_id,owner_id,state,revision'+(guardianDeploymentEnabled()?',experience_id':'')).eq('id',true).eq('owner_id',ownerId).maybeSingle();
  if (error) throw new Error('SESSION_UNAVAILABLE');
  return data;
}

export async function readExhibitionPreview(db,session,generationId,{includeProvider=false}={}) {
  const fields=`generation_id,space_type,material_ids,expires_at${includeProvider?',provider_url':''}`;
  let query=db.from('exhibition_previews').select(fields).eq('session_id',session.session_id)
    .eq('owner_id',session.owner_id).gt('expires_at',new Date().toISOString());
  if (generationId) query=query.eq('generation_id',generationId);
  else query=query.order('created_at',{ascending:false}).limit(1);
  const {data,error}=await query.maybeSingle();
  if (error) throw new Error('PREVIEW_LOOKUP_FAILED');
  if (!data) return null;
  const parsed=parseExhibitionState({
    stage:'result',generationStatus:'preview_ready',generationId:data.generation_id,
    spaceType:data.space_type,materialIds:data.material_ids,
  });
  const expiresAt=Date.parse(data.expires_at);
  if (!Number.isFinite(expiresAt) || expiresAt<=Date.now()) return null;
  return {...parsed,expiresAt,...(includeProvider && {providerUrl:data.provider_url})};
}

export async function publishExhibitionPreview(db,session,generationId,snapshot,providerUrl,experienceId) {
  if (!isTrustedDashscopeImageUrl(providerUrl)) throw new Error('UNTRUSTED_PREVIEW_SOURCE');
  const args={
    p_session_id:session.session_id,p_owner_id:session.owner_id,p_generation_id:generationId,
    p_provider_url:providerUrl,p_space_type:snapshot.spaceType,
    p_material_ids:snapshot.materials.map(material=>material.materialId),
    ...(experienceId && {p_experience_id:experienceId}),
  };
  // A lost response can be retried with the same reservation and source URL.
  // The SQL transaction will either find the committed preview or publish it once.
  for (let attempt=0;attempt<2;attempt++) {
    try {
      const {data,error}=await db.rpc(experienceId?'publish_guarded_exhibition_preview':'publish_exhibition_preview',args).single();
      const expiresAt=Date.parse(data?.preview_expires_at);
      if (!error && Number.isFinite(expiresAt)) {
        return {generationId,expiresAt,displayHash:data.display_hash,revision:data.revision};
      }
    } catch {}
  }
  throw new Error('PREVIEW_PUBLICATION_FAILED');
}
