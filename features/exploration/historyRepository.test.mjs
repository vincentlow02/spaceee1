import test, {mock} from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const root=path.resolve(process.cwd());
const moduleUrl=relative=>pathToFileURL(path.join(root,relative)).href;
const ownerId='11111111-1111-4111-8111-111111111111';
const spaceId='22222222-2222-4222-8222-222222222222';
const generationId='33333333-3333-4333-8333-333333333333';
const png=Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0]);
let localSpaces=new Map();
let localGenerations=new Map();
let images=new Map();
let requests=[];
let failFinalizeOnce=false;
let uploads=0;

const localHistory={
  async listSpaces() {return [...localSpaces.values()];},
  async listGenerations(id) {return [...localGenerations.values()].filter(record=>record.spaceId===id);},
  async saveSpaceVersion(space,record) {
    localSpaces.set(space.id,{...space});
    localGenerations.set(record.id,{...record});
  },
  async renameSpace() {},
  async deleteSpace() {},
  titleForSpace:()=> 'Test space',
};

const storage={
  from(bucketName) {
    assert.equal(bucketName,'space-images');
    return {
      async upload(key,image) {
        uploads++;
        if (images.has(key)) return {error:{statusCode:'409',error:'Duplicate',message:'Already exists'}};
        images.set(key,new Blob([await image.arrayBuffer()],{type:image.type}));
        return {error:null};
      },
      async download(key) {return {data:images.get(key) || null,error:null};},
    };
  },
};

mock.module(moduleUrl('features/exploration/spaceHistory.js'),{exports:localHistory});
mock.module(moduleUrl('lib/supabase/browser.js'),{
  exports:{
    browserSupabase:()=>({storage}),
    ensureGuest:async()=>({id:ownerId}),
  },
});
mock.module(moduleUrl('features/exploration/generationJobsClient.js'),{
  exports:{persistFrontendGenerationEvents:async()=>({persisted:0})},
});

const {retryPendingHistory,saveSpaceVersion}=await import('./historyRepository.js');
const originalFetch=globalThis.fetch;
test.after(()=>{globalThis.fetch=originalFetch;});

function fixture() {
  const space={id:spaceId,ownerId,title:'Quiet room',description:'A calm room'};
  const record={
    id:generationId,spaceId,ownerId,version:1,initialRequest:'A calm room',userRequest:'',
    snapshot:{materials:['natural-rubber-01','bamboo-slat-01','wool-felt-01']
      .map((materialId,index)=>({materialId,position:index+1,priority:index+1,confidence:0.9}))},
    imageBlob:new Blob([png],{type:'image/png'}),
  };
  return {space,record};
}

function reset({finalizeFailures=0,storedImage=null}={}) {
  localSpaces=new Map();
  localGenerations=new Map();
  images=new Map();
  requests=[];
  failFinalizeOnce=finalizeFailures>0;
  uploads=0;
  if (storedImage) images.set(`${ownerId}/${spaceId}/${generationId}`,storedImage);
  globalThis.fetch=async(url,options={})=>{
    const body=options.body ? JSON.parse(options.body) : null;
    requests.push({url,method:options.method,body,headers:options.headers});
    if (body?.finalize && failFinalizeOnce) {
      failFinalizeOnce=false;
      return Response.json({error:'Temporary History failure.'},{status:503});
    }
    return Response.json(body?.finalize ? {saved:true} : {
      path:`${ownerId}/${spaceId}/${generationId}`,
    });
  };
}

test('History retry recovers an uploaded image after finalize failure without changing generation identity',async()=>{
  reset({finalizeFailures:1});
  const {space,record}=fixture();
  const first=await saveSpaceVersion(space,record);
  assert.deepEqual(first,{cloud:false,local:true});
  assert.equal(localGenerations.get(generationId).cloud,undefined);
  assert.equal(images.size,1);

  await retryPendingHistory();

  assert.equal(localGenerations.get(generationId).cloud,true);
  assert.equal(uploads,2);
  const submittedIds=requests.map(({body})=>body?.record?.id).filter(Boolean);
  assert.equal(submittedIds.length,4);
  assert.deepEqual(new Set(submittedIds),new Set([generationId]));
  assert.equal(requests.filter(({body})=>body?.finalize).length,2);
  assert.ok(requests.every(({url})=>url==='/api/spaces'));
});

test('History retry refuses a duplicate Storage object with different image bytes',async()=>{
  reset({storedImage:new Blob([Uint8Array.from([137,80,78,71,13,10,26,10,1])],{type:'image/png'})});
  const {space,record}=fixture();

  const result=await saveSpaceVersion(space,record);

  assert.deepEqual(result,{cloud:false,local:true});
  assert.equal(requests.filter(({body})=>body?.finalize).length,0);
  assert.equal(localGenerations.get(generationId).cloud,undefined);
});
