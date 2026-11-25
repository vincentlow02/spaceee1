import assert from 'node:assert/strict';
import test,{mock} from 'node:test';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
const file=name=>pathToFileURL(path.resolve(name)).href;
const calls=[];
mock.module(file('lib/supabase/generationJobs.js'),{exports:{createSupabaseServiceClient:()=>({
  rpc:async(name,args)=>{calls.push({name,args});return {error:null};},
})}});
mock.module(file('lib/exhibitionDownloadToken.js'),{exports:{readExhibitionDownloadToken:token=>token==='valid'
  ? {ownerId:'owner',sessionId:'session',generationId:'generation'}:null}});
const {POST}=await import('./route.js');
const request=(body,origin='http://localhost')=>new Request('http://localhost/api/exhibition/souvenir-activity',{
  method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body),
});
test('souvenir activity is feature-gated and derives all identities from the signed token',async t=>{
  t.after(()=>delete process.env.SPACEEE_EXHIBITION_DASHBOARD_EVENTS);
  delete process.env.SPACEEE_EXHIBITION_DASHBOARD_EVENTS;
  const input={token:'valid',event:'souvenir_save_triggered',generationId:'untrusted'};
  assert.equal((await POST(request(input))).status,404);
  process.env.SPACEEE_EXHIBITION_DASHBOARD_EVENTS='1';
  assert.equal((await POST(request(input,'https://different.example'))).status,403);
  assert.equal((await POST(request({...input,event:'unknown'}))).status,400);
  assert.equal((await POST(request({...input,token:'expired'}))).status,410);
  assert.equal(calls.length,0);
  assert.equal((await POST(request(input))).status,204);
  assert.deepEqual(calls,[{name:'record_exhibition_souvenir_event',args:{
    p_owner:'owner',p_session:'session',p_generation:'generation',p_event:'souvenir_save_triggered',
  }}]);
});
