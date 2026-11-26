import { SPACE_TYPES } from '@/features/exploration/spaceTypes';
import { getGenerationCandidateMaterials } from '@/lib/materials/materials';

export const rooms = SPACE_TYPES.map(({id,name,image}) => ({id,name,image}));
export const materials = getGenerationCandidateMaterials().map(({id,name}) => ({id,name}));
export const roomById = Object.fromEntries(rooms.map(room => [room.id,room]));
export const materialById = Object.fromEntries(materials.map(material => [material.id,material]));
export const statusLabel = {
  active:'In progress', completed:'Completed', failed:'Failed', exited:'Exited', reset:'Reset', expired:'Expired',
  saved:'Saved', save_failed:'Save failed', image_generated:'Image generated', needs_review:'Needs review',
  running:'Running', paused:'Paused', stopped:'Stopped', unknown:'Unknown', not_dispatched:'Not dispatched',
  online:'Online', stale:'Stale', offline:'Offline', unverified:'Unknown', paired:'Paired', observed:'Observed',
  healthy:'Healthy',degraded:'Degraded',disconnected:'Disconnected',
  recorded:'Recorded', dispatched:'Dispatched',
};
export const stageLabel = {selection:'Space selection', materials:'Material selection', generation:'Generation', result:'Result', ended:'End of experience'};
const format = options => new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Tokyo',...options});
const timeFormat = format({hour:'2-digit',minute:'2-digit'});
const dateFormat = format({day:'2-digit',month:'short'});
export const formatTime = time => time == null ? '—' : timeFormat.format(time);
export const formatDate = time => time == null ? '—' : dateFormat.format(time);
export const formatStamp = time => time == null ? '—' : formatDate(time) + ', ' + formatTime(time);
export const dayKey = time => new Date(time + 9*3600000).toISOString().slice(0,10);
export const utcDayKey = time => new Date(time).toISOString().slice(0,10);
export const inPeriod = (time,period) => (!period.from || dayKey(time)>=period.from) && (!period.to || dayKey(time)<=period.to);
export const money = (value, places=2) => value == null ? '—' : '$' + value.toFixed(places);
export const seconds = value => value == null ? '—' : Math.round(value/1000) + ' s';
export const sum = (rows,key) => rows.reduce((total,row) => total+(row[key]??0),0);
export const latestCost = attempt => attempt?.confirmed ?? attempt?.estimated ?? null;
const exportSources={
  sessions:['experiences','versions','jobs','events','attempts','traces'],
  interaction_events:['experiences','events'],
  api_usage:['attempts','traces'],
  system_events:['events','traces'],
};
export const exportLimited=(dashboard,name)=>[...(dashboard.limitedSources??[]),...(dashboard.unavailableSources??[])]
  .some(source=>exportSources[name].includes(source));
export function duration(milliseconds) {
  if (milliseconds == null) return '—';
  const s = Math.max(0,Math.floor(milliseconds/1000));
  return s < 60 ? s+'s' : Math.floor(s/60)+'m '+String(s%60).padStart(2,'0')+'s';
}
export const allVisits = data => [...data.history,...(data.live?[data.live]:[])].sort((a,b)=>b.startedAt-a.startedAt);

export function dateOptions(data) {
  return [...new Set([...allVisits(data).map(entry=>entry.startedAt),
    ...(data.attempts ?? []).map(entry=>entry.startedAt),...data.events.map(entry=>entry.at)].map(dayKey))].sort();
}

export function groupActivity(records,period,granularity) {
  const bins = new Map();
  for (const record of records) {
    if (!inPeriod(record.startedAt,period)) continue;
    const hour = granularity==='hour' || (granularity!=='day' && period.from && period.from===period.to);
    const timestamp = hour ? Math.floor(record.startedAt/3600000)*3600000 : Date.parse(dayKey(record.startedAt)+'T00:00:00+09:00');
    const bin = bins.get(timestamp) ?? {label:formatDate(timestamp)+(hour?' · '+formatTime(timestamp):''), Experiences:0, Completed:0, 'Known cost':0};
    bin.Experiences += 1;
    bin.Completed += Number(record.status==='completed');
    bin['Known cost'] += latestCost(record.attempt) ?? 0;
    bins.set(timestamp,bin);
  }
  return [...bins.entries()].sort(([a],[b])=>a-b).map(([,bin])=>bin);
}

export function csvText(headers,records) {
  return [headers,...records].map(row=>row.map(value=>{
    const cell=String(value??'');
    const safe=/^[=+\-@\t\r]/.test(cell) ? "'"+cell : cell;
    return '"'+safe.replaceAll('"','""')+'"';
  }).join(',')).join('\r\n');
}

export function visitEvents(record) {
  return record.timeline ?? [];
}

export function generationLatency(record) {
  if (!record.generationId) return null;
  const events=visitEvents(record).filter(event=>event.generationId===record.generationId);
  const start=events.find(event=>event.type==='generation_requested')?.at;
  const result=events.find(event=>event.type==='result_available')?.at;
  return start!=null&&result!=null&&result>=start ? result-start : null;
}
