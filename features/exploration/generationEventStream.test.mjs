import test from 'node:test';
import assert from 'node:assert/strict';
import {generationEventStream} from './generationEventStream.js';

test('preview reaches the reader before persistence finishes',async()=>{
  let release;
  const saving=new Promise(resolve=>{release=resolve;});
  const response=generationEventStream(async send=>{
    send({type:'preview_ready',imageUrl:'https://example.test/image',at:Date.now()});
    await saving;
    return Response.json({serverPersisted:true});
  },'test-id');
  const reader=response.body.getReader();
  const decoder=new TextDecoder();
  assert.match(decoder.decode((await reader.read()).value),/generation_started/);
  assert.match(decoder.decode((await reader.read()).value),/preview_ready/);
  release();
  assert.match(decoder.decode((await reader.read()).value),/serverPersisted/);
  assert.equal((await reader.read()).done,true);
});

test('reader cancellation does not restart or interrupt the saving operation',async()=>{
  let finish,completed=false,calls=0;
  const saving=new Promise(resolve=>{finish=resolve;});
  const response=generationEventStream(async()=>{
    calls++;
    await saving;
    completed=true;
    return Response.json({serverPersisted:true});
  },'test-id');
  const reader=response.body.getReader();
  await reader.read();
  await reader.cancel();
  finish();
  await saving;
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls,1);
  assert.equal(completed,true);
});
