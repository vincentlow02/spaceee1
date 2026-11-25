import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {test,mock} from 'node:test';
import {pathToFileURL} from 'node:url';
import path from 'node:path';

let ownerAllowed=false,displayAllowed=false;
const pair={session_id:'11111111-1111-4111-8111-111111111111',owner_id:'owner',display_hash:'fixture-hash'};
const topics=[];
const sockets=[];
const subscribers=new Map();
const db={
  from() {
    const query={select:()=>query,eq:()=>query,not:()=>query,gt:()=>query,abortSignal:()=>query,maybeSingle:async()=>({data:pair})};
    return query;
  },
  realtime:{setAuth:async()=>{},isConnected:()=>true,disconnect:()=>{}},
  channel(topic,options) {
    topics.push([topic,options.config.private]);
    return {
      on(type,{event},handler){subscribers.set(`${topic}:${event}`,handler);},
      subscribe(callback){callback('SUBSCRIBED');},
      async send({event,payload}){subscribers.get(`${topic}:${event}`)?.({payload});return 'ok';},
    };
  },
  removeChannel:async()=>{},
};
mock.module(pathToFileURL(path.resolve('lib/supabase/exhibitionSession.js')).href,{exports:{
  ownerSession:async()=>{if(!ownerAllowed)throw new Error('OWNER_REQUIRED');return {db,ownerId:pair.owner_id};},
  displaySession:async()=>{if(!displayAllowed)throw new Error('PAIRING_REQUIRED');return {db,session:pair};},
}});
mock.module('@vercel/functions',{exports:{upgradeWebSocket:async handler=>{
  const ws=new EventEmitter();
  ws.readyState=1;
  ws.out=[];
  ws.send=data=>ws.out.push(JSON.parse(data));
  ws.close=code=>{ws.code=code;ws.readyState=3;ws.emit('close');};
  sockets.push(ws);
  await handler(ws);
  return new Response(null,{status:204});
}}});
process.env.SUPABASE_SERVICE_ROLE_KEY='fixture';
const {GET}=await import('./route.js');
const request=(role,origin='https://spaceee.test',upgrade='websocket')=>new Request(
  `https://spaceee.test/api/exhibition/socket?role=${role}`,{headers:{origin,upgrade}});

test('pan upgrade checks same origin, owner and pairing before opening a socket',async()=>{
  assert.equal((await GET(request('display','https://other.test'))).status,403);
  assert.equal((await GET(request('control',undefined,'none'))).status,426);
  assert.equal((await GET(request('control'))).status,401);
  assert.equal((await GET(request('display'))).status,401);
  assert.equal(sockets.length,0);
});

test('only the paired display relays canonical material slots for the active room visit',async()=>{
  ownerAllowed=displayAllowed=true;
  const scan={spaceType:'studio',panScope:pair.session_id,materialIds:['jute',null,'cork']};
  pair.state={stage:'materials',spaceType:scan.spaceType,panScope:scan.panScope};
  await GET(request('display'));
  await GET(request('control'));
  const [display,control]=sockets.slice(-2);
  const send=(ws,payload)=>ws.emit('message',Buffer.from(JSON.stringify(payload)),false);
  try {
    send(display,{type:'material_scan',...scan,rawImage:'not forwarded'});
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(control.out.at(-1),{type:'material_scan',scan});
    send(control,{type:'material_scan',...scan});
    assert.equal(control.code,1008);
    send(display,{type:'material_scan',...scan,materialIds:['jute','bad-id',null]});
    assert.equal(display.code,1008);
  } finally {display.close();control.close();}

  pair.state={...pair.state,spaceType:'bedroom'};
  await GET(request('display'));
  await GET(request('control'));
  const [newDisplay,newControl]=sockets.slice(-2);
  try {
    send(newDisplay,{type:'material_scan',...scan});
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(newControl.out,[{type:'ready'}]);
  } finally {newDisplay.close();newControl.close();}
});

test('one authorized pair exchanges only validated camera positions through a private topic',async()=>{
  ownerAllowed=displayAllowed=true;
  await GET(request('display'));
  await GET(request('control'));
  const [display,control]=sockets.slice(-2);
  try {
    const topic=topics.at(-1)[0];
    assert.deepEqual(topics.slice(-2),[[topic,true],[topic,true]]);
    assert.match(topic,/^[\da-f]{64}$/);
    assert.deepEqual(control.out,[{type:'ready'}]);
    display.emit('message',Buffer.from('{"type":"receiver"}'),false);
    const online=control.out.at(-1);
    assert.equal(online.type,'receiver');
    assert.equal(online.available,true);
    const position={sequence:2,x:0.4,y:0.1,zoom:1,stage:'materials',spaceType:'studio',generationId:null,panScope:pair.session_id};
    control.emit('message',Buffer.from(JSON.stringify({...position,notForwarded:true})),false);
    assert.deepEqual(display.out,[{type:'ready'},{type:'pan',position}]);
    display.emit('message',Buffer.from(JSON.stringify(position)),false);
    assert.equal(display.code,1008);
    assert.deepEqual(control.out.at(-1),{...online,available:false});
    control.emit('message',Buffer.from(JSON.stringify({...position,x:2})),false);
    assert.equal(control.code,1008);
  } finally {display.close();control.close();}
});
