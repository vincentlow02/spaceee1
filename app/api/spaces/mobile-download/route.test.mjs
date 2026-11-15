import test, {mock} from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import path from 'node:path';

const moduleUrl=relative=>pathToFileURL(path.resolve(relative)).href;
const id='33333333-3333-4333-8333-333333333333';
let signed=0, authorized=true, present=true;
const supabase={from:()=>({select(){return this;},eq(){return this;},async single(){return present?{data:{storage_path:'owner/space/image'},error:null}:{data:null,error:{}};}}),
  storage:{from:()=>({async createSignedUrl(){signed++;return {data:{signedUrl:'https://example.supabase.co/storage/v1/object/sign/space-images/x?token=test'},error:null};}})}};
mock.module(moduleUrl('lib/supabase/server.js'),{exports:{verifiedGuest:async()=>{if(!authorized)throw new Error('no session');return {supabase};}}});
const {POST}=await import('./route.js');
const request=value=>new Request('http://localhost/api/spaces/mobile-download',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({generationId:value})});

test('mobile QR endpoint signs a persisted owner-visible image, without generation',async()=>{
  process.env.NEXT_PUBLIC_SUPABASE_URL='https://example.supabase.co';
  const response=await POST(request(id));
  assert.equal(response.status,200); assert.equal(response.headers.get('cache-control'),'private, no-store');
  assert.equal((await response.json()).expiresIn,300); assert.equal(signed,1);
});
test('mobile QR endpoint fails without a session or owner-visible record',async()=>{
  authorized=false; assert.equal((await POST(request(id))).status,503);
  authorized=true; present=false; assert.equal((await POST(request(id))).status,503);
  assert.equal(signed,1);
});
