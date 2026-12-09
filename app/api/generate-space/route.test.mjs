import test, {mock} from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {GENERATION_TRACE_HEADER,createGenerationId} from '../../../features/exploration/generationTrace.js';
import {prepareImagePersistenceContext} from '../../../features/exploration/imagePersistence.js';
import {loadMaterialLibraryGenerationImage} from '../../../features/exploration/materialReferenceImages.js';
import {generateQwenImageCore} from '../../../lib/qwenImageCore.js';

const root=path.resolve(process.cwd());
const moduleUrl=relative=>pathToFileURL(path.join(root,relative)).href;
let authenticated=true;
let authenticatedOwner='test-owner';
let anonymousUser=false;
let imageCalls=0;
let inlineJobs=new Map();
let quotaAllowed=true;
let providerError=null;
let persistenceEnabled=true;
let unavailableMaterialId=null;
let quotaCalls=0;
let lastProviderArguments=null;
let providerWait=null;
let failMarkSaved=false;
let traceEnabled=false;
let failTraceWrites=false;
let previewSchemaAvailable=true;
let previewWrites=0;
let controllerToken;
let guardedRpc;
let saveImage=async ({generationId})=>({saved:true,historyVersionId:generationId,imageUrl:`/api/spaces/image?version=${generationId}`});

mock.module(moduleUrl('features/exploration/materialReferenceImages.js'),{
  exports:{loadMaterialLibraryGenerationImage:async(materialId,options)=>{
    if(materialId===unavailableMaterialId) {
      throw Object.assign(new Error('Reference unavailable.'),{materialIds:[materialId]});
    }
    return loadMaterialLibraryGenerationImage(materialId,options);
  }},
});
mock.module(moduleUrl('features/exploration/generationJobsRepository.js'),{
  exports:{persistentGenerationJobsEnabled:()=>traceEnabled},
});
mock.module(moduleUrl('lib/supabase/server.js'),{
  exports:{verifiedGuest:async()=>{
    if (!authenticated) throw new Error('SESSION_UNAVAILABLE');
    return {user:{id:authenticatedOwner,is_anonymous:anonymousUser},supabase:{rpc:async()=>{quotaCalls++;return {data:quotaAllowed,error:null};}}};
  }},
});
mock.module(moduleUrl('lib/qwenImage.js'),{
  exports:{generateQwenImage:async(...args)=> {
    lastProviderArguments=args;
    const admitted=await args[4]?.beforeProvider?.();
    imageCalls++;
    if(providerWait)await providerWait;
    if (providerError) throw Object.assign(new Error('Fake provider fault.'),{code:providerError,
      ...(admitted && {providerOutcome:{status:'unknown',errorCode:providerError}})});
    return {imageUrl:'https://dashscope-result-shanghai.oss-cn-shanghai.aliyuncs.com/fake.png',requestId:'fake-image-1',
      ...(admitted && {providerOutcome:{status:'completed',requestId:'fake-image-1',hasResponse:true,
        usage:{image_count:1,reported_image_count:1,http_status:200}}})};
  }},
});
mock.module('next/headers.js',{exports:{cookies:async()=>({
  get:()=>controllerToken ? {value:controllerToken} : undefined,
})}});

