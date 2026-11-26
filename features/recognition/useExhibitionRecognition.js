'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {
  EXHIBITION_RECOGNITION as config, createExhibitionSlots, signatureDifference,
} from './exhibitionRecognition';
import {referenceMatchesCamera} from './exhibitionCalibration';
import {advanceArucoSlots,arucoCombinationConfirmed,observeArucoSlots} from './arucoRecognition';
import {startArucoLoop} from './startArucoLoop';

export function useExhibitionRecognition({calibration, enabled, cropPreviews, onConfirmed}) {
  const [slots,setSlots]=useState(createExhibitionSlots);
  const [video,setVideo]=useState(null);
  const [cameraRun,setCameraRun]=useState(0);
  const [cameraOpen,setCameraOpen]=useState(true);
  const [camera,setCamera]=useState(null);
  const [cameraStatus,setCameraStatus]=useState('idle');
  const [health,setHealth]=useState('Waiting for camera');
  const [details,setDetails]=useState(null);
  const [errors,setErrors]=useState([]);
  const [devices,setDevices]=useState([]);
  const slotsRef=useRef(slots);
  const latest=useRef(null);
  const activeArucoVideo=useRef(null);
  const retry=useRef({count:0,timer:null});
  const report=useCallback(message=>{
    setErrors(entries=>[...entries.slice(-9),{message,at:Date.now()}]);
  },[]);
  const stopVideo=useCallback(()=>{
    latest.current=null;
    setVideo(null);
    setCamera(null);
    activeArucoVideo.current=null;
    slotsRef.current=createExhibitionSlots();
    setSlots(slotsRef.current);
    setDetails(null);
    setCameraStatus('requesting');
    setCameraOpen(true);
    setCameraRun(run=>run+1);
  },[]);
  const restart=useCallback(()=>{
    clearTimeout(retry.current.timer);
    retry.current={count:0,timer:null};
    setHealth('Waiting for camera');
    stopVideo();
  },[stopVideo]);
  const fault=useCallback((message, canRetry=true)=>{
    if (retry.current.timer!==null) return;
    latest.current=null;
    setHealth(message);
    report(message);
    setVideo(null);
    setCamera(null);
    activeArucoVideo.current=null;
    slotsRef.current=createExhibitionSlots();
    setSlots(slotsRef.current);
    setDetails(null);
    setCameraStatus('error');
    setCameraOpen(false);
    if (canRetry && retry.current.count<config.retryMs.length) {
      retry.current.timer=setTimeout(()=>{
        retry.current.timer=null;
        stopVideo();
      },config.retryMs[retry.current.count++]);
    }
  },[report,stopVideo]);
  const reset=useCallback(()=>{
    const next=createExhibitionSlots();
    slotsRef.current=next;
    setSlots(next);
    restart();
  },[restart]);

  const refreshDevices=useCallback(()=>{
    navigator.mediaDevices?.enumerateDevices?.().then(list=>{
      setDevices(list.filter(device=>device.kind==='videoinput'));
    }).catch(()=>{});
  },[]);
  useEffect(()=>{
    refreshDevices();
    const media=navigator.mediaDevices;
    media?.addEventListener?.('devicechange',refreshDevices);
    return ()=>media?.removeEventListener?.('devicechange',refreshDevices);
  },[refreshDevices]);

  const onVideoReady=useCallback(element=>{
    const track=element.srcObject?.getVideoTracks()[0];
    setCamera({deviceId:track?.getSettings?.().deviceId || '',label:track?.label || 'Camera',
      width:element.videoWidth,height:element.videoHeight});
    setHealth('Starting ArUco worker');
    activeArucoVideo.current=element;
    setVideo(element);
    refreshDevices();
  },[refreshDevices]);

  useEffect(()=>{
    if (!enabled || !video) return;
    let mediaTime=video.currentTime;
    let lastAdvance=performance.now();
    let frameRequest;
    const hasFrameCallback=typeof video.requestVideoFrameCallback==='function';
    const onFrame=(now,frame)=>{
      if (frame.mediaTime>mediaTime) {
        mediaTime=frame.mediaTime;
        lastAdvance=now;
      }
      frameRequest=video.requestVideoFrameCallback(onFrame);
    };
    if (hasFrameCallback) frameRequest=video.requestVideoFrameCallback(onFrame);
    const timer=setInterval(()=>{
      const now=performance.now();
      if (!hasFrameCallback && video.currentTime>mediaTime && video.readyState>=HTMLMediaElement.HAVE_CURRENT_DATA) {
        mediaTime=video.currentTime;
        lastAdvance=now;
      }
      if (now-lastAdvance>config.healthMs) fault('No fresh camera frames');
    },500);
    return ()=>{
      clearInterval(timer);
      if (frameRequest!==undefined) video.cancelVideoFrameCallback(frameRequest);
    };
  },[enabled,video,fault]);
  useEffect(()=>{
    if (!video) return;
    const updateDimensions=()=>setCamera(current=>current && {
      ...current,width:video.videoWidth,height:video.videoHeight,
    });
    video.addEventListener('resize',updateDimensions);
    return ()=>video.removeEventListener('resize',updateDimensions);
  },[video]);
  useEffect(()=>()=>clearTimeout(retry.current.timer),[]);

  useEffect(()=>{
    if (!video || !enabled) return;
    {
      let previousSignatures, healthySince, frozen;
      const deviceId=camera?.deviceId || '';
      latest.current=null;
      slotsRef.current=createExhibitionSlots();
      let loop;
      try {
        loop=startArucoLoop(video,calibration,{
          cropPreviews,
          onFrame:frame=>{
            if (activeArucoVideo.current!==video || performance.now()-frame.at>config.healthMs) return;
            const previous=previousSignatures;
            previousSignatures=frame.signatures;
            const saved=calibration.reference;
            const reference=saved?.width===frame.width && saved.height===frame.height &&
              referenceMatchesCamera(saved,deviceId,frame.width,frame.height) ? saved : null;
            const {observations,detections}=observeArucoSlots(
              frame.markers,calibration,frame,frame.signatures,previous,reference,
            );
            latest.current={frame,signatures:frame.signatures,deviceId,
              steady:Boolean(!frame.incomplete && previous && detections.every(marker=>marker.reason==='Outside slots') &&
                frame.signatures.every((signature,index)=>signatureDifference(signature,previous[index])<=config.emptyDifference))};
            frozen=false;
            healthySince ??= frame.at;
            if (frame.at-healthySince>config.healthMs) retry.current.count=0;
            setHealth(reference ? 'Live' : 'Empty reference required');
            slotsRef.current=advanceArucoSlots(slotsRef.current,observations,frame);
            setSlots(slotsRef.current);
            if (arucoCombinationConfirmed(slotsRef.current)) onConfirmed?.(slotsRef.current);
            setDetails({at:Date.now(),latency:frame.inferenceMs,detectionMs:frame.detectionMs,
              width:frame.width,height:frame.height,fps:frame.fps,dropped:frame.dropped,
              ...(cropPreviews && {detections}),
              publishReady:arucoCombinationConfirmed(slotsRef.current),calibration});
          },
          onFreeze:()=>{
            if (activeArucoVideo.current!==video || frozen) return;
            frozen=true;
            latest.current=null;
            previousSignatures=undefined;
            healthySince=undefined;
            slotsRef.current=createExhibitionSlots();
            setSlots(slotsRef.current);
            setDetails(null);
            const warning='Camera is delivering identical frames. Check the live Camo preview.';
            setHealth(warning);
            report(warning);
          },
          onError:fault,
        });
      } catch {
        fault('Could not start the ArUco worker');
      }
      return ()=>loop?.stop();
    }
  },[video,enabled,calibration,camera?.deviceId,cropPreviews,onConfirmed,fault,report]);

  return {slots,camera,cameraStatus,devices,health,details,errors,latest,cameraRun,cameraOpen,onVideoReady,
    onCameraStatusChange:setCameraStatus,
    restart,reset,onCameraError:fault};
}
