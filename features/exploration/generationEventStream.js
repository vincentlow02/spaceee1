// The request remains open until execute settles; disconnects never trigger a retry.
export function generationEventStream(execute, generationId) {
  const encoder = new TextEncoder();
  let disconnected = false;
  const stream = new ReadableStream({
    async start(controller) {
      const send = event => {
        if (disconnected) return;
        try { controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`)); }
        catch { disconnected = true; }
      };
      try {
        send({type:'generation_started',generationId,at:Date.now()});
        const response = await execute(send);
        const result = await response.json();
        send({type:'response',generationId,status:response.status,result,at:Date.now(),
          persistentJobsEnabled:response.headers.get('X-Spaceee-Persistent-Jobs') === 'enabled'});
      } catch {
        send({type:'interrupted',generationId,at:Date.now()});
      } finally {
        if (!disconnected) { try { controller.close(); } catch {} }
      }
    },
    cancel() { disconnected = true; },
  });
  return new Response(stream,{headers:{
    'Content-Type':'application/x-ndjson; charset=utf-8',
    'Cache-Control':'no-store, no-transform',
    'X-Accel-Buffering':'no',
    'X-Content-Type-Options':'nosniff',
    'X-Spaceee-Generation-Id':generationId,
  }});
}
