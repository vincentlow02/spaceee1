import test from 'node:test';
import assert from 'node:assert/strict';
import {readGenerationEvents} from './readGenerationEvents.js';

test('handles arbitrary network chunk boundaries and returns the terminal response',async()=>{
  const encoder=new TextEncoder(), received=[];
  const stream=new ReadableStream({start(controller){
    for (const chunk of ['{"type":"preview_', 'ready"}\n{"type":"resp', 'onse","status":200}\n']) controller.enqueue(encoder.encode(chunk));
    controller.close();
  }});
  const terminal=await readGenerationEvents(new Response(stream),event=>received.push(event.type));
  assert.deepEqual(received,['preview_ready','response']);
  assert.equal(terminal.status,200);
});

test('a disconnected stream never invents a completed response',async()=>{
  await assert.rejects(readGenerationEvents(new Response('{"type":"preview_ready"}\n'),()=>{}),/GENERATION_STREAM_INTERRUPTED/);
});
