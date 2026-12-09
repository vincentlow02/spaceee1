import test from 'node:test';
import assert from 'node:assert/strict';
import { MATERIALS } from '../../lib/materials/materials.js';
import { downloadGeneratedImage } from '../../lib/spaceImageDownload.js';
import {
  persistGeneratedImage,prepareImagePersistenceContext,serverImagePersistenceEnabled,
} from './imagePersistence.js';
import { createGenerationTrace } from './generationTrace.js';

const ownerId='11111111-1111-4111-8111-111111111111';
const spaceId='22222222-2222-4222-8222-222222222222';
const generationId='33333333-3333-4333-8333-333333333333';
const providerUrl='https://dashscope-result-shanghai.oss-cn-shanghai.aliyuncs.com/image.png';
const png=Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0,73,72,68,82]);

function fixture() {
  const snapshot={materials:Object.keys(MATERIALS).slice(0,3).map((materialId,i)=>({materialId,position:i+1,priority:i+1}))};
  return {ownerId,spaceId,generationId,snapshot,context:{spaceId,version:1,title:'Quiet room',initialRequest:'A quiet space'},
    payload:{imageUrl:providerUrl,spatialPlan:{materialAssignments:[]}},userRequest:'A quiet space'};
}

function memorySupabase() {
  const tables={spaces:new Map(),space_generations:new Map()};
  const images=new Map();
  let failUpload=false;
  let failHistoryInsert=false;
  let uploads=0;
  const storage={from:()=>({
    async upload(path,bytes) {
      uploads++;
      if (failUpload) return {error:Object.assign(new Error('Storage unavailable.'),{code:'STORAGE_UPLOAD_FAILED'})};
      if (images.has(path)) return {error:Object.assign(new Error('Duplicate.'),{code:'23505'})};
      images.set(path,new Blob([bytes],{type:'image/png'}));
      return {error:null};
    },
    async download(path) {return {data:images.get(path) || null,error:images.has(path)?null:Object.assign(new Error('Missing'),{statusCode:'404'})};},
  })};
  const supabase={storage,from(table) {
    const filters=[];
    let updateValue=null;
    const matches=row=>filters.every(([key,value])=>row[key]===value);
    const query={
      select() {return query;},
      eq(key,value) {filters.push([key,value]);return query;},
      async maybeSingle() {return {data:[...tables[table].values()].find(matches) || null,error:null};},
      async insert(value) {
        if (table==='space_generations' && failHistoryInsert) {
          return {error:Object.assign(new Error('History unavailable.'),{code:'HISTORY_WRITE_FAILED'})};
        }
        if (tables[table].has(value.id)) return {error:{code:'23505'}};
        tables[table].set(value.id,{...value});return {error:null};
      },
      update(value) {updateValue=value;return query;},
      then(resolve,reject) {
        for (const row of tables[table].values()) if (matches(row)) Object.assign(row,updateValue);
        return Promise.resolve({error:null}).then(resolve,reject);
      },
    };
    return query;
  }};
  return {
    supabase,tables,images,setFailUpload:value=>{failUpload=value;},
    setFailHistoryInsert:value=>{failHistoryInsert=value;},get uploads(){return uploads;},
  };
}

test('flag defaults off and context rejects malformed identities',()=>{
  assert.equal(serverImagePersistenceEnabled({}),false);
  assert.equal(serverImagePersistenceEnabled({SPACEEE_SERVER_IMAGE_PERSISTENCE:'true'}),false);
  assert.equal(serverImagePersistenceEnabled({SPACEEE_SERVER_IMAGE_PERSISTENCE:'1'}),true);
  assert.equal(prepareImagePersistenceContext({...fixture().context,version:0}),null);
  assert.equal(prepareImagePersistenceContext({...fixture().context,spaceId:'../other'}),null);
});

test('a same generation ID cannot overwrite conflicting History metadata',async()=>{
  const db=memorySupabase();
  const input={...fixture(),supabase:db.supabase,downloadImage:()=>{throw new Error('Must not download');}};
  db.tables.space_generations.set(generationId,{
    id:generationId,space_id:spaceId,generation_index:2,
    storage_path:`${ownerId}/${spaceId}/${generationId}`,
    snapshot:input.snapshot,spatial_plan:input.payload.spatialPlan,refinement_instruction:input.userRequest,
  });
  await assert.rejects(persistGeneratedImage(input),error=>error.code==='HISTORY_VERSION_CONFLICT');
  assert.equal(db.images.size,0);
});