test('browser simulated direct material inline generation', {skip:!process.env.SPACEEE_BROWSER_SIMULATION_URL,timeout:90000},async()=>{
  const {chromium}=await import('playwright');
  const browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const baseURL=process.env.SPACEEE_BROWSER_SIMULATION_URL;
  authenticated=true;quotaAllowed=true;providerError=null;persistenceEnabled=true;
  imageCalls=0;quotaCalls=0;inlineJobs=new Map();
  let release;
  providerWait=new Promise(resolve=>{release=resolve;});
  try {
    await page.addInitScript(()=>sessionStorage.setItem('spaceee-auth-prompt-dismissed','true'));
    await page.route('**/*',async route=>{
      const incoming=route.request();
      const url=new URL(incoming.url());
      if(url.pathname==='/api/generate-space'){
        const response=await POST(new Request(incoming.url(),{method:'POST',headers:incoming.headers(),body:incoming.postData()}));
        return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
      }
      if(url.pathname==='/api/spaces/image')return route.fulfill({path:path.join(root,'public/images/space-base.png'),contentType:'image/png'});
      if(url.pathname.startsWith('/api/spaces'))return route.fulfill({json:incoming.method()==='GET'?{spaces:[]}:{path:'owner/space/generation',ownerId:'11111111-1111-4111-8111-111111111111'}});
      if(url.pathname==='/auth/v1/signup'){
        const id='11111111-1111-4111-8111-111111111111';
        const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
        const token=`${encode({alg:'HS256',typ:'JWT'})}.${encode({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})}.signature`;
        return route.fulfill({json:{access_token:token,token_type:'bearer',expires_in:3600,refresh_token:'test',user:{id,aud:'authenticated',role:'authenticated',is_anonymous:true}}});
      }
      if(url.origin===new URL(baseURL).origin)return route.continue();
      return route.abort();
    });
    await page.goto(baseURL+'/space-selection');
    await page.getByRole('button',{name:'Select Living Room',exact:true}).click();
    await page.locator('[data-selected="true"]').getByRole('button',{name:'Enter Space'}).click();
    for(const [index,name] of ['Jute','Cork','Wool Felt'].entries()){
      const position=index+1;
      await page.getByRole('button',{name:`Add material at position ${position}`,exact:true}).click();
      await page.getByLabel(`Select or drag ${name} to a material slot`,{exact:true}).getByRole('button',{name:`Use in position ${position}`,exact:true}).click();
    }
    await page.getByRole('button',{name:'Generate My Space'}).click();
    await page.getByRole('button',{name:'New Space',exact:true}).waitFor({state:'visible'});
    assert.equal(await page.getByRole('button',{name:'New Space',exact:true}).isDisabled(),true);
    assert.equal(await page.getByRole('button',{name:'Materials Library'}).isDisabled(),true);
    release();
    await page.getByRole('img',{name:/Generated spatial interpretation using/}).waitFor({state:'visible',timeout:30000});
    assert.equal(imageCalls,1);
    assert.match(lastProviderArguments[0],/DESIGNATED FURNITURE TARGETS/);
    assert.equal(lastProviderArguments[4].request.input.messages[0].content.length,5);
    await page.getByRole('button',{name:'End experience'}).click();
    await page.getByRole('button',{name:'Choose a space',exact:true}).waitFor({state:'visible'});
    assert.equal(await page.getByRole('button',{name:'Add material at position 1'}).count(),0);
  } finally {
    release?.();providerWait=null;
    await browser.close();
  }
});
mock.module(moduleUrl('lib/supabase/generationJobs.js'),{
  exports:{
    createSupabaseServiceClient:()=>({
      from:table=>{
        const query={
          select:()=>query,eq:()=>query,
          maybeSingle:async()=>({data:table==='exhibition_remote_session'
            ? {session_id:'fixture-session',owner_id:authenticatedOwner} : null,error:null}),
          limit:async()=>({error:previewSchemaAvailable ? null : {code:'MISSING_TABLE'}}),
        };
        return query;
      },
      rpc:(name,args)=>guardedRpc ? guardedRpc(name,args) : ({single:async()=>{
        previewWrites++;
        const row=inlineJobs.get(args.p_generation_id);
        if (!row || row.status!=='running' || row.abandoned_at) return {error:{code:'MISSING_JOB'}};
        Object.assign(row,{status:'image_generated',exhibition_release:{reason:'preview_ready'}});
        return {data:{preview_expires_at:new Date(Date.now()+60_000).toISOString(),revision:4},error:null};
      }}),
    }),
    createVerifiedGenerationJobsRepository:async()=>({
      reserve:async job=>{
        if (inlineJobs.has(job.generationId)) return {reserved:false};
        if ([...inlineJobs.values()].some(row=>['running','image_generated','needs_review'].includes(row.status) && !row.exhibition_release)) {
          return {reserved:false,occupied:true};
        }
        inlineJobs.set(job.generationId,{
          ...job,owner_id:job.ownerId,status:'running',error_code:null,history_version_id:null,
        });
        return {reserved:true};
      },
      getForOwner:async(generationId,ownerId)=>{
        const job=inlineJobs.get(generationId);
        return job?.owner_id===ownerId?job:null;
      },
      beginProviderRequest:async({generationId,ownerId})=>{
        const job=inlineJobs.get(generationId);
        if (!job || job.owner_id!==ownerId || job.abandoned_at || job.exhibition_release || job.provider_started_at) return false;
        job.provider_started_at=new Date().toISOString();
        return true;
      },
      appendEvents:async()=>{if (failTraceWrites) throw new Error('private prompt and URL'); return {appended:0};},
      transition:async({generationId,status,errorCode})=>{
        const job=inlineJobs.get(generationId);
        if (!job) return {updated:false};
        Object.assign(job,{status,error_code:errorCode});
        return {updated:true};
      },
      markSaved:async({generationId,historyVersionId})=>{
        if (failMarkSaved) throw new Error('database unavailable');
        Object.assign(inlineJobs.get(generationId),{status:'saved',history_version_id:historyVersionId});
        return {saved:true};
      },
      linkHistoryVersion:async()=>({linked:true}),
    }),
  },
});
mock.module(moduleUrl('features/exploration/imagePersistence.js'),{
  exports:{
    persistGeneratedImage:input=>saveImage(input),
    serverImagePersistenceEnabled:()=>persistenceEnabled,
    prepareImagePersistenceContext,
  },
});

const {POST}=await import('./route.js');
const snapshot={
  sessionId:'route-test',createdAt:'2026-11-05T00:00:00.000Z',status:'captured',spaceType:'living-room',
  materials:['natural-rubber-01','bamboo-slat-01','wool-felt-01'].map((materialId,index)=>({
    position:index+1,priority:index+1,materialId,confidence:0.9,
  })),
};
function generationRequest(body=snapshotBody(),id=createGenerationId(),headers={}) {
  return new Request('http://localhost/api/generate-space',{
    method:'POST',
    headers:{'Content-Type':'application/json',[GENERATION_TRACE_HEADER]:id,...headers},
    body:JSON.stringify(body),
  });
}
function snapshotBody() {return {snapshot,persistence:{spaceId:createGenerationId(),version:1,title:'Test space',initialRequest:''}};}
async function responseJson(response) {return {response,body:await response.json()};}

