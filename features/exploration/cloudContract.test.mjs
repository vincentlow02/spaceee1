import test from 'node:test';
import assert from 'node:assert/strict';
import { validateCloudRecord, validImageSignature, isUuid } from './cloudContract.js';
import { MATERIALS } from '../../lib/materials/materials.js';

function fixture() {
  const id='11111111-1111-4111-8111-111111111111';
  return {
    space:{id,title:'Quiet room'},
    record:{id:'22222222-2222-4222-8222-222222222222',spaceId:id,version:1,initialRequest:'A calm room',userRequest:'',
      snapshot:{materials:Object.keys(MATERIALS).slice(0,3).map((materialId,i)=>({materialId,position:i+1,priority:i+1}))}},
  };
}
test('cloud contract preserves canonical material identity, order and priority',()=>{
  const {space,record}=fixture();
  record.snapshot.materials.reverse();
  const materials=validateCloudRecord(space,record);
  assert.deepEqual(materials.map(m=>m.position),[1,2,3]);
  assert.ok(materials.every(m=>m.name===MATERIALS[m.materialId].name));
});
test('unknown and duplicate materials cannot be saved through the API',()=>{
  const {space,record}=fixture();
  record.snapshot.materials[0].materialId='invented';
  assert.throws(()=>validateCloudRecord(space,record));
  record.snapshot.materials[0].materialId=record.snapshot.materials[1].materialId;
  assert.throws(()=>validateCloudRecord(space,record));
});
test('incorrect priority, cross-space version, malformed IDs and overlong text are rejected',()=>{
  for(const mutate of [
    r=>{r.record.snapshot.materials[0].priority=3;},
    r=>{r.record.spaceId='33333333-3333-4333-8333-333333333333';},
    r=>{r.record.id='../../other';},
    r=>{r.space.title='x'.repeat(81);},
    r=>{r.record.initialRequest='x'.repeat(1001);},
    r=>{r.record.version=0;},
  ]) {const r=fixture();mutate(r);assert.throws(()=>validateCloudRecord(r.space,r.record));}
});
test('image validation checks bytes, not only the declared MIME type',()=>{
  assert.equal(validImageSignature(Uint8Array.from([137,80,78,71,13,10,26,10]),'image/png'),true);
  assert.equal(validImageSignature(new TextEncoder().encode('<svg onload="bad">'),'image/png'),false);
  assert.equal(validImageSignature(Uint8Array.from([255,216,255]),'image/jpeg'),true);
  assert.equal(validImageSignature(new TextEncoder().encode('RIFF0000WEBP'),'image/webp'),true);
  assert.equal(validImageSignature(Uint8Array.from([137,80,78,71,13,10,26,10]),'image/svg+xml'),false);
  assert.equal(isUuid('../other-user'),false);
});
