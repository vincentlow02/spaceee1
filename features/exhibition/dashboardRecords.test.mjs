import assert from 'node:assert/strict';
import test from 'node:test';
import {normalizeDashboard} from './dashboardRecords.js';
import {dayKey,groupActivity,inPeriod,latestCost,utcDayKey} from '../../app/admin-dashboard/dashboardData.js';

const stamp='2026-11-23T15:00:00.000Z';
const job=(generation_id,history_version_id,status='saved')=>({generation_id,history_version_id,status,created_at:stamp,completed_at:status==='saved'?stamp:null});
const version=id=>({id,created_at:stamp,snapshot:{spaceType:'studio',materials:[{position:3,materialId:'cork'},{position:1,materialId:'jute'}],privatePrompt:'kept server-side'}});
const trace=(id,generation,kind,status)=>({event_id:id,generation_id:generation,scope:'backend',stage:'image',event_type:kind,status,timestamp:stamp,
  safe_metadata:{model:'qwen-image-2.1-turbo',image_count:1,unsafe:'discarded'},duration_ms:42000});
const scenario={now:Date.parse(stamp)+3600000,experiences:null,attempts:null,events:null,versions:[],jobs:[],traces:[]};

test('legacy history deduplicates versions linked through their saved job and preserves safe real data',()=>{
  const result=normalizeDashboard({...scenario,
    versions:[version('version-1'),version('version-2')],
    jobs:[job('gen-1','version-1'),job('gen-3',null,'needs_review')],
    traces:[trace('event-1','gen-1','generation.api','completed'),trace('event-2','gen-1','image.provider','started'),
      trace('event-3','gen-1','image.provider','completed'),trace('event-4','gen-1','image.provider','completed')],
  });
  assert.equal(result.coverage.experience,false);
  assert.equal(result.coverage.ledger,false);
  assert.equal(result.history.length,3);
  assert.equal(result.attempts.length,1);
  assert.equal(result.attempts[0].latency,42000);
  assert.equal(latestCost(result.attempts[0]),null);
  const saved=result.history.find(entry=>entry.id==='gen-1');
  assert.equal(saved.source,'generation');
  assert.equal(saved.sourceImageUrl,'/api/spaces/image?version=version-1');
  assert.deepEqual(saved.materials,['jute','cork']);
  assert.equal(result.history.find(entry=>entry.id==='gen-3').endedAt,null);
  assert.equal(JSON.stringify(result).includes('privatePrompt'),false);
  assert.equal(JSON.stringify(result).includes('discarded'),false);
  assert.equal(result.devices.find(device=>device.id==='camera').status,'unverified');
});

test('ledger wins over traces; session end and unknown cost remain independent',()=>{
  const result=normalizeDashboard({...scenario,
    experiences:[{experience_id:'e1',status:'exited',stage:'generation',generation_id:'g1',started_at:stamp,ended_at:stamp},
      {experience_id:'e2',status:'active',stage:'materials',started_at:stamp,expires_at:'2026-11-24T00:00:00Z'}],
    attempts:[{attempt_id:'a1',generation_id:'g1',experience_id:'e1',status:'unknown',dispatched_at:stamp,reserved_cost_micros:25000,cost_status:'unknown'}],
    jobs:[job('g1',null,'needs_review')],traces:[trace('event-1','g1','image.provider','started')],
    events:[{id:1,experience_id:'e1',category:'interaction',event_type:'souvenir_opened',recorded_at:stamp}],
  });
  assert.equal(result.live.id,'e2');
  assert.equal(result.history.length,1);
  assert.equal(result.history[0].status,'exited');
  assert.equal(result.history[0].generationStatus,'needs_review');
  assert.equal(result.history[0].qr,true);
  assert.equal(result.attempts.length,1);
  assert.equal(latestCost(result.attempts[0]),null);
  assert.equal(result.attempts[0].reserved,0.025);
});

test('idle experiences enter history at the lease deadline, independent of when expiry is written',()=>{
  const expiresAt=Date.parse(stamp)+15*60*1000;
  const active={experience_id:'idle',status:'active',stage:'materials',space_type:'studio',
    material_ids:['jute','cork','wool-felt-01'],started_at:stamp,expires_at:new Date(expiresAt).toISOString()};
  const before=normalizeDashboard({...scenario,now:expiresAt-1,experiences:[active]});
  assert.equal(before.live.id,'idle');
  assert.equal(before.history.length,0);

  const lateWrite={...active,status:'expired',ended_at:new Date(expiresAt+3600000).toISOString()};
  for (const row of [active,lateWrite]) {
    const dashboard=normalizeDashboard({...scenario,now:expiresAt,experiences:[row]});
    assert.equal(dashboard.live,null);
    assert.equal(dashboard.history[0].status,'expired');
    assert.equal(dashboard.history[0].endedAt,expiresAt);
    assert.deepEqual(dashboard.history[0].materials,['jute','cork','wool-felt-01']);
  }
});

test('a room highlighted during browsing does not count as a confirmed space',()=>{
  const ended={experience_id:'browsing',status:'exited',stage:'selection',space_type:'studio',
    material_ids:[],started_at:stamp,ended_at:stamp};
  const dashboard=normalizeDashboard({...scenario,experiences:[ended,{...ended,experience_id:'entered',stage:'materials'}]});
  assert.equal(dashboard.history[0].spaceId,null);
  assert.equal(dashboard.history[1].spaceId,'studio');
});

test('JST reporting day differs from UTC budget day at 15:00 UTC',()=>{
  const after=Date.parse(stamp),before=after-1;
  assert.equal(dayKey(after),'2026-11-24');
  assert.equal(utcDayKey(after),'2026-11-23');
  assert.equal(inPeriod(before,{from:'2026-11-24'}),false);
  assert.equal(inPeriod(after,{from:'2026-11-24',to:'2026-11-24'}),true);
  const rows=[{startedAt:before,status:'completed'},{startedAt:after,status:'active'}];
  assert.equal(groupActivity(rows,{from:'2026-11-24'},'hour')[0].Experiences,1);
  assert.equal(groupActivity(rows,{},'day').length,2);
});

test('health requires current-session evidence and distinguishes stale data from revocation',()=>{
  const result=normalizeDashboard({...scenario,session:{session_id:'active',display_expires_at:stamp,state:{}},
    heartbeats:[
      {session_id:'active',component:'display',seen_at:new Date(scenario.now).toISOString(),status:'healthy'},
      {session_id:'active',component:'camera',seen_at:stamp,status:'healthy'},
      {session_id:'old',component:'model',seen_at:new Date(scenario.now).toISOString(),status:'healthy'},
      {session_id:'active',component:'sync',seen_at:new Date(scenario.now).toISOString(),status:'degraded'},
    ],
  });
  const health=Object.fromEntries(result.devices.map(device=>[device.id,device.status]));
  assert.equal(health.display,'disconnected');
  assert.equal(health.camera,'stale');
  assert.equal(health.model,'unverified');
  assert.equal(health.sync,'degraded');
});
