'use client';

import {useEffect,useState} from 'react';
import Image from 'next/image';
import styles from './SpaceSelectionExperience.module.css';

export const SPACE_CARD_EXPANSION_MS=860;

export default function SpaceCardExpansion({space,bounds,onComplete}) {
  const [expanded,setExpanded]=useState(false);

  useEffect(()=>{
    let secondFrame;
    const firstFrame=requestAnimationFrame(()=>{secondFrame=requestAnimationFrame(()=>setExpanded(true));});
    const timer=onComplete ? window.setTimeout(onComplete,SPACE_CARD_EXPANSION_MS) : undefined;
    return ()=>{
      cancelAnimationFrame(firstFrame);
      cancelAnimationFrame(secondFrame);
      window.clearTimeout(timer);
    };
  },[onComplete]);

  return <div className={styles.expansionOverlay} data-expanded={expanded} aria-hidden="true"
    style={{top:expanded ? 0 : bounds.top,left:expanded ? 0 : bounds.left,
      width:expanded ? '100vw' : bounds.width,height:expanded ? '100dvh' : bounds.height,borderRadius:expanded ? 0 : 6}}>
    <Image src={space.displayImage} alt="" fill priority sizes="100vw" style={{objectPosition:expanded ? 'center' : space.position}}/>
  </div>;
}
