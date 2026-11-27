import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createServer} from 'node:http';
import test from 'node:test';
import {createExhibitionMonitor,readMonitorConfig} from './monitor-exhibition.mjs';

test('the watcher accepts a stable origin and an individual Healthchecks ping URL',()=>{
  const env={
    SPACEEE_EXHIBITION_PUBLIC_ORIGIN:'https://exhibition.example',
    SPACEEE_HEALTHCHECKS_PING_URL:'https://hc-ping.com/'+randomUUID(),
    SPACEEE_EXHIBITION_HEALTH_TOKEN:randomBytes(32).toString('base64url'),
  };
  assert.equal(readMonitorConfig(env).healthUrl.href,'https://exhibition.example/api/exhibition/health');
  for (const override of [
    {SPACEEE_EXHIBITION_PUBLIC_ORIGIN:'https://temporary.trycloudflare.com'},
    {SPACEEE_EXHIBITION_PUBLIC_ORIGIN:'http://exhibition.example'},
    {SPACEEE_HEALTHCHECKS_PING_URL:env.SPACEEE_HEALTHCHECKS_PING_URL+'/fail'},
    {SPACEEE_HEALTHCHECKS_PING_URL:env.SPACEEE_HEALTHCHECKS_PING_URL+'?token=secret'},
    {SPACEEE_HEALTHCHECKS_PING_URL:'https://example.org/'+randomUUID()},
  ]) assert.throws(()=>readMonitorConfig({...env,...override}),{message:/Configure the stable HTTPS origin/});
});

test('the watcher sends one failure per incident, retries a refused ping and recovers after an outage',async t=>{
  const token=randomBytes(32).toString('base64url');
  let issues=[],acceptPing=true;
  const pings=[];
  const app=createServer((req,res)=>{
    assert.equal(req.headers.authorization,'Bearer '+token);
    res.writeHead(issues.length?503:200,{'content-type':'application/json'}).end(JSON.stringify({
      check:'spaceee-exhibition-v1',healthy:!issues.length,issues,generationPaused:true,
    }));
  });
  const healthchecks=createServer(async(req,res)=>{
    assert.equal(req.method,'POST');
    assert.equal(req.headers.authorization,undefined);
    let body='';
    for await (const chunk of req) body+=chunk.toString();
    pings.push({path:req.url,body});
    res.writeHead(acceptPing?200:503).end();
  });
  async function listen(server,port=0) {
    server.listen(port,'127.0.0.1');
    await once(server,'listening');
    return server.address().port;
  }
  async function close(server) {
    if (!server.listening) return;
    const closed=once(server,'close');
    server.close();
    server.closeAllConnections();
    await closed;
  }
  t.after(()=>Promise.all([close(app),close(healthchecks)]));
  const appPort=await listen(app), pingPort=await listen(healthchecks);
  const tick=createExhibitionMonitor({
    healthUrl:new URL('http://127.0.0.1:'+appPort+'/api/exhibition/health'),
    pingUrl:new URL('http://127.0.0.1:'+pingPort+'/check'),token,
  });

  assert.equal((await tick()).status,'healthy');
  issues=['storage_unavailable','private_payload_sentinel','storage_unavailable'];
  assert.deepEqual(await tick(),{status:'checking',issues:['storage_unavailable']});
  assert.equal((await tick()).status,'down');
  assert.equal((await tick()).status,'down');
  assert.deepEqual(pings,[
    {path:'/check',body:'Exhibition health checks passed'},
    {path:'/check/fail',body:'storage_unavailable'},
  ]);
  issues=[];
  assert.equal((await tick()).status,'healthy');

  await close(app);
  assert.deepEqual(await tick(),{status:'checking',issues:['app_unreachable']});
  acceptPing=false;
  assert.equal((await tick()).status,'notification_unavailable');
  acceptPing=true;
  assert.equal((await tick()).status,'down');
  assert.equal((await tick()).status,'down');
  await listen(app,appPort);
  assert.equal((await tick()).status,'healthy');
  assert.deepEqual(pings.slice(2),[
    {path:'/check',body:'Exhibition health checks passed'},
    {path:'/check/fail',body:'app_unreachable'},
    {path:'/check/fail',body:'app_unreachable'},
    {path:'/check',body:'Exhibition health checks passed'},
  ]);
});
