'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  Activity, ChartNoAxesCombined, ChevronRight, CircleDollarSign, FlaskConical, History as HistoryIcon,
  Database, LayoutGrid, Radio, Settings2,
} from 'lucide-react';
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarHeader, SidebarInset,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger, useSidebar,
} from '@/components/ui/sidebar';
import { allVisits, dateOptions, formatStamp, inPeriod } from './dashboardData';
import { Section, Select, VisitDialog } from './DashboardKit';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import EmailPasswordAuthDialog from '@/components/auth/EmailPasswordAuthDialog';
import {useDashboardData} from './useDashboardData';
import { History, historyDefaults, LiveExperience, Overview, SystemHealth } from './OperationsViews';
import { Analytics, ApiUsage } from './ReportingViews';
import { Settings } from './SettingsView';
import styles from './admin-dashboard.module.css';

const pages = [
  { id:'overview', label:'Overview', icon:LayoutGrid, description:'Visitor activity, generation usage and the current installation at a glance.' },
  { id:'live-experience', label:'Live Experience', icon:Radio, description:'Follow the current visitor’s selections, generation and result.' },
  { id:'experience-history', label:'Experience History', icon:HistoryIcon, description:'Browse anonymous visitor records, material selections and outcomes.' },
  { id:'analytics', label:'Analytics', icon:ChartNoAxesCombined, description:'Explore visitor journeys and how spaces and materials are selected.' },
  { id:'api-usage', label:'API Usage', icon:CircleDollarSign, description:'Review provider attempts, costs and admission limits.' },
  { id:'system-health', label:'System Health', icon:Activity, description:'Review device connectivity, Guardian events and recovery activity.' },
  { id:'settings', label:'Settings & Emergency Control', icon:Settings2, description:'Review installation settings and authorized controls.' },
];
const historicalPages = new Set(['overview','experience-history','analytics','api-usage','system-health']);
const sourceLabels={experiences:'experiences',attempts:'provider attempts',versions:'saved images',jobs:'generation jobs',
  traces:'generation traces',events:'dashboard events',runtime:'runtime records',heartbeats:'device heartbeats'};

function subscribe(onChange) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}
function getPage() {
  const hash = window.location.hash.slice(1);
  return pages.some(page => page.id === hash) ? hash : 'overview';
}
const getServerPage = () => 'overview';

function NavigationToggle() {
  const {isMobile}=useSidebar();
  return <SidebarTrigger className={styles.sidebarToggle} data-mobile-ready={isMobile}/>;
}

function Navigation({ selected, mock }) {
  const { setOpenMobile } = useSidebar();
  return <Sidebar mobileClassName={styles.mobileSidebar} mobileTitle="Spaceee navigation" mobileDescription="Exhibition administration pages">
    <SidebarHeader className={styles.sidebarHead}>
      <a href="#overview" className={styles.brand} onClick={() => setOpenMobile(false)}><span className={styles.brandMark}><i /><i /></span>
        <span><b>Spaceee</b><small>Exhibition Control</small></span></a>
    </SidebarHeader>
    <SidebarContent className={styles.sidebarContent}>
      <nav aria-label="Dashboard pages">
        {[['Operations',pages.slice(0,3)],['Insights',pages.slice(3,5)],['Administration',pages.slice(5)]].map(([group, entries]) =>
          <SidebarGroup key={group} className={styles.navGroup}>
            <SidebarGroupLabel className={styles.navLabel}>{group}</SidebarGroupLabel>
            <SidebarMenu>{entries.map(({id,label,icon:Icon}) => <SidebarMenuItem key={id}>
              <SidebarMenuButton asChild isActive={id === selected} className={styles.navLink}>
                <a href={'#' + id} aria-current={id === selected ? 'page' : undefined} onClick={() => setOpenMobile(false)}>
                  <Icon size={17} /><span>{label}</span>
                </a>
              </SidebarMenuButton>
            </SidebarMenuItem>)}</SidebarMenu>
          </SidebarGroup>)}
      </nav>
    </SidebarContent>
    <SidebarFooter className={styles.sidebarFooter}>{mock?<FlaskConical size={17}/>:<Database size={17}/>}<div><strong>{mock?'Prototype workspace':'Exhibition records'}</strong><p>{mock?'Local simulation only':'Supabase data'}</p></div></SidebarFooter>
  </Sidebar>;
}

