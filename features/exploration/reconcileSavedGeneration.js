import { IMAGE_LIMIT, IMAGE_TYPES, validImageSignature } from './cloudContract.js';

// A saved history row and its private object are evidence; an elapsed timeout is not.
export async function reconcileSavedGeneration({supabase,jobs,job,generationId,ownerId}) {
  if (!['image_generated','save_failed'].includes(job.status)) return job;
  const {data:version,error}=await supabase.from('space_generations')
    .select('id,space_id,storage_path').eq('id',generationId).maybeSingle();
  if (error) throw error;
  if (!version || version.storage_path !== `${ownerId}/${version.space_id}/${generationId}`) return job;
  const {data:blob,error:storageError}=await supabase.storage.from('space-images').download(version.storage_path);
  if (storageError || !blob || !blob.size || blob.size>IMAGE_LIMIT || !IMAGE_TYPES.includes(blob.type)) return job;
  if (!validImageSignature(new Uint8Array(await blob.arrayBuffer()),blob.type)) return job;
  const updated=await jobs.markSaved({generationId,ownerId,historyVersionId:version.id});
  if (!updated?.saved) return job;
  return {...job,status:'saved',history_version_id:version.id,error_code:null};
}
