'use client';

import {useEffect,useState} from 'react';
import Image from 'next/image';
import {SPACE_TYPES} from '@/features/exploration/spaceTypes';
import {japaneseSpaces} from '@/features/exploration/spacePresentation';
import gallery from '@/components/SpaceSelectionExperience.module.css';
import styles from './RemoteDisplay.module.css';

export default function DisplaySpaceCarousel({headingClassName,navigationFontClassName,featuredSpace,entering=false,carouselRef}) {
  const [idleIndex,setIndex]=useState(0);
  const featuredIndex=SPACE_TYPES.findIndex(space=>space.id===featuredSpace);
  const index=featuredIndex<0 ? idleIndex : featuredIndex;
  useEffect(()=>{
    if (featuredSpace || entering) return;
    const preference=window.matchMedia('(prefers-reduced-motion: reduce)');
    let timer;
    const schedule=()=>{
      window.clearInterval(timer);
      if (!document.hidden && !preference.matches) timer=window.setInterval(()=>setIndex(value=>(value+1)%SPACE_TYPES.length),5000);
    };
    schedule();
    document.addEventListener('visibilitychange',schedule);
    preference.addEventListener('change',schedule);
    return ()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',schedule);preference.removeEventListener('change',schedule);};
  },[featuredSpace,entering]);
  const featured=SPACE_TYPES[index];
  const sideCount=Math.max(index,SPACE_TYPES.length-index-1);
  const normalWidth=Math.min(15,(38.5-sideCount*1.1)/sideCount);
  return <main ref={carouselRef} className={`${gallery.page} ${styles.carouselPage} ${navigationFontClassName || ''}`}>
    <header className={gallery.heading}>
      <h1 className={headingClassName}><Image src="/auth/iconspacee.svg" alt="" width={32} height={28} aria-hidden="true"/>Spaceee</h1>
      <p className={gallery.headline}><span className={gallery.headlineFirst}><span className={gallery.aiIcons} aria-hidden="true"><Image src="/space-selection/ai-claude.svg" alt="" width={38} height={38}/><span><Image src="/space-selection/ai-openai.svg" alt="" width={23} height={23}/></span><span><Image src="/space-selection/ai-gemini.svg" alt="" width={23} height={23}/></span></span>AIと素材が出会うと、</span><br/>いつもの空間はどう変わるだろう？</p>
    </header>
    <section className={gallery.gallery} aria-label="空間のギャラリー" data-entering={entering}>
      <div className={gallery.cards}>
        {SPACE_TYPES.map((space,position)=>{
          const active=position===index;
          const width=active?23:normalWidth;
          const left=active?38.5:position<index?38.5-1.1-width-(index-position-1)*(width+1.1):61.5+1.1+(position-index-1)*(width+1.1);
          return <article key={space.id} className={gallery.card} data-featured={active} style={{'--card-left':`${left}%`,'--card-width':`${width}%`}}>
            <span className={gallery.cardArt} data-space-card={space.id}><Image src={space.image} alt={japaneseSpaces[space.id].name} fill sizes="(max-width: 680px) 30vw, (max-width: 1200px) 22vw, 280px" style={{objectPosition:space.position}} loading="eager"/></span>
          </article>;
        })}
      </div>
      <div key={featured.id} className={gallery.details}>
        <h2 className={gallery.spaceTitle}>{japaneseSpaces[featured.id].name}</h2>
        <p className={gallery.caption}>{japaneseSpaces[featured.id].description}</p>
      </div>
    </section>
  </main>;
}
