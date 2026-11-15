import test, {mock} from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {GENERATION_TRACE_HEADER,createGenerationId} from '../../../features/exploration/generationTrace.js';

const root=path.resolve(process.cwd());
const moduleUrl=relative=>pathToFileURL(path.join(root,relative)).href;
let authCalls=0;
let authAvailable=true;
let spaceReadError=null;
let operations=[];
let spaces=new Map();
let generations=new Map();
let storageData=new Blob([Uint8Array.from([137,80,78,71,13,10,26,10])],{type:'image/png'});

function resetHistoryState() {
  operations=[];
  spaceReadError=null;
  spaces=new Map();
  generations=new Map();
  storageData=new Blob([Uint8Array.from([137,80,78,71,13,10,26,10])],{type:'image/png'});
}

function createSupabase() {
  const storage={
    info:async path=>({data:{path},error:null}),
    download:async()=>({data:storageData,error:null}),
    remove:async paths=>{operations.push(['storage.remove',paths]);return {error:null};},
  };
  return {
    storage:{from:bucket=>{assert.equal(bucket,'space-images');return storage;}},
    from(table) {
      const query={filters:[],action:'select',result:null};
      query.select=()=>query;
      query.eq=(key,value)=>{query.filters.push([key,value]);return query;};
      const readRow=()=>{
        const rows=table==='spaces' ? spaces : generations;
        const id=query.filters.find(([key])=>key==='id')?.[1];
        const row=rows.get(id);
        return row && query.filters.every(([key,value])=>row[key]===value) ? row : null;
      };
      query.maybeSingle=async()=>({data:readRow(),error:table==='spaces'?spaceReadError:null});
      query.single=async()=>({data:readRow(),error:readRow() ? null : {message:'not found'}});
      query.insert=async value=>{
        operations.push([`${table}.insert`,value]);
        const rows=table==='spaces' ? spaces : generations;
        if (rows.has(value.id)) return {error:{code:'23505'}};
        rows.set(value.id,value);
        return {error:null};
      };
      query.upsert=async value=>{operations.push([`${table}.upsert`,value]);return {error:null};};
      query.update=value=>{query.action='update';query.result=value;return query;};
      query.then=(resolve,reject)=>Promise.resolve({error:null}).then(resolve,reject);
      return query;
    },
    rpc:async(name,args)=>{operations.push(['rpc',name,args]);return {error:null};},
  };
}

mock.module(moduleUrl('lib/supabase/server.js'),{
  exports:{
    verifiedGuest:async()=>{
      authCalls++;
      if (!authAvailable) throw Object.assign(new Error('SESSION_UNAVAILABLE'),{message:'SESSION_UNAVAILABLE'});
      return {supabase:createSupabase(),user:{id:'history-owner'}};
    },
    serverSupabase:async()=>createSupabase(),
  },
});
mock.module(moduleUrl('features/exploration/generationJobsRepository.js'),{
  exports:{persistentGenerationJobsEnabled:()=>false},
});
mock.module(moduleUrl('lib/supabase/generationJobs.js'),{
  exports:{createVerifiedGenerationJobsRepository:async()=>({
    appendEvents:async()=>({appended:0}),
    markSaved:async()=>({saved:true}),
    transition:async()=>({updated:true}),
    linkHistoryVersion:async()=>({linked:true}),
  })},
});

const {GET,POST}=await import('./route.js');

test('space detail distinguishes no visible record, explicit access denial, and a database failure',async()=>{
  resetHistoryState();
  authAvailable=true;
  const spaceId=createGenerationId();
  const url='http://localhost/api/spaces?id='+spaceId;
  const missing=await GET(new Request(url));
  assert.equal(missing.status,404);
  assert.deepEqual(await missing.json(),{error:'Space not found.',errorCode:'SPACE_NOT_FOUND'});

  spaceReadError={code:'42501',message:'Internal permission details'};
  const denied=await GET(new Request(url));
  assert.equal(denied.status,403);
  assert.equal((await denied.json()).errorCode,'SPACE_ACCESS_DENIED');

  spaceReadError={code:'08006',message:'Internal connection details'};
  const unavailable=await GET(new Request(url));
  assert.equal(unavailable.status,503);
  assert.deepEqual(await unavailable.json(),{error:'Cloud history is temporarily unavailable.'});
  assert.deepEqual(operations,[]);
});

