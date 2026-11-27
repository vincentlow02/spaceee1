import {exhibitionDeviceStatus} from './exhibitionHealth.js';

const time=value=>value ? Date.parse(value) : null;
const dollars=value=>value==null ? null : Number(value)/1_000_000;
const number=value=>Number.isSafeInteger(value)&&value>=0 ? value : null;
const safeLabel=value=>typeof value==='string'&&/^[a-zA-Z0-9._:-]{1,128}$/.test(value) ? value : null;
const ids=value=>Array.isArray(value)?value.map(safeLabel).filter(Boolean).slice(0,3):[];
const names={
  experience_started:'Experience opened', experience_ended:'Experience ended', space_selected:'Space selected',
  materials_changed:'Material selection updated', stage_changed:'Stage changed', generation_requested:'Generation requested',
  result_available:'Result published', souvenir_opened:'Souvenir opened', souvenir_save_triggered:'Souvenir save triggered',
};

function attemptRecord(row) {
  const start=time(row.dispatched_at), response=time(row.response_at);
  return {
    id:row.attempt_id,generationId:row.generation_id,experienceId:row.experience_id,
    provider:row.provider,model:row.model,requestId:row.provider_request_id,status:row.status,
    startedAt:start,respondedAt:response,latency:response!=null&&response>=start ? response-start : null,
    reportedImages:number(row.usage?.image_count),inputTokens:number(row.usage?.input_tokens),
    outputTokens:number(row.usage?.output_tokens),reasoningTokens:number(row.usage?.reasoning_tokens),
    estimated:dollars(row.estimated_cost_micros),confirmed:dollars(row.confirmed_cost_micros),
    reserved:dollars(row.reserved_cost_micros),costStatus:row.cost_status,error:row.error_code,source:'ledger',
  };
}

// One provider span per recorded attempt. Request/preview timings are a different metric.
function observedAttempts(traces,ledger) {
  const tracked=new Set(ledger.map(row=>row.generationId));
  const spans=new Map();
  for (const event of traces) {
    if (event.scope!=='backend'||event.event_type!=='image.provider'||event.status==='skipped'||tracked.has(event.generation_id)) continue;
    const key=event.attempt_id??event.generation_id;
    const span=spans.get(key)??{};
    if (event.status==='started') {
      if (!span.start || time(event.timestamp)<time(span.start.timestamp)) span.start=event;
    } else if (!span.end || time(event.timestamp)>time(span.end.timestamp)) span.end=event;
    spans.set(key,span);
  }
  return Array.from(spans,([id,{start,end}])=>{
    const timestamp=time(end?.timestamp), latency=end?.duration_ms??null;
    const metadata=end?.safe_metadata??start?.safe_metadata;
    const status=end?.status==='failed'&&/TIMEOUT|UNKNOWN|NETWORK|CONNECTION/.test(end.error_code??'')?'unknown':end?.status??'unknown';
    return {id,generationId:(start??end).generation_id,experienceId:null,provider:safeLabel(metadata?.provider),
      model:safeLabel(metadata?.model),requestId:safeLabel(metadata?.provider_request_id),
      status,startedAt:time(start?.timestamp)??(timestamp-(latency??0)),
      respondedAt:end?.status==='completed'?timestamp:null,latency,reportedImages:number(metadata?.image_count),
      inputTokens:number(metadata?.input_tokens),outputTokens:number(metadata?.output_tokens),
      reasoningTokens:number(metadata?.reasoning_tokens),estimated:null,confirmed:null,reserved:null,
      costStatus:'unknown',error:end?.error_code??null,source:'trace'};
  });
}

function latestOf(rows) {
  return rows?.slice().sort((a,b)=>b.startedAt-a.startedAt)[0]??null;
}

