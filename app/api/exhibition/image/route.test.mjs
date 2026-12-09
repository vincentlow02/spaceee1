import test,{mock} from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const owner='11111111-1111-4111-8111-111111111111';
const generation='22222222-2222-4222-8222-222222222222';
const space='33333333-3333-4333-8333-333333333333';
let paired=true,unavailable=false,dbUnavailable=false,jobStatus='saved',versionPath=`${owner}/${space}/${generation}`,downloads=0;
let sessionState={stage:'result',spaceType:'studio',materialIds:['jute','cork','wool-felt-01'],generationStatus:'success',generationId:generation};
let preview=null;
const db={
  from(table){
    const filters={};
    const query={select(){return query;},eq(key,value){filters[key]=value;return query;},gt(){return query;},async maybeSingle(){
      if(dbUnavailable)return {data:null,error:{code:'DB_UNAVAILABLE'}};
      if(table==='exhibition_previews') return {data:preview &&
        Object.entries(filters).every(([key,value])=>preview[key]===value) ? preview : null};
      return table==='generation_jobs' ? {data:{status:jobStatus,history_version_id:generation}} :
        {data:{space_id:space,storage_path:versionPath}};
    }};
    return query;
  },
  storage:{from:()=>({download:async()=>{downloads++;return {data:new Blob(['image'],{type:'image/png'})};}})},
};
mock.module(pathToFileURL(path.resolve('lib/supabase/exhibitionSession.js')).href,{exports:{
  displaySession:async()=>{
    if(!paired)throw new Error('PAIRING_REQUIRED');
    if(unavailable)throw new Error('SESSION_UNAVAILABLE');
    return {db,session:{session_id:space,owner_id:owner,state:sessionState}};
  },
}});
const {GET}=await import('./route.js');
test('only a paired display can retrieve its owner’s confirmed saved result',async()=>{
  paired=false;downloads=0;assert.equal((await GET()).status,401);assert.equal(downloads,0);
  paired=true;jobStatus='running';assert.equal((await GET()).status,404);assert.equal(downloads,0);
  jobStatus='saved';versionPath=`other/${space}/${generation}`;assert.equal((await GET()).status,404);assert.equal(downloads,0);
  versionPath=`${owner}/${space}/${generation}`;
  const response=await GET();assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'image/png');assert.equal(downloads,1);
});
test('paired request streams the temporary preview without exposing its provider URL or a download response',async()=>{
  const png=Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0]);
  const fetchMock=mock.method(globalThis,'fetch',async()=>new Response(png,{headers:{'Content-Type':'image/png'}}));
  const uri=`http://localhost/api/exhibition/image?generation=${generation}&preview=1`;
  preview={generation_id:generation,owner_id:owner,session_id:space,space_type:'studio',
    material_ids:['jute','cork','wool-felt-01'],provider_url:'https://dashscope-test.oss-cn-shanghai.aliyuncs.com/preview.png',
    expires_at:new Date(Date.now()+60_000).toISOString()};
  try {
    const result=await GET(new Request(uri));
    assert.equal(result.status,200);
    assert.equal(result.headers.get('Location'),null);
    assert.equal(result.headers.get('Content-Disposition'),null);
    assert.deepEqual(new Uint8Array(await result.arrayBuffer()),png);
    assert.equal((await GET(new Request(uri+'&download=1'))).status,400);
    preview.session_id=generation;
    assert.equal((await GET(new Request(uri))).status,410);
    preview.session_id=space;
    preview.expires_at=new Date(Date.now()-1_000).toISOString();
    assert.equal((await GET(new Request(uri))).status,410);
    assert.equal(fetchMock.mock.callCount(),1);
  } finally {preview=null;fetchMock.mock.restore();}
});
test('the current saved result loads without a controller update, then disappears on reset',async()=>{
  const previous=sessionState;
  sessionState={...previous,stage:'generation',generationStatus:'generating'};
  assert.equal((await GET()).status,200);
  const mismatch=new Request('http://localhost/api/exhibition/image?generation=33333333-3333-4333-8333-333333333333');
  assert.equal((await GET(mismatch)).status,404);
  sessionState={stage:'materials',spaceType:'studio',materialIds:[],generationStatus:'idle',generationId:null,
    lastResult:{spaceType:'studio',materialIds:['jute','cork','wool-felt-01'],generationId:generation}};
  assert.equal((await GET()).status,404);
  sessionState=previous;
});
test('temporary session lookup failure does not claim the display is unpaired',async()=>{
  paired=true;unavailable=true;
  assert.equal((await GET()).status,503);
  unavailable=false;
  dbUnavailable=true;
  assert.equal((await GET()).status,503);
  dbUnavailable=false;
});
