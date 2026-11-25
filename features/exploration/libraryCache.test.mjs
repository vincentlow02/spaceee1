import assert from 'node:assert/strict';
import {resolveObjectURL} from 'node:buffer';
import {test} from 'node:test';
import {createLibraryCache} from './libraryCache.js';

test('opening Library repeatedly shares one request, then a save refreshes stale data once',async()=>{
  const cache=createLibraryCache();
  cache.setOwner('owner');
  let calls=0;
  const load=async()=>({id:++calls});
  const first=cache.loadPage('owner','all',load);
  assert.equal(cache.loadPage('owner','all',load),first);
  assert.equal((await first).id,1);
  assert.equal((await cache.loadPage('owner','all',load)).id,1);
  cache.invalidate('owner');
  assert.equal(cache.page('owner','all').value.id,1);
  const next=cache.loadPage('owner','all',load);
  assert.equal(cache.loadPage('owner','all',load),next);
  assert.equal((await next).id,2);
  assert.equal(calls,2);
});

test('Library limits cached pages and blobs and does not reuse them for another account',async()=>{
  const cache=createLibraryCache();
  cache.setOwner('owner');
  for (let i=0;i<10;i++) await cache.loadPage('owner',String(i),()=>i);
  assert.equal(cache.page('owner','0'),undefined);
  const image=new Blob(['test'],{type:'image/png'});
  let requests=0;
  const load=()=>{requests++;return image;};
  const original=await cache.loadImage('owner','0',load);
  assert.equal(await cache.loadImage('owner','0',load),original);
  assert.equal(requests,1);
  const release=cache.retain(original);
  for (let i=1;i<=26;i++) await cache.loadImage('owner',String(i),load);
  assert.equal(cache.image('owner','0'),undefined);
  assert.equal(await resolveObjectURL(original.url).text(),'test');
  release();
  assert.equal(resolveObjectURL(original.url),undefined);
  const large=new Blob([new Uint8Array(25*1024*1024)]);
  await cache.loadImage('owner','large-1',()=>large);
  await cache.loadImage('owner','large-2',()=>large);
  assert.equal(cache.image('owner','large-1'),undefined);
  cache.setOwner('other');
  assert.equal(cache.page('owner','9'),undefined);
  assert.equal(cache.image('other','large-2'),undefined);
});

test('resuming Library preserves stale content during one bounded refresh',async()=>{
  const cache=createLibraryCache();
  cache.setOwner('owner');
  const first={spaces:[{id:'previous'}]};
  const next={spaces:[{id:'new'},{id:'previous'}]};
  await cache.loadPage('owner','all',()=>first);
  const now=Date.now();
  cache.revalidateOnResume('owner',now+30_000);
  assert.equal(cache.revision(),0);
  cache.revalidateOnResume('owner',now+61_000);
  cache.revalidateOnResume('owner',now+62_000);
  assert.equal(cache.revision(),1);
  const refresh=cache.loadPage('owner','all',()=>next);
  assert.equal(cache.page('owner','all').value,first);
  assert.equal(cache.loadPage('owner','all',()=>assert.fail('Concurrent duplicate request')),refresh);
  assert.equal(await refresh,next);
  assert.equal(cache.page('owner','all').value,next);
});

test('Library bounds image concurrency and discards queued work when its owner changes',async()=>{
  const cache=createLibraryCache();
  cache.setOwner('first');
  let starts=0;
  const requests=Array.from({length:7},(_,i)=>cache.loadImage('first',String(i),signal=>{
    starts++;
    return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
  }));
  const settled=Promise.allSettled(requests);
  await Promise.resolve();
  assert.equal(starts,4);
  cache.setOwner('second');
  assert.deepEqual((await settled).map(outcome=>outcome.status),Array(7).fill('rejected'));
  assert.equal(starts,4);
  assert.equal(cache.image('second','0'),undefined);
  const fresh=await cache.loadImage('second','0',()=>new Blob(['new-owner-image']));
  assert.equal(await resolveObjectURL(fresh.url).text(),'new-owner-image');
  cache.setOwner(null);
  assert.equal(resolveObjectURL(fresh.url),undefined);
});
