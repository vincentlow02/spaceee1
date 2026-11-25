// Opt-in diagnostics. All timestamps belong to the current browser's monotonic clock.
export const panAuditEnabled=()=>typeof window!=='undefined' && new URLSearchParams(window.location.search).get('panAudit')==='1';

export function recordPanAudit(phase,sequence,durationMs) {
  if (typeof window==='undefined') return;
  const sink=window.__spaceeePanAudit;
  if (typeof sink==='function') {
    sink({phase,sequence,at:performance.now(),durationMs});
    return;
  }
  if (!window.location.search.includes('panAudit=1')) return;
  const events=window.spaceeePanAuditEvents ??= [];
  if (events.length<2400) events.push({phase,sequence,at:performance.now(),durationMs});
}
