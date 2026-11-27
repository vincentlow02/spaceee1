import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createServer} from 'node:http';
import test,{mock} from 'node:test';

mock.module(new URL('../../../../lib/supabase/server.js',import.meta.url).href,{exports:{verifiedGuest:()=>{throw new Error('Unexpected visitor auth');}}});
const {GET}=await import('./route.js');

test('health authenticates first and reports Storage, recovery, database and device faults without private data',async t=>{
  const [owner,space,version,session]=Array.from({length:4},()=>randomUUID());
  const token=randomBytes(32).toString('base64url');
  const imagePath=[owner,space,version].join('/');
  const now=Date.now();
  const timestamp=offset=>new Date(now+offset).toISOString();
  const runtime={mode:'running',starts_at:timestamp(-3_600_000),ends_at:timestamp(3_600_000),controller_expires_at:timestamp(60_000)};
  const activeSession={session_id:session,display_expires_at:timestamp(60_000)};
  const devices=['controller','display','sync','camera','model'].map(component=>({component,status:'healthy',seen_at:timestamp(0)}));
  let reads=0,missingImage=false,publicBucket=false,unsafeRecovery=false,offlineDatabase=false;
  const server=createServer((req,res)=>{
    reads++;
    const url=new URL(req.url,'http://127.0.0.1');
    const json=(body,status=200)=>res.writeHead(status,{'content-type':'application/json'}).end(JSON.stringify(body));
    if (req.headers.authorization!=='Bearer isolated-fixture-role') return json({},401);
    if (url.pathname==='/storage/v1/bucket/space-images') return json({id:'space-images',public:publicBucket});
    if (req.method==='HEAD'&&url.pathname==='/storage/v1/object/space-images/'+imagePath) return res.writeHead(missingImage?404:200).end();
    assert.equal(url.searchParams.get('owner_id'),'eq.'+owner);
    if (url.pathname==='/rest/v1/exhibition_runtime') return offlineDatabase?json({message:'private upstream error'},503):json([runtime]);
    if (url.pathname==='/rest/v1/exhibition_remote_session') return json([activeSession]);
    if (url.pathname==='/rest/v1/generation_jobs') {
      assert.equal(url.searchParams.get('limit'),'1');
      assert.match(url.searchParams.get('or'),/provider_terminal_reviewed/);
      assert.match(url.searchParams.get('exhibition_api_attempts.or'),/status\.eq\.unknown,and\(status\.eq\.dispatched,dispatched_at\.lt\./);
      return json(unsafeRecovery?[{generation_id:version}]:[]);
    }
    if (url.pathname==='/rest/v1/exhibition_dashboard_heartbeats') {
      assert.equal(url.searchParams.get('session_id'),'eq.'+session);
      return json(devices);
    }
    return json({},404);
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();});
  const env={
    SPACEEE_EXHIBITION_HEALTH_TOKEN:token,SPACEEE_EXHIBITION_OWNER_ID:owner,
    SPACEEE_EXHIBITION_HEALTH_IMAGE_PATH:imagePath,SPACEEE_EXHIBITION_GUARDIAN:'1',
    SPACEEE_EXHIBITION_HEALTH_TRACKING:'1',SPACEEE_ADMIN_DASHBOARD_ENABLED:'1',
    SPACEEE_EXHIBITION_GENERATION_PAUSED:'1',NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:'+server.address().port,
    SUPABASE_SERVICE_ROLE_KEY:'isolated-fixture-role',
  };
  const before=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));
  t.after(()=>{
    for (const [key,value] of Object.entries(before)) {
      if (value===undefined) delete process.env[key];
      else process.env[key]=value;
    }
  });
  Object.assign(process.env,env);
  const monitorRequest=(secret=token)=>GET(new Request('https://candidate.example/api/exhibition/health',{
    headers:secret?{Authorization:'Bearer '+secret}:{},
  }));
  delete process.env.SPACEEE_EXHIBITION_HEALTH_TOKEN;
  assert.equal((await monitorRequest()).status,404);
  process.env.SPACEEE_EXHIBITION_HEALTH_TOKEN=token;
  assert.equal((await monitorRequest('')).status,401);
  assert.equal((await monitorRequest(randomBytes(32).toString('base64url'))).status,401);
  process.env.SPACEEE_EXHIBITION_HEALTH_IMAGE_PATH=space+'/'+version+'/'+owner;
  assert.deepEqual((await (await monitorRequest()).json()).issues,['configuration_unavailable']);
  assert.equal(reads,0);
  process.env.SPACEEE_EXHIBITION_HEALTH_IMAGE_PATH=imagePath;

  const healthy=await monitorRequest();
  assert.equal(healthy.status,200);
  assert.equal(healthy.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(await healthy.json(),{check:'spaceee-exhibition-v1',healthy:true,issues:[],generationPaused:true});
  missingImage=true;
  unsafeRecovery=true;
  runtime.mode='stopped';
  devices.find(device=>device.component==='camera').seen_at=timestamp(-121_000);
  devices.find(device=>device.component==='sync').status='degraded';
  activeSession.display_expires_at=timestamp(-1);
  const failed=await monitorRequest();
  assert.equal(failed.status,503);
  const body=await failed.text();
  assert.deepEqual(JSON.parse(body).issues,['runtime_stopped','storage_unavailable','recovery_required','display_disconnected','sync_degraded','camera_stale']);
  for (const privateValue of [owner,version,session,token]) assert.equal(body.includes(privateValue),false);

  missingImage=false;
  unsafeRecovery=false;
  runtime.mode='running';
  activeSession.display_expires_at=timestamp(60_000);
  devices.find(device=>device.component==='camera').seen_at=timestamp(0);
  devices.find(device=>device.component==='sync').status='healthy';
  publicBucket=true;
  assert.deepEqual((await (await monitorRequest()).json()).issues,['storage_unavailable']);
  publicBucket=false;
  offlineDatabase=true;
  const outage=await monitorRequest();
  assert.equal(outage.status,503);
  const outageBody=await outage.json();
  assert.equal(outageBody.issues.includes('database_unavailable'),true);
  assert.equal(JSON.stringify(outageBody).includes('private upstream error'),false);
  offlineDatabase=false;
  assert.equal((await monitorRequest()).status,200);
});