test('server save verifies Storage, links one History version, and reentry skips provider URL',async()=>{
  const db=memorySupabase();
  const events=[];
  const trace=createGenerationTrace({generationId,scope:'backend',sink:event=>events.push(event)});
  let downloads=0;
  const input={...fixture(),supabase:db.supabase,trace,auditLatency:true,downloadImage:async()=>{downloads++;return {bytes:png,type:'image/png'};}};
  const first=await persistGeneratedImage(input);
  assert.equal(first.imageUrl,`/api/spaces/image?version=${generationId}`);
  assert.equal(first.saved,true);
  assert.equal(db.images.size,1);
  assert.equal(db.tables.space_generations.size,1);
  assert.equal(db.tables.spaces.get(spaceId).owner_id,ownerId);
  assert.equal(db.tables.space_generations.get(generationId).snapshot,input.snapshot);
  const second=await persistGeneratedImage({...input,downloadImage:()=>{throw new Error('Expired URL');}});
  assert.equal(second.reused,true);
  assert.equal(downloads,1);
  assert.equal(db.uploads,1);
  assert.ok(events.some(event=>event.event_type==='persistence.saved'));
  for (const span of ['provider_image_download','storage_upload','storage_readback']) {
    assert.equal(events.filter(event=>event.event_type===`latency.${span}` && event.duration_ms>=0 && event.status==='completed').length,1);
  }
});

test('an in-flight save and a disconnected-stream recovery retain one image and history record',async()=>{
  const db=memorySupabase();
  const input={...fixture(),supabase:db.supabase,downloadImage:async()=>({bytes:png,type:'image/png'})};
  const outcomes=await Promise.all([persistGeneratedImage(input),persistGeneratedImage(input)]);
  assert.ok(outcomes.every(result=>result.saved));
  assert.equal(db.images.size,1);
  assert.equal(db.tables.space_generations.size,1);
});

test('server stores the selected space type in the history snapshot',async()=>{
  const db=memorySupabase();
  const original=fixture();
  const snapshot={...original.snapshot,spaceType:'bathroom'};
  const input={...original,snapshot,supabase:db.supabase,
    downloadImage:async()=>({bytes:png,type:'image/png'})};
  await persistGeneratedImage(input);
  assert.equal(db.tables.space_generations.get(generationId).snapshot.spaceType,'bathroom');
  await assert.rejects(persistGeneratedImage({...input,snapshot:{...snapshot,spaceType:'studio'}}),
    error=>error.code==='HISTORY_VERSION_CONFLICT');
});

test('history records the generation base and retains it on save recovery',async()=>{
  const db=memorySupabase();
  const baseImageMetadata={path:'/images/space-bases/livingroom-neutral.png',sha256:'a'.repeat(64),spaceType:'living-room'};
  const input={...fixture(),baseImageMetadata,supabase:db.supabase,
    downloadImage:async()=>({bytes:png,type:'image/png'})};
  await persistGeneratedImage(input);
  assert.deepEqual(db.tables.space_generations.get(generationId).snapshot.generationBaseImage,baseImageMetadata);
  const retried=await persistGeneratedImage({...input,baseImageMetadata:null});
  assert.equal(retried.reused,true);
});

test('previous plan JSON and refinement text are still stored as history metadata',async()=>{
  for (const labeled of [false,true]) {
    const db=memorySupabase();
    const input=fixture();
    const plan={
      spaceType:'reading room',
      designDirection:'A previous generated space.',
      materialAssignments:input.snapshot.materials.map(({materialId})=>({materialId,application:'interior detail',location:'near the window'})),
      ...(labeled ? {spatialElements:[{element:'reading chair',importance:'signature'}]} : {}),
    };
    input.payload.spatialPlan=plan;
    const saved=await persistGeneratedImage({...input,supabase:db.supabase,
      downloadImage:async()=>({bytes:png,type:'image/png'})});
    assert.equal(saved.saved,true);
    const stored=db.tables.space_generations.get(generationId);
    assert.deepEqual(stored.spatial_plan,plan);
    assert.equal(stored.refinement_instruction,input.userRequest);
  }
});

