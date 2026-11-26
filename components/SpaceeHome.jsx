'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useSpaceGeneration } from '@/features/exploration/useSpaceGeneration';
import { latencyAuditEnabled } from '@/features/exploration/latencyAudit';
import { createMaterialSlots } from '@/features/materials/materialViewModel';
import { createMaterialSelectionSnapshot, getMaterialSelectionEligibility } from '@/features/materials/materialSelectionState';
import { useSpaceWorkspaceMaterials } from '@/features/workspace/useSpaceWorkspaceMaterials';
import { getMaterialById } from '@/lib/materials/materials';
import { getSpaceType } from '@/features/exploration/spaceTypes';
import { deleteSpace, listGenerations, listSpaces, listSpacesWithStatus, renameSpace, titleForSpace, publishSpace, retryPendingHistory } from '@/features/exploration/historyRepository';
import { ensureGuest } from '@/lib/supabase/browser';
import { exhibitionLibraryCache } from '@/features/exploration/libraryCache';
import { persistFrontendGenerationEvents } from '@/features/exploration/generationJobsClient';
import { isConfirmedGenerationFailure, pendingInlineGeneration } from '@/features/exploration/generationRecovery';
import { X } from 'lucide-react';
import SpaceGallery from './history/SpaceGallery';
import { Button } from './ui/button';
import { Dialog,DialogContent,DialogTitle,DialogDescription } from './ui/dialog';
import { AlertDialog,AlertDialogContent,AlertDialogTitle,AlertDialogDescription,AlertDialogCancel } from './ui/alert-dialog';
import GenerationExperience from './GenerationExperience';
import ExhibitionGenerationResult from './ExhibitionGenerationResult';
import WorkspaceShell from './workspace/WorkspaceShell';
import CameraRecognitionPanel from './workspace/CameraRecognitionPanel';
import MaterialComposer from './workspace/MaterialComposer';
import ImmersiveRoomViewer from './workspace/ImmersiveRoomViewer';
import MaterialLibrary from './workspace/MaterialLibrary';
import styles from './SpaceeHome.module.css';

