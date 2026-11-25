import { useState } from 'react';
import Image from 'next/image';
import {
  Activity, ArrowRight, CircleCheck, Clock3, Database, Fingerprint, Radio, ScanLine, Wallet, Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  asOptions, AttemptDetails, Card, DataTable, Definitions, Empty, ExportButton, MaterialList,
  Metric, Pagination, SavedArtwork, Section, Select, sessionExportHeaders, sessionExportRows, Status,
  systemExportHeaders, systemExportRows, TrendChart,
} from './DashboardKit';
import {
  duration, exportLimited, formatStamp, groupActivity, inPeriod, latestCost, materialById, materials, money,
  roomById, rooms, stageLabel, statusLabel, visitEvents,
} from './dashboardData';
import SelectedMaterialSamples from '@/components/SelectedMaterialSamples';
import styles from './admin-dashboard.module.css';

const perPage = 8;
const percent = (part, total) => total ? Math.round((part / total) * 100) + '%' : '—';
const sessionHeaders = ['Record', 'Started · JST', 'Space', 'Materials', 'Outcome', 'Duration', 'API cost', 'Details'];
const visitDuration=(visit,now)=>visit.endedAt!=null||visit.status==='active'&&(!visit.expiresAt||visit.expiresAt>now)
  ? (visit.endedAt??now)-visit.startedAt : null;

function VisitsTable({ visits, now, openVisit }) {
  if (!visits.length) return <Empty>No experiences match these filters.</Empty>;
  return <DataTable headers={sessionHeaders} label="Experience records">
    {visits.map(visit => <tr key={visit.id}>
      <td><span className={styles.identifier} title={visit.id}>{visit.id.length>16?visit.id.slice(0,8)+'…'+visit.id.slice(-4):visit.id}</span>
        {visit.source==='generation'&&<p className={styles.cellNote}>Generation record</p>}</td>
      <td>{formatStamp(visit.startedAt)}</td>
      <td>{roomById[visit.spaceId]?.name ?? '—'}</td>
      <td><MaterialList ids={visit.materials} /></td>
      <td><Status value={visit.status} /></td>
      <td>{duration(visitDuration(visit,now))}</td>
      <td>{latestCost(visit.attempt) == null && visit.attempt ? 'Unknown' : money(latestCost(visit.attempt), 3)}</td>
      <td><Button variant="ghost" className={styles.iconButton} onClick={() => openVisit(visit.id)} aria-label={'View ' + visit.id}><ArrowRight size={16} /></Button></td>
    </tr>)}
  </DataTable>;
}

export function Overview({ demo, visits, period, openVisit }) {
  const experiences=visits.filter(visit=>visit.source==='experience');
  const ended = experiences.filter(visit => visit.endedAt);
  const completed = ended.filter(visit => visit.status === 'completed').length;
  const failed = ended.filter(visit => visit.status === 'failed').length;
  const attempts = demo.attempts.filter(attempt=>attempt.status!=='not_dispatched'&&inPeriod(attempt.startedAt,period));
  const priced=attempts.filter(attempt=>latestCost(attempt)!=null);
  const known = priced.length?priced.reduce((total, attempt) => total + latestCost(attempt), 0):null;
  const linked=new Set(experiences.map(visit=>visit.generationId).filter(Boolean));
  const experienceAttempts=demo.attempts.filter(attempt=>linked.has(attempt.generationId)&&attempt.status!=='not_dispatched');
  const experienceCost=experienceAttempts.some(attempt=>latestCost(attempt)==null)?null:experienceAttempts.reduce((total,attempt)=>total+latestCost(attempt),0);
  const healthy = demo.devices.filter(device => device.status === 'online').length;
  const messages = { running: 'The exhibition is running.', paused: 'Generation is paused.', stopped: 'The exhibition is stopped.',unknown:'Exhibition status unavailable.' };
  return <>
    <section className={styles.hero}>
      <Image src="/images/space-bases/tea-room-furnished-v1.png" alt="" fill sizes="(max-width: 750px) 100vw, 65vw" unoptimized priority />
      <div className={styles.heroVeil} />
      <div className={styles.heroBody}>
        <div className={styles.heroStatus}><Radio size={14} /> EXHIBITION <span>·</span> {statusLabel[demo.mode]}</div>
        <h2>{messages[demo.mode]}</h2>
        <p>{demo.real?(demo.session?'Installation session found':'Installation session unavailable'):healthy+' of '+demo.devices.length+' systems online'}
          <span> · </span>{demo.live?'Experience active':'No active experience recorded'}</p>
        <Button asChild variant="outline" className={styles.heroButton}><a href="#live-experience">Open live experience <ArrowRight /></a></Button>
      </div>
    </section>
    <div className={styles.metrics}>
      <Metric title="Total experiences" value={demo.coverage.experience?experiences.length:'—'} caption={demo.coverage.experience?ended.length+' ended · '+(experiences.length-ended.length)+' without an end record':'Experience table unavailable · '+visits.length+' generation records'} icon={Fingerprint} />
      <Metric title="Completion rate" value={percent(completed, ended.length)} caption={completed + ' completed · ' + failed + ' failed'} icon={CircleCheck} />
      <Metric title="Average duration" value={duration(ended.length ? ended.reduce((total, visit) => total + visit.endedAt - visit.startedAt, 0) / ended.length : null)} caption="Ended experiences only" icon={Clock3} />
      <Metric title="Known API cost" value={money(known)} caption={(demo.coverage.ledger||attempts.length?attempts.length:'—')+' recorded requests · '+(experiences.length&&experienceCost!=null&&demo.coverage.ledger?money(experienceCost/experiences.length,3):'—')+' per experience'} icon={Wallet} />
    </div>
    <div className={styles.overviewGrid}>
      <Section title="Experience activity" note="Starts and completed outcomes by start time · JST">
        <TrendChart data={groupActivity(experiences,period)} series={['Experiences','Completed']} label="Experience activity over time" id="visits" />
      </Section>
      <Section title="System status" note={demo.real?'Latest recorded evidence':'Latest simulated health checks'} action={<a className={styles.textLink} href="#system-health">View health <ArrowRight size={14} /></a>}>
        <ul className={styles.healthList}>
          {demo.devices.slice(0, 5).map(device => <li key={device.id}><span>{device.name}</span><Status value={device.status} /></li>)}
        </ul>
      </Section>
    </div>
    <Section title="Recent records" note="Latest experiences and separately labeled historical generations" action={<a className={styles.textLink} href="#experience-history">View history <ArrowRight size={14} /></a>}>
      <VisitsTable visits={visits.slice(0, 5)} now={demo.now} openVisit={openVisit} />
    </Section>
  </>;
}

