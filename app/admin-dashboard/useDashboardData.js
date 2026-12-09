'use client';

import {useEffect,useState} from 'react';

export function useDashboardData(enabled) {
  const [state,setState]=useState({phase:'loading'});
  const [revision,revise]=useState(0);

  useEffect(()=>{
    if (!enabled) return;
    let task,poll,closed=false;
    const expiration=setInterval(()=>{
      setState(current=>current.dashboard && Date.parse(current.expiresAt)<=Date.now()
        ? {phase:'auth',code:'ADMIN_REQUIRED',message:'Administrator access expired. Unlock again.'} : current);
    },1000);
    async function refresh() {
      task?.abort();
      clearTimeout(poll);
      const controller=new AbortController();
      task=controller;
      if (!navigator.onLine) {
        setState(current=>({...current,phase:'offline'}));
        return;
      }
      const timeout=setTimeout(()=>controller.abort('timeout'),8000);
      try {
        const response=await fetch('/api/exhibition/dashboard',{cache:'no-store',signal:controller.signal});
        const payload=await response.json();
        if (closed || task!==controller) return;
        if (response.status===401||response.status===403) {
          setState({phase:'auth',code:payload.code,message:payload.error});
          return;
        }
        if (!response.ok) {
          setState(current=>({...current,phase:'error',code:payload.code,message:payload.error}));
          poll=setTimeout(refresh,15000);
          return;
        }
        setState({phase:'ready',dashboard:payload.dashboard,expiresAt:payload.expiresAt});
        poll=setTimeout(refresh,document.hidden?60000:10000);
      } catch {
        if (closed||task!==controller|| (controller.signal.aborted&&controller.signal.reason!=='timeout')) return;
        setState(current=>({...current,phase:navigator.onLine?'error':'offline',message:'Could not refresh dashboard data.'}));
        poll=setTimeout(refresh,15000);
      } finally {clearTimeout(timeout);}
    }
    function onlineChanged() {void refresh();}
    function visibilityChanged() {if (!document.hidden) void refresh();}
    void refresh();
    window.addEventListener('online',onlineChanged);
    window.addEventListener('offline',onlineChanged);
    document.addEventListener('visibilitychange',visibilityChanged);
    return ()=>{
      closed=true;
      task?.abort();
      clearTimeout(poll);
      clearInterval(expiration);
      window.removeEventListener('online',onlineChanged);
      window.removeEventListener('offline',onlineChanged);
      document.removeEventListener('visibilitychange',visibilityChanged);
    };
  },[enabled,revision]);
  return {...state,refresh:()=>revise(value=>value+1)};
}