test('Storage failure can be retried with the same generation ID without image API call',async()=>{
  const db=memorySupabase();
  db.setFailUpload(true);
  let downloads=0;
  const input={...fixture(),supabase:db.supabase,downloadImage:async()=>{downloads++;return {bytes:png,type:'image/png'};}};
  await assert.rejects(persistGeneratedImage(input));
  assert.equal(db.tables.space_generations.size,0);
  db.setFailUpload(false);
  const result=await persistGeneratedImage(input);
  assert.equal(result.saved,true);
  assert.equal(downloads,2);
  assert.equal(db.tables.space_generations.size,1);
});

test('crash after object upload resumes History link, while mismatched duplicate bytes are refused',async()=>{
  const db=memorySupabase();
  let downloads=0;
  const input={...fixture(),supabase:db.supabase,downloadImage:async()=>{downloads++;return {bytes:png,type:'image/png'};}};
  db.setFailHistoryInsert(true);
  await assert.rejects(persistGeneratedImage(input),error=>error.code==='HISTORY_WRITE_FAILED');
  assert.equal(db.images.size,1);
  assert.equal(db.tables.space_generations.size,0);
  db.setFailHistoryInsert(false);
  const restored=await persistGeneratedImage({
    ...input,payload:{...input.payload,imageUrl:null},
    downloadImage:()=>{throw new Error('Temporary provider URL expired after upload.');},
  });
  assert.equal(restored.saved,true);
  assert.equal(db.tables.space_generations.size,1);
  assert.equal(downloads,1);
  db.tables.space_generations.delete(generationId);
  db.images.set(`${ownerId}/${spaceId}/${generationId}`,new Blob([Uint8Array.from([137,80,78,71,13,10,26,10,1])],{type:'image/png'}));
  await assert.rejects(persistGeneratedImage(input));
  assert.equal(db.tables.space_generations.size,0);
});

test('download failure and expired URL do not create a visible History version',async()=>{
  for (const errorCode of ['IMAGE_DOWNLOAD_FAILED','IMAGE_URL_EXPIRED']) {
    const db=memorySupabase();
    const input={...fixture(),supabase:db.supabase,downloadImage:async()=>{
      throw Object.assign(new Error('Unavailable'),{code:errorCode});
    }};
    await assert.rejects(persistGeneratedImage(input),error=>error.code===errorCode);
    assert.equal(db.images.size,0);
    assert.equal(db.tables.space_generations.size,0);
  }
});

test('owner conflict and invalid materials fail before download or Storage',async()=>{
  const db=memorySupabase();
  db.tables.spaces.set(spaceId,{id:spaceId,owner_id:'44444444-4444-4444-8444-444444444444'});
  const input={...fixture(),supabase:db.supabase,downloadImage:()=>{throw new Error('Should not download');}};
  await assert.rejects(persistGeneratedImage(input),error=>error.code==='IMAGE_OWNER_MISMATCH');
  const bad={...input,snapshot:{materials:[...input.snapshot.materials]}};
  bad.snapshot.materials[0]={...bad.snapshot.materials[0],materialId:'unknown-material'};
  await assert.rejects(persistGeneratedImage(bad));
  assert.equal(db.uploads,0);
});

test('provider download validates trusted host, expiry, MIME, size and signature',async()=>{
  const fetchImage=async()=>new Response(png,{headers:{'Content-Type':'image/png'}});
  assert.deepEqual((await downloadGeneratedImage(providerUrl,{fetchImage})).bytes,png);
  await assert.rejects(downloadGeneratedImage('https://example.invalid/image.png',{fetchImage}),error=>error.code==='IMAGE_URL_UNTRUSTED');
  await assert.rejects(downloadGeneratedImage(providerUrl,{fetchImage:async()=>new Response(null,{status:403})}),error=>error.code==='IMAGE_URL_EXPIRED');
  await assert.rejects(downloadGeneratedImage(providerUrl,{fetchImage:async()=>new Response('bad',{headers:{'Content-Type':'image/png'}})}),error=>error.code==='IMAGE_SIGNATURE_INVALID');
  await assert.rejects(downloadGeneratedImage(providerUrl,{fetchImage:async()=>new Response(png,{headers:{'Content-Type':'image/svg+xml'}})}),error=>error.code==='IMAGE_TYPE_INVALID');
  await assert.rejects(downloadGeneratedImage(providerUrl,{fetchImage:async()=>new Response(png,{headers:{'Content-Type':'image/png','Content-Length':String(21*1024*1024)}})}),error=>error.code==='IMAGE_TOO_LARGE');
});