const stages = ['selection','materials','generation','result'];
export function LiveExperience({ demo, dispatch, openVisit }) {
  const visit = demo.live;
  if (!visit && demo.real) return <Section title="Installation snapshot" note={demo.coverage.experience?'No active experience is recorded.':'Experience tracking is unavailable in this database.'}>
    {demo.session ? <div className={styles.panelBody}><Definitions rows={[
      ['Device session',demo.session.id],['Last state write · JST',formatStamp(demo.session.updatedAt)],['Stage',stageLabel[demo.session.stage]],
      ['Generation state',demo.session.generationStatus],['Generation ID',demo.session.generationId],['Selected space',roomById[demo.session.spaceId]?.name],
    ]}/><MaterialList ids={demo.session.materials}/></div> : <Empty>No installation session found.</Empty>}
  </Section>;
  if (!visit) return <Section title="No active experience" note="Installation 01 · session SESSION-01">
    <Empty>There is no current visitor in the mock installation.</Empty>
    <div className={styles.panelActions}><Button disabled={demo.mode !== 'running'} onClick={() => dispatch({ kind:'start' })}>Start mock experience <ArrowRight /></Button></div>
    {demo.mode !== 'running' && <p className={styles.panelNote}>Resume the mock installation in Settings before starting an experience.</p>}
  </Section>;
  const room = roomById[visit.spaceId];
  const slots=demo.session?.experienceId===visit.id&&demo.session.slots ? demo.session.slots : visit.materials;
  const events = visitEvents(visit).slice().reverse();
  const current = stages.indexOf(visit.stage);
  const lockMessage = demo.events[0]?.source === 'Guardian' && demo.events[0]?.at === demo.now ? demo.events[0].detail : null;
  return <>
    <div className={styles.metrics}>
      <Metric title="Active experience" value={visit.id.length>16?visit.id.slice(0,8)+'…'+visit.id.slice(-4):visit.id} caption={demo.real?visit.id:'Paired session SESSION-01'} icon={Fingerprint} />
      <Metric title="Current stage" value={stageLabel[visit.stage]} caption={'Started ' + formatStamp(visit.startedAt)} icon={Activity} />
      <Metric title="Elapsed time" value={duration(demo.now - visit.startedAt)} caption={demo.real?'At last successful read':'Simulated clock'} icon={Clock3} />
      <Metric title="Known API cost" value={money(latestCost(visit.attempt), 3)} caption={visit.attempt ? money(visit.attempt.reserved, 3) + ' admission reserved' : 'No provider request so far'} icon={Wallet} />
    </div>
    <div className={styles.overviewGrid}>
      <Section title={room?.name ?? 'Space selection'} note="Current visitor snapshot" action={<Status value={visit.status} />}>
        {visit.sourceImageUrl||visit.previewImageUrl ? <SavedArtwork key={visit.sourceImageUrl??visit.previewImageUrl} className={styles.liveImage}
          url={visit.sourceImageUrl??visit.previewImageUrl} alt={visit.sourceImageUrl?'Saved generated result':'Temporary generated preview'}/>
          :demo.real&&visit.stage==='result'? <Empty>No verified image is available to display.</Empty>
          :room && <div className={styles.liveImage}><Image src={visit.stage==='result'&&visit.mockResult?visit.mockResult:room.image} fill sizes="(max-width: 720px) 100vw, 640px" alt={room.name+' reference'} unoptimized /></div>}
        <div className={styles.panelBody}>
          <h3>Selected materials <span>{visit.materials.length} / 3</span></h3>
          {demo.real && visit.materials.length>0 ? <SelectedMaterialSamples showNames entries={slots.flatMap((materialId,index)=>materialId?[{materialId,position:index+1}]:[])} />:<MaterialList ids={visit.materials}/>}
          {demo.real&&<p>{visit.tracked?events.filter(event=>event.type==='materials_changed').reduce((total,event)=>total+event.slotChanges.length,0)+' recorded slot adjustments':'Material adjustment history unavailable'}</p>}
        </div>
      </Section>
      <Section title="Experience progress" note={demo.real?'Current stage from the experience record.':'Advance the local simulation to review each stage.'}>
        <ol className={styles.steps}>{stages.map((stage, index) => <li key={stage} data-step={index < current ? 'done' : index === current ? 'current' : 'next'}>
          <span>{index < current ? <CircleCheck size={16} /> : index + 1}</span>{stageLabel[stage]}
        </li>)}</ol>
        {!demo.real&&lockMessage && <p className={styles.panelNote} role="status">{lockMessage}</p>}
        {!demo.real&&<div className={styles.panelActions}><Button onClick={() => dispatch({ kind:'advance' })}>{visit.stage === 'result' ? 'Finish mock experience' : 'Advance mock stage'}<ArrowRight /></Button></div>}
      </Section>
    </div>
    <div className={styles.halfGrid}>
      <Section title="Provider task" note="Attempt and generation identifiers" action={<Button variant="outline" className={styles.smallButton} onClick={() => openVisit(visit.id)}>View detail</Button>}>
        <div className={styles.panelBody}><AttemptDetails attempt={visit.attempt} /></div>
      </Section>
      <Section title="Live timeline" note="Newest activity first">
        <div className={styles.panelBody}><ul className={styles.eventList}>{events.map(event => <li key={event.id??event.kind}><span>{event.kind}</span><time>{formatStamp(event.at)}</time></li>)}</ul></div>
      </Section>
    </div>
  </>;
}

