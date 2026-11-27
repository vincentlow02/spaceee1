import 'server-only';
import {exhibitionDeviceStatus,requiredDevices} from '@/features/exhibition/exhibitionHealth';

export async function readExhibitionHealth(db,ownerId,imagePath,now=Date.now()) {
  const dispatchDeadline=new Date(now-180_000).toISOString();
  const [runtime,session,bucket,image,recovery]=await Promise.allSettled([
    db.from('exhibition_runtime').select('mode,starts_at,ends_at,controller_expires_at').eq('id',true).eq('owner_id',ownerId).maybeSingle(),
    db.from('exhibition_remote_session').select('session_id,display_expires_at').eq('id',true).eq('owner_id',ownerId).maybeSingle(),
    db.storage.getBucket('space-images'),
    db.storage.from('space-images').exists(imagePath),
    db.from('generation_jobs').select('generation_id,exhibition_api_attempts!inner(status)')
      .eq('owner_id',ownerId)
      .or('exhibition_release->>reason.is.null,exhibition_release->>reason.neq.provider_terminal_reviewed')
      .or('status.eq.unknown,and(status.eq.dispatched,dispatched_at.lt.'+dispatchDeadline+')',
        {referencedTable:'exhibition_api_attempts'}).limit(1),
  ]);
  const available=result=>result.status==='fulfilled'&&!result.value.error;
  const issues=[];
  if (!available(runtime)||!available(session)) issues.push('database_unavailable');
  const configuration=available(runtime)?runtime.value.data:null;
  if (available(runtime)) {
    if (['paused','stopped'].includes(configuration?.mode)) issues.push('runtime_'+configuration.mode);
    else if (configuration?.mode!=='running') issues.push('runtime_unavailable');
    else if (!(Date.parse(configuration.starts_at)<=now&&Date.parse(configuration.ends_at)>now)) issues.push('runtime_outside_window');
  }
  if (!available(bucket)||bucket.value.data?.public!==false||!available(image)||image.value.data!==true) issues.push('storage_unavailable');
  if (!available(recovery)||!Array.isArray(recovery.value.data)) issues.push('recovery_unavailable');
  else if (recovery.value.data.length) issues.push('recovery_required');
  if (!available(session)) return issues;
  if (!session.value.data?.session_id) return [...issues,'session_unavailable'];

  const active=session.value.data;
  const {data,error}=await db.from('exhibition_dashboard_heartbeats').select('component,status,seen_at')
    .eq('owner_id',ownerId).eq('session_id',active.session_id);
  if (error||!Array.isArray(data)) {
    if (!issues.includes('database_unavailable')) issues.push('database_unavailable');
    return issues;
  }
  const signals=new Map(data.map(signal=>[signal.component,signal]));
  for (const device of requiredDevices) {
    const expires=device==='controller'?configuration?.controller_expires_at??null
      :device==='display'?active.display_expires_at??null:undefined;
    const status=exhibitionDeviceStatus(signals.get(device),now,expires);
    if (status!=='healthy') issues.push(device+'_'+status);
  }
  return issues;
}
