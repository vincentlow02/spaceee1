import { SPACE_TYPES } from '@/features/exploration/spaceTypes';
import { getGenerationCandidateMaterials } from '@/lib/materials/materials';

const furnished = {
  'living-room':'livingroom-furnished-neutral', 'personal-lounge':'personal-lounge-furnished-v1',
  'tea-room':'tea-room-furnished-v1', bedroom:'bedroom-furnished-v1',
  bathroom:'bathroom-furnished-v1', studio:'studio-furnished-v1',
};
export const rooms = SPACE_TYPES.map(space => ({
  id: space.id, name: space.name, image: space.image,
  result: '/images/space-bases/' + furnished[space.id] + '.png',
}));
export const materials = getGenerationCandidateMaterials().map(({id, name}) => ({id, name}));
export const roomById = Object.fromEntries(rooms.map(room => [room.id, room]));
export const materialById = Object.fromEntries(materials.map(material => [material.id, material]));
export const demoClock = Date.parse('2026-11-26T05:18:00Z');
export const unitCost = 0.016;
export const days = ['2026-11-24', '2026-11-25', '2026-11-26'];
export const statusLabel = {
  completed:'Completed', failed:'Failed', exited:'Exited', active:'In progress', reset:'Reset',
  unknown:'Unknown', online:'Online', stale:'Stale', offline:'Offline', unverified:'Unknown',
  running:'Running', paused:'Paused', stopped:'Stopped',
};
export const stageLabel = {
  selection:'Space selection', materials:'Material selection', generation:'Generation', result:'Result', ended:'End of experience',
};

const timeFormat = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit'});
const dateFormat = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Tokyo',day:'2-digit',month:'short'});
export const formatTime = time => time == null ? '—' : timeFormat.format(time);
export const formatDate = time => time == null ? '—' : dateFormat.format(time);
export const formatStamp = time => time == null ? '—' : formatDate(time) + ', ' + formatTime(time);
export const dayKey = time => new Date(time + 9 * 3600000).toISOString().slice(0,10);
export const money = (value, places = 2) => value == null ? '—' : '$' + value.toFixed(places);
export const seconds = value => value == null ? '—' : Math.round(value / 1000) + ' s';
export function duration(milliseconds) {
  if (milliseconds == null) return '—';
  const s = Math.max(0, Math.floor(milliseconds / 1000));
  return s < 60 ? s + 's' : Math.floor(s/60) + 'm ' + String(s%60).padStart(2,'0') + 's';
}

const preferred = [
  ['jute','cork','wool-felt-01'], ['jute','bamboo-slat-01','wool-felt-01'],
  ['natural-rubber-01','bamboo-slat-01','wool-felt-01'],
  ['oak-knotty-e190','cement-02-ea6652k','natural-rubber-01'],
  ['cork','acrylic-sheet-01','daiso-shoji-paper-01'],
];
const roomWeights = [0,2,0,1,2,3,0,5,1,2,4,0,3,5,2];

function makeAttempt(record, end, index, outcome) {
  const latency = (20 + ((index * 17) % 27)) * 1000;
  const startedAt = end - latency - (outcome === 'completed' ? 18000 : 5000);
  return {
    id:'API-' + record.id.slice(4), generationId:'GEN-' + record.id.slice(4),
    experienceId:record.id, provider:'DashScope', model:'qwen-image-2.1-turbo',
    requestId:outcome === 'unknown' ? null : 'req-mock-' + record.id.slice(4),
    status:outcome, startedAt, respondedAt:outcome === 'unknown' ? null : startedAt + latency,
    latency, reportedImages:outcome === 'completed' ? 1 : null,
    estimated:outcome === 'completed' ? unitCost : null,
    confirmed:outcome === 'completed' && index % 4 === 0 ? unitCost : null,
    reserved:unitCost,
    error:outcome === 'unknown' ? 'QWEN_TIMEOUT' : outcome === 'failed' ? 'PROVIDER_REJECTED' : null,
  };
}

