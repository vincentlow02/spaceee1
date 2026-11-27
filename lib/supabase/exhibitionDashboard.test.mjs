import assert from 'node:assert/strict';
import test from 'node:test';
import {readExhibitionDashboard} from './exhibitionDashboard.js';

const now=Date.parse('2026-11-25T12:00:00Z');
const timestamp=new Date(now).toISOString();
const owner='fixture-owner';

function fixture({eventCount,attemptCount,versions=[],failures=[]}) {
  const reads=[];
  const rows={
    exhibition_runtime:[{mode:'running',updated_at:timestamp,daily_limit_micros:1_000_000,exhibition_limit_micros:2_000_000}],
    exhibition_remote_session:[{session_id:'fixture-session',experience_id:'fixture-active',revision:3}],
    exhibition_experiences:[{experience_id:'fixture-active',session_id:'fixture-session',status:'active',stage:'materials',
      material_ids:['jute'],started_at:timestamp,expires_at:new Date(now+60_000).toISOString()}],
    exhibition_dashboard_events:Array.from({length:eventCount},(_,id)=>({id,category:'admin',event_type:'runtime_mode_changed',recorded_at:timestamp})),
    exhibition_api_attempts:Array.from({length:attemptCount},(_,id)=>({attempt_id:String(id),generation_id:'job-'+id,
      status:'unknown',cost_status:'unknown',reserved_cost_micros:25_000,dispatched_at:timestamp})),
    space_generations:versions,
  };
  const client=ownerScoped=>({from(table) {
    assert.equal(ownerScoped,table==='space_generations','Saved artwork must use the verified Owner role');
    const query={select:()=>query,eq:()=>query,order:()=>query,or:()=>query,
      maybeSingle:async()=>({data:rows[table]?.[0]??null,error:null}),
      async range(start,end) {
        reads.push({table,start,end});
        if (failures.includes(table)) return {data:null,error:{code:'57014'}};
        return {data:(rows[table]??[]).slice(start,end+1),error:null};
      }};
    return query;
  }});
  return {context:{db:client(false),ownerDb:client(true),ownerId:owner,now},reads};
}

test('large reports retain the live session and flag incomplete cost and event sources',async()=>{
  const {context,reads}=fixture({eventCount:5001,attemptCount:5001});
  const dashboard=await readExhibitionDashboard(context);
  assert.deepEqual(dashboard.limitedSources,['attempts','events']);
  assert.equal(dashboard.events.length,5000);
  assert.equal(dashboard.attempts.length,5000);
  assert.equal(dashboard.attempts[0].costStatus,'unknown');
  assert.equal(dashboard.attempts[0].reserved,0.025);
  assert.equal(dashboard.mode,'running');
  assert.equal(dashboard.live.id,'fixture-active');
  assert.equal(dashboard.coverage.runtime,true);
  assert.equal(dashboard.coverage.events,true);
  assert.deepEqual(dashboard.limits,{daily:1,total:2});
  for (const table of ['exhibition_dashboard_events','exhibition_api_attempts']) {
    const pages=reads.filter(read=>read.table===table);
    assert.equal(pages.length,21);
    assert.deepEqual(pages.at(-1),{table,start:5000,end:5000});
  }
});

test('history and telemetry failures retain live controls data without inventing history',async()=>{
  const {context}=fixture({eventCount:1,attemptCount:1,failures:['space_generations','generation_jobs','generation_events','exhibition_dashboard_heartbeats']});
  const dashboard=await readExhibitionDashboard(context);
  assert.deepEqual(dashboard.unavailableSources,['heartbeats','jobs','traces','versions']);
  assert.equal(dashboard.live.id,'fixture-active');
  assert.equal(dashboard.mode,'running');
  assert.equal(dashboard.coverage.events,true);
  assert.equal(dashboard.coverage.ledger,true);
  assert.equal(dashboard.coverage.heartbeats,false);
  assert.deepEqual(dashboard.history,[]);
});

test('a runtime audit read failure propagates instead of claiming dashboard controls are available',async()=>{
  const {context}=fixture({eventCount:1,attemptCount:1,failures:['exhibition_dashboard_events']});
  await assert.rejects(readExhibitionDashboard(context),{code:'57014'});
});

test('a complete report at the exact cap is not marked incomplete',async()=>{
  const {context}=fixture({eventCount:5000,attemptCount:1,
    versions:[{id:'private-saved-version',created_at:timestamp,snapshot:{spaceType:'studio'}}]});
  const dashboard=await readExhibitionDashboard(context);
  assert.deepEqual(dashboard.limitedSources,[]);
  assert.equal(dashboard.events.length,5000);
  assert.equal(dashboard.history[0].sourceImageUrl,'/api/spaces/image?version=private-saved-version');
});
