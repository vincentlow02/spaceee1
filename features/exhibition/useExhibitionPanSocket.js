'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {recordPanAudit} from './panAudit';

const RECEIVER_HEARTBEAT_MS=1250;
const RECEIVER_LEASE_MS=3750;
const HANDSHAKE_TIMEOUT_MS=6000;

export function useExhibitionPanSocket(role,connection,onPan,onScan) {
  const current=useRef(null);
  const latestScan=useRef(null);
  const scanSequence=useRef(0);
  const [scanConnection,setScanConnection]=useState('offline');
  const ready=useCallback(()=>{
    const active=current.current;
    return Boolean(active?.ready && active.socket.readyState===WebSocket.OPEN && active.receiverUntil>performance.now());
  },[]);
  const send=useCallback((position,final)=>{
    const active=current.current;
    if (!ready()) return false;
    if (active.socket.bufferedAmount>4096) {
      recordPanAudit('socket_backpressure',position.sequence);
      return !final;
    }
    try {
      active.socket.send(JSON.stringify(position));
      recordPanAudit('socket_sent',position.sequence);
      return true;
    } catch {return false;}
  },[ready]);

  const flushScan=useCallback(()=>{
    const active=current.current;
    const scan=latestScan.current;
    if (!scan || !active?.ready || active.inFlight || active.acknowledged===scan.sequence ||
        active.socket.readyState!==WebSocket.OPEN) return;
    if (active.socket.bufferedAmount>4096) {active.socket.close();return;}
    try {
      active.socket.send(JSON.stringify({type:'material_scan',...scan}));
      active.inFlight=scan.sequence;
      active.scanTimer=setTimeout(()=>active.socket.close(),6500);
    } catch {active.socket.close();}
  },[]);
  const sendScan=useCallback(scan=>{
    const previous=latestScan.current;
    if (previous?.panScope===scan.panScope && previous.materialIds.every((id,index)=>id===scan.materialIds[index] &&
        previous.confirmedSlots?.[index]===scan.confirmedSlots?.[index])) return;
    scanSequence.current=Math.max(scanSequence.current+1,Math.floor(performance.timeOrigin+performance.now()));
    latestScan.current={...scan,sequence:scanSequence.current};
    flushScan();
  },[flushScan]);
  const clearScan=useCallback(panScope=>{
    if (latestScan.current?.panScope===panScope) latestScan.current=null;
  },[]);

  useEffect(()=>{
    if (!connection || typeof WebSocket==='undefined') return;
    let active=true,retry,attempt=0,heartbeat,handshake;
    function clearConnectionTimers() {
      clearInterval(heartbeat);clearTimeout(handshake);clearTimeout(current.current?.scanTimer);
    }
    function connect() {
      const url=new URL('/api/exhibition/socket',location.href);
      url.protocol=url.protocol==='https:' ? 'wss:' : 'ws:';
      url.searchParams.set('role',role);
      const socket=new WebSocket(url);
      const state={socket,ready:false,receiverUntil:0,peerId:null};
      current.current=state;
      const acknowledge=()=>{
        if (current.current===state && socket.readyState===WebSocket.OPEN && socket.bufferedAmount<=4096) {
          try {socket.send('{"type":"receiver"}');} catch {socket.close();}
        }
      };
      handshake=setTimeout(()=>socket.close(),HANDSHAKE_TIMEOUT_MS);
      socket.onmessage=event=>{
        if (!active || current.current!==state) return;
        let message;
        try {message=JSON.parse(event.data);} catch {return;}
        if (message?.type==='ready' && !state.ready) {
          state.ready=true;
          attempt=0;
          clearTimeout(handshake);
          recordPanAudit('socket_ready',0);
          if (role==='display') {
            setScanConnection('connected');
            acknowledge();
            heartbeat=setInterval(acknowledge,RECEIVER_HEARTBEAT_MS);
            flushScan();
          } else {
            socket.send('{"type":"scan_request"}');
          }
        } else if (message?.type==='receiver' && role==='control') {
          if (message.available===true && typeof message.peerId==='string') {
            if (state.receiverUntil<=performance.now()) recordPanAudit('receiver_ready',0);
            state.peerId=message.peerId;
            state.receiverUntil=performance.now()+RECEIVER_LEASE_MS;
          } else if (message.available===false && message.peerId===state.peerId) {
            state.receiverUntil=0;
            recordPanAudit('receiver_disconnected',0);
          }
        }
        else if (message?.type==='pan' && role==='display') onPan?.(message.position);
        else if (message?.type==='material_scan' && role==='control') onScan?.(message.scan);
        else if (message?.type==='scan_ack' && role==='display' && message.sequence===state.inFlight) {
          clearTimeout(state.scanTimer);
          state.inFlight=null;
          state.acknowledged=message.sequence;
          flushScan();
        } else if (message?.type==='scan_request' && role==='display') {
          if (!state.inFlight) state.acknowledged=null;
          flushScan();
        }
      };
      socket.onclose=()=>{
        if (!active || current.current!==state) return;
        clearConnectionTimers();
        current.current=null;
        if (role==='display') setScanConnection('offline');
        recordPanAudit('socket_closed',0);
        retry=setTimeout(connect,Math.min(8000,500*2**attempt++));
      };
    }
    function reconnect() {
      clearTimeout(retry);
      clearConnectionTimers();
      const previous=current.current;
      current.current=null;
      if (role==='display') setScanConnection('offline');
      previous?.socket.close();
      if (active) connect();
    }
    const resume=()=>{if (!document.hidden) reconnect();};
    connect();
    window.addEventListener('online',reconnect);
    document.addEventListener('visibilitychange',resume);
    return ()=>{
      active=false;
      clearTimeout(retry);
      clearConnectionTimers();
      window.removeEventListener('online',reconnect);
      document.removeEventListener('visibilitychange',resume);
      const state=current.current;
      current.current=null;
      state?.socket.close();
    };
  },[connection,onPan,onScan,role,flushScan]);
  return {ready,send,sendScan,clearScan,scanConnection:connection ? scanConnection : 'offline'};
}