export function visitEvents(record, clock = demoClock) {
  const events = [{kind:'Experience opened', stage:'selection', at:record.startedAt}];
  if (record.spaceId) events.push({kind:'Space selected', stage:'materials', at:record.spaceSelectedAt ?? record.startedAt+8000});
  if (record.materials.length) events.push({kind:'Material selection recorded', stage:'materials', at:record.materialsSelectedAt ?? record.startedAt+15000});
  const attempt = record.attempt;
  if (attempt) {
    events.push({kind:'Provider request admitted', stage:'generation', at:attempt.startedAt});
    if (attempt.status === 'completed') events.push({kind:'Preview became available', stage:'result', at:attempt.respondedAt});
    if (attempt.error) events.push({kind:attempt.error, stage:'generation', at:attempt.respondedAt ?? (record.endedAt ?? clock)});
  }
  if (record.qr) events.push({kind:'QR code opened', stage:'result', at:(record.endedAt ?? clock)-11000});
  if (record.saved) events.push({kind:'Save action triggered', stage:'result', at:(record.endedAt ?? clock)-5000});
  if (record.endedAt) events.push({kind:'Experience ' + statusLabel[record.status].toLowerCase(), stage:'ended', at:record.endedAt});
  return events.sort((a,b)=>a.at-b.at);
}

function historicalVisit(index, startedAt) {
  const id = 'EXP-' + String(index).padStart(4,'0');
  const outcome = (index * 13 + 7) % 23;
  const status = outcome < 2 ? 'failed' : outcome < 5 ? 'exited' : 'completed';
  const length = status === 'exited' ? 28000 + (index%18)*5500 : 98000 + (index%19)*6500;
  const spaceId = status === 'exited' && index%3 === 1 ? null : rooms[roomWeights[(index*7 + Math.floor(index/8))%roomWeights.length]].id;
  const chosen = index%5 === 1
    ? [0,3,8].map(offset => materials[(index+offset)%materials.length].id)
    : preferred[index%preferred.length];
  const endedAt = startedAt + length;
  const record = {id, status, spaceId, startedAt, endedAt, stage:'ended',
    materials:!spaceId ? [] : status==='exited' ? chosen.slice(0,index%3) : chosen,
    qr:status==='completed' && index%5!==0, saved:status==='completed' && index%5!==0 && index%3!==0,
  };
  record.attempt = status==='exited' ? null : makeAttempt(record,endedAt,index,
    status==='completed' ? 'completed' : index%3===1 ? 'failed' : 'unknown');
  return record;
}

const sizes = [52,58,34];
const history = days.flatMap((day, dayIndex) => {
  const previous = sizes.slice(0,dayIndex).reduce((a,b)=>a+b,0);
  const from = Date.parse(day+'T09:05:00+09:00');
  const span = (dayIndex===2 ? 303 : 515)*60000;
  return Array.from({length:sizes[dayIndex]},(_,i)=>historicalVisit(previous+i+1,
    from + Math.round((i/sizes[dayIndex])**0.9*span)+(i%3)*38000));
});
const initialVisit = {
  id:'EXP-0145', stage:'generation', status:'active', spaceId:'tea-room',
  startedAt:demoClock-84000, endedAt:null, materials:preferred[0], qr:false, saved:false,
  attempt:{
    id:'API-0145',generationId:'GEN-0145',experienceId:'EXP-0145',provider:'DashScope',model:'qwen-image-2.1-turbo',
    requestId:null,status:'active',startedAt:demoClock-21000,respondedAt:null,latency:null,reportedImages:null,
    estimated:null,confirmed:null,reserved:unitCost,error:null,
  },
};

