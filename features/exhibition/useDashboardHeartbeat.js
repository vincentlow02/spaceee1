'use client';

import {useEffect,useEffectEvent} from 'react';

export function useDashboardHeartbeat(enabled,readSignals) {
  const signals=useEffectEvent(readSignals);
  useEffect(()=>{
    if (!enabled) return;
    function send() {
      if (document.hidden||!navigator.onLine) return;
      void fetch('/api/exhibition/dashboard-heartbeat',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(signals()),signal:AbortSignal.timeout(5000),cache:'no-store'}).catch(()=>{});
    }
    send();
    const timer=setInterval(send,45_000);
    return ()=>clearInterval(timer);
  },[enabled]);
}
