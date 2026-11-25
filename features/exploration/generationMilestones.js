import {createFrontendTrace,isGenerationId,readFrontendTrace} from './generationTrace.js';
import {sendFrontendGenerationEvents} from './generationJobsClient.js';

// The clock origin is page-local. Only the event envelope survives a reload.
const recorded = new Map();

export function recordGenerationMilestone(generationId, name, startedAt, {errorCode,source}={}) {
  try {
    if (!isGenerationId(generationId)) return;
    const eventType = `experience.${name}`;
    const previous = recorded.get(generationId) || new Map(
      readFrontendTrace(generationId).filter(event=>event.event_type.startsWith('experience.'))
        .map(event=>[event.event_type,event]),
    );
    if (!previous.has(eventType)) {
      const event = createFrontendTrace(generationId).record('frontend_result',eventType,
        errorCode ? 'failed' : 'completed',{
          durationMs:Number.isFinite(startedAt) ? performance.now()-startedAt : null,
          errorCode,metadata:{source},
        });
      if (!event) return;
      previous.set(eventType,event);
      recorded.set(generationId,previous);
      if (recorded.size>30) recorded.delete(recorded.keys().next().value);
    } else return;
    // Resend this generation's milestones on each new milestone. The original
    // event IDs make a lost acknowledgement safe to recover without a new request to Qwen.
    void sendFrontendGenerationEvents(generationId,[...previous.values()],null,{keepalive:true}).catch(()=>{});
  } catch {}
}
