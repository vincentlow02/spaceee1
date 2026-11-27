export const EXHIBITION_HEALTH_CHECK='spaceee-exhibition-v1';
export const requiredDevices=['controller','display','sync','camera','model'];

export function exhibitionDeviceStatus(signal,now,authorizationExpiresAt) {
  if (!signal) return 'unverified';
  if (authorizationExpiresAt!==undefined&&!(Date.parse(authorizationExpiresAt)>now)) return 'disconnected';
  const seen=Date.parse(signal.seen_at);
  if (!Number.isFinite(seen)||now-seen>120_000) return 'stale';
  return signal.status;
}

const deviceStates=['unverified','disconnected','stale','degraded','unknown'];
export const exhibitionHealthIssues=new Set([
  'configuration_unavailable','database_unavailable','session_unavailable','storage_unavailable',
  'recovery_unavailable','recovery_required','runtime_paused','runtime_stopped','runtime_unavailable','runtime_outside_window',
  ...requiredDevices.flatMap(device=>deviceStates.map(state=>device+'_'+state)),
]);
