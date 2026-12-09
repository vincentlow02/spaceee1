import test from 'node:test';
import assert from 'node:assert/strict';
import {createProgressiveSaveTicket,readProgressiveSaveTicket} from './progressiveSaveTicket.js';

const secret='local-test-secret-never-used-for-real-requests';
const ownerId='11111111-1111-4111-8111-111111111111';
const generationId='22222222-2222-4222-8222-222222222222';
const data={ownerId,generationId,payload:{imageUrl:'https://dashscope-result-shanghai.oss-cn-shanghai.aliyuncs.com/image.png?token=private'},snapshot:{materials:[]}};

test('save ticket binds encrypted provider data to the authenticated owner and expires',()=>{
  const token=createProgressiveSaveTicket(data,secret,1000);
  assert.ok(!token.includes('image.png'));
  assert.equal(readProgressiveSaveTicket(token,ownerId,secret,1001).generationId,generationId);
  assert.throws(()=>readProgressiveSaveTicket(token,'33333333-3333-4333-8333-333333333333',secret,1001));
  assert.throws(()=>readProgressiveSaveTicket(token,ownerId,secret,1000+31*60*1000));
  assert.throws(()=>readProgressiveSaveTicket(token.slice(0,-4)+'AAAA',ownerId,secret,1001));
  assert.throws(()=>createProgressiveSaveTicket({...data,payload:{imageUrl:'https://example.com/image'}},secret,1000));
});
