import test,{mock} from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {digestSecret,newPairingSecret} from '../../../../features/exhibition/sessionSecurity.js';

const moduleUrl=relative=>pathToFileURL(path.resolve(relative)).href;
const secret=newPairingSecret();
let cookie, row, databaseUnavailable=false;
mock.module('next/headers.js',{exports:{cookies:async()=>({set:(name,value,options)=>{cookie={name,value,options};}})}});
mock.module(moduleUrl('lib/supabase/generationJobs.js'),{exports:{
  createSupabaseServiceClient:()=>({from:()=>{
    const filters=[];
    let update;
    const query={
      update(value){update=value;return query;},
      eq(key,value){filters.push(([record])=>record[key]===value);return query;},
      is(key,value){filters.push(([record])=>record[key]===value);return query;},
      gt(key,value){filters.push(([record])=>record[key]>value);return query;},
      select(){return query;},
      async maybeSingle(){
        if(databaseUnavailable)return {data:null,error:{code:'DB_UNAVAILABLE'}};
        if(!row || filters.some(filter=>!filter([row])))return {data:null,error:null};
        Object.assign(row,update);return {data:{session_id:row.session_id},error:null};
      },
    };
    return query;
  }}),
}});
const {POST}=await import('./route.js');
const request=(code,origin='http://localhost')=>new Request('http://localhost/api/exhibition/pair',{
  method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({code}),
});
test('pairing accepts an unexpired code once and issues an httpOnly read-only cookie',async()=>{
  row={id:true,pairing_hash:digestSecret(secret),display_hash:null,pairing_expires_at:new Date(Date.now()+60000).toISOString(),
    session_id:'22222222-2222-4222-8222-222222222222'};
  assert.equal((await POST(request(secret,'https://attacker.example'))).status,403);
  assert.equal((await POST(request('invalid'))).status,400);
  assert.equal((await POST(request(secret))).status,200);
  assert.equal(cookie.options.httpOnly,true);
  assert.equal(cookie.options.sameSite,'strict');
  assert.equal(cookie.options.path,'/api/exhibition');
  assert.notEqual(row.display_hash,digestSecret(secret));
  assert.equal((await POST(request(secret))).status,403);
});
test('expired codes cannot pair',async()=>{
  row={id:true,pairing_hash:digestSecret(secret),display_hash:null,pairing_expires_at:'2000-01-01T00:00:00.000Z'};
  assert.equal((await POST(request(secret))).status,403);
});
test('temporary database failure is not reported as an invalid pairing code',async()=>{
  databaseUnavailable=true;
  assert.equal((await POST(request(secret))).status,503);
  databaseUnavailable=false;
});
