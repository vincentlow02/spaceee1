import { useState } from 'react';
import { CircleAlert, FlaskConical, Pause, Play, RotateCcw, ShieldAlert, Square, Unplug } from 'lucide-react';
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DataTable, Definitions, Empty, Section, Status } from './DashboardKit';
import { formatStamp,money } from './dashboardData';
import styles from './admin-dashboard.module.css';

const controls = [
  { action:{kind:'runtime',value:'paused'}, label:'Pause generation', icon:Pause, text:'Block new mock requests. Previously admitted requests can still finish.' },
  { action:{kind:'runtime',value:'running'}, label:'Resume exhibition', icon:Play, text:'Allow new mock experiences and budget-checked requests.' },
  { action:{kind:'reset'}, label:'Reset current experience', icon:RotateCcw, text:'End the current visitor session and retain its history and reserved costs.' },
  { action:{kind:'runtime',value:'stopped'}, label:'Emergency stop', icon:Square, text:'End the current experience and block new mock submissions. Retain all attempt records.', danger:true },
];

export function Settings(props) {
  return props.demo.real?<RealSettings {...props}/>:<MockSettings {...props}/>;
}

const realControls=[
  {action:'paused',label:'Pause generation',description:'Block admission of new paid generation requests.'},
  {action:'running',label:'Resume exhibition',description:'Resume admission under the existing Guardian and budget rules.'},
  {action:'stopped',label:'Emergency stop',description:'End the active experience and stop new requests. Previously dispatched requests can still incur costs.',danger:true},
  {action:'revoke_controller',label:'Revoke iPad Controller',description:'Invalidate the current controller authorization.',danger:true},
  {action:'revoke_display',label:'Revoke Windows Display',description:'Invalidate the current display and outstanding pairing authorization.',danger:true},
  {action:'reset_experience',label:'Reset current experience',description:'End this visitor’s experience. Paid attempts and saved works remain available.',danger:true},
];
function RealSettings({demo,refresh,online}) {
  const [pending,setPending]=useState(null);
  const [result,setResult]=useState(null);
  const [sending,setSending]=useState(false);
  const audit=demo.events.filter(event=>event.type==='Control');
  const current=demo.live&&demo.session?.experienceId===demo.live.id&&Number.isSafeInteger(demo.session.revision)
    ? {sessionId:demo.session.id,experienceId:demo.live.id,revision:demo.session.revision}:null;
  async function execute() {
    if (!pending||!online||sending) return;
    setSending(true);
    setResult(null);
    try {
      const response=await fetch('/api/exhibition/admin',{method:'PATCH',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:pending.action,...pending.request}),signal:AbortSignal.timeout(10000)});
      const payload=await response.json();
      setResult(response.ok&&payload.ok===true?{success:true,message:'Operation confirmed by the server.'}
        :{success:false,message:payload.error??'The server did not confirm this operation.'});
    } catch {
      setResult({success:false,message:'The operation outcome is unknown. Refresh and check the audit log before retrying.'});
    } finally {
      setPending(null);
      setSending(false);
      refresh();
    }
  }
  return <>
    <div className={styles.halfGrid}>
      <Section title="Operating mode" note={demo.controls?'Commands use the authenticated Guardian endpoint.':'Controls require an enabled Guardian, runtime configuration and a deployed audit migration.'} action={<Status value={demo.mode}/>}>
        <ul className={styles.controlList}>{realControls.map(action=><li key={action.action}><div><strong>{action.label}</strong><p>{action.description}</p></div>
          <Button variant={action.danger?'destructive':'outline'} className={styles.smallButton}
            disabled={!online||!demo.controls||action.action===demo.mode||action.action==='reset_experience'&&!current||
              action.action==='running'&&!demo.runtime?.version||action.action==='paused'&&demo.mode==='stopped'}
            onClick={()=>{
              const request=action.action==='reset_experience'?current:action.action==='running'?{runtimeVersion:demo.runtime.version}:undefined;
              setResult(null);setPending({...action,request});
            }}>{action.label}</Button>
        </li>)}</ul>
        {result&&<p className={styles.panelNote} role={result.success?'status':'alert'}>{result.message}</p>}
      </Section>
      <Section title="Budget configuration" note="Persisted limits · daily budget uses UTC">
        <div className={styles.panelBody}><Definitions rows={[
          ['Daily limit',money(demo.limits?.daily,3)],['Exhibition limit',money(demo.limits?.total,3)],
          ['Provisioned from · JST',formatStamp(demo.runtime?.startsAt)],['Provisioned until · JST',formatStamp(demo.runtime?.endsAt)],
        ]}/></div>
        <p className={styles.panelNote}>Open and close the exhibition with Start / Pause / Stop. Provision timestamps are ledger metadata only and do not gate generation. Budget edits and terminal provider review require database operator access. Controller authorization is performed on the target iPad in Connection Management.</p>
      </Section>
    </div>
    <Section title="Unresolved provider attempts" note="Keep the reservation until a database operator verifies independent evidence that the upstream request ended.">
      {demo.unresolved?.length ? <DataTable label="Unresolved provider attempts" headers={['Generation','Attempt','Status','Reserved USD','Job version · UTC']}>
        {demo.unresolved.map(attempt=><tr key={attempt.attemptId}>
          <td>{attempt.generationId}</td><td>{attempt.attemptId}</td><td><Status value={attempt.status}/></td>
          <td>{money(attempt.reserved,3)}</td><td>{attempt.jobUpdatedAt??'—'}</td>
        </tr>)}
      </DataTable>:<Empty>{demo.limitedSources?.includes('attempts')?'No unresolved attempts in the loaded records.':
        demo.coverage.ledger?'No unresolved provider attempts recorded.':'The provider attempt ledger is unavailable.'}</Empty>}
    </Section>
    <Section title="Administrator audit log" note="Persisted Guardian and installation changes">
      {audit.length?<DataTable label="Administrator audit log" headers={['Time · JST','Source','Action','Detail']}>{audit.map(event=><tr key={event.id}>
        <td>{formatStamp(event.at)}</td><td>{event.source}</td><td>{event.message}</td><td>{event.detail??'—'}</td>
      </tr>)}</DataTable>:<Empty>{demo.coverage.events?'No administrator operations recorded.':'The audit event table is unavailable.'}</Empty>}
    </Section>
    <AlertDialog open={pending!=null} onOpenChange={open=>{if(!open&&!sending)setPending(null);}}>
      {pending&&<AlertDialogContent>
        <AlertDialogTitle className={styles.dialogTitle}>{pending.label}?</AlertDialogTitle>
        <AlertDialogDescription className={styles.dialogText}>{pending.description}</AlertDialogDescription>
        <div className={styles.dialogActions}><AlertDialogCancel asChild><Button variant="outline" disabled={sending}>Cancel</Button></AlertDialogCancel>
          <Button variant={pending.danger?'destructive':'default'} disabled={sending||!online} onClick={execute}>{sending?'Waiting for server…':'Confirm operation'}</Button></div>
      </AlertDialogContent>}
    </AlertDialog>
  </>;
}

