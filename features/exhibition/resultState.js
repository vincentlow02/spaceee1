export const EXHIBITION_RESULT_DURATION_MS = 120_000;

export async function readSavedExhibitionResult(db,ownerId,generationId) {
  const {data,error}=await db.from('generation_jobs').select('status,history_version_id,updated_at')
    .eq('generation_id',generationId).eq('owner_id',ownerId).maybeSingle();
  if (error) throw new Error('SESSION_UNAVAILABLE');
  return data?.status==='saved' && data.history_version_id ? data : null;
}

export function exhibitionResultExpiresAt(savedAt) {
  const savedTime=Date.parse(savedAt);
  return Number.isFinite(savedTime) ? savedTime+EXHIBITION_RESULT_DURATION_MS : null;
}