function Access({state}) {
  const [login,setLogin]=useState(false);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function unlock(event) {
    event.preventDefault();
    const input=event.currentTarget;
    const password=new FormData(input).get('password');
    setBusy(true);
    setError('');
    try {
      const response=await fetch('/api/exhibition/admin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password}),signal:AbortSignal.timeout(10000)});
      if (!response.ok) setError((await response.json()).error??'Unable to unlock administrator access.');
      else state.refresh();
    } catch {setError('Unable to reach the authentication service.');}
    finally {input.reset();setBusy(false);}
  }
  const admin=state.code==='ADMIN_REQUIRED';
  return <Section title={admin?'Administrator access':state.phase==='auth'?'Exhibition owner sign-in':state.phase==='offline'?'Offline':state.phase==='loading'?'Loading dashboard':'Dashboard unavailable'} note={state.message??(state.phase==='loading'?'Reading exhibition records from Supabase.':null)}>
    {admin ? <form className={styles.budgetForm} onSubmit={unlock}>
      <label className={styles.field}><span>Administrator password</span><Input required type="password" name="password" autoComplete="current-password" /></label>
      <Button type="submit" disabled={busy}>Unlock dashboard</Button>
      {error&&<p role="alert">{error}</p>}
    </form> : state.phase!=='loading' && <div className={styles.panelActions}>
      {state.phase==='auth'&&<Button onClick={()=>setLogin(true)}>Sign in</Button>}
      <Button variant="outline" onClick={state.refresh}>Refresh access</Button>
    </div>}
    {state.code==='OWNER_NOT_CONFIGURED'&&<p className={styles.panelNote}>The server has not configured an exhibition owner.</p>}
    {state.code==='ADMIN_NOT_CONFIGURED'&&<p className={styles.panelNote}>The server has not configured an administrator password hash.</p>}
    {login&&<EmailPasswordAuthDialog open onOpenChange={setLogin} onAuthenticated={state.refresh} />}
  </Section>;
}

export default function AdminDashboard({mock,dispatch}) {
  const selected = useSyncExternalStore(subscribe, getPage, getServerPage);
  const state=useDashboardData(!mock);
  const demo=mock??state.dashboard;
  const [detail,setDetail]=useState(null);
  const detailTrigger = useRef(null);
  const [preset, setPreset] = useState('all');
  const [customPeriod,setCustomPeriod] = useState({from:'',to:''});
  const [historyFilters,setHistoryFilters] = useState(historyDefaults);
  const all = demo ? allVisits(demo) : [];
  const filters=[{value:'all',label:'All recorded dates'},...(demo?dateOptions(demo):[]).map(day=>({value:day,label:day})),{value:'custom',label:'Custom range'}];
  const period = preset === 'all' ? {} : preset === 'custom' ? customPeriod : {from:preset,to:preset};
  const visits = all.filter(visit => inPeriod(visit.startedAt,period));
  const current = pages.find(page => page.id === selected);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [selected]);
  function openVisit(id,attemptId=null) {
    detailTrigger.current = document.activeElement;
    setDetail({id,attemptId});
  }
  const view = demo ? {
    overview:<Overview demo={demo} visits={visits} period={period} openVisit={openVisit} />,
    'live-experience':<LiveExperience demo={demo} dispatch={dispatch} openVisit={openVisit} />,
    'experience-history':<History demo={demo} visits={visits} filters={historyFilters} setFilters={setHistoryFilters} openVisit={openVisit} key={preset + period.from + period.to} />,
    analytics:<Analytics demo={demo} visits={visits} period={period} showMatches={(space,material) => {
      setHistoryFilters({...historyDefaults,space,material}); window.location.hash = 'experience-history';
    }} />,
    'api-usage':<ApiUsage demo={demo} period={period} openVisit={openVisit} key={preset + period.from + period.to} />,
    'system-health':<SystemHealth demo={demo} period={period} />,
    settings:<Settings demo={demo} dispatch={dispatch} refresh={state.refresh} online={state.phase==='ready'} />,
  }[selected] : <Access state={state} />;

  return <SidebarProvider className={styles.shell} style={{'--sidebar-width':'232px'}} lang="en">
    <Navigation selected={selected} mock={Boolean(mock)} />
    <SidebarInset className={styles.inset}>
      <header className={styles.topbar}>
        <div className={styles.breadcrumb}><NavigationToggle /><span>Exhibition Control</span><ChevronRight size={14} /><strong>{current.label}</strong></div>
        <div className={styles.topMeta}>
          <span className={styles.mock}>{mock?<FlaskConical size={13}/>:<Database size={13}/>} {mock?'Mock data':state.phase==='ready'?'Supabase':state.phase==='offline'?'Offline':demo?'Stale data':'Supabase'}</span>
          {demo&&<time title="Last successful dashboard read in Japan Standard Time">{formatStamp(demo.now)} JST</time>}
          {demo&&!mock&&<Button variant="outline" className={styles.smallButton} onClick={state.refresh}>Refresh</Button>}
        </div>
      </header>
      <div className={styles.content} key={selected} id="dashboard-content">
        <div className={styles.pageHeader}>
          <div><h1>{current.label}</h1><p>{current.description}</p></div>
          {demo && historicalPages.has(selected) && <Select label="Report period" value={preset} onChange={setPreset} options={filters} />}
        </div>
        {demo && historicalPages.has(selected) && preset === 'custom' && <div className={styles.dateInputs}>
          <label className={styles.field}><span>From · JST</span><input type="date" value={customPeriod.from} max={customPeriod.to || undefined} onChange={event => setCustomPeriod({...customPeriod,from:event.target.value})} /></label>
          <label className={styles.field}><span>To · JST</span><input type="date" value={customPeriod.to} min={customPeriod.from || undefined} onChange={event => setCustomPeriod({...customPeriod,to:event.target.value})} /></label>
        </div>}
        {demo&&!mock&&state.phase!=='ready'&&<p role="status" className={styles.notice}>Showing the last successful read. {state.message??'The device is offline.'}</p>}
        {demo?.limitedSources?.length>0&&<p role="status" className={styles.notice}>Some data sources reached the dashboard read limit ({demo.limitedSources.map(source=>sourceLabels[source]??source).join(', ')}). Reports cover the loaded records, and affected CSV exports are disabled.</p>}
        {demo?.unavailableSources?.length>0&&<p role="status" className={styles.notice}>Some data sources are temporarily unavailable ({demo.unavailableSources.map(source=>sourceLabels[source]??source).join(', ')}). Reports cover the loaded records, and affected CSV exports are disabled.</p>}
        {view}
      </div>
    </SidebarInset>
    <VisitDialog visit={all.find(visit=>visit.id===detail?.id)} attempt={demo?.attempts.find(attempt=>attempt.id===detail?.attemptId)}
      now={demo?.now} onClose={()=>setDetail(null)} triggerRef={detailTrigger} mock={Boolean(mock)} />
  </SidebarProvider>;
}
