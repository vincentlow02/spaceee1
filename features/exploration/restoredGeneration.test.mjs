import test, {mock} from 'node:test';
import assert from 'node:assert/strict';

let current;
mock.module('react',{exports:{
  useState:initial=>[initial,value=>{current=value;}],
  useRef:initial=>({current:initial}),
  useCallback:callback=>callback,
  useEffect:()=>{},
}});
const {useSpaceGeneration}=await import('./useSpaceGeneration.js');
const id='33333333-3333-4333-8333-333333333333';
const snapshot={materials:[]};

test('restoring an owner-visible cloud version retains the ID for mobile download',()=>{
  const {restore}=useSpaceGeneration();
  assert.equal(restore({snapshot,imageUrl:'/api/spaces/image?version='+id,version:1,generationId:id,serverPersisted:true}),true);
  assert.equal(current.status,'success');
  assert.equal(current.generationId,id);
  assert.equal(current.serverPersisted,true);
});

test('local or invalid history never receives cloud download status',()=>{
  const {restore}=useSpaceGeneration();
  for (const value of [{generationId:id,serverPersisted:false},{generationId:'invalid',serverPersisted:true}]) {
    assert.equal(restore({snapshot,imageUrl:'blob:test',version:1,...value}),true);
    assert.equal(current.serverPersisted,undefined);
    assert.equal(current.generationId,undefined);
  }
});
