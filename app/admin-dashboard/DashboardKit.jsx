import { useId, useState } from 'react';
import Image from 'next/image';
import { ArrowDownToLine, ChevronLeft, ChevronRight, Inbox } from 'lucide-react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import {
  csvText, duration, formatStamp, generationLatency, latestCost, materialById, money, roomById, stageLabel,
  statusLabel, visitEvents,
} from './dashboardData';
import styles from './admin-dashboard.module.css';

// Card and table structure adapted from shadcn/ui (MIT, components/ui/shadcn-LICENSE.md).
export function Card({ children, className = '' }) {
  return <section data-slot="card" className={styles.card + ' ' + className}>{children}</section>;
}

export function Section({ title, note, action, children, className }) {
  return <Card className={className}>
    <header className={styles.cardHeader}>
      <div><h2>{title}</h2>{note && <p>{note}</p>}</div>
      {action}
    </header>
    {children}
  </Card>;
}

export function Status({ value }) {
  return <span className={styles.status} data-value={value}><i />{statusLabel[value] ?? value}</span>;
}

export function Metric({ title, value, caption, icon: Icon }) {
  return <Card className={styles.metric}>
    <div><span>{title}</span>{Icon && <Icon size={17} aria-hidden="true" />}</div>
    <strong>{value}</strong>
    <p>{caption}</p>
  </Card>;
}

export function Empty({ children = 'No data matches this view.' }) {
  return <div className={styles.empty}><Inbox size={22} /> <span>{children}</span></div>;
}

export function Select({ label, value, onChange, options, className = '' }) {
  const id = useId();
  return <div className={styles.field + ' ' + className}>
    <label htmlFor={id}>{label}</label>
    <select id={id} value={value} onChange={event => onChange(event.target.value)}>
      {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  </div>;
}

export function DataTable({ headers, children, label }) {
  return <div data-slot="table-container" className={styles.tableScroll} role="region" aria-label={label} tabIndex={0}>
    <table data-slot="table" className={styles.table}>
      <thead><tr>{headers.map(header => <th scope="col" key={header}>{header}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>;
}

export function Pagination({ page, count, perPage, onChange }) {
  if (!count) return null;
  const totalPages = Math.ceil(count / perPage);
  return <div className={styles.pagination}>
    <span>{page * perPage + 1}–{Math.min((page + 1) * perPage, count)} of {count}</span>
    <div>
      <Button variant="outline" disabled={page === 0} onClick={() => onChange(page - 1)} aria-label="Previous page"><ChevronLeft /></Button>
      <Button variant="outline" disabled={page + 1 === totalPages} onClick={() => onChange(page + 1)} aria-label="Next page"><ChevronRight /></Button>
    </div>
  </div>;
}

export function ExportButton({ name, headers, rows, children = 'Export CSV', mock = false, disabled = false }) {
  function download() {
    const csv = new Blob(['\ufeff', csvText(headers, rows)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(csv);
    const link = document.createElement('a');
    link.href = url;
    link.download = (mock?'spaceee-mock-':'') + name + '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <Button className={styles.smallButton} variant="outline" disabled={disabled||!rows.length} onClick={download}><ArrowDownToLine />{children}</Button>;
}

const palette = ['#39735e', '#98b9a8'];
export function TrendChart({ data, series, label, id, format = value => value }) {
  if (!data.length) return <Empty />;
  return <figure className={styles.chart} aria-label={label}>
    <div className={styles.legend}>
      {series.map((name, index) => <span key={name}><i style={{ background: palette[index] }} />{name}</span>)}
    </div>
    <div className={styles.chartFrame}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 430, height: 200 }}>
        <AreaChart data={data} margin={{ top: 10, right: 17, bottom: 0, left: 0 }}>
          <defs>{series.map((name, index) => <linearGradient key={name} id={id + index} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={palette[index]} stopOpacity={index ? 0.30 : 0.24} />
            <stop offset="100%" stopColor={palette[index]} stopOpacity={0.03} />
          </linearGradient>)}</defs>
          <CartesianGrid vertical={false} stroke="#ebeee9" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: '#606c64', fontSize: 11 }} minTickGap={24} tickMargin={10} />
          <YAxis allowDecimals={id === 'spend'} width={48} tickLine={false} axisLine={false} tick={{ fill: '#606c64', fontSize: 11 }} tickFormatter={format} />
          <Tooltip formatter={format} contentStyle={{ borderColor: '#e0e6df', borderRadius: 10, fontSize: 12 }} />
          {series.map((name, index) => <Area key={name} type="monotone" dataKey={name} stroke={palette[index]} strokeWidth={2} fill={'url(#' + id + index + ')'} isAnimationActive={false} dot={data.length===1} />)}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  </figure>;
}

export function RankChart({ data, label }) {
  if (!data.some(row => row.count)) return <Empty />;
  return <figure className={styles.rankChart} data-expanded={data.length > 6} aria-label={label}>
    <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 380, height: 238 }}>
      <BarChart data={data} layout="vertical" margin={{ top: 3, right: 17, bottom: 0, left: 0 }}>
        <CartesianGrid horizontal={false} stroke="#edf0ed" />
        <XAxis type="number" allowDecimals={false} tick={{ fill: '#606c64', fontSize: 11 }} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="name" width={118} tick={{ fill: '#4b5750', fontSize: 11 }} axisLine={false} tickLine={false} />
        <Tooltip cursor={{ fill: '#f0f4ef' }} contentStyle={{ borderColor: '#e0e6df', borderRadius: 10, fontSize: 12 }} />
        <Bar dataKey="count" name="Selections" fill="#598571" radius={[0, 4, 4, 0]} maxBarSize={17} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  </figure>;
}

