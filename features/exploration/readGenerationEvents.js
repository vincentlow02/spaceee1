export async function readGenerationEvents(response,onEvent) {
  if (!response.body) throw new Error('GENERATION_STREAM_UNAVAILABLE');
  const reader=response.body.getReader(), decoder=new TextDecoder();
  let buffer='', terminal=null;
  try {
    for (;;) {
      const {done,value}=await reader.read();
      buffer+=decoder.decode(value || new Uint8Array(),{stream:!done});
      if (buffer.length>64_000) throw new Error('GENERATION_STREAM_TOO_LARGE');
      let newline;
      while ((newline=buffer.indexOf('\n'))!==-1) {
        const line=buffer.slice(0,newline); buffer=buffer.slice(newline+1);
        if (!line) continue;
        const event=JSON.parse(line);
        if (event.type==='response') terminal=event;
        onEvent(event);
      }
      if (done) break;
    }
    if (buffer.trim() || !terminal) throw new Error('GENERATION_STREAM_INTERRUPTED');
    return terminal;
  } finally {reader.releaseLock();}
}
