'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {cancelFrame,frame,motion,useMotionValue,useReducedMotion,useSpring,useTransform} from 'motion/react';
import {clampPan,panBounds} from '@/features/exploration/panBounds';
import {recordPanAudit} from '@/features/exhibition/panAudit';
import {MIN_CAMERA_ZOOM,MAX_CAMERA_ZOOM} from '@/features/exhibition/panState';
import {DISPLAY_PAN_BLEND_MS,interpolatePan} from '@/features/exhibition/displayPan';
import { Hand } from 'lucide-react';
import styles from './ImmersiveRoomViewer.module.css';

const HINT_IDLE_MS=5000;
const CENTER_CAMERA={x:0,y:0,zoom:MIN_CAMERA_ZOOM};
let activeViewers=0;
let rootClassOwned=false;

export default function ImmersiveRoomViewer({baseImage,spaceId,spaceName,locked=false,onPanChange,subscribeToPan,initialPan,active=true,recurringHint=false,displayHint=false}) {
  const dragRef=useRef(null);
  const stageRef=useRef(null);
  const hintTimer=useRef(null);
  const wheelTimer=useRef(null);
  const camera=useRef(null);
  const remoteMoving=useRef(false);
  const reduceMotion=useReducedMotion();
  const [dragging,setDragging]=useState(false);
  const [hintVisible,setHintVisible]=useState(false);
  const [displayHintVisible,setDisplayHintVisible]=useState(true);
  const immediate=Boolean(onPanChange || subscribeToPan);
  const directX=useMotionValue(0),directY=useMotionValue(0),directZoom=useMotionValue(MIN_CAMERA_ZOOM);
  const springX=useSpring(0,{stiffness:190,damping:34});
  const springY=useSpring(0,{stiffness:190,damping:34});
  const springZoom=useSpring(MIN_CAMERA_ZOOM,{stiffness:190,damping:34});
  const x=immediate ? directX : springX;
  const y=immediate ? directY : springY;
  const zoom=immediate ? directZoom : springZoom;
  const width=useMotionValue(0);
  const height=useMotionValue(0);
  // Clamp the animated values, not just the requested destination, including during zoom.
  const boundedX=useTransform([x,zoom,width],([value,level,w])=>clampPan(value,panBounds(w,0,level).x));
  const boundedY=useTransform([y,zoom,height],([value,level,h])=>clampPan(value,panBounds(0,h,level).y));
  // Direct positions are pre-clamped. Only the stand-alone spring needs a derived clamp each frame.
  const renderedX=immediate ? x : boundedX;
  const renderedY=immediate ? y : boundedY;
  const hintKey=`spaceee-explore-hint-dismissed:${spaceId}`;

  const limitPan=useCallback((nextX,nextY,level=zoom.get())=>{
    const bounds=panBounds(width.get(),height.get(),level);
    const next={x:clampPan(nextX,bounds.x),y:clampPan(nextY,bounds.y)};
    x.set(next.x);
    y.set(next.y);
    return {x:bounds.x ? next.x/bounds.x : 0,y:bounds.y ? next.y/bounds.y : 0,zoom:level};
  },[x,y,zoom,width,height]);
  const applyCamera=useCallback(position=>{
    camera.current=position;
    const bounds=panBounds(width.get(),height.get(),position.zoom);
    zoom.set(position.zoom);
    x.set(position.x*bounds.x);
    y.set(position.y*bounds.y);
  },[x,y,zoom,width,height]);
  const dismissHint=useCallback(()=>{
    window.clearTimeout(hintTimer.current);
    setHintVisible(false);
    if (!recurringHint) {try {sessionStorage.setItem(hintKey,'1');} catch {}}
  },[hintKey,recurringHint]);
  const scheduleHint=useCallback(()=>{
    window.clearTimeout(hintTimer.current);
    if (recurringHint && active && !locked) {
      hintTimer.current=window.setTimeout(()=>setHintVisible(true),HINT_IDLE_MS);
    }
  },[recurringHint,active,locked]);

  useEffect(()=>{
    if (!active) return;
    const stage=stageRef.current;
    if (!stage) return;
    const measure=()=>{
      const rect=stage.getBoundingClientRect();
      width.set(rect.width);height.set(rect.height);
      if (immediate && camera.current) applyCamera(camera.current);
      else limitPan(renderedX.get(),renderedY.get());
    };
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(stage);
    window.addEventListener('resize',measure);
    window.addEventListener('orientationchange',measure);
    return()=>{observer.disconnect();window.removeEventListener('resize',measure);window.removeEventListener('orientationchange',measure);};
  },[active,width,height,limitPan,renderedX,renderedY,immediate,applyCamera]);

  useEffect(()=>{
    if (!active) return;
    const stage=stageRef.current;
    if (!stage) return;
    if (activeViewers++===0) {
      rootClassOwned=!document.documentElement.classList.contains('spaceee-explore-active');
      document.documentElement.classList.add('spaceee-explore-active');
    }
    const preventSceneScroll=event=>{
      if (event.cancelable && !event.target.closest?.('[data-viewer-ui]')) event.preventDefault();
    };
    stage.addEventListener('touchmove',preventSceneScroll,{passive:false});
    return()=>{
      stage.removeEventListener('touchmove',preventSceneScroll);
      activeViewers=Math.max(0,activeViewers-1);
      if (!activeViewers && rootClassOwned) {document.documentElement.classList.remove('spaceee-explore-active');rootClassOwned=false;}
    };
  },[active]);

  useEffect(()=>{
    const stage=stageRef.current;
    if(!stage)return;
    const onWheel=event=>{
      if(!active||locked||event.target.closest?.('[data-viewer-ui]'))return;
      event.preventDefault();
      dismissHint();
      scheduleHint();
      const delta=event.deltaMode===1?event.deltaY*16:event.deltaMode===2?event.deltaY*window.innerHeight:event.deltaY;
      const previousZoom=zoom.get();
      const rect=stage.getBoundingClientRect();
      const nextZoom=Math.max(MIN_CAMERA_ZOOM,Math.min(MAX_CAMERA_ZOOM,previousZoom*Math.exp(-delta*0.001)));
      if(nextZoom===previousZoom)return;
      const ratio=nextZoom/previousZoom;
      const nextX=(event.clientX-(rect.left+rect.width/2))*(1-ratio)+renderedX.get()*ratio;
      const nextY=(event.clientY-(rect.top+rect.height/2))*(1-ratio)+renderedY.get()*ratio;
      zoom.set(nextZoom);
      const position=limitPan(nextX,nextY,nextZoom);
      if (onPanChange) {
        camera.current=position;
        onPanChange(position);
        window.clearTimeout(wheelTimer.current);
        wheelTimer.current=window.setTimeout(()=>{
          if (camera.current===position) onPanChange(position,{final:true});
        },120);
      }
    };
    stage.addEventListener('wheel',onWheel,{passive:false});
    return()=>{stage.removeEventListener('wheel',onWheel);window.clearTimeout(wheelTimer.current);};
  },[active,dismissHint,scheduleHint,limitPan,locked,zoom,renderedX,renderedY,onPanChange]);

  useEffect(()=>{
    if (recurringHint) {
      // Restart the quiet hint whenever the viewer becomes visible or unlocked.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setHintVisible(false);
      scheduleHint();
      return ()=>window.clearTimeout(hintTimer.current);
    }
    const frame=requestAnimationFrame(()=>{
      try {setHintVisible(sessionStorage.getItem(hintKey)!=='1');}
      catch {setHintVisible(true);}
    });
    return()=>cancelAnimationFrame(frame);
  },[hintKey,recurringHint,scheduleHint]);

  useEffect(()=>{
    if (initialPan && !camera.current) applyCamera(initialPan);
  },[initialPan,applyCamera]);

  useEffect(()=>{
    if (!active || !subscribeToPan) return;
    let blend=null;
    const update=({timestamp})=>{
      if (!blend) return;
      const progress=(timestamp-blend.startedAt)/DISPLAY_PAN_BLEND_MS;
      applyCamera(interpolatePan(blend.from,blend.to,progress));
      if (!blend.applied) {
        blend.applied=true;
        recordPanAudit('applied',blend.to.sequence);
      }
      if (progress<1) frame.update(update);
      else blend=null;
    };
    const stop=subscribeToPan((position,{snap=false}={})=>{
      if (snap || reduceMotion) {
        cancelFrame(update);
        blend=null;
        applyCamera(position);
        recordPanAudit('applied',position.sequence);
      } else {
        // Start at the current displayed pose, even if the last segment was interrupted.
        blend={from:camera.current || CENTER_CAMERA,to:position,startedAt:performance.now(),applied:false};
        frame.update(update);
      }
      if (!displayHint) return;
      if (!remoteMoving.current) {remoteMoving.current=true;setDisplayHintVisible(false);}
      window.clearTimeout(hintTimer.current);
      hintTimer.current=window.setTimeout(()=>{remoteMoving.current=false;setDisplayHintVisible(true);},HINT_IDLE_MS);
    });
    return ()=>{stop();cancelFrame(update);window.clearTimeout(hintTimer.current);remoteMoving.current=false;};
  },[active,subscribeToPan,applyCamera,displayHint,reduceMotion]);

  function pointerDown(event) {
    if(!active||locked||!event.isPrimary||event.button!==0||event.target.closest('[data-viewer-ui]'))return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current={id:event.pointerId,startX:event.clientX,startY:event.clientY,originX:renderedX.get(),originY:renderedY.get()};
    dismissHint();
    setDragging(true);
  }
  function pointerMove(event) {
    if (locked) return;
    const drag=dragRef.current;if(!drag||drag.id!==event.pointerId)return;
    if (onPanChange) recordPanAudit('input');
    const dragSensitivity=reduceMotion?0.55:1;
    const nextX=drag.originX-(event.clientX-drag.startX)*dragSensitivity;
    const nextY=drag.originY-(event.clientY-drag.startY)*dragSensitivity;
    const normalized=limitPan(nextX,nextY);
    if (onPanChange) {
      camera.current=normalized;
      drag.last=normalized;
      recordPanAudit('local');
      onPanChange(normalized);
    }
  }
  function pointerUp(event) {
    const drag=dragRef.current;
    if (drag?.id!==event.pointerId) return;
    dragRef.current=null;
    if (drag.last) onPanChange?.(drag.last,{final:true});
    setDragging(false);
    scheduleHint();
  }

  const showHint = active && (displayHint ? displayHintVisible : hintVisible && !locked);

  return <div ref={stageRef} role="region" className={styles.stage} data-dragging={dragging} data-locked={locked} data-display-hint={displayHint} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} onLostPointerCapture={pointerUp} aria-label={`${spaceName} pan viewer`}>
    <motion.div className={styles.panImage} style={{x:renderedX,y:renderedY,scale:zoom,backgroundImage:`url("${baseImage}")`}} aria-hidden="true"/>
    <motion.div className={styles.exploreHint} aria-hidden={!showHint} initial={false} animate={{opacity:showHint?1:0,y:showHint&&!reduceMotion&&!displayHint?[0,-5,0]:0}} transition={{opacity:{duration:reduceMotion?0:.45},y:showHint&&!reduceMotion&&!displayHint?{duration:2.5,repeat:Infinity,ease:'easeInOut'}:{duration:reduceMotion?0:.45}}}>
      <Hand size={15} aria-hidden="true"/>
      <span>{displayHint ? 'iPadで上下左右にドラッグして空間を見渡す' : recurringHint ? '上下左右にドラッグして空間を見渡す' : 'Drag to explore'}</span>
      {!recurringHint && !displayHint && <span className={styles.zoomHint}>Scroll to zoom</span>}
    </motion.div>
  </div>;
}