test('guarded deployment requires an acknowledged device, experience, and durable attempt before Qwen',async t=>{
  const flags=['SPACEEE_EXHIBITION_GUARDIAN','SPACEEE_EXHIBITION_OWNER_ID','SPACEEE_EXHIBITION_GENERATION_PAUSED'];
  const previous=flags.map(name=>process.env[name]);
  t.after(()=>{
    flags.forEach((name,i)=>{if(previous[i]===undefined) delete process.env[name];else process.env[name]=previous[i];});
    controllerToken=undefined;guardedRpc=undefined;providerError=null;providerWait=null;
  });
  Object.assign(process.env,{SPACEEE_EXHIBITION_GUARDIAN:'1',SPACEEE_EXHIBITION_OWNER_ID:'test-owner',
    SPACEEE_EXHIBITION_GENERATION_PAUSED:'0'});
  authenticated=true;authenticatedOwner='test-owner';anonymousUser=false;imageCalls=0;quotaCalls=0;
  inlineJobs=new Map();previewSchemaAvailable=true;providerError=null;previewWrites=0;
  const experienceId=createGenerationId();
  const visits=[];
  let decision='admitted';
  let canPublish=true;
  guardedRpc=(name,args)=>{
    visits.push({name,args});
    if (name==='exhibition_controller_authorized') return {data:true};
    if (name==='reserve_guarded_exhibition_generation') {
      if (args.p_experience!==experienceId) return {data:'stale'};
      if (inlineJobs.has(args.p_generation)) return {data:'duplicate'};
      inlineJobs.set(args.p_generation,{status:'running',owner_id:authenticatedOwner});
      return {data:'reserved'};
    }
    if (name==='admit_guarded_exhibition_attempt') return decision==='error'
      ? {error:{code:'FIXTURE_WRITE_FAILED'}} : {data:{status:decision,attemptId:args.p_attempt}};
    if (name==='finish_guarded_exhibition_attempt') {
      if (args.p_status==='unknown') {
        const job=inlineJobs.get(args.p_generation);
        if (job && !job.exhibition_release) job.exhibition_release={reason:'provider_unconfirmed'};
      }
      return {data:true};
    }
    if (name==='release_guarded_exhibition_occupancy') {
      const job=inlineJobs.get(args.p_generation);
      if (!job || !['provider_late_rejected'].includes(args.p_reason)) return {data:false};
      if (!job.exhibition_release) job.exhibition_release={reason:args.p_reason};
      return {data:true};
    }
    if (name==='publish_guarded_exhibition_preview') return {single:async()=>{
      previewWrites++;
      return canPublish ? {data:{preview_expires_at:new Date(Date.now()+60_000).toISOString(),revision:4}}
        : {error:{code:'STALE_EXPERIENCE'}};
    }};
    throw new Error('Unexpected guarded RPC');
  };
  // No client exhibition header. The trusted deployment still forces Guardian.
  const post=(body={...snapshotBody(),experienceId},id=createGenerationId())=>
    POST(generationRequest(body,id,{Origin:'http://localhost'}));
  assert.equal((await post()).status,403);
  controllerToken='a'.repeat(43);
  assert.equal((await post({...snapshotBody(),experienceId:'bad'})).status,400);
  assert.equal((await post({...snapshotBody(),experienceId:createGenerationId()})).status,409);
  assert.equal(imageCalls,0);
  for (const [status,http] of [['paused',503],['budget',429],['error',503]]) {
    decision=status;
    assert.equal((await post()).status,http);
    assert.equal(imageCalls,0);
  }
  const unacknowledged=visits.findLast(event=>event.name==='finish_guarded_exhibition_attempt');
  assert.equal(unacknowledged.args.p_status,'not_dispatched');
  decision='admitted';
  const id=createGenerationId();
  const {response,body}=await responseJson(await post(undefined,id));
  assert.equal(response.status,200);
  assert.equal(body.previewReady,true);
  assert.equal((await post(undefined,id)).status,202);
  assert.equal(imageCalls,1);
  assert.equal(quotaCalls,0);
  assert.equal(previewWrites,1);
  const completed=visits.findLast(event=>event.name==='finish_guarded_exhibition_attempt');
  assert.equal(completed.args.p_attempt,visits.findLast(event=>event.name==='admit_guarded_exhibition_attempt').args.p_attempt);
  assert.equal(completed.args.p_usage.reported_image_count,1);
  assert.equal(completed.args.p_provider_request_id,'fake-image-1');
  providerError='QWEN_TIMEOUT';
  const timedOutId=createGenerationId();
  assert.equal((await post(undefined,timedOutId)).status,504);
  assert.equal(inlineJobs.get(timedOutId).status,'needs_review');
  assert.equal(inlineJobs.get(timedOutId).exhibition_release?.reason,'provider_unconfirmed');
  assert.equal(visits.findLast(event=>event.name==='finish_guarded_exhibition_attempt').args.p_status,'unknown');
  providerError=null;
  // Settled unknown frees occupancy so a different generation can reserve.
  const afterTimeout=createGenerationId();
  assert.equal((await post(undefined,afterTimeout)).status,200);
  assert.equal(inlineJobs.get(afterTimeout).exhibition_release?.reason || 'preview_ready','preview_ready');
  canPublish=false;
  const stale=await responseJson(await post());
  assert.equal(stale.response.ok,false);
  assert.equal(stale.body.previewReady,undefined);
});

