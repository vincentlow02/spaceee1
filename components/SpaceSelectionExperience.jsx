'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { ArrowUpRight, ChevronLeft } from 'lucide-react';
import SpaceeHome from './SpaceeHome';
import SpaceCardExpansion, {SPACE_CARD_EXPANSION_MS} from './SpaceCardExpansion';
import { pendingInlineGeneration } from '@/features/exploration/generationRecovery';
import { SPACE_TYPES } from '@/features/exploration/spaceTypes';
import { japaneseSpaces } from '@/features/exploration/spacePresentation';
import styles from './SpaceSelectionExperience.module.css';


const selectedSpaceKey = 'spaceee-selected-space-type';
const validSpace = id => SPACE_TYPES.some(space => space.id === id);

export default function SpaceSelectionExperience({ headingClassName, navigationFontClassName, remote }) {
  const [selectedType, setSelectedType] = useState(remote?.initialState?.spaceType || null);
  const [draftType, setDraftType] = useState(remote?.initialState?.featuredSpace || remote?.initialState?.spaceType || SPACE_TYPES[0].id);
  const [workspaceMounted, setWorkspaceMounted] = useState(remote?.initialState?.stage === 'materials');
  const [inWorkspace, setInWorkspace] = useState(remote?.initialState?.stage === 'materials');
  const [attractMode, setAttractMode] = useState(false);
  const [entering, setEntering] = useState(false);
  const [expandingCard, setExpandingCard] = useState(null);
  const [expandedEntry, setExpandedEntry] = useState(false);
  const [revealControls, setRevealControls] = useState(false);
  const selectionTimer = useRef(null);
  const idleTimer = useRef(null);
  const cardsContainer = useRef(null);
  const cardElements = useRef({});
  const swipeStart = useRef(null);
  const swiped = useRef(false);

  useEffect(() => {
    let savedType = null;
    try { savedType = sessionStorage.getItem(selectedSpaceKey); } catch {}
    if (!remote && validSpace(savedType)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedType(savedType);
      setDraftType(savedType);
    }
    if (!remote && pendingInlineGeneration()) {
      if (validSpace(savedType)) {
        setSelectedType(savedType);
        setDraftType(savedType);
        setWorkspaceMounted(true);
        setInWorkspace(true);
      }
    }
    return () => window.clearTimeout(selectionTimer.current);
  }, [remote]);

  useEffect(() => {
    if (inWorkspace) return undefined;
    const resetIdleTimer = () => {
      window.clearTimeout(idleTimer.current);
      setAttractMode(false);
      if (document.visibilityState !== 'visible') return;
      idleTimer.current = window.setTimeout(() => setAttractMode(true), 60_000);
    };
    const activityEvents = ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'wheel', 'focusin'];
    activityEvents.forEach(eventName => window.addEventListener(eventName, resetIdleTimer, {passive:true}));
    document.addEventListener('visibilitychange', resetIdleTimer);
    resetIdleTimer();
    return () => {
      window.clearTimeout(idleTimer.current);
      activityEvents.forEach(eventName => window.removeEventListener(eventName, resetIdleTimer));
      document.removeEventListener('visibilitychange', resetIdleTimer);
    };
  }, [inWorkspace]);

  useEffect(() => {
    if (inWorkspace || entering) return undefined;
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    let timer;
    const advance = () => {
      if (document.hidden || motionPreference.matches) return;
      setDraftType(current => {
        const index = SPACE_TYPES.findIndex(space => space.id === current);
        return SPACE_TYPES[(index + 1) % SPACE_TYPES.length].id;
      });
      timer = window.setTimeout(advance, 5000);
    };
    const schedule = delay => {
      window.clearTimeout(timer);
      if (!document.hidden && !motionPreference.matches) timer = window.setTimeout(advance, delay);
    };
    const pauseForInteraction = () => schedule(10000);
    const activityEvents = ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'wheel', 'focusin'];
    activityEvents.forEach(eventName => window.addEventListener(eventName, pauseForInteraction, {passive:true}));
    document.addEventListener('visibilitychange', pauseForInteraction);
    motionPreference.addEventListener('change', pauseForInteraction);
    schedule(5000);
    return () => {
      window.clearTimeout(timer);
      activityEvents.forEach(eventName => window.removeEventListener(eventName, pauseForInteraction));
      document.removeEventListener('visibilitychange', pauseForInteraction);
      motionPreference.removeEventListener('change', pauseForInteraction);
    };
  }, [inWorkspace, entering]);

  const openSelection = useCallback(() => {
    setRevealControls(false);
    setDraftType(selectedType);
    setInWorkspace(false);
    remote?.onOpenSpaceSelection(selectedType);
  }, [selectedType,remote]);

  const cancelSelection = useCallback(() => {
    window.clearTimeout(selectionTimer.current);
    selectionTimer.current = null;
    setEntering(false);
    setDraftType(selectedType);
    setInWorkspace(true);
    remote?.onEnterSpace(selectedType);
  }, [selectedType,remote]);

  useEffect(()=>{
    if (!inWorkspace && !entering) remote?.onGalleryFocus(draftType);
  },[remote,draftType,inWorkspace,entering]);

  const enterSpace = useCallback(spaceId => {
    if (!validSpace(spaceId) || selectionTimer.current !== null) return;
    window.clearTimeout(idleTimer.current);
    setAttractMode(false);
    setEntering(true);
    const space = SPACE_TYPES.find(item => item.id === spaceId);
    const rect = cardElements.current[spaceId]?.querySelector(`.${styles.cardArt}`)?.getBoundingClientRect();
    const useExpansion = rect && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (useExpansion) {
      const preload = new window.Image();
      preload.src = space.displayImage;
      const bounds = { top: rect.top, left: rect.left, width: rect.width, height: rect.height };
      setExpandingCard({space,bounds});
    }
    remote?.onEnterSpace(spaceId);
    const enter = () => {
      selectionTimer.current = null;
      setEntering(false);
      setExpandingCard(null);
      setDraftType(spaceId);
      setSelectedType(spaceId);
      try { sessionStorage.setItem(selectedSpaceKey, spaceId); } catch {}
      setWorkspaceMounted(true);
      setExpandedEntry(Boolean(useExpansion));
      setRevealControls(Boolean(useExpansion));
      setInWorkspace(true);
    };
    selectionTimer.current = window.setTimeout(enter, useExpansion ? SPACE_CARD_EXPANSION_MS :
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 280);
  }, [remote]);

  const selectSpace = useCallback(spaceId => {
    if (!validSpace(spaceId)) return;
    window.clearTimeout(selectionTimer.current);
    selectionTimer.current = null;
    setEntering(false);
    setExpandingCard(null);
    setAttractMode(false);
    setDraftType(spaceId);
  }, []);

  const endExperience = useCallback(() => {
    window.clearTimeout(selectionTimer.current);
    selectionTimer.current = null;
    try { sessionStorage.removeItem(selectedSpaceKey); } catch {}
    setSelectedType(null);
    setDraftType(SPACE_TYPES[0].id);
    setWorkspaceMounted(false);
    setInWorkspace(false);
    setExpandingCard(null);
    remote?.onEndExperience();
  }, [remote]);

  const featuredSpace = SPACE_TYPES.find(space => space.id === draftType) ?? null;
  const featuredIndex = featuredSpace ? SPACE_TYPES.findIndex(space => space.id === featuredSpace.id) : -1;
  const sideCount = featuredSpace ? Math.max(featuredIndex, SPACE_TYPES.length - featuredIndex - 1) : 0;
  const standardCardWidth = featuredSpace ? Math.min(15, (38.5 - sideCount * 1.1) / sideCount) : 14;

  useEffect(() => {
    if (inWorkspace || !window.matchMedia('(max-width: 680px)').matches) return;
    const container = cardsContainer.current;
    const card = cardElements.current[draftType];
    if (container && card) container.scrollTo({
      left: card.offsetLeft + card.offsetWidth / 2 - container.clientWidth / 2,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }, [draftType, inWorkspace]);

  return <>
    {!inWorkspace && <main className={`${styles.page} ${navigationFontClassName || ''}`} data-attracting={attractMode}>
      <header className={styles.heading}>
        <h1 className={headingClassName}><Image src="/auth/iconspacee.svg" alt="" width={32} height={28} aria-hidden="true"/>Spaceee</h1>
        <p className={styles.headline}><span className={styles.headlineFirst}><span className={styles.aiIcons} aria-hidden="true"><Image src="/space-selection/ai-claude.svg" alt="" width={38} height={38}/><span><Image src="/space-selection/ai-openai.svg" alt="" width={23} height={23}/></span><span><Image src="/space-selection/ai-gemini.svg" alt="" width={23} height={23}/></span></span>AIと素材が出会うと、</span><br/>いつもの空間はどう変わるだろう？</p>
      </header>
      <section className={styles.gallery} aria-label="空間を選択" data-entering={entering}>
        <div className={styles.cards} ref={cardsContainer}
          onTouchStart={event => {if (event.touches.length === 1) {swiped.current=false;swipeStart.current={x:event.touches[0].clientX,y:event.touches[0].clientY};}}}
          onTouchEnd={event => {
            if (!swipeStart.current || !event.changedTouches.length) return;
            const dx=event.changedTouches[0].clientX-swipeStart.current.x;
            const dy=event.changedTouches[0].clientY-swipeStart.current.y;
            swipeStart.current=null;
            if (Math.abs(dx)<45 || Math.abs(dx)<=Math.abs(dy)) return;
            swiped.current=true;
            const index=SPACE_TYPES.findIndex(space=>space.id===draftType);
            selectSpace(SPACE_TYPES[Math.max(0,Math.min(SPACE_TYPES.length-1,index+(dx<0?1:-1)))].id);
          }}>
          {SPACE_TYPES.map((space, index) => {
            const featured = space.id === featuredSpace?.id;
            const cardWidth = featured ? 23 : standardCardWidth;
            const cardLeft = featured ? 38.5 : index < featuredIndex
              ? 38.5 - 1.1 - cardWidth - (featuredIndex - index - 1) * (cardWidth + 1.1)
              : 61.5 + 1.1 + (index - featuredIndex - 1) * (cardWidth + 1.1);
            return (
              <article key={space.id} className={styles.card} data-featured={featured}
                ref={node => { cardElements.current[space.id] = node; }}
                style={{'--card-left': `${cardLeft}%`, '--card-width': `${cardWidth}%`}}>
                <button
                  type="button"
                  className={styles.cardSelect}
                  aria-label={featured ? `${japaneseSpaces[space.id].name}に入る` : `${japaneseSpaces[space.id].name}を選択`}
                  aria-pressed={featured}
                  onClick={() => {if (swiped.current) {swiped.current=false;return;} featured ? enterSpace(space.id) : selectSpace(space.id);}}
                >
                  <span className={styles.cardArt}>
                    <Image
                      src={space.image}
                      alt=""
                      fill
                      sizes="(max-width: 680px) 30vw, (max-width: 1200px) 22vw, 280px"
                      style={{ objectPosition: space.position }}
                      loading="eager"
                    />
                  </span>
                </button>
              </article>
            );
          })}
        </div>
        {featuredSpace && <div key={featuredSpace.id} className={styles.details}>
          <h2 className={styles.spaceTitle} aria-live="polite">{japaneseSpaces[featuredSpace.id].name}</h2>
          <p className={styles.caption}>{japaneseSpaces[featuredSpace.id].description}</p>
          <button
            type="button"
            className={styles.enter}
            aria-label={`${japaneseSpaces[featuredSpace.id].name}に入る`}
            disabled={entering}
            onClick={() => enterSpace(featuredSpace.id)}
          >
            空間に入る <ArrowUpRight size={15} aria-hidden="true" />
          </button>
        </div>}
      </section>
      {workspaceMounted && <div className={styles.selectionActions}>
        <button type="button" className={styles.back} onClick={cancelSelection}><ChevronLeft size={16}/> 戻る</button>
      </div>}
    </main>}
    <div
      className={styles.workspaceHost}
      hidden={!inWorkspace}
      data-expanded-entry={expandedEntry}
      data-reveal-workspace-controls={revealControls}
      onAnimationEnd={event => {
        // The dock finishes last. Clear the flag so it won't replay within the workspace.
        if (event.target.tagName === 'FORM') setRevealControls(false);
      }}
    >
      {workspaceMounted && <SpaceeHome
        headingClassName={headingClassName}
        navigationFontClassName={navigationFontClassName}
        selectedType={selectedType}
        selectedSpaceName={SPACE_TYPES.find(space => space.id === selectedType)?.name}
        exhibitionMode
        workspaceVisible={inWorkspace}
        remote={remote}
        onOpenSpaceSelection={openSelection}
        onEndExperience={endExperience}
      />}
    </div>
    {expandingCard && <SpaceCardExpansion space={expandingCard.space} bounds={expandingCard.bounds}/>}
  </>;
}
