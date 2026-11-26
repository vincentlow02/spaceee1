'use client';

import { useCallback, useState } from 'react';
import { useLiveRecognition } from '../recognition/useLiveRecognition.js';
import { useMaterialSelection } from '../materials/useMaterialSelection.js';

export function useSpaceWorkspaceMaterials(remoteLiveState) {
  const [cameraStarted,setCameraStarted]=useState(false);
  const recognition=useLiveRecognition(cameraStarted);
  const {resetRecognition}=recognition;
  const [cameraKey,setCameraKey]=useState(0);
  const [cameraStatus,setCameraStatus]=useState('idle');
  const [activePosition,setActivePosition]=useState(null);
  const cameraAvailable=cameraStatus==='active' && recognition.status==='running' && !recognition.error;
  const liveState=remoteLiveState || recognition.liveState;
  const materialsState=useMaterialSelection(liveState,Boolean(remoteLiveState) || cameraAvailable);

  const stopCamera=useCallback(()=>{
    setCameraStarted(false);
    setCameraStatus('idle');
    resetRecognition();
  },[resetRecognition]);

  const restartCamera=useCallback(()=>{
    stopCamera();
    setCameraKey(key=>key+1);
    setCameraStarted(true);
  },[stopCamera]);

  return {
    ...recognition,
    ...materialsState,
    liveState,
    cameraStarted,setCameraStarted,cameraKey: cameraKey + recognition.cameraRun,
    cameraOpen: recognition.cameraOpen,cameraStatus,setCameraStatus,
    activePosition,setActivePosition,stopCamera,restartCamera,
  };
}