test('remote exhibition generation rejects a non-owner before any paid call',async()=>{
  const previous=process.env.SPACEEE_EXHIBITION_OWNER_ID;
  process.env.SPACEEE_EXHIBITION_OWNER_ID='authorized-owner';
  inlineJobs=new Map();imageCalls=0;authenticated=true;authenticatedOwner='different-owner';
  try {
    const result=await responseJson(await POST(generationRequest()));
    assert.equal(result.response.status,401);
    assert.equal(imageCalls,0);
    assert.equal(inlineJobs.size,0);
  } finally {
    authenticatedOwner='test-owner';
    if(previous===undefined)delete process.env.SPACEEE_EXHIBITION_OWNER_ID;
    else process.env.SPACEEE_EXHIBITION_OWNER_ID=previous;
  }
});

test('remote generation rejects anonymous users even if the account ID matches the owner',async()=>{
  const previous=process.env.SPACEEE_EXHIBITION_OWNER_ID;
  process.env.SPACEEE_EXHIBITION_OWNER_ID='test-owner';
  inlineJobs=new Map();imageCalls=0;authenticated=true;authenticatedOwner='test-owner';anonymousUser=true;
  try {
    const result=await responseJson(await POST(generationRequest(undefined,createGenerationId(),{'X-Spaceee-Exhibition-Control':'1'})));
    assert.equal(result.response.status,401);
    assert.equal(imageCalls,0);
    assert.equal(inlineJobs.size,0);
  } finally {
    anonymousUser=false;
    if(previous===undefined)delete process.env.SPACEEE_EXHIBITION_OWNER_ID;
    else process.env.SPACEEE_EXHIBITION_OWNER_ID=previous;
  }
});

test('remote generation fails closed when the exhibition owner is not configured',async()=>{
  const previous=process.env.SPACEEE_EXHIBITION_OWNER_ID;
  delete process.env.SPACEEE_EXHIBITION_OWNER_ID;
  inlineJobs=new Map();imageCalls=0;authenticated=true;authenticatedOwner='test-owner';anonymousUser=false;
  try {
    const result=await responseJson(await POST(generationRequest(undefined,createGenerationId(),{'X-Spaceee-Exhibition-Control':'1'})));
    assert.equal(result.response.status,401);
    assert.equal(imageCalls,0);
    assert.equal(inlineJobs.size,0);
  } finally {
    if(previous!==undefined)process.env.SPACEEE_EXHIBITION_OWNER_ID=previous;
  }
});

test('exhibition preview skips Library, fails closed when its schema is unavailable, and releases the slot for the next visitor',async()=>{
  const previous=process.env.SPACEEE_EXHIBITION_OWNER_ID;
  const originalSave=saveImage;
  saveImage=async()=>{assert.fail('Preview-only generation must not save a Library image');};
  process.env.SPACEEE_EXHIBITION_OWNER_ID='test-owner';
  inlineJobs=new Map();imageCalls=0;authenticated=true;authenticatedOwner='test-owner';anonymousUser=false;
  try {
    const headers={'X-Spaceee-Exhibition-Control':'1'};
    const firstId=createGenerationId();
    previewSchemaAvailable=false;
    assert.equal((await POST(generationRequest(undefined,firstId,headers))).status,503);
    assert.equal(imageCalls,0);
    previewSchemaAvailable=true;
    previewWrites=0;
    for (const id of [firstId,createGenerationId()]) {
      const result=await responseJson(await POST(generationRequest(undefined,id,headers)));
      assert.equal(result.response.status,200);
      assert.equal(result.body.previewReady,true);
      assert.equal(result.body.serverPersisted,undefined);
      assert.equal(result.body.imageUrl,`/api/exhibition/preview?generation=${id}`);
      assert.equal(inlineJobs.get(id).history_version_id,null);
    }
    assert.equal((await POST(generationRequest(undefined,firstId,headers))).status,202);
    assert.equal(imageCalls,2);
    assert.equal(previewWrites,2);
  } finally {
    saveImage=originalSave;
    previewSchemaAvailable=true;
    if(previous===undefined)delete process.env.SPACEEE_EXHIBITION_OWNER_ID;
    else process.env.SPACEEE_EXHIBITION_OWNER_ID=previous;
  }
});

