import {setTimeout as wait} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {isUuid} from '../features/exploration/cloudContract.js';
import {EXHIBITION_HEALTH_CHECK,exhibitionHealthIssues} from '../features/exhibition/exhibitionHealth.js';
import {digestSecret} from '../features/exhibition/sessionSecurity.js';

export function readMonitorConfig(env=process.env) {
  try {
    const origin=new URL(env.SPACEEE_EXHIBITION_PUBLIC_ORIGIN);
    const pingUrl=new URL(env.SPACEEE_HEALTHCHECKS_PING_URL);
    const token=env.SPACEEE_EXHIBITION_HEALTH_TOKEN;
    if (origin.protocol!=='https:'||origin.href!==origin.origin+'/'
      || /(?:^|\.)trycloudflare\.com\.?$/i.test(origin.hostname)
      || pingUrl.origin!=='https://hc-ping.com'||!isUuid(pingUrl.pathname.slice(1))
      || pingUrl.href!==pingUrl.origin+pingUrl.pathname||!digestSecret(token)) throw new Error();
    return {healthUrl:new URL('/api/exhibition/health',origin),pingUrl,token};
  } catch {
    throw new Error('Configure the stable HTTPS origin, exhibition health token and Healthchecks UUID ping URL.');
  }
}

export function createExhibitionMonitor({healthUrl,pingUrl,token},fetchRequest=fetch) {
  let consecutiveFailures=0;
  let failureSent=false;

  async function sample() {
    try {
      const response=await fetchRequest(healthUrl,{
        headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000),
      });
      if (![200,503].includes(response.status)||!response.headers.get('content-type')?.startsWith('application/json')) {
        await response.body?.cancel();
        return ['app_unexpected_response'];
      }
      const result=await response.json();
      if (result?.check!==EXHIBITION_HEALTH_CHECK||!Array.isArray(result.issues)) return ['app_unexpected_response'];
      if (response.ok&&result.healthy===true&&result.issues.length===0) return [];
      const issues=[...new Set(result.issues.filter(issue=>exhibitionHealthIssues.has(issue)))];
      return issues.length?issues:['app_unexpected_response'];
    } catch {
      return ['app_unreachable'];
    }
  }

  async function ping(issues) {
    const target=issues.length?new URL(pingUrl.href+'/fail'):pingUrl;
    try {
      const response=await fetchRequest(target,{
        method:'POST',body:issues.length?issues.join(', '):'Exhibition health checks passed',
        headers:{'Content-Type':'text/plain'},redirect:'error',signal:AbortSignal.timeout(8000),
      });
      await response.body?.cancel();
      return response.ok;
    } catch {return false;}
  }

  return async function tick() {
    const issues=await sample();
    if (!issues.length) {
      consecutiveFailures=0;
      const delivered=await ping(issues);
      if (delivered) failureSent=false;
      return {status:delivered?'healthy':'notification_unavailable',issues};
    }
    consecutiveFailures+=1;
    if (consecutiveFailures===1) return {status:'checking',issues};
    if (!failureSent) failureSent=await ping(issues);
    return {status:failureSent?'down':'notification_unavailable',issues};
  };
}

async function main() {
  const tick=createExhibitionMonitor(readMonitorConfig());
  let previous;
  for (;;) {
    const started=performance.now();
    const snapshot=JSON.stringify(await tick());
    if (snapshot!==previous) console.log(new Date().toISOString(),snapshot);
    previous=snapshot;
    await wait(Math.max(0,60_000-(performance.now()-started)));
  }
}

if (process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  main().catch(()=>{
    console.error('Exhibition monitoring could not start. Check its environment and runbook.');
    process.exitCode=1;
  });
}
