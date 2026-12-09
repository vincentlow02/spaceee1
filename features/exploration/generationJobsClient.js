import {
  GENERATION_ATTEMPT_HEADER,
  GENERATION_TRACE_HEADER,
  readFrontendTrace,
} from './generationTrace.js';

export async function persistFrontendGenerationEvents(generationId, attemptId = null) {
  const events = readFrontendTrace(generationId)
    .filter(event => event.scope === 'frontend' && event.attempt_id === attemptId);
  return sendFrontendGenerationEvents(generationId,events,attemptId);
}

export async function sendFrontendGenerationEvents(generationId, events, attemptId, {keepalive=false}={}) {
  if (!events.length) return {stored:0};
  const headers = {
    'Content-Type':'application/json',
    [GENERATION_TRACE_HEADER]:generationId,
  };
  if (attemptId) headers[GENERATION_ATTEMPT_HEADER] = attemptId;
  const response = await fetch('/api/generation-jobs/events',{
    method:'POST',
    headers,
    body:JSON.stringify({events}),
    cache:'no-store',
    keepalive,
  });
  if (response.status===404 && response.headers.get('X-Spaceee-Persistent-Jobs')==='disabled') {
    return {stored:0,disabled:true};
  }
  if (!response.ok) throw new Error('GENERATION_EVENT_PERSIST_FAILED');
  return response.json();
}