const deviceSamples = [
  ['controller','iPad Controller','iPadOS · Safari','online',2,22],
  ['display','Windows Display','Windows · Chrome','online',4,38],
  ['camera','Camo Camera','Virtual camera · 720p','stale',56,null],
  ['model','Teachable Machine','Local WebGL inference','online',8,125],
  ['sync','Realtime Sync','WebSocket + HTTP fallback','online',3,46],
  ['backend','Backend','Guardian · Next.js','online',1,62],
  ['storage','Image Storage','Private result transport','online',6,87],
];
const recentTimeout = history.findLast(visit => visit.attempt?.status === 'unknown');
export const initialDemo = {
  history, live:initialVisit, now:demoClock, mode:'running', next:146,
  limits:{daily:1.25,total:3.50},
  devices:deviceSamples.map(([id,name,platform,status,age,latency])=>({
    id,name,platform,status,seen:demoClock-age*1000,latency,
  })),
  events:[
    {id:'SYS-04',at:demoClock-56000,source:'Camo Camera',type:'Warning',message:'Camera heartbeat is stale',detail:'The last confirmed material selection remains visible.'},
    {id:'SYS-03',at:demoClock-8*60000,source:'Realtime Sync',type:'Recovery',message:'Realtime connection recovered',detail:'The display temporarily used the HTTP fallback.'},
    {id:'SYS-02',at:demoClock-21*60000,source:'Guardian',type:'Info',message:'Duplicate generation request rejected',detail:'The original attempt retained its reservation.'},
    {id:'SYS-01',at:demoClock-45*60000,source:'Backend',type:'Info',message:'Exhibition opened',detail:'Simulation mode entered the Running state.'},
    {id:'SYS-05',at:recentTimeout.endedAt,source:'Backend',type:'Error',message:'Provider outcome unconfirmed',
      detail:recentTimeout.id + ' / ' + recentTimeout.attempt.id + ' · The mock reservation was retained.'},
  ].sort((a,b)=>b.at-a.at),
};

function log(demo,source,type,message,detail) {
  const at=demo.now+1000;
  return {...demo,now:at,events:[{id:'SYS-'+at,at,source,type,message,detail},...demo.events]};
}

