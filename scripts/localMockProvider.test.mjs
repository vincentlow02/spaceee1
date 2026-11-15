import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertLocalMockEnvironment,
  createLocalMockPipelineDependencies,
  downloadLocalMockImage,
} from './localMockProvider.mjs';

const safeEnv={
  NODE_ENV:'development',SPACEEE_LOCAL_MOCK_PROVIDER:'1',
  NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:55321',QWEN_API_KEY:'',
};

test('local mock fails closed outside the isolated project and with a Qwen key',()=>{
  for (const env of [
    {...safeEnv,NEXT_PUBLIC_SUPABASE_URL:'https://example.supabase.co'},
    {...safeEnv,QWEN_API_KEY:'nonempty'},
    {...safeEnv,NODE_ENV:'production'},
    {...safeEnv,SPACEEE_LOCAL_MOCK_PROVIDER:'0'},
  ]) assert.throws(()=>assertLocalMockEnvironment(env),/LOCAL_MOCK_REQUIRES/);
  assert.doesNotThrow(()=>assertLocalMockEnvironment(safeEnv));
});

test('local mock generates a provider-shaped response and a readable fixture',async()=>{
  const base={prepareGenerationRequest:()=>null};
  const mock=createLocalMockPipelineDependencies(base,safeEnv);
  assert.equal(mock.prepareGenerationRequest,base.prepareGenerationRequest);
  const result=await mock.generateQwenImage('prompt');
  assert.equal(result.requestId,'p9-local-mock');
  const image=await downloadLocalMockImage(result.imageUrl,safeEnv);
  assert.equal(image.type,'image/png');
  assert.deepEqual([...image.bytes.slice(0,8)],[137,80,78,71,13,10,26,10]);
});

test('local mock can simulate unknown provider result and save failure',async()=>{
  const unknown=createLocalMockPipelineDependencies({}, {...safeEnv,SPACEEE_LOCAL_MOCK_FAILURE:'image_unknown'});
  await assert.rejects(unknown.generateQwenImage('prompt'),{code:'MOCK_IMAGE_RESULT_UNKNOWN'});
  await assert.rejects(downloadLocalMockImage('fixture',{...safeEnv,SPACEEE_LOCAL_MOCK_FAILURE:'save_failed'}),{
    code:'STORAGE_VERIFY_FAILED',
  });
});