const orderOptions = [
  { value:'recent', label:'Newest first' }, { value:'old', label:'Oldest first' }, { value:'duration', label:'Longest duration' },
];
export const historyDefaults = { query:'', space:'', material:'', status:'', order:'recent',source:'' };
export function History({ demo, visits, filters, setFilters, openVisit }) {
  const [rawPage, setPage] = useState(0);
  const query = filters.query.trim().toLowerCase();
  const filtered = visits.filter(visit =>
    (!filters.source||filters.source===visit.source) && (!filters.space || filters.space === visit.spaceId) &&
    (!filters.material || visit.materials.includes(filters.material)) &&
    (!filters.status || filters.status === visit.status) &&
    (!query || [visit.id,visit.generationId,visit.attempt?.id,roomById[visit.spaceId]?.name,...visit.materials.map(id=>materialById[id]?.name)].join(' ').toLowerCase().includes(query)));
  if (filters.order === 'old') filtered.reverse();
  if (filters.order === 'duration') filtered.sort((a,b) => (visitDuration(b,demo.now)??-1)-(visitDuration(a,demo.now)??-1));
  const page = Math.min(rawPage, Math.max(0, Math.ceil(filtered.length / perPage) - 1));
  function update(key, value) {
    setPage(0);
    setFilters(previous => ({ ...previous, [key]:value }));
  }
  return <Section title="Experience records" note={filtered.length+' matching records · newest first by default'} action={<ExportButton mock={!demo.real} name={demo.real?'sessions':'experiences'} headers={sessionExportHeaders} rows={sessionExportRows(filtered)} disabled={exportLimited(demo,'sessions')} />}>
    <div className={styles.filters}>
      <label className={styles.field}><span>Search experiences</span><Input type="search" placeholder="ID, space or material" value={filters.query} onChange={event => update('query', event.target.value)} /></label>
      <Select label="Space" value={filters.space} onChange={value => update('space',value)} options={[{value:'',label:'All spaces'}, ...asOptions(rooms)]} />
      <Select label="Material" value={filters.material} onChange={value => update('material',value)} options={[{value:'',label:'All materials'}, ...asOptions(materials)]} />
      {demo.real&&<Select label="Record type" value={filters.source} onChange={value=>update('source',value)} options={[{value:'',label:'All records'},{value:'experience',label:'Exhibitions'},{value:'generation',label:'Generations'}]}/>}
      <Select label="Outcome" value={filters.status} onChange={value => update('status',value)} options={[{value:'',label:'All outcomes'}, ...[...new Set(visits.map(visit=>visit.status))].map(value => ({value,label:statusLabel[value]??value}))]} />
      <Select label="Order" value={filters.order} onChange={value => update('order',value)} options={orderOptions} />
      <Button variant="ghost" className={styles.smallButton} onClick={() => { setFilters(historyDefaults); setPage(0); }}>Clear filters</Button>
    </div>
    <VisitsTable visits={filtered.slice(page * perPage, (page + 1) * perPage)} now={demo.now} openVisit={openVisit} />
    <Pagination page={page} count={filtered.length} perPage={perPage} onChange={setPage} />
  </Section>;
}

