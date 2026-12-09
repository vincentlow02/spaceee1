export const PAN_SEND_INTERVAL_MS=50;
export const PAN_MOVE_IN_FLIGHT_LIMIT=3;

// Unsent movement occupies one slot. A release can use one extra in-flight slot.
export function createPanSender({getSessionId,send,getInterval=()=>PAN_SEND_INTERVAL_MS,now=()=>performance.now(),schedule=setTimeout,cancel=clearTimeout}) {
  let latest=null,timer=null,lastSent=-Infinity,inFlight=0,closed=false;

  function wake() {
    if (timer!==null) {cancel(timer);timer=null;}
    if (closed || !latest || inFlight>=PAN_MOVE_IN_FLIGHT_LIMIT+Number(latest.final)) return;
    const sessionId=getSessionId(latest.position);
    if (!sessionId) return;
    const delay=latest.final ? 0 : Math.max(0,getInterval()-(now()-lastSent));
    if (delay>0) {timer=schedule(wake,delay);return;}
    const {position,final}=latest;
    latest=null;
    lastSent=now();
    inFlight++;
    void Promise.resolve().then(()=>send(sessionId,position,final)).catch(()=>{}).finally(()=>{inFlight--;wake();});
  }

  function clear() {latest=null;if (timer!==null) cancel(timer);timer=null;}
  return {
    offer(position,final=false) {if (!closed) {latest={position,final};wake();}},
    wake,
    clear,
    close() {closed=true;clear();},
  };
}