export function MaterialList({ ids }) {
  if (!ids.length) return <span className={styles.muted}>No materials selected</span>;
  return <div className={styles.chips}>{ids.map(id => <span key={id}>{materialById[id]?.name ?? id}</span>)}</div>;
}

export function Definitions({ rows }) {
  return <dl className={styles.definitions}>{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value ?? '—'}</dd></div>)}</dl>;
}

export function AttemptDetails({ attempt }) {
  if (!attempt) return <Empty>No provider attempt was made.</Empty>;
  return <Definitions rows={[
    ['API attempt', attempt.id], ['Generation ID', attempt.generationId],
    ['Provider', attempt.provider], ['Model', attempt.model],
    ['Provider request ID', attempt.requestId], ['Outcome', <Status key="outcome" value={attempt.status} />],
    ['Dispatched (JST)', formatStamp(attempt.startedAt)], ['Response (JST)', formatStamp(attempt.respondedAt)],
    ['Recorded latency', duration(attempt.latency)], ['Reported image count', attempt.reportedImages],
    ['Input tokens',attempt.inputTokens],['Output tokens',attempt.outputTokens],['Reasoning tokens',attempt.reasoningTokens],
    ['Estimated cost', money(attempt.estimated, 3)],
    ['Confirmed cost', money(attempt.confirmed, 3)], ['Admission reserved', money(attempt.reserved, 3)],
    ['Cost status', attempt.status==='not_dispatched'?'Not applicable':attempt.confirmed != null ? 'Confirmed' : attempt.estimated != null ? 'Estimated' : 'Unknown'],
    ['Evidence',attempt.source==='trace'?'Provider trace':attempt.source==='ledger'?'Admission ledger':null],
    ['Error', attempt.error],
  ]} />;
}

export function SavedArtwork({url,className,alt}) {
  const [failed,setFailed]=useState(false);
  return failed?<Empty>The image could not be loaded.</Empty>:<div className={className} data-artifact>
    <Image src={url} alt={alt} fill sizes="(max-width: 720px) 100vw, 640px" unoptimized onError={()=>setFailed(true)}/>
  </div>;
}