export function normalizeDashboard({runtime,session,experiences,attempts,versions,jobs,traces,events,heartbeats,now,
  savedImageRoute='/api/spaces/image'}) {
  const ledger=(attempts??[]).map(attemptRecord);
  const usage=[...ledger,...observedAttempts(traces,ledger)];
  const byGeneration=Map.groupBy(usage,attempt=>attempt.generationId);
  const byExperience=Map.groupBy((events??[]).filter(event=>event.category==='interaction'),event=>event.experience_id);
  const traceByGeneration=Map.groupBy(traces,event=>event.generation_id);
  const versionById=new Map(versions.map(version=>[version.id,version]));
  const jobById=new Map(jobs.map(job=>[job.generation_id,job]));
  const usedJobs=new Set(), usedVersions=new Set();

  function attach(generationId,explicitVersion=null) {
    const job=jobById.get(generationId);
    const version=explicitVersion??versionById.get(job?.history_version_id??generationId)??versionById.get(generationId);
    if (job) usedJobs.add(job.generation_id);
    if (version) usedVersions.add(version.id);
    return {version,attempt:latestOf(byGeneration.get(generationId)),job,
      sourceImageUrl:version ? savedImageRoute+'?version='+encodeURIComponent(version.id) : null,
      generationStatus:job?.status??null,error:job?.error_code??null,generationId};
  }

  function timeline(generationId,interaction=[]) {
    const journal=interaction.map(event=>({id:event.id,kind:names[event.event_type]??event.event_type,at:time(event.recorded_at),generationId:event.generation_id,
      stage:safeLabel(event.payload?.stage),type:event.event_type,materials:ids(event.payload?.materialIds),
      slotChanges:Array.isArray(event.payload?.slotChanges)?event.payload.slotChanges.slice(0,3):[],
      spaceId:safeLabel(event.payload?.spaceType)}));
    const telemetry=(traceByGeneration.get(generationId)??[]).map(event=>({id:event.event_id,kind:event.event_type,
      at:time(event.timestamp),stage:event.stage,type:'trace',status:event.status,error:event.error_code}));
    return [...journal,...telemetry].sort((a,b)=>a.at-b.at);
  }

  const visits=(experiences??[]).map(row=>{
    const linked=attach(row.generation_id);
    const interaction=byExperience.get(row.experience_id)??[];
    const tracked=interaction.some(event=>event.event_type==='experience_started');
    const saw=type=>interaction.some(event=>event.event_type===type) || (tracked ? false : null);
    const expiresAt=time(row.expires_at);
    const expired=row.status==='expired'||(row.status==='active'&&expiresAt!=null&&expiresAt<=now);
    const status=expired?'expired':row.status;
    // The Controller may persist idle expiry later than the actual lease deadline.
    const endedAt=expired?(expiresAt??time(row.ended_at)):time(row.ended_at);
    return {...linked,version:undefined,job:undefined,id:row.experience_id,sessionId:row.session_id,source:'experience',
      // While browsing, space_type is the focused carousel card.
      status,stage:row.stage,spaceId:row.stage==='selection'?null:row.space_type,materials:ids(row.material_ids),
      startedAt:time(row.started_at),endedAt,expiresAt,
      tracked,qr:saw('souvenir_opened'),saved:saw('souvenir_save_triggered'),
      timeline:timeline(row.generation_id,interaction)};
  });
  function historicalEntry(generationId,version=null) {
    const linked=attach(generationId,version);
    const snapshot=linked.version?.snapshot;
    const materials=Array.isArray(snapshot?.materials)?snapshot.materials.slice().sort((a,b)=>a?.position-b?.position):[];
    return {...linked,version:undefined,job:undefined,id:generationId,source:'generation',
      status:linked.job?.status??(linked.version?'saved':'unknown'),stage:linked.version?'result':'generation',
      startedAt:time(linked.job?.created_at??linked.version?.created_at),endedAt:time(linked.job?.completed_at),
      spaceId:safeLabel(snapshot?.spaceType),materials:ids(materials.map(entry=>entry?.materialId)),
      qr:null,saved:null,timeline:timeline(generationId)};
  }
  const history=visits.filter(visit=>visit.status!=='active');
  for (const job of jobs) if (!usedJobs.has(job.generation_id)) history.push(historicalEntry(job.generation_id));
  for (const version of versions) if (!usedVersions.has(version.id)) history.push(historicalEntry(version.id,version));
  const live=visits.find(visit=>visit.status==='active'&&visit.expiresAt>now)??null;
  const snapshot=session ? {
    id:session.session_id,experienceId:session.experience_id??null,revision:session.revision,updatedAt:time(session.updated_at),displayExpiresAt:time(session.display_expires_at),
    stage:safeLabel(session.state?.stage),generationId:safeLabel(session.state?.generationId),
    generationStatus:safeLabel(session.state?.generationStatus),spaceId:safeLabel(session.state?.spaceType),
    materials:ids(session.state?.materialIds),slots:Array.isArray(session.state?.materialSlots)
      ? session.state.materialSlots.slice(0,3).map(slot=>safeLabel(slot?.materialId)) : null,
  } : null;

  const systemEvents=[
    ...(events??[]).filter(event=>event.category!=='interaction').map(event=>({
      id:event.id,at:time(event.recorded_at),source:event.category==='admin'?'Guardian':'Exhibition',
      type:event.category==='admin'?'Control':event.payload?.previousStatus&&event.payload?.status==='healthy'?'Recovery':
        ['degraded','disconnected'].includes(event.payload?.status)?'Warning':'Info',message:event.event_type,
      detail:safeLabel(event.payload?.component)?safeLabel(event.payload.component)+' · '+(safeLabel(event.payload?.status)??'unknown'):safeLabel(event.payload?.mode),
      experienceId:event.experience_id,generationId:event.generation_id,
    })),
    ...traces.filter(event=>event.status==='failed').map(event=>({
      id:event.event_id,at:time(event.timestamp),source:event.scope==='backend'?'Backend':'Controller',
      type:'Error',message:event.event_type,detail:event.error_code,generationId:event.generation_id,
    })),
  ].sort((a,b)=>b.at-a.at);
  const unresolved=ledger.filter(attempt=>{
    const job=jobById.get(attempt.generationId);
    return ['dispatched','unknown'].includes(attempt.status)&&job?.exhibition_release?.reason!=='provider_terminal_reviewed';
  }).map(attempt=>({
    attemptId:attempt.id,generationId:attempt.generationId,experienceId:attempt.experienceId,
    jobUpdatedAt:jobById.get(attempt.generationId)?.updated_at??null,
    status:attempt.status,reserved:attempt.reserved,
  }));

  const deviceEvidence=new Map((heartbeats??[]).filter(row=>row.session_id===session?.session_id).map(row=>[row.component,row]));
  function device(id,name,platform,fallback='unverified',seen=null) {
    const signal=deviceEvidence.get(id);
    if (!signal) return {id,name,platform,status:fallback,seen};
    const at=time(signal.seen_at);
    const authorizationExpires=id==='controller'?runtime?.controller_expires_at??null:id==='display'?session?.display_expires_at??null:undefined;
    const status=exhibitionDeviceStatus(signal,now,authorizationExpires);
    const authorizationLost=authorizationExpires!==undefined&&!(Date.parse(authorizationExpires)>now);
    return {id,name,seen:at,platform:authorizationLost?'Authorization expired or revoked':'Authenticated device heartbeat',
      status};
  }
  return {real:true,now,history,live,session:snapshot,events:systemEvents,attempts:usage,unresolved,
    mode:runtime?.mode??'unknown',runtime:runtime ? {version:runtime.updated_at,updatedAt:time(runtime.updated_at),startsAt:time(runtime.starts_at),endsAt:time(runtime.ends_at)} : null,
    limits:runtime ? {daily:dollars(runtime.daily_limit_micros),total:dollars(runtime.exhibition_limit_micros)} : null,
    coverage:{experience:experiences!=null,ledger:attempts!=null,events:events!=null,runtime:runtime!=null,heartbeats:heartbeats!=null},
    devices:[
      device('controller','iPad Controller','Last persisted installation state · no heartbeat','unverified',snapshot?.updatedAt),
      device('display','Windows Display','Pairing authorization · no heartbeat',snapshot?.displayExpiresAt>now?'paired':'unverified'),
      device('camera','Camo Camera','No persisted heartbeat'),
      device('model','ArUco','No persisted heartbeat'),
      device('sync','Realtime / WebSocket','No persisted heartbeat'),
      {id:'backend',name:'Backend',platform:'Dashboard read succeeded',status:'observed',seen:now},
      {id:'database',name:'Supabase',platform:'Dashboard read succeeded',status:'observed',seen:now},
      {id:'storage',name:'Image Storage',platform:'Storage is checked when opening a saved image',status:'unverified'},
      {id:'provider',name:'AI Provider',platform:'Historical task data · no active probe',status:'unverified'},
    ],
  };
}
