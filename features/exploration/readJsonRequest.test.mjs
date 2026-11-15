import test from 'node:test';
import assert from 'node:assert/strict';
import { JsonRequestError, readJsonRequest } from './readJsonRequest.js';

test('reads bounded UTF-8 JSON and enforces the declared content length', async () => {
  const request = new Request('http://localhost/api/test', {
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({message:'material selection'}),
  });
  assert.deepEqual(await readJsonRequest(request,128),{message:'material selection'});

  const declaredTooLarge = new Request('http://localhost/api/test', {
    method:'POST',
    headers:{'Content-Length':'129'},
    body:'{}',
  });
  await assert.rejects(readJsonRequest(declaredTooLarge,128),error =>
    error instanceof JsonRequestError && error.status===413 && error.code==='REQUEST_TOO_LARGE');
});

test('enforces the actual streamed size when Content-Length is missing', async () => {
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"value":"'));
      controller.enqueue(new TextEncoder().encode('x'.repeat(32)));
      controller.enqueue(new TextEncoder().encode('"}'));
      controller.close();
    },
  });
  const request = new Request('http://localhost/api/test',{method:'POST',body,duplex:'half'});
  await assert.rejects(readJsonRequest(request,16),error =>
    error instanceof JsonRequestError && error.status===413 && error.code==='REQUEST_TOO_LARGE');
});

test('rejects malformed or invalid UTF-8 JSON with a stable client error', async () => {
  for (const body of ['{broken',new Uint8Array([0xc3,0x28])]) {
    const request = new Request('http://localhost/api/test',{method:'POST',body});
    await assert.rejects(readJsonRequest(request,64),error =>
      error instanceof JsonRequestError && error.status===400 && error.code==='INVALID_JSON');
  }
});
