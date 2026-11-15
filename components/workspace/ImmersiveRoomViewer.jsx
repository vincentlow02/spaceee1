'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {motion,useReducedMotion,useSpring} from 'motion/react';
import { Hand } from 'lucide-react';
import styles from './ImmersiveRoomViewer.module.css';

const MIN_ZOOM=1;
const MAX_ZOOM=1.2;
const IMAGE_OVERSCAN=.06;

function getPanBounds(zoom) {
  const extra=(1+IMAGE_OVERSCAN*2)*zoom-1;
  return {x:window.innerWidth*extra/2,y:window.innerHeight*extra/2};
}

function clamp(value,limit) {return Math.max(-limit,Math.min(limit,value));}

export default function ImmersiveRoomViewer({baseImage,spaceId,spaceName,locked=false}) {
  const dragRef=useRef(null);
  const stageRef=useRef(null);
  const reduceMotion=useReducedMotion();
  const [dragging,setDragging]=useState(false);
  const [hintVisible,setHintVisible]=useState(false);
  const x=useSpring(0,{stiffness:190,damping:34});
  const y=useSpring(0,{stiffness:190,damping:34});
  const zoom=useSpring(MIN_ZOOM,{stiffness:190,damping:34});
  const hintKey=`spaceee-explore-hint-dismissed:${spaceId}`;

  const limitPan=useCallback((nextX,nextY,level=zoom.get())=>{
    const bounds=getPanBounds(level);
    x.set(clamp(nextX,bounds.x));
    y.set(clamp(nextY,bounds.y));
  },[x,y,zoom]);
  const dismissHint=useCallback(()=>{
    setHintVisible(false);
    try {sessionStorage.setItem(hintKey,'1');} catch {}
  },[hintKey]);

  useEffect(()=>{
    const onResize=()=>limitPan(x.get(),y.get());
    window.addEventListener('resize',onResize);
    return()=>window.removeEventListener('resize',onResize);
  },[limitPan,x,y]);

  useEffect(()=>{
    const stage=stageRef.current;
    if(!stage)return;
    const onWheel=event=>{
      if(locked||event.target.closest?.('[data-viewer-ui]'))return;
      event.preventDefault();
      dismissHint();
      const delta=event.deltaMode===1?event.deltaY*16:event.deltaMode===2?event.deltaY*window.innerHeight:event.deltaY;
      const previousZoom=zoom.get();
      const nextZoom=Math.max(MIN_ZOOM,Math.min(MAX_ZOOM,previousZoom*Math.exp(-delta*0.001)));
      if(nextZoom===previousZoom)return;
      const ratio=nextZoom/previousZoom;
      const nextX=(event.clientX-window.innerWidth/2)*(1-ratio)+x.get()*ratio;
      const nextY=(event.clientY-window.innerHeight/2)*(1-ratio)+y.get()*ratio;
      zoom.set(nextZoom);
      limitPan(nextX,nextY,nextZoom);
    };
    stage.addEventListener('wheel',onWheel,{passive:false});
    return()=>stage.removeEventListener('wheel',onWheel);
  },[dismissHint,limitPan,locked,x,y,zoom]);

  useEffect(()=>{
    const frame=requestAnimationFrame(()=>{
      try {setHintVisible(sessionStorage.getItem(hintKey)!=='1');}
      catch {setHintVisible(true);}
    });
    return()=>cancelAnimationFrame(frame);
  },[hintKey]);

  function pointerDown(event) {
    if(locked||!event.isPrimary||event.button!==0||event.target.closest('[data-viewer-ui]'))return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current={id:event.pointerId,startX:event.clientX,startY:event.clientY,originX:x.get(),originY:y.get()};
    dismissHint();
    setDragging(true);
  }
  function pointerMove(event) {
    if (locked) return;
    const drag=dragRef.current;if(!drag||drag.id!==event.pointerId)return;
    const dragSensitivity=reduceMotion?0.55:1;
    limitPan(drag.originX-(event.clientX-drag.startX)*dragSensitivity,drag.originY-(event.clientY-drag.startY)*dragSensitivity);
  }
  function pointerUp(event) {if(dragRef.current?.id===event.pointerId){dragRef.current=null;setDragging(false);}}

  const showHint = hintVisible && !locked;

  return <div ref={stageRef} role="region" className={styles.stage} data-dragging={dragging} data-locked={locked} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} onLostPointerCapture={pointerUp} aria-label={`${spaceName} pan viewer`}>
    <motion.div className={styles.panImage} style={{x,y,scale:zoom,inset:`-${IMAGE_OVERSCAN*100}vh -${IMAGE_OVERSCAN*100}vw`,backgroundImage:`url("${baseImage}")`}} aria-hidden="true"/>
    <motion.div className={styles.exploreHint} aria-hidden={!showHint} initial={false} animate={{opacity:showHint?1:0,y:showHint&&!reduceMotion?[0,-5,0]:0}} transition={{opacity:{duration:reduceMotion?0:.45},y:showHint&&!reduceMotion?{duration:2.5,repeat:Infinity,ease:'easeInOut'}:{duration:reduceMotion?0:.45}}}>
      <Hand size={15} aria-hidden="true"/>
      <span>Drag to explore</span>
      <span className={styles.zoomHint}>Scroll to zoom</span>
    </motion.div>
  </div>;
}
