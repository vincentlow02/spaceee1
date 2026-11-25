'use client';

import {useEffect,useRef,useState} from 'react';
import Camera from '@/components/Camera';
import {getMaterialById} from '@/lib/materials/materials';
import {EXHIBITION_RECOGNITION as config,exhibitionCrop,INITIAL_EXHIBITION_REGIONS} from '@/features/recognition/exhibitionRecognition';
import {
  exhibitionAutomaticMode,loadExhibitionCalibration,saveExhibitionAutomaticMode,saveExhibitionCalibration,
} from '@/features/recognition/exhibitionCalibration';
import {useExhibitionRecognition} from '@/features/recognition/useExhibitionRecognition';
import {ARUCO_SLOT_NAMES} from '@/features/recognition/arucoRecognition';
import {useDashboardHeartbeat} from '@/features/exhibition/useDashboardHeartbeat';
import styles from './ScannerStaff.module.css';

const VIDEO_SETTINGS = {
  width:{ideal:config.width}, height:{ideal:config.height}, frameRate:{ideal:config.frameRate,max:30},
};
const timeLabel = time=>time ? new Date(time).toLocaleTimeString() : '—';
const materialName = observation=>getMaterialById(observation?.materialId)?.name || observation?.kind || 'unknown';

function useCameraLease() {
  const [leased,setLeased]=useState(()=>typeof navigator!=='undefined' && !navigator.locks ? true : null);
  useEffect(()=>{
    if (!navigator.locks) return;
    let live=true;
    let release;
    const held=new Promise(resolve=>{release=resolve;});
    const controller=new AbortController();
    navigator.locks.request('spaceee-exhibition-camera',{signal:controller.signal},async ()=>{
      if (live) setLeased(true);
      await held;
    }).catch(()=>{if (live) setLeased(false);});
    return ()=>{live=false;controller.abort();release();};
  },[]);
  return leased;
}

