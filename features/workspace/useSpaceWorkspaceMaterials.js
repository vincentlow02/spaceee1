'use client';

import { useCallback, useState } from 'react';
import { useLiveRecognition } from '../recognition/useLiveRecognition.js';
import { useMaterialSelection } from '../materials/useMaterialSelection.js';

export function useSpaceWorkspaceMaterials() {
  const recognition=useLiveRecognition();
  const {resetRecognition}=recognition;
  const [cameraStarted,setCameraStarted]=useState(false);
  const [cameraKey,setCameraKey]=useState(0);
  const [cameraStatus,setCameraStatus]=useState('idle');
  const [activePosition,setActivePosition]=useState(null);
  const cameraAvailable=cameraStatus==='active' && recognition.status==='running' && !recognition.error;
  const materialsState=useMaterialSelection(recognition.liveState,cameraAvailable);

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
    cameraStarted,setCameraStarted,cameraKey,cameraStatus,setCameraStatus,
    activePosition,setActivePosition,stopCamera,restartCamera,
  };
}
