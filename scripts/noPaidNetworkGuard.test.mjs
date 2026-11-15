import test from 'node:test';
import assert from 'node:assert/strict';

test('test process blocks live external provider requests before network access',async()=>{
  await assert.rejects(fetch('https://dashscope-intl.aliyuncs.com/api/test'),error =>
    error.code==='TEST_NETWORK_BLOCKED');
});