export default function CamoMaterialScanner({spaceType,panScope,sendScan,clearScan,scanConnection,staff=false,healthTracking=false,aruco=false}) {
  const [calibration,setCalibration]=useState(()=>loadExhibitionCalibration(aruco));
  const [running,setRunning]=useState(()=>exhibitionAutomaticMode(aruco));
  const [notice,setNotice]=useState('');
  const lease=useCameraLease();
  const cropCanvases=useRef([]);
  const scanner=useExhibitionRecognition({
    calibration,enabled:Boolean(lease && running),cropPreviews:staff ? cropCanvases : undefined,aruco,
  });
  const {slots,camera,details,latest,restart,reset,health}=scanner;
  const cameraEnabled=lease && running && scanner.cameraOpen;
  useDashboardHeartbeat(healthTracking&&lease===true,()=>{
    const current=latest.current;
    const fresh=Boolean(current&&performance.now()-current.frame.at<=config.healthMs);
    return {role:'scanner',camera:!running?'unknown':fresh?'healthy':camera?'degraded':'unknown',
      model:!running?'unknown':fresh&&health==='Live'?'healthy':camera?'degraded':'unknown'};
  });
  const material0=slots[0].confirmed?.materialId ?? null;
  const material1=slots[1].confirmed?.materialId ?? null;
  const material2=slots[2].confirmed?.materialId ?? null;
  const confirmed0=Boolean(slots[0].confirmed);
  const confirmed1=Boolean(slots[1].confirmed);
  const confirmed2=Boolean(slots[2].confirmed);
  const publishReady=!aruco || (details?.calibration===calibration && details.publishReady);

  useEffect(()=>{
    if (running && publishReady && (confirmed0 || confirmed1 || confirmed2)) sendScan?.({
      spaceType,panScope,materialIds:[material0,material1,material2],
      confirmedSlots:[confirmed0,confirmed1,confirmed2],
    });
  },[running,publishReady,spaceType,panScope,sendScan,material0,material1,material2,confirmed0,confirmed1,confirmed2]);
  useEffect(()=>()=>clearScan?.(panScope),[clearScan,panScope]);

  function editRegion(index,key,value) {
    setCalibration(previous=>({...previous,reference:null,
      regions:previous.regions.map((region,i)=>i===index ? {...region,[key]:value} : region)}));
  }

  function captureReference() {
    const live=latest.current;
    if (!live?.steady || performance.now()-live.frame.at>1500) {
      setNotice('Wait for a fresh, steady view of all three empty slots.');
      return;
    }
    setCalibration(previous=>({...previous,reference:{
      deviceId:live.deviceId,aspect:live.frame.width/live.frame.height,signatures:live.signatures,
      ...(aruco && {width:live.frame.width,height:live.frame.height}),
    }}));
    setNotice('Empty reference captured. Save calibration to keep it after reload.');
  }

  function setCameraRunning(next) {
    setRunning(next);
    try {saveExhibitionAutomaticMode(next,aruco);}
    catch {setNotice('Browser storage is unavailable. Mode will reset on reload.');}
    restart();
    if (!next) clearScan?.(panScope);
  }

  const video=cameraEnabled && <Camera key={scanner.cameraRun}
    camoOnly={calibration.deviceId===''} deviceId={calibration.deviceId==='default' ? undefined : calibration.deviceId}
    videoSettings={VIDEO_SETTINGS} videoClassName={staff ? styles.video : ''}
    onVideoReady={scanner.onVideoReady} onError={scanner.onCameraError}
    onStatusChange={aruco ? scanner.onCameraStatusChange : undefined}/>;
  if (!staff) return <div className="sr-only" aria-hidden="true">{video}</div>;

  const width=camera?.width || details?.width || config.width;
  const height=camera?.height || details?.height || config.height;
  return <aside className={styles.panel} aria-label="Exhibition scanner maintenance">
    <h2>{aruco ? 'ArUco V1 exhibition scanner' : 'Exhibition scanner'}</h2>
    <p>Camera {camera?.label || '—'} · {running ? (lease===null ? 'Waiting for scanner tab' : health) : 'Manual mode'} · Cloud {scanConnection}</p>
    <p>Last successful frame {timeLabel(details?.at)} · Inference {details ? Math.round(details.latency)+' ms' : '—'}</p>
    {aruco && <>
      <p>Camera connection {cameraEnabled ? scanner.cameraStatus : running ? 'offline' : 'manual'} · Actual resolution {camera ? camera.width+' × '+camera.height : '—'}</p>
      <p>Processing FPS {details?.fps.toFixed(1) ?? '—'} · Detection latency {details ? Math.round(details.detectionMs)+' ms' : '—'} · Dropped frames {details?.dropped ?? '—'}</p>
      <p>Recognition {publishReady ? 'Confirmed combination' : 'Waiting for all three slots'}</p>
    </>}
    {details?.memory && <p>TensorFlow.js {details.memory.numTensors} tensors · {details.memory.numBytes} bytes (reported)</p>}
    {running && health!=='Live' && <p>Displayed materials may be stale. Manual selection is available on the iPad.</p>}
    <div className={styles.actions}>
      <label>Camera device <select value={calibration.deviceId} onChange={event=>{
        setCalibration(previous=>({...previous,deviceId:event.target.value,reference:null}));
        restart();
      }}>
        <option value="">Auto-select Camo</option>
        <option value="default">Browser default</option>
        {scanner.devices.filter(device=>device.deviceId && device.deviceId!=='default').map(device=>
          <option key={device.deviceId} value={device.deviceId}>{device.label || 'Camera'}</option>)}
      </select></label>
      <button type="button" onClick={()=>setCameraRunning(!running)}>{running ? 'Stop recognition / Manual mode' : 'Resume automatic recognition'}</button>
      <button type="button" onClick={()=>setCameraRunning(true)}>Restart camera</button>
      <button type="button" onClick={()=>{clearScan?.(panScope);reset();}}>Reset recognition state</button>
    </div>
    <div className={styles.preview} style={{aspectRatio:width+'/'+height}}>
      <div className={styles.cameraView} data-mirrored={calibration.mirrored}>{video}</div>
      <svg viewBox={'0 0 '+width+' '+height} aria-label="Three camera slot boundaries">
        {calibration.regions.map(region=>{
          const crop=exhibitionCrop(region,width,height);
          return <g key={region.position}>
            <circle cx={crop.x+crop.width/2} cy={crop.y+crop.height/2} r={crop.width/2} />
            <text x={crop.x+crop.width/2} y={crop.y+crop.height/2+(aruco ? crop.height/3 : 0)}>{aruco ? ARUCO_SLOT_NAMES[region.position-1] : '0'+region.position}</text>
          </g>;
        })}
        {details?.detections?.map((marker,index)=>marker.corners.length>0 && <polygon key={index}
          data-assigned={marker.reason==='Assigned'}
          points={marker.corners.map(({x,y})=>(calibration.mirrored ? width-x : x)+','+y).join(' ')} />)}
      </svg>
    </div>
    {aruco && <ul aria-label="Detected markers">
      {details?.detections?.map((marker,index)=><li key={index}>
        ID {marker.id} · {marker.material?.name || 'Unknown material'} · {ARUCO_SLOT_NAMES[marker.slot] || 'Unassigned'} · {marker.reason}
      </li>)}
    </ul>}
    <div className={styles.actions}>
      <label><input type="checkbox" checked={calibration.mirrored} onChange={event=>
        setCalibration(previous=>({...previous,mirrored:event.target.checked,reference:null}))}/> Mirror horizontally</label>
      <button type="button" onClick={captureReference}>Capture all empty slots</button>
      <button type="button" onClick={()=>{
        try {saveExhibitionCalibration(calibration,aruco);setNotice('Calibration saved on this browser.');}
        catch {setNotice('Browser storage is unavailable. Calibration was not saved.');}
      }}>Save calibration</button>
      <button type="button" onClick={()=>{setCalibration(loadExhibitionCalibration(aruco));restart();setNotice('Saved calibration restored.');}}>Restore saved calibration</button>
      <button type="button" onClick={()=>setCalibration(previous=>({...previous,regions:INITIAL_EXHIBITION_REGIONS,reference:null}))}>Reset ROI positions</button>
    </div>
    {notice && <p role="status">{notice}</p>}
    <div className={styles.slots}>
      {calibration.regions.map((region,index)=>{
        const slot=slots[index];
        return <section key={region.position}>
          <h3>{aruco ? ARUCO_SLOT_NAMES[index] : 'Slot 0'+region.position}</h3>
          <canvas ref={element=>{cropCanvases.current[index]=element;}} width="96" height="96"
            aria-label={(aruco ? 'Occupancy sample for slot ' : 'Actual model crop for slot ')+region.position} />
          <div className={styles.sliders}>
            {['x','y','size'].map(key=><label key={key}>{key} {region[key].toFixed(3)}
              <input type="range" min={key==='size' ? 0.05 : 0} max={key==='size' ? 0.75 : 1}
                step="0.005" value={region[key]} onChange={event=>editRegion(index,key,event.target.valueAsNumber)}/>
            </label>)}
          </div>
          <p>Occupancy {slot.observation?.kind || 'unknown'}{Number.isFinite(slot.observation?.difference) ?
            ' · difference '+slot.observation.difference.toFixed(3) : ''}</p>
          {aruco && slot.observation?.reason && <p>{slot.observation.reason}</p>}
          <p>Pending {materialName(slot.pending)} · Confirmed {materialName(slot.confirmed)}</p>
          <p>Last confirmed change {timeLabel(slot.lastChange)}</p>
          {slot.error && <p role="status">{slot.error}</p>}
          {!aruco && <details><summary>Raw predictions and confidence</summary>
            <ol>{[...(slot.raw || [])].sort((a,b)=>b.probability-a.probability).map(prediction=>
              <li key={prediction.className}>{prediction.className} · {(prediction.probability*100).toFixed(1)}%</li>)}</ol>
          </details>}
        </section>;
      })}
    </div>
    <details><summary>Recognition error log</summary>
      <ul>{scanner.errors.map((entry,index)=><li key={index}>{timeLabel(entry.at)} · {entry.message}</li>)}</ul>
    </details>
  </aside>;
}