test('only exhibition changes the output size and invalid sizes never reach Qwen',async t=>{
  t.mock.method(console,'info',()=>{});
  t.mock.method(console,'error',()=>{});
  const envKeys=['SPACEEE_EXHIBITION_OWNER_ID','SPACEEE_EXHIBITION_OUTPUT_SIZE','QWEN_API_KEY'];
  const previous=envKeys.map(key=>process.env[key]);
  t.after(()=>{
    envKeys.forEach((key,index)=>{
      if(previous[index]===undefined) delete process.env[key];
      else process.env[key]=previous[index];
    });
  });
  process.env.SPACEEE_EXHIBITION_OWNER_ID='test-owner';
  delete process.env.SPACEEE_EXHIBITION_OUTPUT_SIZE;
  inlineJobs=new Map();imageCalls=0;quotaCalls=0;
  const headers={'X-Spaceee-Exhibition-Control':'1'};
  const submit=async (options={})=>responseJson(await POST(generationRequest(undefined,createGenerationId(),options)));

  assert.equal((await submit()).body.serverPersisted,true);
  const baseline=lastProviderArguments[4].request;
  assert.deepEqual(baseline.parameters,{n:1,size:'1536*1024',prompt_extend:false,watermark:false});

  assert.equal((await submit(headers)).body.previewReady,true);
  const candidate=lastProviderArguments[4].request;
  assert.deepEqual(candidate,{...baseline,parameters:{...baseline.parameters,size:'1248*832'}});

  process.env.QWEN_API_KEY='offline-fixture';
  const fetchCall=t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(new URL(url).hostname,'dashscope-intl.aliyuncs.com');
    assert.deepEqual(JSON.parse(options.body),candidate);
    return Response.json({
      output:{choices:[{message:{content:[{image:'https://fixture.invalid/result.png'}]}}]},
    });
  });
  await generateQwenImageCore(...lastProviderArguments);
  assert.equal(fetchCall.mock.callCount(),1);

  process.env.SPACEEE_EXHIBITION_OUTPUT_SIZE='1536*1024';
  assert.equal((await submit(headers)).body.previewReady,true);
  assert.deepEqual(lastProviderArguments[4].request,baseline);

  for(const invalid of ['1248x832','1536*864','384*256','1920*1280']) {
    process.env.SPACEEE_EXHIBITION_OUTPUT_SIZE=invalid;
    const result=await submit(headers);
    assert.equal(result.response.status,503);
    assert.equal(result.body.errorCode,'INVALID_EXHIBITION_OUTPUT_SIZE');
  }
  assert.equal(imageCalls,3);
  assert.equal(inlineJobs.size,3);
  assert.equal(quotaCalls,3);
  assert.equal((await submit()).body.serverPersisted,true);
  assert.deepEqual(lastProviderArguments[4].request,baseline);
});

test('trace write failures never retry or prevent the provider call',async()=>{
  inlineJobs=new Map(); imageCalls=0; authenticated=true; quotaAllowed=true; providerError=null;
  traceEnabled=true; failTraceWrites=true;
  const logs=[];
  const original=console.error;
  console.error=(...args)=>logs.push(args);
  try {
    const result=await responseJson(await POST(generationRequest()));
    assert.equal(result.response.status,200);
    assert.equal(imageCalls,1);
    assert.match(JSON.stringify(logs),/EVENT_PERSISTENCE_FAILED|JOB_PERSISTENCE_FAILED/);
    assert.doesNotMatch(JSON.stringify(logs),/private prompt and URL/);
  } finally {console.error=original;traceEnabled=false;failTraceWrites=false;}
});

test('a saved image is not reported complete until its job status is confirmed',async()=>{
  inlineJobs=new Map(); imageCalls=0; authenticated=true; quotaAllowed=true; providerError=null;
  const id=createGenerationId();
  failMarkSaved=true;
  try {
    const {response,body}=await responseJson(await POST(generationRequest(snapshotBody(),id)));
    assert.equal(response.status,503);
    assert.equal(body.errorCode,'JOB_SAVE_UNCONFIRMED');
    assert.equal(body.serverPersisted,undefined);
    assert.equal(inlineJobs.get(id).status,'image_generated');
    assert.equal(imageCalls,1);
  } finally {failMarkSaved=false; inlineJobs=new Map();}
});

