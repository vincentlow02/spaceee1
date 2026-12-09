'use client';

/* The image displays and shares the exact original file, using a single fetch. */
/* eslint-disable @next/next/no-img-element */
import {useEffect,useRef,useState} from 'react';
import {Download} from 'lucide-react';
import SelectedMaterialSamples from '@/components/SelectedMaterialSamples';
import {getSpaceType} from '@/features/exploration/spaceTypes';
import styles from './Souvenir.module.css';

const extensions={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'};

function recordActivity(imageEndpoint,event) {
  try {
    const token=new URL(imageEndpoint,window.location.origin).searchParams.get('token');
    if (!token) return;
    void fetch('/api/exhibition/souvenir-activity',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({token,event}),keepalive:true,cache:'no-store'}).catch(()=>{});
  } catch {}
}

export default function Souvenir({imageEndpoint,trackActivity=false}) {
  const [attempt,setAttempt]=useState(0);
  const [room,setRoom]=useState(null);
  const [entries,setEntries]=useState([]);
  const [asset,setAsset]=useState(null);
  const [imageReady,setImageReady]=useState(false);
  const [failure,setFailure]=useState(imageEndpoint ? null : 'expired');
  const [sharing,setSharing]=useState(false);
  const [shareError,setShareError]=useState(false);
  const sharePending=useRef(false);

  useEffect(()=>{
    if (!imageEndpoint) return;
    const controller=new AbortController();
    const timeout=window.setTimeout(()=>controller.abort(),45_000);
    let disposed=false;
    let objectUrl;
    async function load() {
      try {
        const response=await fetch(imageEndpoint,{cache:'no-store',signal:controller.signal});
        if (disposed) return;
        if (response.status===410) {setFailure('expired');return;}
        if (!response.ok) throw new Error('IMAGE_UNAVAILABLE');
        const space=getSpaceType(response.headers.get('x-spaceee-space-type'));
        const ids=response.headers.get('x-spaceee-material-ids')?.split(',');
        if (!space || ids?.length!==3) throw new Error('RESULT_UNAVAILABLE');
        setRoom(space.name);
        setEntries(ids.map((materialId,index)=>({materialId,position:index+1})));
        const blob=await response.blob();
        if (disposed) return;
        const extension=extensions[blob.type];
        if (!extension || !blob.size) throw new Error('IMAGE_UNAVAILABLE');
        const file=new File([blob],`spaceee-space.${extension}`,{type:blob.type});
        let canShare=false;
        try {canShare=typeof navigator.share==='function' && navigator.canShare?.({files:[file]})===true;} catch {}
        objectUrl=URL.createObjectURL(blob);
        setAsset({url:objectUrl,file,canShare});
      } catch {
        if (!disposed) setFailure('network');
      } finally {window.clearTimeout(timeout);}
    }
    void load();
    return ()=>{disposed=true;window.clearTimeout(timeout);controller.abort();if (objectUrl) URL.revokeObjectURL(objectUrl);};
  },[imageEndpoint,attempt]);

  function retry() {
    setFailure(null);
    setAsset(null);
    setImageReady(false);
    setShareError(false);
    setAttempt(value=>value+1);
  }

  async function savePhoto() {
    if (!imageReady || !asset?.canShare || sharePending.current) return;
    sharePending.current=true;
    setSharing(true);
    setShareError(false);
    if(trackActivity) recordActivity(imageEndpoint,'souvenir_save_triggered');
    try {
      await navigator.share({files:[asset.file]});
    } catch (error) {
      if (error?.name!=='AbortError') setShareError(true);
    } finally {
      sharePending.current=false;
      setSharing(false);
    }
  }

  return <div className={styles.page} lang="ja">
    <header className={styles.brand}><img src="/exhibition/spaceee-mark.svg" alt="" width="30" height="26"/>Spaceee</header>
    <main>
      {failure ? <section className={styles.message}>
        <h1>{failure==='expired' ? 'このリンクは利用できません。' : '画像を読み込めませんでした。'}</h1>
        <p>{failure==='expired' ? '展示画面でQRコードを発行し直してください。' : '通信環境を確認して、もう一度お試しください。'}</p>
        {failure!=='expired' && <button className={styles.save} type="button" onClick={retry}>もう一度読み込む</button>}
      </section> : <>
        <section className={styles.intro}>
          <h1>あなたの空間を、思い出に。</h1>
          <p>選んだ素材から生まれた空間を、展示の記念に。</p>
        </section>
        <figure className={styles.artwork}>
          {asset ? <img className={styles.photo} src={asset.url} alt={room ? `${room}の作品画像` : '生成された空間'} onLoad={()=>{setImageReady(true);if(trackActivity)recordActivity(imageEndpoint,'souvenir_opened');}} onError={()=>setFailure('network')}/>
            : <div className={styles.placeholder} role="status">作品画像を読み込んでいます…</div>}
          {room && <figcaption>{room}</figcaption>}
        </figure>
        {entries.length>0 && <section className={styles.materials}>
          <h2>選んだ素材</h2>
          <SelectedMaterialSamples entries={entries} showNames/>
        </section>}
        <section className={styles.actions}>
          {asset && imageReady && !asset.canShare
            ? <a className={styles.save} href={imageEndpoint} target="_blank" rel="noreferrer" onClick={()=>{if(trackActivity)recordActivity(imageEndpoint,'souvenir_save_triggered');}}><Download size={18} aria-hidden="true"/>写真に保存する</a>
            : <button className={styles.save} type="button" disabled={!imageReady || sharing} onClick={savePhoto}><Download size={18} aria-hidden="true"/>写真に保存する</button>}
          {shareError && <p role="status">共有メニューを開けませんでした。<a href={imageEndpoint} target="_blank" rel="noreferrer" onClick={()=>{if(trackActivity)recordActivity(imageEndpoint,'souvenir_save_triggered');}}>元の画像を開く</a></p>}
        </section>
      </>}
    </main>
    {!failure && <footer className={styles.footer} aria-labelledby="creator-social-title">
      <h2 id="creator-social-title">制作者のSNS</h2>
      <div className={styles.socialLinks}>
        <a href="https://www.instagram.com/vincent_low02" target="_blank" rel="noopener noreferrer">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <rect x="2.5" y="2.5" width="19" height="19" rx="5"/>
            <circle cx="12" cy="12" r="4.25"/>
            <circle cx="17.5" cy="6.5" r="1.05" fill="currentColor" stroke="none"/>
          </svg>
          Instagram
        </a>
        <a href="https://x.com/vincentlow02" target="_blank" rel="noopener noreferrer">
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.64 7.584H.47l8.6-9.835L0 1.154h7.594l5.243 6.932zm-1.29 19.49h2.039L6.488 3.24H4.3z"/>
          </svg>
          X
        </a>
      </div>
    </footer>}
  </div>;
}
