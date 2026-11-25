'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {createPreparedCropPredictor,loadModel,startRegionPredictionLoop} from '@/lib/teachableMachine';
import {RECOGNITION_MODEL_URL,USE_LEGACY_RECOGNITION_MODEL} from './recognitionConfig';
import {adaptTeachableMachinePredictions} from './teachableMachineAdapter';
import {isGenerationCandidateMaterial} from '@/lib/materials/materials';
import {
  EXHIBITION_RECOGNITION as config, advanceExhibitionSlot, createExhibitionSlots,
  exhibitionCrop, readOccupancy, readSlotSignature, signatureDifference,
} from './exhibitionRecognition';
import {referenceMatchesCamera} from './exhibitionCalibration';

export function useExhibitionRecognition({calibration, enabled, cropPreviews}) {
  const [slots,setSlots]=useState(createExhibitionSlots);
  const [video,setVideo]=useState(null);
  const [cameraRun,setCameraRun]=useState(0);
  const [cameraOpen,setCameraOpen]=useState(true);
  const [camera,setCamera]=useState(null);
  const [health,setHealth]=useState('Waiting for camera');
  const [details,setDetails]=useState(null);
  const [errors,setErrors]=useState([]);
  const [devices,setDevices]=useState([]);
  const slotsRef=useRef(slots);
  const latest=useRef(null);
  const inferenceStarted=useRef(null);
  const retry=useRef({count:0,timer:null});
  const report=useCallback(message=>{
    setErrors(entries=>[...entries.slice(-9),{message,at:Date.now()}]);
  },[]);
  const stopVideo=useCallback(()=>{
    latest.current=null;
    inferenceStarted.current=null;
    setVideo(null);
    setCamera(null);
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
    setHealth('Loading model');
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
      else if (inferenceStarted.current!==null && now-inferenceStarted.current>config.inferenceTimeoutMs) {
        fault('Model inference stalled. Reload the display if restart cannot recover it.');
      }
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
    let cancelled=false, loop, signatures, previousSignatures, framePixels, previousFramePixels;
    let identicalSince=null, repeatedWarning=false, healthySince=null;
    let failedRounds=0;
    latest.current=null;

    loadModel(RECOGNITION_MODEL_URL).then(async model=>{
      if (cancelled) return;
      const predictor=await createPreparedCropPredictor(model);
      if (cancelled) return;
      const modelSupportsEmpty=model.getClassLabels?.().some(label=>/^(?:empty(?:\s*\/\s*background)?|background)$/i.test(label.trim()));
      // A quiet material tray is normal. Check the rest of the camera view too.
      const frameSample=document.createElement('canvas');
      frameSample.width=32;
      frameSample.height=18;
      const frameContext=frameSample.getContext('2d',{willReadFrequently:true});
      loop=startRegionPredictionLoop(model,video,calibration.regions,{
        freshFrames:true,
        cropSize:predictor.cropSize,
        predictCrop:predictor.predict,
        intervalMs:config.intervalMs,
        mirrored:calibration.mirrored,
        resolveRegion:exhibitionCrop,
        onCrops:crops=>{
          inferenceStarted.current=performance.now();
          frameContext.drawImage(video,0,0,frameSample.width,frameSample.height);
          framePixels=frameContext.getImageData(0,0,frameSample.width,frameSample.height).data;
          signatures=crops.map(({context,canvas},index)=>{
            cropPreviews?.current[index]?.getContext('2d').drawImage(canvas,0,0,96,96);
            return readSlotSignature(context.getImageData(0,0,canvas.width,canvas.height));
          });
        },
        onPredictionSet:(results,frame)=>{
          inferenceStarted.current=null;
          if (cancelled || performance.now()-frame.at>config.healthMs) return;
          const previous=previousSignatures;
          const sameFrame=previousFramePixels && framePixels.every((value,index)=>value===previousFramePixels[index]);
          previousFramePixels=framePixels;
          previousSignatures=signatures;
          const identical=sameFrame && previous && signatures.every((slot,index)=>slot.every((value,cell)=>value===previous[index][cell]));
          if (identical) {
            identicalSince ??= frame.at;
            if (!repeatedWarning && frame.at-identicalSince>=config.healthMs) {
              // New video timestamps with identical pixels are ambiguous. Restart
              // only on a track failure, stalled frame delivery or inference failure.
              repeatedWarning=true;
              latest.current=null;
              const warning='Camera is delivering identical frames. Check the live Camo preview.';
              setHealth(warning);
              report(warning);
            }
            return;
          }
          identicalSince=null;
          repeatedWarning=false;
          if (results.every(result=>result.error)) {
            if (++failedRounds>=3) {fault('Model inference repeatedly failed');return;}
          } else {
            failedRounds=0;
            healthySince ??= frame.at;
            if (frame.at-healthySince>config.healthMs) retry.current.count=0;
          }
          const validReference=referenceMatchesCamera(calibration.reference,camera?.deviceId || '',frame.width,frame.height);
          const calibrated=validReference || modelSupportsEmpty;
          setHealth(calibrated ? 'Live' : 'Empty reference required');
          const now=Date.now();
          latest.current={frame,signatures,deviceId:camera?.deviceId || '',
            steady:Boolean(previous && signatures.every((signature,index)=>
              signatureDifference(signature,previous[index])<=config.emptyDifference))};
          slotsRef.current=results.map((result,index)=>{
            const prediction=adaptTeachableMachinePredictions(result.predictions,{
              position:result.position,threshold:config.confidence,requireExactNames:!USE_LEGACY_RECOGNITION_MODEL,
            });
            const usablePrediction=prediction.status!=='recognized' || isGenerationCandidateMaterial(prediction.materialId);
            const observation=calibrated && !result.error ? readOccupancy({
              signature:signatures[index], reference:validReference ? calibration.reference.signatures[index] : null,
              previousSignature:previous?.[index], prediction:usablePrediction ? prediction : {status:'unknown'},
            }) : {kind:'unknown',difference:null};
            const slot=advanceExhibitionSlot(slotsRef.current[index],observation,frame);
            return {...slot, prediction, raw:result.predictions, observation, error:result.error?.message,
              lastChange:slot.changedAt===frame.at ? now : slot.lastChange};
          });
          setSlots(slotsRef.current);
          setDetails({at:now,latency:frame.inferenceMs,width:frame.width,height:frame.height,
            ...(cropPreviews && {memory:predictor.memory()})});
        },
        onError:()=>{
          inferenceStarted.current=null;
          fault('Camera crop or inference failed');
        },
      });
    }).catch(()=>{if (!cancelled) fault('Model failed to load');});
    return ()=>{
      cancelled=true;
      loop?.stop();
      inferenceStarted.current=null;
      slotsRef.current=slotsRef.current.map(slot=>({...slot,pending:null}));
    };
  },[video,enabled,calibration,camera?.deviceId,cropPreviews,fault,report]);

  return {slots,camera,devices,health,details,errors,latest,cameraRun,cameraOpen,onVideoReady,
    restart,reset,onCameraError:fault};
}
