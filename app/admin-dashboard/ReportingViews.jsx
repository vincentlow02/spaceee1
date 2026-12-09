import { useState } from 'react';
import { ArrowRight, Clock3, Gauge, Layers3, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  apiExportHeaders, apiExportRows, DataTable, Empty, ExportButton, MaterialList, Metric, Pagination,
  RankChart, Section, Select, sessionExportHeaders, sessionExportRows, Status, systemExportHeaders,
  systemExportRows, TrendChart,
} from './DashboardKit';
import {
  duration,exportLimited,formatStamp,generationLatency,groupActivity,inPeriod,latestCost,materialById,materials,money,rooms,
  seconds,statusLabel,sum,utcDayKey,visitEvents,
} from './dashboardData';
import styles from './admin-dashboard.module.css';

const costChartFormat = value => money(value);
const perPage = 8;

export function Analytics({ demo, visits, period, showMatches }) {
  const [showAllMaterials, setShowAllMaterials] = useState(false);
  const [granularity,setGranularity]=useState('day');
  const experiences=visits.filter(visit=>visit.source==='experience');
  const tracked=experiences.filter(visit=>visit.tracked);
  const selected=experiences.filter(visit=>visit.spaceId);
  const finalSelections=experiences.filter(visit=>visit.materials.length===3);
  const journalCohort=demo.real?tracked:experiences;
  const stageRow=(name,count)=>({name,count,total:experiences.length,available:demo.coverage.experience});
  const eventRow=(name,predicate)=>({name,count:journalCohort.filter(predicate).length,total:journalCohort.length,
    available:demo.coverage.events&&journalCohort.length>0});
  const funnel = [
    stageRow('Experience opened',experiences.length),
    stageRow('Space selected',selected.length),
    stageRow('Three materials selected',finalSelections.length),
    stageRow('Generation request recorded',experiences.filter(visit=>visit.generationId||visit.attempt||visitEvents(visit).some(event=>event.type==='generation_requested')).length),
    eventRow('Result published',visit=>demo.real?visitEvents(visit).some(event=>event.type==='result_available'):visit.attempt?.status==='completed'),
    eventRow('Souvenir opened',visit=>visit.qr),
    eventRow('Souvenir save triggered',visit=>visit.saved),
  ];
  const interactions=experiences.flatMap(visit=>visitEvents(visit).filter(event=>event.type!=='trace').map(event=>({visit,event})));
  const adjustments=interactions.flatMap(({event})=>event.type==='materials_changed'?event.slotChanges:[]);
  const measuredSelections=demo.real&&demo.coverage.events;
  const roomCounts = rooms.map(room => ({name:room.name,count:experiences.filter(visit=>visit.spaceId===room.id).length})).sort((a,b)=>b.count-a.count);
  const materialCounts=materials.map(material=>({name:material.name,count:measuredSelections
    ?adjustments.filter(change=>change.to===material.id).length
    :experiences.filter(visit=>visit.materials.includes(material.id)).length})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name));
  const combos = new Map();
  for (const visit of finalSelections) {
    const ids = visit.materials.slice().sort();
    const key = ids.join('|');
    const entry = combos.get(key) ?? {ids,count:0,completed:0};
    entry.count += 1;
    entry.completed += Number(visit.status === 'completed');
    combos.set(key,entry);
  }
  const ranked = Array.from(combos.values()).sort((a,b) => b.count - a.count).slice(0, 8);
  const heatmap = materials.map(material => ({
    ...material, counts:rooms.map(room=>experiences.filter(visit=>visit.spaceId===room.id&&visit.materials.includes(material.id)).length),
  }));
  const maxCount = Math.max(1, ...heatmap.flatMap(material => material.counts));
  const interactionRows=interactions.map(({visit,event})=>[visit.id,event.type??event.kind,event.stage,event.spaceId,
    (event.materials??[]).join(' | '),event.slotChanges?.length?JSON.stringify(event.slotChanges):'',new Date(event.at).toISOString()]);
  const events = demo.events.filter(event => inPeriod(event.at,period));
  const attempts=demo.attempts.filter(attempt=>inPeriod(attempt.startedAt,period));
  const observed = attempts.filter(attempt => attempt.respondedAt != null);
  const ended=experiences.filter(visit=>visit.endedAt!=null);
  const meanDuration=ended.length?ended.reduce((total,visit)=>total+visit.endedAt-visit.startedAt,0)/ended.length:null;
  const measured=experiences.map(generationLatency).filter(value=>value!=null);
  const meanGeneration=measured.length?measured.reduce((total,ms)=>total+ms,0)/measured.length:null;
  const rate=(part,total)=>total?Math.round(100*part/total)+'%':'—';
  return <>
    {demo.real&&!demo.coverage.experience&&<p className={styles.notice}>Exhibition experience records are unavailable. Historical generations remain visible in Experience History.</p>}
    <div className={styles.halfGrid}>
      <Section title="Experience funnel" note={demo.real?'Result and souvenir rates use the '+tracked.length+' experiences with start events.':'Share of all experience starts in the selected period'}>
        <ol className={styles.funnel}>{funnel.map(({name,count,total,available}) => {
          const percent=total?count/total*100:0;
          return <li key={name}><div><span>{name}</span><strong>{available?count:'—'} <small>{available&&total?Math.round(percent)+'%':'—'}</small></strong></div>
            <div className={styles.barTrack}><span style={{width:percent + '%'}} /></div></li>;
        })}</ol>
      </Section>
      <Section title="Usage over time" note="Counts by experience start time · JST" action={<Select label="Interval" value={granularity} onChange={setGranularity} options={[{value:'day',label:'Daily'},{value:'hour',label:'Hourly'}]}/>}>
        <TrendChart data={groupActivity(experiences,period,granularity)} series={['Experiences','Completed']} label="Usage over time" id="analytics" />
        <p className={styles.panelNote}>{demo.coverage.events?interactionRows.length:'—'} interaction events · {duration(meanDuration)} average ended experience · {seconds(observed.length ? sum(observed,'latency') / observed.length : null)} average provider response</p>
        <p className={styles.panelNote}>{seconds(meanGeneration)} average request to published result · {measured.length} measured experiences</p>
        <p className={styles.panelNote}>{rate(ended.filter(visit=>['exited','reset','expired'].includes(visit.status)).length,ended.length)} drop-off among ended experiences · {demo.coverage.events?rate(tracked.filter(visit=>visit.saved).length,tracked.length):'—'} souvenir save-trigger rate in tracked experiences</p>
        <p className={styles.panelNote}>Experiences are anonymous session records. A save-trigger event records the action, while download completion is unverified.</p>
      </Section>
    </div>
    <div className={styles.halfGrid}>
      <Section title="Space preferences" note="Experiences with each space selected"><RankChart data={roomCounts} label="Space preference ranking" /></Section>
      <Section title="Material popularity" note={showAllMaterials?'All 15 registered materials':measuredSelections?'Top six by recorded slot selections':'Top six by final selections'} action={<Button variant="outline" className={styles.smallButton} onClick={() => setShowAllMaterials(current => !current)}>{showAllMaterials ? 'Show top six' : 'Show all 15'}</Button>}>
        <RankChart data={showAllMaterials ? materialCounts : materialCounts.slice(0,6)} label="Material popularity ranking" />
      </Section>
    </div>
    <Section title="Material combinations" note="Top eight sets of three materials. Slot order is preserved in experience details.">
      {ranked.length ? <DataTable headers={['Combination','Experiences','Completed','Completion rate']} label="Material combinations">
        {ranked.map(row => <tr key={row.ids.join('|')}><td><MaterialList ids={row.ids} /></td><td>{row.count}</td><td>{row.completed}</td><td>{Math.round(row.completed / row.count * 100)}%</td></tr>)}
      </DataTable> : <Empty>No sets of three materials in this period.</Empty>}
    </Section>
    <Section title="Space × Material" note="Choose a cell to inspect the matching experiences. Darker cells indicate more selections.">
      <DataTable headers={['Material', ...rooms.map(room => room.name)]} label="Space and material selection counts">
        {heatmap.map(material => <tr key={material.id}><th scope="row">{material.name}</th>
          {material.counts.map((count,index) => <td key={rooms[index].id}>
            <button type="button" className={styles.heatCell} style={{'--heat':count / maxCount}} disabled={!count}
              aria-label={material.name + ' in ' + rooms[index].name + ': ' + count}
              onClick={() => showMatches(rooms[index].id,material.id)}>{count}</button>
          </td>)}
        </tr>)}
      </DataTable>
    </Section>
    <Section title="Research exports" note="CSV files use the selected date range and UTC timestamps.">
      <div className={styles.panelActions}>
        <ExportButton mock={!demo.real} name={demo.real?'sessions':'experiences'} headers={sessionExportHeaders} rows={sessionExportRows(visits)} disabled={exportLimited(demo,'sessions')}>Experiences</ExportButton>
        <ExportButton mock={!demo.real} name={demo.real?'interaction_events':'interactions'} headers={['Experience ID','Event','Stage','Space','Materials','Slot changes','Timestamp (UTC)']} rows={interactionRows} disabled={exportLimited(demo,'interaction_events')}>Interactions</ExportButton>
        <ExportButton mock={!demo.real} name={demo.real?'api_usage':'api-usage'} headers={apiExportHeaders} rows={apiExportRows(attempts)} disabled={exportLimited(demo,'api_usage')}>API usage</ExportButton>
        <ExportButton mock={!demo.real} name={demo.real?'system_events':'system-events'} headers={systemExportHeaders} rows={systemExportRows(events)} disabled={exportLimited(demo,'system_events')}>System events</ExportButton>
      </div>
    </Section>
  </>;
}

