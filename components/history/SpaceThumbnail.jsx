'use client';
/* Authenticated images must not be persisted by the Next image optimizer. */
/* eslint-disable @next/next/no-img-element */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { listGenerations } from '@/features/exploration/spaceHistory';
import { exhibitionLibraryCache } from '@/features/exploration/libraryCache';

function CachedThumbnail({ownerId,src,alt,className,eager}) {
  const container=useRef(null);
  const [source,setSource]=useState('');
  useLayoutEffect(()=>{
    let active=true,visible=true,observer,release,request;
    const show=entry=>{
      if (!active || !visible || !entry) return;
      release?.();
      release=exhibitionLibraryCache.retain(entry);
      setSource(entry.url);
    };
    const load=()=>{
      const existing=exhibitionLibraryCache.image(ownerId,src);
      if (existing) {show(existing);return;}
      if (request) return;
      const controller=new AbortController();
      request=controller;
      void exhibitionLibraryCache.loadImage(ownerId,src,async signal=>{
        const response=await fetch(src,{cache:'no-store',signal});
        if (!response.ok) throw new Error('Thumbnail unavailable.');
        return response.blob();
      },controller.signal).then(show).catch(()=>{}).finally(()=>{if(request===controller)request=null;});
    };
    if (eager || typeof IntersectionObserver==='undefined') load();
    else {
      const existing=exhibitionLibraryCache.image(ownerId,src);
      if (existing) show(existing);
      observer=new IntersectionObserver(([entry])=>{
        visible=entry.isIntersecting;
        if (visible) load();
        else {request?.abort();request=null;release?.();release=undefined;setSource('');}
      },{rootMargin:'180px'});
      if (container.current?.parentElement) observer.observe(container.current.parentElement);
    }
    return ()=>{active=false;observer?.disconnect();request?.abort();release?.();};
  },[ownerId,src,eager]);
  return source ? <img src={source} alt={alt} className={className}/> : <div ref={container} className={className}/>;
}

export default function SpaceThumbnail({space,ownerId,className='',alt='',loadImage=true,eager=false}) {
  const t = useTranslations('history');
  const [localUrl,setLocalUrl]=useState('');
  useEffect(()=>{
    if(!loadImage || space.thumbnail)return;
    let active=true;
    let url;
    listGenerations(space.id).then(records=>{
      const blob=records.at(-1)?.imageBlob;
      if(active && blob instanceof Blob) {url=URL.createObjectURL(blob);setLocalUrl(url);}
    }).catch(()=>{});
    return()=>{active=false;if(url)URL.revokeObjectURL(url);};
  },[loadImage,space.id,space.thumbnail]);
  const src=loadImage ? space.thumbnail||localUrl : '';
  if (ownerId && src?.startsWith('/api/spaces/image?version=')) {
    return <CachedThumbnail key={`${ownerId}:${src}`} ownerId={ownerId} src={src} alt={alt} className={className} eager={eager}/>;
  }
  return src?<img src={src} alt={alt} className={className} loading="lazy"/>:<div className={`${className} flex items-center justify-center bg-[#f0f0ef] text-xs text-[#626a63]`} aria-label={t('previewUnavailable')}/>;
}
