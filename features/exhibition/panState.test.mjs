import test from 'node:test';
import assert from 'node:assert/strict';
import {acceptRemotePan} from './panState.js';
const state={stage:'materials',spaceType:'tea-room',generationId:null};
const event={...state,sequence:10,x:.3,y:-.5};
test('display applies only current bounded, newer pan events',()=>{
  const accepted=acceptRemotePan(state,event);
  assert.deepEqual(accepted,{key:'materials:tea-room::',sequence:10,x:.3,y:-.5,zoom:1});
  assert.equal(acceptRemotePan(state,event,accepted),null);
  assert.equal(acceptRemotePan({...state,spaceType:'studio'},event),null);
  assert.equal(acceptRemotePan(state,{...event,y:2}),null);
  assert.equal(acceptRemotePan({...state,stage:'generation'},event),null);
  assert.equal(acceptRemotePan(state,{...event,sequence:11},accepted).sequence,11);
});

test('scoped view rejects earlier packets even when returning to the same room',()=>{
  const panScope='44444444-4444-4444-8444-444444444444';
  const otherScope='55555555-5555-4555-8555-555555555555';
  const active={...state,panScope};
  assert.equal(acceptRemotePan(active,{...event,panScope:otherScope}),null);
  const latest=acceptRemotePan(active,{...event,panScope,zoom:1.1});
  assert.equal(latest.zoom,1.1);
  assert.equal(acceptRemotePan(active,{...event,panScope,sequence:9},latest),null);
  assert.equal(acceptRemotePan(active,{...event,panScope,sequence:11,zoom:null},latest),null);
});