export function changeDemo(demo, action) {
  const {live} = demo;
  if (action.kind==='limits') {
    return log({...demo,limits:action.value},'Administrator','Control','Mock budget limits updated','The limits apply to the local simulation.');
  }
  if (action.kind==='runtime') {
    if (action.value===demo.mode) return demo;
    const next = action.value==='stopped' && live
      ? {...demo,live:null,history:[...demo.history,closeVisit(live,demo.now,'reset')]} : demo;
    return log({...next,mode:action.value},'Administrator','Control','Exhibition '+statusLabel[action.value].toLowerCase(),
      action.value==='stopped' ? 'The mock visit ended. Any admitted request still counts against the simulated budget.' : 'Installation mode updated for this simulation.');
  }
  if (action.kind==='reset') {
    if (!live) return demo;
    return log({...demo,live:null,history:[...demo.history,closeVisit(live,demo.now,'reset')]},'Administrator','Control',
      'Experience '+live.id+' reset','The visit and any admitted request were retained in the mock history.');
  }
  if (action.kind==='reconnect' || action.kind==='revoke') {
    const target = demo.devices.find(device=>device.id===action.id);
    if (!target) return demo;
    const online = action.kind==='reconnect';
    const devices = demo.devices.map(device=>device.id===target.id
      ? {...device,status:online?'online':'offline',seen:online?demo.now:device.seen,latency:online?(device.latency??72):null} : device);
    return log({...demo,devices},target.name,online?'Recovery':'Control',
      online?'Mock device reinitialized':'Mock authorization revoked',
      online?'The simulated connection is online.':'The simulated device is offline.');
  }
  if (action.kind==='start' && !live && demo.mode==='running') {
    const id='EXP-'+String(demo.next).padStart(4,'0');
    return {...demo,next:demo.next+1,now:demo.now+1000,live:{
      id,stage:'selection',status:'active',spaceId:null,materials:[],startedAt:demo.now,endedAt:null,qr:false,saved:false,attempt:null,
    }};
  }
  if (action.kind==='advance' && live) {
    const now=demo.now+30000;
    if (live.stage==='selection') return {...demo,now,live:{...live,stage:'materials',spaceId:'tea-room',
      spaceSelectedAt:now-16000,materials:preferred[0],materialsSelectedAt:now}};
    if (live.stage==='materials') {
      if (demo.mode!=='running') return log(demo,'Guardian','Warning','Mock submission paused','Resume the installation before starting a new mock attempt.');
      const all = demo.history.map(record=>record.attempt).filter(Boolean);
      const billingDay = new Date(now).toISOString().slice(0,10);
      const daily = all.filter(attempt=>new Date(attempt.startedAt).toISOString().slice(0,10)===billingDay);
      if (sum(all,'reserved')+unitCost>demo.limits.total+1e-9 || sum(daily,'reserved')+unitCost>demo.limits.daily+1e-9) {
        return log(demo,'Guardian','Warning','Mock budget limit reached','This submission did not create an attempt.');
      }
      const attempt = {...makeAttempt(live,now+60000,demo.next,'completed'),status:'active',
        startedAt:now,respondedAt:null,latency:null,reportedImages:null,estimated:null,confirmed:null,requestId:null};
      return {...demo,now,live:{...live,stage:'generation',attempt}};
    }
    if (live.stage==='generation') return {...demo,now,live:{...live,stage:'result',attempt:{
      ...live.attempt,status:'completed',requestId:'req-mock-'+live.id.slice(4),respondedAt:now,
      latency:now-live.attempt.startedAt,reportedImages:1,estimated:unitCost,
    }}};
    return {...demo,now,live:null,history:[...demo.history,{...live,stage:'ended',status:'completed',endedAt:now,qr:true,saved:true}]};
  }
  return demo;
}

function closeVisit(visit, at, status) {
  const attempt = visit.attempt?.status==='active'
    ? {...visit.attempt,status:'unknown',latency:at-visit.attempt.startedAt,error:'OUTCOME_UNCONFIRMED'} : visit.attempt;
  return {...visit,attempt,status,stage:'ended',endedAt:at};
}

export const allVisits = demo => [...demo.history,...(demo.live?[demo.live]:[])].sort((a,b)=>b.startedAt-a.startedAt);
export const sum = (rows,key) => rows.reduce((total,row)=>total+(row[key]??0),0);
export const latestCost = attempt => attempt?.confirmed ?? attempt?.estimated ?? null;
export const inPeriod = (time, period) => (!period.from || dayKey(time)>=period.from) && (!period.to || dayKey(time)<=period.to);
export function groupActivity(visits, period, now) {
  return days.filter(day=>(!period.from || day>=period.from)&&(!period.to || day<=period.to)).flatMap(day =>
    [9,11,13,15,17].filter(hour=>Date.parse(day+'T'+String(hour).padStart(2,'0')+':00:00+09:00')<=now).map(hour=>{
      const start=Date.parse(day+'T'+String(hour).padStart(2,'0')+':00:00+09:00');
      const current=visits.filter(visit=>visit.startedAt>=start && visit.startedAt<start+7200000);
      return {label:formatDate(start)+' · '+formatTime(start),
        Experiences:current.length, Completed:current.filter(visit=>visit.status==='completed').length,
        'Known cost':current.reduce((total,visit)=>total+(latestCost(visit.attempt)??0),0),
      };
    }));
}

export function csvText(headers, records) {
  const escape = value => {
    const cell=String(value??'');
    const safe=/^[=+\-@\t\r]/.test(cell) ? "'"+cell : cell;
    return '"'+safe.replaceAll('"','""')+'"';
  };
  return [headers,...records].map(row=>row.map(escape).join(',')).join('\r\n');
}