test('stream delivers a preview before the same request finishes saving',async()=>{
  inlineJobs=new Map(); imageCalls=0; authenticated=true; quotaAllowed=true; providerError=null;
  authenticatedOwner='11111111-1111-4111-8111-111111111111';
  const previousSecret=process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY='offline-fixture-secret-at-least-32-characters';
  const originalSave=saveImage;
  let release;
  const saving=new Promise(resolve=>{release=resolve;});
  saveImage=async input=>{await saving;return originalSave(input);};
  try {
    const id=createGenerationId();
    const response=await POST(generationRequest(snapshotBody(),id,{Accept:'application/x-ndjson'}));
    const reader=response.body.getReader(), decoder=new TextDecoder();
    assert.match(decoder.decode((await reader.read()).value),/generation_started/);
    const preview=JSON.parse(decoder.decode((await reader.read()).value));
    assert.equal(preview.type,'preview_ready');
    assert.equal(preview.generationId,id);
    assert.equal(imageCalls,1);
    assert.notEqual(inlineJobs.get(id).status,'saved');
    assert.match(decoder.decode((await reader.read()).value),/saving/);
    release();
    const terminal=JSON.parse(decoder.decode((await reader.read()).value));
    assert.equal(terminal.result.serverPersisted,true);
    assert.equal(inlineJobs.get(id).status,'saved');
    assert.equal((await reader.read()).done,true);
  } finally {
    release?.(); saveImage=originalSave; inlineJobs=new Map(); authenticatedOwner='test-owner';
    if (previousSecret===undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY=previousSecret;
  }
});

test('opt-in latency audit returns sanitized spans on the existing stream even when trace writes fail',async()=>{
  inlineJobs=new Map();imageCalls=0;authenticated=true;quotaAllowed=true;providerError=null;
  traceEnabled=true;failTraceWrites=true;
  try {
    const id=createGenerationId();
    const response=await POST(generationRequest(snapshotBody(),id,{
      Accept:'application/x-ndjson','X-Spaceee-Latency-Audit':'1',
    }));
    const events=(await response.text()).trim().split('\n').map(line=>JSON.parse(line));
    const audit=events.find(event=>event.type==='latency_audit');
    assert.equal(audit.generationId,id);
    assert.ok(audit.events.length<=40);
    assert.ok(audit.events.every(event=>event.generation_id===id && event.scope==='backend'));
    assert.doesNotMatch(JSON.stringify(audit),/fake\.png|DESIGNATED FURNITURE TARGETS|private prompt and URL/);
    for (const name of ['prepare_inputs','request_to_image_dispatch','image_persist','provider_to_saved','request_to_terminal']) {
      const span=audit.events.find(event=>event.event_type===`latency.${name}` && event.status==='completed');
      assert.ok(span?.duration_ms>=0,name);
    }
    assert.equal(events.at(-1).result.serverPersisted,true);
    assert.equal(inlineJobs.get(id).status,'saved');
    assert.equal(imageCalls,1);
  } finally {
    traceEnabled=false;failTraceWrites=false;inlineJobs=new Map();
  }
});

test('direct inline sends V7 with four images and rejects unavailable references before quota',async()=>{
  authenticated=true;quotaAllowed=true;providerError=null;persistenceEnabled=true;
  imageCalls=0;quotaCalls=0;inlineJobs=new Map();
  const ids=['jute','cork','wool-felt-01'];
  try {
    for(const order of [ids,[...ids].reverse(),[ids[1],ids[2],ids[0]],[ids[1],ids[0],ids[2]],[ids[2],ids[0],ids[1]],[ids[2],ids[1],ids[0]]]) {
      const body=snapshotBody();
      body.snapshot={...snapshot,materials:order.map((materialId,index)=>({position:index+1,priority:index+1,materialId,confidence:0.9}))};
      const response=await POST(generationRequest(body));
      assert.equal(response.status,200,JSON.stringify(await response.clone().json()));
      const request=lastProviderArguments[4].request;
      assert.equal(request.input.messages[0].content.length,5);
      assert.match(request.input.messages[0].content[4].text,/Edit Image 1 by applying the three reference materials/);
      assert.equal(lastProviderArguments[0],request.input.messages[0].content[4].text);
    }
    const beforeQuota=quotaCalls,beforeCalls=imageCalls,beforeJobs=inlineJobs.size;
    unavailableMaterialId='bamboo-slat-01';
    const rejected=await POST(generationRequest(snapshotBody()));
    const result=await rejected.json();
    assert.equal(rejected.status,422);
    assert.equal(result.errorCode,'DIRECT_MATERIAL_GENERATION_REVIEW_REQUIRED');
    assert.deepEqual(result.blockers,[{code:'material_reference_unavailable',materialIds:['bamboo-slat-01']}]);
    assert.equal(quotaCalls,beforeQuota);
    assert.equal(imageCalls,beforeCalls);
    assert.equal(inlineJobs.size,beforeJobs);
  } finally {
    unavailableMaterialId=null;
  }
});

test('inline route validates, authenticates and calls the deterministic fake provider once',async()=>{

  authenticated=true;
  imageCalls=0;
  quotaAllowed=true;
  providerError=null;
  inlineJobs=new Map();
  const id=createGenerationId();
  const {response,body}=await responseJson(await POST(generationRequest(snapshotBody(),id)));
  assert.equal(response.status,200);
  assert.equal(response.headers.get(GENERATION_TRACE_HEADER),id);
  assert.equal(body.requestId,'fake-image-1');
  assert.equal(body.serverPersisted,true);
  assert.equal(body.imageUrl,`/api/spaces/image?version=${id}`);
  assert.equal(inlineJobs.get(id).status,'saved');
  assert.equal(imageCalls,1);
});
test('inline route rejects invalid and oversized request bodies before provider work',async()=>{

  imageCalls=0;
  inlineJobs=new Map();
  const invalid=await POST(generationRequest({snapshot:{...snapshot,materials:snapshot.materials.slice(0,2)}}));
  assert.equal(invalid.status,400);
  assert.match((await invalid.json()).error,/exactly three materials/i);
  const oversized=await POST(generationRequest(snapshotBody(),createGenerationId(),{'Content-Length':'20000001'}));
  assert.equal(oversized.status,413);
  assert.equal(imageCalls,0);
});

test('new requests reject missing or unrecognized spaceType before any provider work',async()=>{

  imageCalls=0;
  const {spaceType:unused,...withoutType}=snapshot;
  assert.equal(unused,'living-room');
  for (const candidate of [withoutType,{...snapshot,spaceType:'invalid'}]) {
    const response=await POST(generationRequest({snapshot:candidate}));
    assert.equal(response.status,400);
  }
  assert.equal(imageCalls,0);
});

test('inline route authentication rejection does not invoke the image provider',async()=>{

  authenticated=false;
  imageCalls=0;
  inlineJobs=new Map();
  const response=await POST(generationRequest());
  assert.equal(response.status,401);
  assert.equal(imageCalls,0);
  authenticated=true;
});

test('inline generation ID is durable idempotency key and duplicate POST never repeats provider work',async()=>{

  authenticated=true;
  quotaAllowed=true;
  providerError=null;
  imageCalls=0;
  inlineJobs=new Map();
  const id=createGenerationId();
  const first=await POST(generationRequest(snapshotBody(),id));
  assert.equal(first.status,200);
  const duplicate=await responseJson(await POST(generationRequest(snapshotBody(),id)));
  assert.equal(duplicate.response.status,202);
  assert.equal(duplicate.body.generationId,id);
  assert.equal(duplicate.body.status,'saved');
  assert.equal(duplicate.body.reused,true);
  assert.equal(imageCalls,1);
});

test('concurrent inline submissions for one ID produce only one image',async()=>{

  authenticated=true;
  quotaAllowed=true;
  providerError=null;
  imageCalls=0;
  inlineJobs=new Map();
  const id=createGenerationId();
  const results=await Promise.all([
    POST(generationRequest(snapshotBody(),id)),
    POST(generationRequest(snapshotBody(),id)),
  ]);
  assert.deepEqual(results.map(result=>result.status).sort(),[200,202]);
  const reused=await results.find(result=>result.status===202).json();
  assert.equal(reused.generationId,id);
  assert.equal(reused.reused,true);
  assert.equal(imageCalls,1);
});

test('a new browser request with a new ID cannot call Qwen while an unresolved job holds the slot',async()=>{
  authenticated=true;
  quotaAllowed=true;
  providerError=null;
  imageCalls=0;
  quotaCalls=0;
  inlineJobs=new Map();
  const previous=createGenerationId();
  inlineJobs.set(previous,{generation_id:previous,owner_id:'older-visitor',status:'running'});
  for (const status of ['running','needs_review']) {
    inlineJobs.get(previous).status=status;
    const {response,body}=await responseJson(await POST(generationRequest(snapshotBody(),createGenerationId())));
    assert.equal(response.status,409);
    assert.equal(body.errorCode,'EXHIBITION_BUSY');
    assert.equal(body.generationId,undefined);
    assert.equal(quotaCalls,0);
    assert.equal(imageCalls,0);
  }
  inlineJobs.get(previous).status='failed';
  assert.equal((await POST(generationRequest())).status,200);
  assert.equal(imageCalls,1);
});

for (const [lateError,status] of [[null,'failed'],['QWEN_ACCESS_DENIED','failed'],['QWEN_TIMEOUT','needs_review']]) {
  test(`dismissal during a provider request protects the next visitor (${lateError || 'late success'})`,async t=>{
    const previous=process.env.SPACEEE_EXHIBITION_OWNER_ID;
    process.env.SPACEEE_EXHIBITION_OWNER_ID='test-owner';
    const headers={'X-Spaceee-Exhibition-Control':'1'};
    const first=createGenerationId(),next=createGenerationId();
    inlineJobs=new Map();imageCalls=0;authenticated=true;authenticatedOwner='test-owner';
    anonymousUser=false;quotaAllowed=true;providerError=null;
    let finish;
    providerWait=new Promise(resolve=>{finish=resolve;});
    t.after(()=>{
      finish();
      providerWait=null;
      providerError=null;
      if (previous===undefined) delete process.env.SPACEEE_EXHIBITION_OWNER_ID;
      else process.env.SPACEEE_EXHIBITION_OWNER_ID=previous;
    });
    const pending=POST(generationRequest(snapshotBody(),first,headers));
    await Promise.race([
      (async()=>{while (!imageCalls) await new Promise(resolve=>setTimeout(resolve,10));})(),
      pending.then(()=>assert.fail('The first provider request must be paused.')),
    ]);
    // The SQL verifier executes this same dismissal against PostgreSQL.
    inlineJobs.get(first).abandoned_at=new Date().toISOString();
    assert.equal((await POST(generationRequest(snapshotBody(),next,headers))).status,409);
    assert.equal(imageCalls,1);
    providerError=lateError;
    finish();
    const abandonedResponse=await responseJson(await pending);
    assert.equal(abandonedResponse.body.previewReady,undefined);
    assert.equal(inlineJobs.get(first).status,status);
    providerWait=null;
    providerError=null;
    assert.equal((await POST(generationRequest(snapshotBody(),next,headers))).status,status==='failed'?200:409);
    assert.equal(imageCalls,status==='failed'?2:1);
  });
}

test('inline quota control rejects before planner or provider work',async()=>{

  authenticated=true;
  quotaAllowed=false;
  providerError=null;
  imageCalls=0;
  inlineJobs=new Map();
  const response=await POST(generationRequest());
  assert.equal(response.status,429);
  assert.equal(imageCalls,0);
  quotaAllowed=true;
});

test('the exhibition pause rejects submissions before creating a job or calling the provider',async()=>{
  const prior=process.env.SPACEEE_EXHIBITION_GENERATION_PAUSED;
  process.env.SPACEEE_EXHIBITION_GENERATION_PAUSED='1';
  inlineJobs=new Map();
  imageCalls=0;
  try {
    assert.equal((await POST(generationRequest())).status,503);
    assert.equal(inlineJobs.size,0);
    assert.equal(imageCalls,0);
  } finally {
    if (prior===undefined) delete process.env.SPACEEE_EXHIBITION_GENERATION_PAUSED;
    else process.env.SPACEEE_EXHIBITION_GENERATION_PAUSED=prior;
  }
});

test('inline route rejects missing persistence or configuration before provider work',async()=>{
  imageCalls=0;
  assert.equal((await POST(generationRequest({snapshot}))).status,400);
  persistenceEnabled=false;
  try {
    assert.equal((await POST(generationRequest())).status,503);
    assert.equal(imageCalls,0);
  } finally {persistenceEnabled=true;}
});

test('inline success waits for cloud saving and a save failure never returns the temporary image',async()=>{
  const originalSave=saveImage;
  let enteredSave;
  const saving=new Promise(resolve=>{enteredSave=resolve;});
  let failSave;
  const saveResult=new Promise((_,reject)=>{failSave=reject;});
  saveImage=()=>{enteredSave();return saveResult;};
  const id=createGenerationId();
  const requestBody=snapshotBody();
  imageCalls=0;
  try {
    const post=POST(generationRequest(requestBody,id));
    await saving;
    assert.equal(inlineJobs.get(id).status,'image_generated');
    const duplicate=await POST(generationRequest(requestBody,id));
    assert.equal(duplicate.status,202);
    assert.equal(imageCalls,1);
    failSave(Object.assign(new Error('Storage failed'),{code:'STORAGE_VERIFY_FAILED'}));
    const {response,body}=await responseJson(await post);
    assert.equal(response.status,503);
    assert.deepEqual(body,{status:'save_failed',errorCode:'STORAGE_VERIFY_FAILED'});
    assert.equal(inlineJobs.get(id).status,'save_failed');
  } finally {saveImage=originalSave;}
});

test('inline passes the selected type into provider and persisted history snapshot',async()=>{
  const originalSave=saveImage;
  let savedSnapshot;
  saveImage=async input=>{
    savedSnapshot=input.snapshot;
    return {saved:true,historyVersionId:input.generationId,imageUrl:`/api/spaces/image?version=${input.generationId}`};
  };
  try {
    const body=snapshotBody();
    body.snapshot={...snapshot,spaceType:'studio'};
    const response=await POST(generationRequest(body));
    assert.equal(response.status,200);
    assert.equal(savedSnapshot.spaceType,'studio');
    assert.equal(savedSnapshot.generationStrategy.promptVersion,'furniture-only-material-application-v3');
  } finally {saveImage=originalSave;}
});

test('inline provider timeout is durably marked needs_review and never retried',async()=>{

  authenticated=true;
  quotaAllowed=true;
  providerError='QWEN_TIMEOUT';
  imageCalls=0;
  inlineJobs=new Map();
  const id=createGenerationId();
  const {response,body}=await responseJson(await POST(generationRequest(snapshotBody(),id)));
  assert.equal(response.status,504);
  assert.equal(body.needsReview,true);
  assert.equal(inlineJobs.get(id).status,'needs_review');
  assert.equal(imageCalls,1);
  providerError=null;
  const duplicate=await POST(generationRequest(snapshotBody(),id));
  assert.equal(duplicate.status,202);
  assert.equal(imageCalls,1);
});

test('exhibition late provider success after the visible deadline is settled without publishing',async t=>{
  const flags=['SPACEEE_EXHIBITION_GUARDIAN','SPACEEE_EXHIBITION_OWNER_ID','SPACEEE_EXHIBITION_GENERATION_PAUSED'];
  const previous=flags.map(name=>process.env[name]);
  t.after(()=>{
    flags.forEach((name,i)=>{if(previous[i]===undefined) delete process.env[name];else process.env[name]=previous[i];});
    controllerToken=undefined;guardedRpc=undefined;providerWait=null;
  });
  Object.assign(process.env,{SPACEEE_EXHIBITION_GUARDIAN:'1',SPACEEE_EXHIBITION_OWNER_ID:'test-owner',
    SPACEEE_EXHIBITION_GENERATION_PAUSED:'0'});
  authenticated=true;authenticatedOwner='test-owner';imageCalls=0;previewWrites=0;inlineJobs=new Map();
  controllerToken='a'.repeat(43);
  const experienceId=createGenerationId();
  const visits=[];
  t.mock.timers.enable({apis:['Date'],now:1_000});
  providerWait=Promise.resolve().then(()=>t.mock.timers.tick(90_000));
  guardedRpc=(name,args)=>{
    visits.push({name,args});
    if (name==='exhibition_controller_authorized') return {data:true};
    if (name==='reserve_guarded_exhibition_generation') {
      inlineJobs.set(args.p_generation,{status:'running',owner_id:authenticatedOwner});
      return {data:'reserved'};
    }
    if (name==='admit_guarded_exhibition_attempt') return {data:{status:'admitted',attemptId:args.p_attempt}};
    if (name==='finish_guarded_exhibition_attempt') return {data:true};
    if (name==='release_guarded_exhibition_occupancy') {
      const job=inlineJobs.get(args.p_generation);
      if (job) job.exhibition_release={reason:args.p_reason};
      return {data:true};
    }
    if (name==='publish_guarded_exhibition_preview') return {single:async()=>{
      previewWrites++;
      return {data:{preview_expires_at:new Date(Date.now()+60_000).toISOString(),revision:4}};
    }};
    throw new Error(`Unexpected guarded RPC ${name}`);
  };
  const id=createGenerationId();
  const {response,body}=await responseJson(await POST(generationRequest(
    {...snapshotBody(),experienceId},id,{Origin:'http://localhost'})));
  assert.equal(response.status,504);
  assert.equal(body.needsReview,true);
  assert.equal(body.previewReady,undefined);
  assert.equal(previewWrites,0);
  assert.equal(imageCalls,1);
  assert.equal(inlineJobs.get(id).status,'needs_review');
  assert.equal(inlineJobs.get(id).exhibition_release?.reason,'provider_late_rejected');
  assert.equal(visits.some(event=>event.name==='finish_guarded_exhibition_attempt' && event.args.p_status==='completed'),true);
  assert.equal(visits.some(event=>event.name==='release_guarded_exhibition_occupancy'),true);
  const timeoutMs=lastProviderArguments?.[4]?.timeoutMs;
  assert.equal(Number.isFinite(timeoutMs) && timeoutMs<=90_000,true);
});
