import test from 'node:test';
import assert from 'node:assert/strict';
import {createMobileDownload} from './mobileDownload.js';

const id='33333333-3333-4333-8333-333333333333';
function client({row={storage_path:'owner/space/image'},error=null,url='https://example.supabase.co/storage/v1/object/sign/space-images/x?token=test'}={}) {
  const calls=[];
  return {calls,from(table){calls.push(['table',table]);return {select(){return this;},eq(field,value){calls.push([field,value]);return this;},async single(){return {data:row,error};}};},
    storage:{from(bucket){calls.push(['bucket',bucket]);return {async createSignedUrl(path,ttl,options){calls.push([path,ttl,options]);return {data:{signedUrl:url},error:null};}};}}};
}
test('signed mobile download resolves owner-visible saved generation with a short expiry',async()=>{
  const db=client();
  assert.match(await createMobileDownload(db,id,'https://example.supabase.co'),/token=test/);
  assert.deepEqual(db.calls,[['table','space_generations'],['id',id],['bucket','space-images'],['owner/space/image',300,{download:'spaceee-space'}]]);
});
test('invalid IDs, invisible records and foreign or insecure signed URLs fail closed',async()=>{
  for(const [db,key,origin] of [[client(),'bad','https://example.supabase.co'],[client({row:null,error:{}}),id,'https://example.supabase.co'],[client({url:'https://evil.example/x'}),id,'https://example.supabase.co'],[client({url:'http://example.supabase.co/x'}),id,'http://example.supabase.co']]) {
    await assert.rejects(createMobileDownload(db,key,origin));
  }
});