function BudgetBar({ label, reserved, limit, note }) {
  if (limit==null) return <p>{label} · Configuration unavailable</p>;
  if (reserved==null) return <p>{label} · {money(limit,3)} configured · Remaining balance unavailable</p>;
  const percent=limit===0?100:Math.min(100,Math.round(reserved/limit*100));
  return <div className={styles.budgetBar}>
    <div><strong>{label}</strong><span>{money(reserved,3)} / {money(limit,3)}</span></div>
    <div className={styles.barTrack} data-over={reserved >= limit} role="progressbar" aria-label={label + ' reserved budget'} aria-valuenow={percent} aria-valuetext={money(reserved,3) + ' reserved of ' + money(limit,3)}><span style={{width:percent+'%'}} /></div>
    <p>{note} · {money(Math.max(0,limit-reserved),3)} remaining</p>
  </div>;
}

export function ApiUsage({ demo, period, openVisit }) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [rawPage, setPage] = useState(0);
  const all=demo.attempts.slice().sort((a,b)=>b.startedAt-a.startedAt);
  const attempts = all.filter(attempt => inPeriod(attempt.startedAt,period));
  const dispatched=attempts.filter(attempt=>attempt.status!=='not_dispatched');
  const complete = attempts.filter(attempt => attempt.status === 'completed').length;
  const failed = attempts.filter(attempt => attempt.status === 'failed').length;
  const unknown = attempts.filter(attempt => attempt.status === 'unknown').length;
  const active = attempts.filter(attempt => ['active','dispatched'].includes(attempt.status)).length;
  const confirmed = attempts.filter(attempt => attempt.confirmed != null);
  const estimated = attempts.filter(attempt => attempt.confirmed == null && attempt.estimated != null);
  const observed = attempts.filter(attempt => attempt.respondedAt != null);
  const average = observed.length ? sum(observed,'latency') / observed.length : null;
  const today=utcDayKey(demo.now);
  const filtered = attempts.filter(attempt => (!status || attempt.status === status) &&
    [attempt.id,attempt.experienceId,attempt.generationId,attempt.provider,attempt.model,attempt.requestId].join(' ').toLowerCase().includes(query.toLowerCase().trim()));
  const page = Math.min(rawPage,Math.max(0,Math.ceil(filtered.length / perPage) - 1));
  const priced=[...confirmed,...estimated];
  const known=priced.length?sum(confirmed,'confirmed')+sum(estimated,'estimated'):null;
  const activity=groupActivity(priced.map(attempt=>({startedAt:attempt.startedAt,attempt})),period);
  const unpriced=dispatched.filter(attempt=>latestCost(attempt)==null);
  const ledgerLimited=demo.limitedSources?.includes('attempts');
  const budgetRows=all.filter(attempt=>attempt.status!=='not_dispatched'&&(!demo.real||attempt.source==='ledger'&&demo.runtime?.startsAt!=null
    && attempt.startedAt>=demo.runtime.startsAt&&attempt.startedAt<demo.runtime.endsAt));
  const windowCosts=budgetRows.map(latestCost).filter(cost=>cost!=null);
  const dayCosts=budgetRows.filter(attempt=>utcDayKey(attempt.startedAt)===today).map(latestCost).filter(cost=>cost!=null);
  const sumKnown=values=>values.length?values.reduce((total,cost)=>total+cost,0):null;
  const completeExperiences=demo.history.filter(visit=>visit.source==='experience'&&visit.status==='completed'&&inPeriod(visit.startedAt,period));
  const completeGenerationIds=new Set(completeExperiences.map(visit=>visit.generationId??visit.attempt?.generationId).filter(Boolean));
  const completeAttempts=all.filter(attempt=>completeGenerationIds.has(attempt.generationId)&&attempt.status!=='not_dispatched');
  const allSuccessPriced=completeExperiences.length>0 && completeAttempts.filter(attempt=>latestCost(attempt)!=null).length===completeAttempts.length
    && completeExperiences.every(visit=>completeAttempts.some(attempt=>attempt.generationId===(visit.generationId??visit.attempt?.generationId)));
  const reserved=rows=>rows.reduce((total,attempt)=>total+Math.max(attempt.reserved??0,attempt.confirmed??0),0);
  const outcomes=[...new Set(attempts.map(attempt=>attempt.status))];
  const groups=new Map();
  for (const attempt of dispatched) {
    const key=(attempt.provider??'Unrecorded')+' / '+(attempt.model??'Unrecorded');
    const rows=groups.get(key)??[];
    rows.push(attempt);
    groups.set(key,rows);
  }
  return <>
    <div className={styles.metrics}>
      <Metric title="Recorded provider requests" value={demo.coverage.ledger||dispatched.length?dispatched.length:'—'} caption={complete + ' completed · ' + failed + ' failed'} icon={Layers3} />
      <Metric title="Success rate" value={dispatched.length ? Math.round(complete / dispatched.length * 100) + '%' : '—'} caption={unknown + ' unknown · ' + active + ' in progress · recorded requests'} icon={Gauge} />
      <Metric title="Average response" value={seconds(average)} caption="Attempts with a provider response" icon={Clock3} />
      <Metric title="Known cost" value={money(known)} caption={money(confirmed.length?sum(confirmed,'confirmed'):null)+' confirmed · '+money(estimated.length?sum(estimated,'estimated'):null)+' estimated'} icon={Wallet} />
    </div>
    <div className={styles.overviewGrid}>
      <Section title="Known cost over time" note="Confirmed plus estimated cost by dispatch time · USD">
        <TrendChart data={activity} series={['Known cost']} label="Provider spend over time" id="spend" format={costChartFormat} />
        <p className={styles.panelNote}>{unpriced.length} recorded requests have unknown costs. {unpriced.some(attempt=>attempt.reserved!=null)?money(sum(unpriced,'reserved'),3)+' recorded reservation exposure.':'No exposure amount is recorded.'}</p>
      </Section>
      <Section title="Admission budget" note="Current installation · independent of the report filter" action={<a href="#settings" className={styles.textLink}>{demo.real?'View limits':'Edit limits'} <ArrowRight size={14} /></a>}>
        <div className={styles.budgetBody}>
          <BudgetBar label="Daily limit" reserved={ledgerLimited?null:reserved(budgetRows.filter(attempt=>utcDayKey(attempt.startedAt)===today))} limit={demo.coverage.ledger?demo.limits?.daily:null} note={'UTC window · '+today} />
          <BudgetBar label="Exhibition limit" reserved={ledgerLimited?null:reserved(budgetRows)} limit={demo.coverage.ledger?demo.limits?.total:null} note="Includes reserved amounts for unknown requests" />
          <p>Known today · {money(ledgerLimited?null:sumKnown(dayCosts),3)}<br/>Known in exhibition window · {money(ledgerLimited?null:sumKnown(windowCosts),3)}<br/>
            Mean per completed experience · {money(allSuccessPriced?sumKnown(completeAttempts.map(latestCost))/completeExperiences.length:null,3)}</p>
        </div>
      </Section>
    </div>
    <Section title="Provider and model" note={demo.real?'Admission ledger and recorded provider traces':'Illustrative rates and provider-reported usage for this simulation'}>
      <DataTable headers={['Provider','Model','Requests','Reported images','Failure rate','Average response','Known cost']} label="Provider and model summary">
        {[...groups].map(([key,rows])=>{
          const response=rows.filter(row=>row.respondedAt!=null);
          const costs=rows.map(latestCost).filter(cost=>cost!=null);
          return <tr key={key}><td>{rows[0].provider??'—'}</td><td className={styles.identifier}>{rows[0].model??'—'}</td><td>{rows.length}</td>
            <td>{rows.some(row=>row.reportedImages!=null)?sum(rows,'reportedImages'):'—'}</td><td>{Math.round(rows.filter(row=>row.status==='failed').length/rows.length*100)}%</td>
            <td>{seconds(response.length?sum(response,'latency')/response.length:null)}</td><td>{money(costs.length?costs.reduce((a,b)=>a+b,0):null)}</td></tr>;
        })}
      </DataTable>
      {!attempts.length && <Empty>No provider usage in this period.</Empty>}
    </Section>
    <Section title="API attempts" note={filtered.length + ' matching records · cost in USD'} action={<ExportButton mock={!demo.real} name={demo.real?'api_usage':'api-usage'} headers={apiExportHeaders} rows={apiExportRows(filtered)} disabled={exportLimited(demo,'api_usage')} />}>
      <div className={styles.filters}>
        <label className={styles.field}><span>Search attempts</span><Input type="search" value={query} onChange={event => {setQuery(event.target.value);setPage(0);}} placeholder="ID, provider or model" /></label>
        <Select label="Outcome" value={status} onChange={value => {setStatus(value);setPage(0);}} options={[{value:'',label:'All outcomes'}, ...outcomes.map(value=>({value,label:statusLabel[value]??value}))]} />
      </div>
      {filtered.length ? <DataTable headers={['Attempt','Experience','Dispatched · JST','Outcome','Latency','Estimated','Confirmed','Reserved','Details']} label="API attempt ledger">{filtered.slice(page * perPage,(page + 1) * perPage).map(attempt => <tr key={attempt.id}>
        <td className={styles.identifier} title={attempt.id}>{attempt.id.length>16?attempt.id.slice(0,8)+'…':attempt.id}</td><td title={attempt.experienceId??undefined}>{attempt.experienceId?.slice(0,8)??'—'}</td><td>{formatStamp(attempt.startedAt)}</td><td><Status value={attempt.status} /></td><td>{seconds(attempt.latency)}</td>
        <td>{money(attempt.estimated,3)}</td><td>{money(attempt.confirmed,3)}</td><td>{money(attempt.reserved,3)}</td>
        <td><Button variant="ghost" className={styles.iconButton} onClick={()=>openVisit(attempt.experienceId??attempt.generationId,attempt.id)} aria-label={'View '+attempt.id}><ArrowRight /></Button></td>
      </tr>)}</DataTable> : <Empty>No API attempts match these filters.</Empty>}
      <Pagination count={filtered.length} perPage={perPage} page={page} onChange={setPage} />
    </Section>
  </>;
}