const symbols = { camera:ScanLine, model:Zap, backend:Radio, storage:Database };
export function SystemHealth({ demo, period }) {
  const [healthFilter, setHealthFilter] = useState('');
  const [eventType, setEventType] = useState('');
  const [query, setQuery] = useState('');
  const matches=(device,value)=>device.status===value||value==='unverified'&&device.status==='unknown';
  const devices = demo.devices.filter(device => !healthFilter || matches(device,healthFilter));
  const states=demo.real?['healthy','degraded','disconnected','stale','unverified']:['online','stale','offline','unverified'];
  const events = demo.events.filter(event => inPeriod(event.at,period) && (!eventType || event.type === eventType) &&
    (event.source + ' ' + event.message + ' ' + event.detail).toLowerCase().includes(query.toLowerCase().trim()));
  return <>
    <div className={styles.metrics}>{states.map(value => <Metric key={value} title={statusLabel[value]} value={demo.devices.filter(device=>matches(device,value)).length} caption={{online:'Healthy heartbeat',healthy:'Fresh healthy heartbeat',degraded:'Reported degraded',disconnected:'Authorization or connection lost',stale:'Last check overdue',offline:'Disconnected or revoked',unverified:'No recent evidence'}[value]} icon={Activity} />)}</div>
    <Section title="Devices & modules" note={demo.real?'Current evidence and last observed time':'Current installation health · simulated heartbeat and latency'} action={<a className={styles.textLink} href="#settings">Manage devices <ArrowRight size={14} /></a>}>
      <div className={styles.filters}><Select label="Health" value={healthFilter} onChange={setHealthFilter} options={[{value:'',label:'All health states'}, ...(demo.real?[...states,'paired','observed']:states).map(value => ({value,label:statusLabel[value]}))]} /></div>
      <div className={styles.deviceGrid}>{devices.map(device => {
        const Icon = symbols[device.id] ?? Radio;
        return <Card key={device.id} className={styles.deviceCard}>
          <div><div className={styles.tileIcon}><Icon size={18} /></div><Status value={device.status} /></div>
          <h3>{device.name}</h3><p>{device.platform}</p>
          <Definitions rows={[[ 'Last check', device.seen == null ? '—' : duration(demo.now - device.seen) + ' ago' ],[ 'Latency', device.latency == null ? '—' : device.latency + ' ms' ]]} />
        </Card>;
      })}</div>
      {!devices.length && <Empty>No devices match this state.</Empty>}
    </Section>
    <Section title="System events" note={demo.real?'Recorded errors and administrator actions':'Guardian, device recovery and mock administrator actions'} action={<ExportButton mock={!demo.real} name={demo.real?'system_events':'system-events'} headers={systemExportHeaders} rows={systemExportRows(events)} disabled={exportLimited(demo,'system_events')} />}>
      <div className={styles.filters}>
        <label className={styles.field}><span>Search events</span><Input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Source or event" /></label>
        <Select label="Event type" value={eventType} onChange={setEventType} options={[{value:'',label:'All event types'}, ...['Info','Warning','Error','Recovery','Control'].map(value => ({value,label:value}))]} />
      </div>
      {events.length ? <DataTable headers={['Time · JST','Source','Type','Event']} label="System event log">{events.map(event => <tr key={event.id}>
        <td>{formatStamp(event.at)}</td><td>{event.source}</td><td><Status value={event.type} /></td>
        <td><strong>{event.message}</strong><p className={styles.cellNote}>{event.detail}</p></td>
      </tr>)}</DataTable> : <Empty>No system events match these filters.</Empty>}
    </Section>
  </>;
}