function MockSettings({ demo, dispatch }) {
  const [pending, setPending] = useState(null);
  const [saved, setSaved] = useState(false);
  const controlledDevices = demo.devices.filter(device => ['controller','display','camera'].includes(device.id));
  const audit = demo.events.filter(event => event.type === 'Control' || (event.type === 'Recovery' && event.message.startsWith('Mock')));
  function saveLimits(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    dispatch({kind:'limits',value:{daily:Number(data.get('daily')),total:Number(data.get('total'))}});
    setSaved(true);
  }
  return <>
    <div className={styles.notice}><FlaskConical size={18} /><div><strong>Simulation controls</strong><p>Actions only change this browser’s mock state. Reload to restore the demo.</p></div></div>
    <div className={styles.halfGrid}>
      <Section title="Operating mode" note="Installation 01 · running, paused and stopped states" action={<Status value={demo.mode} />}>
        <ul className={styles.controlList}>{controls.map(({action,label,icon:Icon,text,danger}) => <li key={label}>
          <div><strong>{label}</strong><p>{text}</p></div>
          <Button variant={danger ? 'destructive' : 'outline'} className={styles.smallButton}
            disabled={action.kind === 'reset' ? !demo.live : action.value === demo.mode}
            onClick={() => setPending({action,label,text,danger})}><Icon />{label}</Button>
        </li>)}</ul>
      </Section>
      <Section title="Mock budget limits" note="USD · daily cap resets at 00:00 UTC">
        <form className={styles.budgetForm} onSubmit={saveLimits} onChange={() => setSaved(false)}>
          <label className={styles.field}><span>Daily limit (USD)</span><Input required type="number" name="daily" min="0.001" max="100000" step="0.001" defaultValue={demo.limits.daily} /></label>
          <label className={styles.field}><span>Exhibition limit (USD)</span><Input required type="number" name="total" min="0.001" max="100000" step="0.001" defaultValue={demo.limits.total} /></label>
          <Button className={styles.smallButton} type="submit">Save mock limits</Button>
          {saved && <span role="status" className={styles.successText}>Mock limits saved.</span>}
        </form>
        <p className={styles.panelNote}>New mock requests reserve against both limits. Unknown outcomes retain their reservation.</p>
      </Section>
    </div>
    <Section title="Device management" note="Simulate reinitialization and credential revocation">
      <ul className={styles.controlList}>{controlledDevices.map(device => <li key={device.id}>
        <div><strong>{device.name}</strong><p>{device.platform}</p></div>
        <div className={styles.inlineActions}>
          <Status value={device.status} />
          <Button variant="outline" className={styles.smallButton} onClick={() => setPending({
            action:{kind:'reconnect',id:device.id},label:'Reinitialize ' + device.name,text:'Simulate a fresh connection for ' + device.name + '.',
          })}><RotateCcw />Reinitialize<span className={styles.srOnly}> {device.name}</span></Button>
          {device.id !== 'camera' && <Button variant="ghost" className={styles.smallButton} disabled={device.status === 'offline'} onClick={() => setPending({
            action:{kind:'revoke',id:device.id},label:'Revoke ' + device.name,text:'Mark the mock device offline and revoke its simulated authorization.',danger:true,
          })}><Unplug />Revoke<span className={styles.srOnly}> {device.name}</span></Button>}
        </div>
      </li>)}</ul>
    </Section>
    <Section title="Administrator audit log" note="Mock operations appear here and in System Health.">
      {audit.length ? <DataTable headers={['Time · JST','Source','Action','Detail']} label="Mock administrator audit log">
        {audit.map(event => <tr key={event.id}><td>{formatStamp(event.at)}</td><td>{event.source}</td><td>{event.message}</td><td>{event.detail}</td></tr>)}
      </DataTable> : <Empty>No controls have been used in this browser session.</Empty>}
    </Section>
    <AlertDialog open={Boolean(pending)} onOpenChange={open => { if (!open) setPending(null); }}>
      {pending && <AlertDialogContent>
        <span className={styles.tileIcon}>{pending.danger ? <ShieldAlert size={22} /> : <CircleAlert size={22} />}</span>
        <AlertDialogTitle className={styles.dialogTitle}>{pending.label}?</AlertDialogTitle>
        <AlertDialogDescription className={styles.dialogText}>{pending.text} This is a mock operation.</AlertDialogDescription>
        <div className={styles.dialogActions}>
          <AlertDialogCancel asChild><Button variant="outline">Cancel</Button></AlertDialogCancel>
          <Button variant={pending.danger ? 'destructive' : 'default'} onClick={() => { dispatch(pending.action); setPending(null); }}>Confirm simulation</Button>
        </div>
      </AlertDialogContent>}
    </AlertDialog>
  </>;
}