export function VisitDialog({ visit, attempt, now, onClose, triggerRef, mock }) {
  const room = roomById[visit?.spaceId];
  const events = visit ? visitEvents(visit, now).slice().reverse() : [];
  return <Dialog open={Boolean(visit)} onOpenChange={open => { if (!open) onClose(); }}>
    {visit && <DialogContent className={styles.dialog} lang="en" onCloseAutoFocus={event => {
      if (triggerRef.current?.isConnected) {
        event.preventDefault();
        triggerRef.current.focus();
      }
    }}>
      <DialogTitle className={styles.dialogTitle}>{visit.id} · {room?.name ?? 'Space unselected'}</DialogTitle>
      <DialogDescription className={styles.dialogText}>{mock?'Mock experience':visit.source==='experience'?'Exhibition experience':'Historical generation'} · All times in JST</DialogDescription>
      {(visit.sourceImageUrl||visit.previewImageUrl)&&<SavedArtwork key={visit.sourceImageUrl??visit.previewImageUrl} className={styles.detailImage}
        url={visit.sourceImageUrl??visit.previewImageUrl} alt={room?.name??'Generated space'} />}
      {mock && visit.attempt?.status === 'completed' && visit.mockResult && <div className={styles.detailImage}>
        <Image src={visit.mockResult} alt={room.name + ' mock result example'} fill sizes="640px" unoptimized />
        <span>Sample result image</span>
      </div>}
      <Definitions rows={[
        ['Outcome', <Status key="status" value={visit.status} />], ['Stage', stageLabel[visit.stage]],
        ['Started', formatStamp(visit.startedAt)], ['Ended', formatStamp(visit.endedAt)],
        ['Duration', duration(visit.endedAt!=null||(visit.status==='active'&&(!visit.expiresAt||visit.expiresAt>now))?(visit.endedAt??now)-visit.startedAt:null)],
        ['Generation ID',visit.generationId],['Request to published result',duration(generationLatency(visit))],
        ['Generation status',statusLabel[visit.generationStatus]],
        ['Generation error',visit.error],['Known API cost', money(latestCost(visit.attempt), 3)],
        ['QR opened', visit.qr==null?'No evidence':visit.qr?'Yes':'Not recorded'], ['Save triggered', visit.saved==null?'No evidence':visit.saved?'Yes':'Not recorded'],
      ]} />
      <h3 className={styles.dialogSubheading}>Selected materials</h3><MaterialList ids={visit.materials} />
      <h3 className={styles.dialogSubheading}>Provider attempt</h3><AttemptDetails attempt={attempt??visit.attempt} />
      <h3 className={styles.dialogSubheading}>Experience timeline</h3>
      {events.length ? <ul className={styles.eventList}>{events.map(event => <li key={event.id??event.kind}><span>{event.kind}{event.error?' · '+event.error:''}</span><time>{formatStamp(event.at)}</time></li>)}</ul>:<Empty>No timeline events recorded.</Empty>}
    </DialogContent>}
  </Dialog>;
}

export const asOptions = items => items.map(item => ({ value: item.id, label: item.name }));
export const sessionExportHeaders = ['Record ID','Record type','Generation ID','Space','Status','Started (UTC)','Ended (UTC)','Duration (s)','Final materials','API attempt ID','Known cost (USD)','Generation to published result (ms)'];
export function sessionExportRows(visits) {
  return visits.map(visit => [
    visit.id,visit.source,visit.generationId, roomById[visit.spaceId]?.name, visit.status, new Date(visit.startedAt).toISOString(),
    visit.endedAt ? new Date(visit.endedAt).toISOString() : '', visit.endedAt ? Math.round((visit.endedAt - visit.startedAt) / 1000) : '',
    visit.materials.map(id => materialById[id]?.name ?? id).join(' | '), visit.attempt?.id, latestCost(visit.attempt),generationLatency(visit),
  ]);
}

export const apiExportHeaders = ['Attempt ID', 'Experience ID', 'Generation ID', 'Provider', 'Model', 'Provider request ID', 'Outcome', 'Dispatched (UTC)', 'Response (UTC)', 'Latency (ms)', 'Images reported', 'Estimated USD', 'Confirmed USD', 'Reserved USD', 'Cost status','Evidence','Error'];
export function apiExportRows(attempts) {
  return attempts.map(attempt => [
    attempt.id, attempt.experienceId, attempt.generationId, attempt.provider, attempt.model, attempt.requestId,
    attempt.status, new Date(attempt.startedAt).toISOString(), attempt.respondedAt ? new Date(attempt.respondedAt).toISOString() : '',
    attempt.latency, attempt.reportedImages, attempt.estimated, attempt.confirmed, attempt.reserved, attempt.costStatus,attempt.source,attempt.error,
  ]);
}

export const systemExportHeaders = ['Event ID', 'Timestamp (UTC)', 'Source', 'Type', 'Message', 'Detail','Experience ID','Generation ID'];
export const systemExportRows = events => events.map(event => [event.id, new Date(event.at).toISOString(), event.source, event.type, event.message, event.detail,event.experienceId,event.generationId]);
