import test,{mock} from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const moduleUrl=relative=>pathToFileURL(path.resolve(relative)).href;
let authenticated=true,admin=false,valid=false,allowed=true,created=0,revoked=0,attempts=0;
const operations=[];
const db={rpc:async(name,args)=>{
  if (name==='reserve_exhibition_admin_attempt') attempts++;
  else operations.push({name,args});
  return {data:allowed,error:null};
}};
mock.module(moduleUrl('lib/supabase/exhibitionSession.js'),{exports:{ownerSession:async()=>{if(!authenticated)throw new Error('OWNER_REQUIRED');return {db,ownerId:'owner'};}}});
mock.module(moduleUrl('lib/supabase/exhibitionAdmin.js'),{exports:{
  verifyAdminPassword:async()=>valid,createAdminSession:async()=>{created++;return '2099-01-01T00:00:00Z';},
  requireAdminSession:async()=>{if(!admin)throw new Error('ADMIN_REQUIRED');return '2099-01-01T00:00:00Z';},
  revokeAdminSession:async()=>{revoked++;},
}});
const {GET,POST,PATCH,DELETE}=await import('./route.js');
const req=(method,origin='http://localhost')=>new Request('http://localhost/api/exhibition/admin',{method,headers:{origin,'Content-Type':'application/json'},...(method==='POST'?{body:JSON.stringify({password:'test'})}:{})});
test('admin login checks owner, origin, persistent limit and password',async()=>{
  authenticated=false;assert.equal((await POST(req('POST'))).status,401);authenticated=true;
  assert.equal((await POST(req('POST','https://attacker.example'))).status,403);
  allowed=false;assert.equal((await POST(req('POST'))).status,429);allowed=true;
  valid=false;assert.equal((await POST(req('POST'))).status,401);assert.equal(created,0);
  valid=true;assert.equal((await POST(req('POST'))).status,200);assert.equal(created,1);assert.equal(attempts,3);
});
test('expired or missing admin session cannot access settings; lock revokes',async()=>{
  admin=false;assert.equal((await GET(req('GET'))).status,401);admin=true;assert.equal((await GET(req('GET'))).status,200);
  const crossSite=new Request('http://localhost/api/exhibition/admin',{headers:{'Sec-Fetch-Site':'cross-site'}});
  assert.equal((await GET(crossSite)).status,403);
  assert.equal((await DELETE(req('DELETE'))).status,200);assert.equal(revoked,1);
});

test('runtime state and device changes require active admin authorization and the correct origin',async t=>{
  const previous=process.env.SPACEEE_EXHIBITION_GUARDIAN;
  t.after(()=>{
    if(previous===undefined) delete process.env.SPACEEE_EXHIBITION_GUARDIAN;
    else process.env.SPACEEE_EXHIBITION_GUARDIAN=previous;
  });
  process.env.SPACEEE_EXHIBITION_GUARDIAN='1';
  const change=(action,origin='http://localhost')=>new Request('http://localhost/api/exhibition/admin',{
    method:'PATCH',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({action}),
  });
  admin=false;
  assert.equal((await PATCH(change('stopped'))).status,401);
  assert.equal((await PATCH(change('revoke_display'))).status,401);
  admin=true;
  assert.equal((await PATCH(change('stopped','https://unrelated.test'))).status,403);
  assert.equal(operations.length,0);
  assert.equal((await PATCH(change('stopped'))).status,200);
  assert.equal((await PATCH(change('revoke_display'))).status,200);
  assert.deepEqual(operations.map(entry=>entry.name),['set_exhibition_runtime_mode','manage_exhibition_device']);
});

test('reset requires a verified administrator and forwards a snapshot precondition',async t=>{
  const previous=process.env.SPACEEE_EXHIBITION_GUARDIAN;
  t.after(()=>{
    if(previous===undefined) delete process.env.SPACEEE_EXHIBITION_GUARDIAN;
    else process.env.SPACEEE_EXHIBITION_GUARDIAN=previous;
  });
  process.env.SPACEEE_EXHIBITION_GUARDIAN='1';
  const sessionId='11111111-1111-4111-8111-111111111111';
  const experienceId='22222222-2222-4222-8222-222222222222';
  const change=(snapshot={sessionId,experienceId,revision:7})=>new Request('http://localhost/api/exhibition/admin',{
    method:'PATCH',headers:{Origin:'http://localhost','Content-Type':'application/json'},body:JSON.stringify({action:'reset_experience',...snapshot}),
  });
  const before=operations.length;
  admin=false;
  assert.equal((await PATCH(change())).status,401);
  admin=true;
  assert.equal((await PATCH(change({sessionId,experienceId,revision:-1}))).status,400);
  assert.equal(operations.length,before);
  allowed=false;
  assert.equal((await PATCH(change())).status,409);
  allowed=true;
  assert.equal((await PATCH(change())).status,200);
  assert.deepEqual(operations.at(-1),{name:'reset_guarded_exhibition_experience',
    args:{p_owner:'owner',p_session:sessionId,p_experience:experienceId,p_revision:7}});
});

test('resuming requires the specific persisted runtime revision',async t=>{
  const previous=process.env.SPACEEE_EXHIBITION_GUARDIAN;
  t.after(()=>{
    if(previous===undefined) delete process.env.SPACEEE_EXHIBITION_GUARDIAN;
    else process.env.SPACEEE_EXHIBITION_GUARDIAN=previous;
  });
  process.env.SPACEEE_EXHIBITION_GUARDIAN='1';
  const change=runtimeVersion=>new Request('http://localhost/api/exhibition/admin',{
    method:'PATCH',headers:{Origin:'http://localhost','Content-Type':'application/json'},body:JSON.stringify({action:'running',runtimeVersion}),
  });
  const version='2026-11-25T08:10:20.123456+00:00';
  const before=operations.length;
  admin=false;
  assert.equal((await PATCH(change(version))).status,401);
  admin=true;
  assert.equal((await PATCH(change())).status,400);
  assert.equal((await PATCH(change('yesterday'))).status,400);
  assert.equal(operations.length,before);
  allowed=false;
  assert.equal((await PATCH(change(version))).status,409);
  allowed=true;
  assert.equal((await PATCH(change(version))).status,200);
  assert.deepEqual(operations.at(-1),{name:'resume_guarded_exhibition_runtime',args:{p_owner:'owner',p_expected_updated_at:version}});
});

test('cloud dashboard denies runtime mutations even with a valid administrator',async t=>{
  const flags=['SPACEEE_EXHIBITION_CLOUD_DASHBOARD','SPACEEE_EXHIBITION_GUARDIAN'];
  const previous=flags.map(key=>process.env[key]);
  t.after(()=>flags.forEach((key,index)=>{
    if (previous[index]===undefined) delete process.env[key];
    else process.env[key]=previous[index];
  }));
  flags.forEach(key=>{process.env[key]='1';});
  admin=true;
  const before=operations.length;
  for (const action of ['stopped','running','reset_experience','authorize_controller']) {
    const response=await PATCH(new Request('https://monitor.example/api/exhibition/admin',{
      method:'PATCH',headers:{origin:'https://monitor.example','content-type':'application/json'},body:JSON.stringify({action}),
    }));
    assert.equal(response.status,404);
  }
  assert.equal(operations.length,before);
});
