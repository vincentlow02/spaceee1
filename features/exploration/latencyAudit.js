import {createFrontendTrace,GenerationTraceEventSchema,isGenerationId,readFrontendTrace,safeTraceMetadata,storeBrowserTraceEvents} from './generationTrace.js';

export const LATENCY_AUDIT_HEADER = 'X-Spaceee-Latency-Audit';

export function latencyAuditEnabled() {
  try { return new URLSearchParams(window.location.search).get('latencyAudit')==='1'; }
  catch { return false; }
}

export function browserLatencyTrace(generationId) {
  return latencyAuditEnabled() && isGenerationId(generationId) ? createFrontendTrace(generationId) : null;
}

const backendMilestones = new Set([
  'request.validate','authentication.verify','quota.claim','prompt.compile','image.provider',
  'generation.saved','generation.api','generation.duplicate_request','persistence.persisting',
  'persistence.save_failed','generation.save_unconfirmed',
]);

export function latencyAuditEvents(events) {
  return events.filter(event=>event.event_type.startsWith('latency.') || backendMilestones.has(event.event_type)).slice(-40);
}

// The audit collector writes locally; it never submits another request.
export function storeBackendLatencyEvents(generationId,events) {
  if (!latencyAuditEnabled() || !Array.isArray(events) || events.length>40) return;
  const safeEvents=events.flatMap(candidate=>{
    const parsed=GenerationTraceEventSchema.safeParse(candidate);
    if (!parsed.success || parsed.data.scope!=='backend' || parsed.data.generation_id!==generationId) return [];
    const {metadata,...event}=parsed.data;
    if (!latencyAuditEvents([event]).length) return [];
    return [{...event,metadata:safeTraceMetadata(metadata)}];
  });
  storeBrowserTraceEvents(safeEvents);
}

export function downloadLatencyAudit(generationId) {
  if (!latencyAuditEnabled() || !isGenerationId(generationId)) return;
  const events=readFrontendTrace(generationId).map(event=>({...event,metadata:safeTraceMetadata(event.metadata)}));
  const url=URL.createObjectURL(new Blob([JSON.stringify(events,null,2)],{type:'application/json'}));
  const link=document.createElement('a');
  link.href=url;
  link.download=`spaceee-latency-${generationId.slice(0,8)}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),30_000);
}

// A paint opportunity after a decoded image is in layout and visibly revealed.
export function observeLatencyImage(getImage,onVisible,getCover) {
  let frame;
  function observe() {
    const cover=getCover?.();
    const reveal=cover?.querySelector('[data-generation-reveal]');
    for (const photo of [reveal,getImage()]) {
      if (document.visibilityState!=='visible' || !photo?.naturalWidth || !photo.getClientRects().length) continue;
      let opacity=1;
      for (let node=photo; node && opacity>=0.1; node=node.parentElement) {
        const style=getComputedStyle(node);
        opacity*=style.visibility==='visible' ? Number(style.opacity) : 0;
      }
      if (cover && photo!==reveal) {
        const style=getComputedStyle(cover);
        if (style.visibility==='visible') opacity*=1-Number(style.opacity);
      }
      if (opacity>=0.1) {
        frame=requestAnimationFrame(onVisible);
        return;
      }
    }
    frame=requestAnimationFrame(observe);
  }
  frame=requestAnimationFrame(observe);
  return ()=>cancelAnimationFrame(frame);
}
