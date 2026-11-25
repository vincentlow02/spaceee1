// Bound optional event writes so a stalled database cannot hold the visitor flow.
export async function persistGenerationTrace(repository, {generationId,ownerId,events}) {
  let timer;
  try {
    await Promise.race([
      repository.appendEvents({generationId,ownerId,events}),
      new Promise((_, reject)=>{timer=setTimeout(()=>reject(new Error('TRACE_WRITE_TIMEOUT')),1500);}),
    ]);
  } catch {
    try {console.error('Generation event persistence failed.',{generationId,errorCode:'EVENT_PERSISTENCE_FAILED'});} catch {}
  } finally {clearTimeout(timer);}
}
