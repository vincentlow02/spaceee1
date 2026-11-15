'use client';
/* Authenticated images must not be persisted by the Next image optimizer. */
/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { listGenerations } from '@/features/exploration/spaceHistory';
export default function SpaceThumbnail({space,className='',alt='',loadImage=true}) {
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
  return src?<img src={src} alt={alt} className={className} loading="lazy"/>:<div className={`${className} flex items-center justify-center bg-[#f0f0ef] text-xs text-[#626a63]`} aria-label={t('previewUnavailable')}/>;
}
