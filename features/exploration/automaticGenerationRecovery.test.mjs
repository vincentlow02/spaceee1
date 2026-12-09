import test, {mock} from 'node:test';
import assert from 'node:assert/strict';

const effects=[];
let state;
let finish;
mock.module('react',{exports:{
  useState:()=>[state,value=>{state=value;if(value.status==='success')finish?.();}],
  useRef:initial=>({current:initial}),
  useCallback:callback=>callback,
  useEffect:effect=>effects.push(effect),
}});
const {useSpaceGeneration}=await import('./useSpaceGeneration.js');
const {PENDING_GENERATIONS_KEY,readPendingGenerations}=await import('./generationRecovery.js');

test('restored unknown job automatically checks the same ID and displays its saved result',async t=>{
  const id='33333333-3333-4333-8333-333333333333';
  const owner='44444444-4444-4444-8444-444444444444';
  const record={generationId:id,ownerId:owner,spaceId:id,version:1,mode:'inline',createdAt:Date.now(),
    snapshot:{materials:[1,2,3].map(position=>({position,priority:position,materialId:`material-${position}`}))}};
  let stored=JSON.stringify([record]);
  let timer, delay, cleared=false;
  const previous={window:globalThis.window,localStorage:globalThis.localStorage,fetch:globalThis.fetch};
  t.after(()=>Object.assign(globalThis,previous));
  globalThis.localStorage={getItem:key=>key===PENDING_GENERATIONS_KEY?stored:null,setItem:(_key,value)=>{stored=value;}};
  globalThis.window={setTimeout:(fn,ms)=>{timer=fn;delay=ms;return 1;},clearTimeout:()=>{cleared=true;}};
  let requests=0;
  globalThis.fetch=async (url,options)=>{
    if (url==='/api/generation-jobs/events') {
      const [event]=JSON.parse(options.body).events;
      assert.equal(event.event_type,'experience.saved_result_received');
      assert.equal(event.generation_id,id);
      assert.equal(event.duration_ms,null);
      return Response.json({stored:1});
    }
    requests++;
    assert.equal(url,`/api/generation-jobs/status?generation_id=${id}`);
    return Response.json({generationId:id,status:'saved',result:{serverPersisted:true,imageUrl:`/api/spaces/image?version=${id}`}});
  };
  state={...record,status:'error',errorKind:'unknown'};
  effects.length=0;
  useSpaceGeneration();
  effects[1](); // Restore pending task.
  effects[2](); // Install latest status checker.
  const cleanup=effects[3]();
  assert.equal(delay,10000);
  const success=new Promise(resolve=>{finish=resolve;});
  timer();
  await success;
  assert.equal(requests,1);
  assert.equal(state.status,'success');
  assert.equal(state.serverPersisted,true);
  assert.deepEqual(JSON.parse(stored),[]);
  cleanup();
  assert.equal(cleared,true);
});

test('returning home abandons the original ID and ignores a late status response',async t=>{
  const id='33333333-3333-4333-8333-333333333333';
  const record={generationId:id,ownerId:id,spaceId:id,version:1,mode:'inline',createdAt:Date.now(),
    snapshot:{materials:[1,2,3].map(position=>({position,priority:position,materialId:`material-${position}`}))}};
  let stored=JSON.stringify([record]);
  const previousStorage=globalThis.localStorage;
  t.after(()=>{globalThis.localStorage=previousStorage;});
  globalThis.localStorage={getItem:()=>stored,setItem:(_key,value)=>{stored=value;}};
  let reply;
  const fetchStatus=t.mock.method(globalThis,'fetch',(url,options)=>{
    if (url==='/api/generation-jobs/abandon') {
      assert.equal(options.method,'POST');
      assert.equal(JSON.parse(options.body).generationId,id);
      return Promise.resolve(Response.json({abandoned:true}));
    }
    assert.equal(url,`/api/generation-jobs/status?generation_id=${id}`);
    assert.equal(options.method,undefined);
    return new Promise(resolve=>{reply=resolve;});
  });

  effects.length=0;
  const experience=useSpaceGeneration({exhibitionMode:true});
  effects[1]();
  assert.equal(state.errorKind,'unknown');
  const checking=experience.checkStatus();
  assert.equal(await experience.leaveUnresolved(),true);
  assert.equal(state.status,'idle');
  reply(Response.json({generationId:id,status:'saved',result:{serverPersisted:true,imageUrl:'/api/spaces/image'}}));
  assert.equal(await checking,false);
  assert.equal(state.status,'idle');
  assert.equal(fetchStatus.mock.callCount(),2);
  assert.deepEqual(readPendingGenerations(),[]);
});

test('confirmed failure reset removes the local generation ID without issuing a request',t=>{
  const id='33333333-3333-4333-8333-333333333333';
  let stored=JSON.stringify([{generationId:id,ownerId:id,spaceId:id,version:1,mode:'inline',failure:'failed',createdAt:Date.now(),
    snapshot:{materials:[1,2,3].map(position=>({position,priority:position,materialId:`material-${position}`}))}}]);
  const previous={window:globalThis.window,localStorage:globalThis.localStorage};
  t.after(()=>Object.assign(globalThis,previous));
  globalThis.window={history:{state:null}};
  globalThis.localStorage={getItem:()=>stored,setItem:(_key,value)=>{stored=value;}};
  const fetchMock=t.mock.method(globalThis,'fetch',()=>assert.fail('Reset must not submit any network request.'));

  effects.length=0;
  const experience=useSpaceGeneration({exhibitionMode:true});
  effects[1]();
  assert.equal(state.errorKind,'failed');
  assert.equal(experience.reset({confirmedFailure:true}),true);
  assert.equal(state.status,'idle');
  assert.deepEqual(readPendingGenerations(),[]);
  assert.equal(fetchMock.mock.callCount(),0);
});

test('a failed abandonment preserves the ID for a later attempt',async t=>{
  const id='33333333-3333-4333-8333-333333333333';
  const record={generationId:id,ownerId:id,spaceId:id,version:1,mode:'inline',createdAt:Date.now(),
    snapshot:{materials:[1,2,3].map(position=>({position,priority:position,materialId:`material-${position}`}))}};
  let stored=JSON.stringify([record]);
  const previous=globalThis.localStorage;
  t.after(()=>{globalThis.localStorage=previous;});
  globalThis.localStorage={getItem:()=>stored,setItem:(_key,value)=>{stored=value;}};
  t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:503}));
  effects.length=0;
  const experience=useSpaceGeneration({exhibitionMode:true});
  effects[1]();
  assert.equal(await experience.leaveUnresolved(),false);
  assert.equal(state.errorKind,'abandon_unavailable');
  assert.equal(experience.isLocked(),true);
  assert.equal(readPendingGenerations()[0].generationId,id);
});