function savePayload() {
  const spaceId='11111111-1111-4111-8111-111111111111';
  const generationId='22222222-2222-4222-8222-222222222222';
  return {
    space:{id:spaceId,title:'Quiet room'},
    record:{
      id:generationId,spaceId,version:1,initialRequest:'A calm room',userRequest:'',
      snapshot:{status:'captured',materials:['natural-rubber-01','bamboo-slat-01','wool-felt-01']
        .map((materialId,index)=>({materialId,position:index+1,priority:index+1,confidence:0.9}))},
    },
  };
}
function request(body,headers={}) {
  return new Request('http://localhost/api/spaces',{
    method:'POST',
    headers:{'Content-Type':'application/json',[GENERATION_TRACE_HEADER]:body?.record?.id || createGenerationId(),...headers},
    body:JSON.stringify(body),
  });
}

test('history preflight validates and creates only an owner-scoped space row',async()=>{
  resetHistoryState();
  authCalls=0;
  authAvailable=true;
  const response=await POST(request(savePayload()));
  const body=await response.json();
  assert.equal(response.status,200);
  assert.equal(body.ownerId,'history-owner');
  assert.equal(body.path,'history-owner/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222');
  assert.equal(authCalls,1);
  assert.equal(operations.filter(([operation])=>operation==='spaces.insert').length,1);
  assert.equal(operations.some(([operation])=>operation==='space_generations.insert'),false);
});

test('history finalize verifies uploaded image bytes before committing a version',async()=>{
  resetHistoryState();
  const payload=savePayload();
  const response=await POST(request({...payload,finalize:true}));
  const body=await response.json();
  assert.equal(response.status,200);
  assert.equal(body.saved,true);
  assert.equal(operations.filter(([operation])=>operation==='space_generations.insert').length,1);
  assert.equal(operations.find(([operation])=>operation==='space_generations.insert')[1].generation_index,1);
});

test('history rejects malformed contracts and oversized bodies before writes',async()=>{
  resetHistoryState();
  const invalid=savePayload();
  invalid.record.snapshot.materials[0].materialId='unregistered-material';
  const rejected=await POST(request(invalid));
  assert.equal(rejected.status,400);
  assert.equal(operations.length,0);

  authCalls=0;
  const oversized=await POST(request(savePayload(),{'Content-Length':'150001'}));
  assert.equal(oversized.status,413);
  assert.equal(authCalls,0);
  assert.equal(operations.length,0);
});

test('history requires an authenticated guest before persistence',async()=>{
  resetHistoryState();
  authAvailable=false;
  const response=await POST(request(savePayload()));
  assert.equal(response.status,401);
  assert.equal((await response.json()).error,'Your guest session is unavailable. Please retry.');
  authAvailable=true;
});

test('history finalize retries are idempotent for matching generation metadata',async()=>{
  resetHistoryState();
  const payload=savePayload();
  const first=await POST(request({...payload,finalize:true}));
  const retry=await POST(request({...payload,finalize:true}));

  assert.equal(first.status,200);
  assert.equal(retry.status,200);
  assert.equal((await retry.json()).saved,true);
  assert.equal(operations.filter(([operation])=>operation==='space_generations.insert').length,1);
  assert.equal(operations.filter(([operation])=>operation==='storage.remove').length,0);
});

test('history finalize rejects generation ID reuse with conflicting metadata',async()=>{
  resetHistoryState();
  const payload=savePayload();
  const first=await POST(request({...payload,finalize:true}));
  const conflict=await POST(request({
    ...payload,record:{...payload.record,userRequest:'different refinement'},finalize:true,
  }));

  assert.equal(first.status,200);
  assert.equal(conflict.status,409);
  assert.equal(operations.filter(([operation])=>operation==='space_generations.insert').length,1);
  assert.equal(operations.filter(([operation])=>operation==='storage.remove').length,0);
});