export default function SpaceeHome({headingClassName,navigationFontClassName,selectedType:initialSelectedType,selectedSpaceName,exhibitionMode=false,onOpenSpaceSelection,onEndExperience,remote,workspaceVisible=true}) {
  const t = useTranslations('spaceActions');
  const home = useTranslations('home');
  const scanner = useTranslations('camera');
  const composer = useTranslations('composer');
  const {liveState,status,error,videoRef,onVideoReady,onCameraError,calibration,
    cameraStarted,setCameraStarted,cameraKey,cameraOpen,cameraStatus,setCameraStatus,activePosition,
    setActivePosition,selection,selectLibrary,removeLibrary,restoreSelection,clearSelection,
    stopCamera,restartCamera} = useSpaceWorkspaceMaterials(remote?.scanLiveState);
  // Keep the Result view after a restored task releases its temporary UI lock.
  const [currentView,setView] = useState(() =>
    exhibitionMode && !remote?.guardianEnabled && pendingInlineGeneration() ? 'result' : 'create');
  const [localSelectedType] = useState(initialSelectedType || 'living-room');
  const selectedType = exhibitionMode ? (initialSelectedType || localSelectedType) : localSelectedType;
  const [panelView,setPanelView] = useState(()=>remote?.initialState?.openMaterialCards ? 'materials' : null);
  const [selectionNotice,setSelectionNotice] = useState('');
  const [historyNotice,setHistoryNotice] = useState('');
  const [action,setAction] = useState(null);
  const [actionTitle,setActionTitle] = useState('');
  const [actionBusy,setActionBusy] = useState(false);
  const [historyRevision,setHistoryRevision] = useState(0);
  const [historyReady,setHistoryReady] = useState(false);
  const [spacesError,setSpacesError] = useState(false);
  const [spaces,setSpaces] = useState([]);
  const [activeSpaceId,setActiveSpaceId] = useState(null);
  const {generation,generate,checkStatus,restore,reset,isLocked,leaveUnresolved,retrySave} = useSpaceGeneration({
    exhibitionMode,ownerOnly:Boolean(remote),restorePendingOnMount:!remote?.guardianEnabled,
  });
  const locked = ['generating','saving','save_failed','error'].includes(generation.status);
  const view = locked ? 'result' : currentView;
  const activeSpaceIdRef = useRef(null);
  const spacesRef = useRef([]);
  const displayObjectUrlRef = useRef(null);
  const navigationRef = useRef(0);
  const introRef = useRef(null);
  const eligibility = getMaterialSelectionEligibility(selection, liveState);
  const materials = createMaterialSlots(selection.map((entry,index) => ({...entry,position:index+1})));
  const selectedCount = materials.filter(slot => slot.material).length;
  const remoteRestored = useRef(false);
  const [remoteRestoreApplied,setRemoteRestoreApplied] = useState(false);
  useEffect(() => {
    if (!remote || remoteRestored.current) return;
    remoteRestored.current = true;
    const initial=remote.initialState;
    if (initial?.materialSlots) {
      restoreSelection(initial.materialSlots.map(slot=>slot.source==='library' ? slot.materialId : null));
    } else if (initial?.materialIds?.length) restoreSelection(initial.materialIds);
    setRemoteRestoreApplied(true);
  }, [remote, restoreSelection]);
  useEffect(() => {
    if (!remote || !workspaceVisible || !remoteRestoreApplied || generation.status !== 'idle') return;
    const ids = [...new Set(selection.map(slot => slot.materialId).filter(Boolean))];
    remote.hasRestored.current = true;
    remote.onMaterialsChange(selectedType, ids, selection);
  }, [remote, selectedType, selection, generation.status,workspaceVisible,remoteRestoreApplied]);
  useEffect(() => {
    if (remote && generation.generationId) remote.onGenerationChange(generation);
  }, [remote, generation]);
  let composerHint = composer('ready');
  if (eligibility.reason === 'duplicate-material') composerHint = composer('duplicate');
  else if (activePosition && panelView === 'materials') composerHint = composer('selectPosition',{position:activePosition});
  else if (selectedCount === 0) composerHint = composer('addFromLibrary');
  else if (selectedCount < 3) composerHint = composer('moreMaterials',{count:3-selectedCount});
  if (selectionNotice) composerHint = selectionNotice;
  if (exhibitionMode && error && !panelView && selectedCount === 0) composerHint = error;
  const cameraLiveLabel = cameraStatus === 'active'
    ? scanner('cameraLive')
    : cameraStatus === 'requesting'
      ? scanner('cameraStarting')
      : cameraStatus === 'error'
        ? scanner('cameraUnavailableShort')
        : scanner('cameraOffline');

  useEffect(() => {
    if (locked || isLocked()) return;
    let mounted = true;
    ensureGuest().catch(()=>{if(mounted)setHistoryNotice(t('sessionUnavailable'));});
    if (remote?.ownerId) return ()=>{mounted=false;};
    listSpacesWithStatus().then(({spaces:records,error:loadError}) => {
      if (mounted) {spacesRef.current = records; setSpaces(records); setSpacesError(Boolean(loadError)); setHistoryReady(true);}
    }).catch(() => {
      if (mounted) {setHistoryReady(true); setSpacesError(true); setHistoryNotice(t('localUnavailable'));}
    });
    return () => {mounted = false;};
  },[isLocked,locked,remote?.ownerId,t]);

  useEffect(() => () => {
    if (displayObjectUrlRef.current) URL.revokeObjectURL(displayObjectUrlRef.current);
  },[]);

  useEffect(() => {
    if (generation.serverPersisted && generation.persistentJobsEnabled) {
      void persistFrontendGenerationEvents(generation.generationId).catch(() => {});
    }
  },[generation.generationId,generation.persistentJobsEnabled,generation.serverPersisted]);

  const lastLibraryGeneration=useRef(null);
  useEffect(()=>{
    if (!remote?.ownerId || !generation.serverPersisted || !generation.savedImageUrl ||
        !generation.generationId || lastLibraryGeneration.current===generation.generationId) return;
    lastLibraryGeneration.current=generation.generationId;
    exhibitionLibraryCache.invalidate(remote.ownerId);
  },[remote?.ownerId,generation.generationId,generation.savedImageUrl,generation.serverPersisted]);

  function clearDraft() {
    stopCamera();
    clearSelection();
    setActivePosition(null);
    setSelectionNotice('');
  }

  function confirmDiscard() {
    if (isLocked()) return false;
    const dirtyDraft = view === 'create' && (selectedCount > 0 || (!exhibitionMode && cameraStarted));
    return !dirtyDraft || window.confirm(t('discardDraft'));
  }

  function startNewSpace({force = false, confirmedFailure = false} = {}) {
    if (!force && !confirmedFailure && !confirmDiscard()) return false;
    if (!reset({confirmedFailure})) return false;
    navigationRef.current += 1;
    clearDraft();
    if (displayObjectUrlRef.current) {URL.revokeObjectURL(displayObjectUrlRef.current); displayObjectUrlRef.current = null;}
    activeSpaceIdRef.current = null;
    setActiveSpaceId(null);
    setView('create');
    setPanelView(null);
    setHistoryNotice('');
    requestAnimationFrame(() => introRef.current?.focus({preventScroll:true}));
    return true;
  }

  function endExperience() {
    if (!startNewSpace({force:true})) return;
    if (exhibitionMode) onEndExperience?.();
  }


  async function resetFailedGeneration() {
    if (!isConfirmedGenerationFailure(generation.errorKind)) return;
    if (remote && generation.errorKind==='failed' && generation.errorCode!=='EXHIBITION_BUSY') {
      if (!reset({confirmedFailure:true})) return;
      setView('create');
      setPanelView('materials');
      remote.onReturnToMaterials(selectedType,selection.map(slot=>slot.materialId).filter(Boolean));
      return;
    }
    if (exhibitionMode) {
      await leaveGeneration();
      return;
    }
    if (window.confirm(home('confirmGenerationReset',{id:generation.generationId}))) {
      startNewSpace({confirmedFailure:true});
    }
  }

  async function leaveGeneration() {
    if (!await leaveUnresolved()) return;
    clearDraft();
    onEndExperience?.();
  }

  function checkGenerationStatus() {
    setView('result');
    activeSpaceIdRef.current = generation.spaceId;
    setActiveSpaceId(generation.spaceId);
    return checkStatus();
  }

  function showVersion(record, spaceId, navigationId) {
    if (!record?.snapshot?.materials?.length || (!record.imageBlob && !record.sourceImageUrl)) {
      setHistoryNotice(t('incomplete'));
      return false;
    }
    const objectUrl = record.imageBlob instanceof Blob ? URL.createObjectURL(record.imageBlob) : null;
    const imageUrl = objectUrl || record.sourceImageUrl;
    if (navigationId !== navigationRef.current || isLocked()) {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      return false;
    }
    stopCamera();
    if (!restore({snapshot:record.snapshot,initialRequest:record.initialRequest || '',imageUrl,version:record.version,userRequest:record.userRequest || '',spatialPlan:record.spatialPlan || null,generationId:record.id,serverPersisted:record.cloud === true})) {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      return false;
    }
    if (displayObjectUrlRef.current) URL.revokeObjectURL(displayObjectUrlRef.current);
    displayObjectUrlRef.current = objectUrl;
    activeSpaceIdRef.current = spaceId;
    setActiveSpaceId(spaceId);
    restoreSelection([...record.snapshot.materials].sort((a,b)=>a.position-b.position).map(m=>m.materialId));
    setView('result');
    setPanelView(null);
    setHistoryNotice(record.imageBlob || record.cloud ? '' : t('temporaryImage'));
    return true;
  }

  async function openSpace(spaceId) {
    if (!confirmDiscard()) return false;
    const navigationId = ++navigationRef.current;
    try {
      const records = await listGenerations(spaceId);
      if (navigationId !== navigationRef.current) return false;
      const latest = [...records].reverse().find(record => record?.snapshot?.materials?.length === 3);
      if (!latest) {setHistoryNotice(t('noResult')); return false;}
      return showVersion(latest,spaceId,navigationId);
    } catch {setHistoryNotice(t('loadError')); return false;}
  }

  function openMaterials() {
    if (isLocked()) return false;
    if (view !== 'create') {
        activeSpaceIdRef.current = null;
      setActiveSpaceId(null);
      stopCamera();
      setActivePosition(selection.findIndex(slot => !slot.materialId) + 1 || 1);
      setView('create');
    }
    setPanelView('materials');
    return true;
  }

  function addLibraryMaterial(materialId,targetPosition) {
    if (isLocked() || view !== 'create') return;
    if (!getMaterialById(materialId)) {setSelectionNotice(composer('selectionInvalid')); return;}
    const position = targetPosition ?? activePosition ?? (selection.findIndex(slot => !slot.materialId) + 1 || null);
    if (!position) {setSelectionNotice(composer('selectSlot')); return;}
    selectLibrary(position,materialId);
    const nextEmptyPosition = selection.findIndex((slot,index) => index + 1 !== position && !slot.materialId) + 1;
    setActivePosition(nextEmptyPosition || null);
    setSelectionNotice('');
  }

  function generateSpace() {
    if (isLocked() || !eligibility.eligible || (remote && !remote.canGenerate())) return;
    const clickStartedAt = remote && latencyAuditEnabled() ? performance.now() : null;
    navigationRef.current += 1;
    const changed = generation.snapshot && selection.some((slot,index)=>slot.materialId!==generation.snapshot.materials.find(m=>m.position===index+1)?.materialId);
    if (changed) {activeSpaceIdRef.current=null;setActiveSpaceId(null);}
    const nextVersion = 1;
    const spaceId=activeSpaceIdRef.current || crypto.randomUUID();
    const snapshot={...createMaterialSelectionSnapshot(selection,liveState),spaceType:selectedType};
    const materialNames=snapshot.materials.map(material=>getMaterialById(material.materialId)?.name || material.materialId);
    const previous=spacesRef.current.find(space=>space.id===spaceId);
    const persistence={spaceId,version:nextVersion,title:previous?.title || titleForSpace('',materialNames),initialRequest:''};
    activeSpaceIdRef.current = spaceId;
    setActiveSpaceId(spaceId);
    stopCamera();
    setHistoryNotice('');
    setPanelView(null);
    setView('result');
    return generate(snapshot,nextVersion,persistence,{clickStartedAt,confirmGeneration:remote?.confirmGeneration});
  }

  async function refreshHistory() {
    if (remote?.ownerId) {setHistoryRevision(x=>x+1);return;}
    const {spaces:records,error:loadError}=await listSpacesWithStatus();spacesRef.current=records;setSpaces(records);setSpacesError(Boolean(loadError));setHistoryRevision(x=>x+1);
  }
  async function handleLogout() {
    if (!startNewSpace({force:true})) return;
    await ensureGuest();
    await refreshHistory();
  }
  function handleRename(space) {setActionTitle(space.title);setAction({kind:'rename',space});}
  function handleDelete(space) {setAction({kind:'delete',space});}
  async function handleShare(space) {
    try {await publishSpace(space);if (remote?.ownerId) exhibitionLibraryCache.invalidate(remote.ownerId);await refreshHistory();setHistoryNotice(space.published?t('unpublishSuccess'):t('shareSuccess'));}
    catch {setHistoryNotice(t('shareError'));}
  }
  async function commitAction() {
    if(!action || actionBusy)return;
    setActionBusy(true);
    try {
      if(action.kind==='rename') await renameSpace(action.space.id,actionTitle,action.space);
      else {await deleteSpace(action.space.id,action.space);if(activeSpaceIdRef.current===action.space.id)startNewSpace({force:true});}
      if (remote?.ownerId) exhibitionLibraryCache.invalidate(remote.ownerId,action.kind==='delete' ? action.space : undefined);
      await refreshHistory();setHistoryNotice(action.kind==='rename'?t('renameSuccess'):t('deleteSuccess'));setAction(null);
    } catch {setHistoryNotice(t('updateError'));}
    finally {setActionBusy(false);}
  }
  function showGallery(scope) {
    if(!confirmDiscard())return false;
    stopCamera();setPanelView(scope === 'history' ? 'spaces' : null);setView(scope);return true;
  }
  function reuseMaterials(space) {
    if(!startNewSpace())return false;
    restoreSelection([...space.materials].sort((a,b)=>a.position-b.position).map(m=>m.materialId));
    return true;
  }

  const selectedSpace = getSpaceType(selectedType);
  const rememberRecentSpaces=useCallback(records=>{spacesRef.current=records;setSpaces(records);},[]);
  function changeSpace() {
    if (locked || isLocked()) return;
    stopCamera();
    onOpenSpaceSelection?.();
  }

  return <div className={navigationFontClassName}>
    <WorkspaceShell hideNavigation={exhibitionMode && view === 'result'} onConnectionManagement={remote?.onOpenConnection} exhibitionMode={exhibitionMode} headingClassName={headingClassName} locked={locked} isLocked={isLocked} spaces={spaces} spacesError={spacesError} activeSpaceId={activeSpaceId} activeView={view} historyReady={Boolean(remote?.ownerId) || historyReady} onRetrySpaces={refreshHistory} onLogout={handleLogout} onNewSpace={startNewSpace} onOpenMaterials={openMaterials} onCloseMaterials={() => {setPanelView(null);}} panelView={panelView} onPanelViewChange={setPanelView} onOpenSpace={openSpace} onShowHistory={()=>showGallery('history')} contentLayout={exhibitionMode && view === 'create' ? 'exhibition' : view === 'create' ? 'creation' : 'default'}
      materialPanel={<MaterialLibrary controller={Boolean(remote)} targetPosition={activePosition} onSelectMaterial={addLibraryMaterial} onRemoveMaterial={materialId => {if (isLocked() || view !== 'create') return; const index = selection.findIndex(slot => slot.materialId === materialId && slot.source === 'library'); if (index < 0) return; removeLibrary(index + 1); setActivePosition(index + 1); setSelectionNotice('');}} removableMaterialIds={selection.filter(slot => slot.source === 'library').map(slot => slot.materialId)} selectedMaterialIds={selection.map(slot => slot.materialId).filter(Boolean)} onClose={() => {setPanelView(null);}}/>}
      spacePanel={<SpaceGallery key="secondary-history" scope="private" ownerId={remote?.ownerId} onRecent={rememberRecentSpaces} revision={historyRevision} onOpen={openSpace} onRename={handleRename} onDelete={handleDelete} onShare={handleShare} onReuse={reuseMaterials} onCreate={() => startNewSpace()} headingClassName={headingClassName}/> }>
      {historyNotice && <p className={styles.storageNotice} role="status">{historyNotice}{(historyNotice===t('localSave')||historyNotice===t('localHistorySave'))&&<Button variant="ghost" onClick={async()=>{try{await retryPendingHistory();if (remote?.ownerId) exhibitionLibraryCache.invalidate(remote.ownerId);await refreshHistory();setHistoryNotice(t('savingRetry'));}catch{setHistoryNotice(t('cloudRetryError'));}}}>{t('retrySaving')}</Button>}<button type="button" onClick={() => setHistoryNotice('')} aria-label={t('dismissNotice')}><X size={18}/></button></p>}
      {(view==='history'||view==='explore')&&panelView!=='spaces'&&<SpaceGallery key={view} scope={view==='explore'?'public':'private'} ownerId={remote?.ownerId} onRecent={rememberRecentSpaces} revision={historyRevision} onOpen={openSpace} onRename={handleRename} onDelete={handleDelete} onShare={handleShare} onReuse={reuseMaterials} onCreate={() => startNewSpace()} headingClassName={headingClassName}/>}
      <div className={`${styles.homeContent} ${exhibitionMode ? styles.exhibitionContent : ''}`} hidden={view !== 'create'}>
        {!exhibitionMode && <header className={styles.scannerHeader}>
          <div className={styles.scannerHeading}>
            <h1 ref={introRef} tabIndex={-1} className={styles.scannerTitle}>{scanner('scannerTitle')}</h1>
            {selectedType && selectedSpaceName && <p className={styles.scannerDescription} data-space-type={selectedType}>Selected Space: {selectedSpaceName}</p>}
            <p className={styles.scannerDescription}>{scanner('scannerDescription')}</p>
          </div>
          <div className={styles.cameraLive} data-state={cameraStatus}>
            <span className={styles.cameraLiveDot} aria-hidden="true"/>
            <span>{cameraLiveLabel}</span>
          </div>
        </header>}
        {exhibitionMode && selectedSpace && <ImmersiveRoomViewer key={selectedType} baseImage={selectedSpace.displayImage} spaceId={selectedType} spaceName={selectedSpace.name} locked={locked} active={workspaceVisible && view==='create'} recurringHint={Boolean(remote)} onPanChange={remote?.onPanChange} initialPan={remote?.getMaterialCamera(selectedType)}/>}
        {!exhibitionMode && <CameraRecognitionPanel cameraStarted={cameraStarted} cameraOpen={cameraOpen} cameraKey={cameraKey} cameraStatus={cameraStatus} recognitionStatus={status} liveState={liveState} materials={materials} videoRef={videoRef} calibration={calibration} activePosition={activePosition} onEnableCamera={() => setCameraStarted(true)} onSelectPosition={position => {setActivePosition(position); setPanelView('materials'); setSelectionNotice('');}} onVideoReady={onVideoReady} onCameraError={onCameraError} onCameraStatusChange={setCameraStatus} error={error} onRestart={restartCamera}/>}
        <MaterialComposer
          presentation={exhibitionMode ? 'exhibition' : 'default'}
          selectedSpace={exhibitionMode ? selectedSpace : null}
          headingClassName={headingClassName}
          onChangeSpace={changeSpace}
          spaceChangeDisabled={locked || isLocked()}
          materials={materials}
          activePosition={activePosition}
          onSelectPosition={position => {setActivePosition(position); setPanelView('materials'); setSelectionNotice('');}}
          onOpenLibrary={() => setPanelView('materials')}
          onDropMaterial={addLibraryMaterial}
          onRemoveLibrary={position => {removeLibrary(position); setSelectionNotice('');}}
          onGenerate={generateSpace}
          canGenerate={!locked && eligibility.eligible && (!remote || remote.canGenerate())}
          hint={composerHint}
          showHint={Boolean(selectionNotice) || eligibility.reason === 'duplicate-material'}
        />
      </div>
      <div className={styles.generationContent} hidden={view !== 'result' || generation.status === 'idle'}>
        {view === 'result' && generation.status !== 'idle' && (exhibitionMode ? <ExhibitionGenerationResult key={`${activeSpaceId || 'new'}-${generation.version || 0}`} generation={generation} selectedSpace={getSpaceType(generation.snapshot?.spaceType) || selectedSpace} headingClassName={headingClassName} onLeave={leaveGeneration} onCheckStatus={checkGenerationStatus} onRetrySave={retrySave} onResetFailure={resetFailedGeneration} onRecreate={endExperience} recurringHint={Boolean(remote)} qrOnly={Boolean(remote)} onPanChange={remote?.onPanChange} onExploreChange={remote?.onExploreChange}/> : <GenerationExperience key={`${activeSpaceId || 'new'}-${generation.version || 0}-${generation.imageUrl || ''}`} generation={generation} headingClassName={headingClassName} onRetry={checkGenerationStatus} onResetFailure={resetFailedGeneration} onExplore={generation.status === 'success' ? startNewSpace : undefined}/>)}
      </div>
    </WorkspaceShell>
    <Dialog open={action?.kind==='rename'} onOpenChange={open=>{if(!open&&!actionBusy)setAction(null);}}><DialogContent><DialogTitle className="text-lg font-medium">{t('renameTitle')}</DialogTitle><DialogDescription className="mt-2 text-sm text-[#626a63]">{t('renameDescription')}</DialogDescription><form onSubmit={event=>{event.preventDefault();void commitAction();}}><label className="mt-5 block text-sm">{t('spaceTitle')}<input autoFocus maxLength={80} required value={actionTitle} onChange={event=>setActionTitle(event.target.value)} className="mt-2 min-h-11 w-full rounded-lg border border-[#e5e7e2] px-3 text-base"/></label><Button className="mt-5" disabled={actionBusy||!actionTitle.trim()}>{actionBusy?t('saving'):t('save')}</Button></form></DialogContent></Dialog>
    <AlertDialog open={action?.kind==='delete'} onOpenChange={open=>{if(!open&&!actionBusy)setAction(null);}}><AlertDialogContent><AlertDialogTitle className="text-lg font-medium">{t('deleteTitle')}</AlertDialogTitle><AlertDialogDescription className="mt-2 text-sm text-[#626a63]">{t('deleteDescription',{title:action?.space.title || ''})}</AlertDialogDescription><div className="mt-6 flex justify-end gap-3"><AlertDialogCancel asChild><Button variant="outline" disabled={actionBusy}>{t('cancel')}</Button></AlertDialogCancel><Button variant="destructive" disabled={actionBusy} onClick={commitAction}>{actionBusy?t('deleting'):t('deleteSpace')}</Button></div></AlertDialogContent></AlertDialog>
  </div>;
}
