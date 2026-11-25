'use client';

import {useEffect,useRef,useState} from 'react';
import {Trigger} from '@radix-ui/react-dialog';
import {QrCode} from 'lucide-react';
import {QRCodeSVG} from 'qrcode.react';
import {Dialog, DialogContent, DialogDescription, DialogTitle} from './ui/dialog';
import styles from './GenerationAnimationPreview.module.css';

export default function ExhibitionDownloadQr({generationId, temporary=false, souvenir=false, disabled=false,onResultExpired}) {
  const [open,setOpen]=useState(false);
  const [loading,setLoading]=useState(false);
  const [link,setLink]=useState(null);
  const [expired,setExpired]=useState(false);
  const request=useRef(null);

  useEffect(()=>()=>request.current?.abort(),[]);
  useEffect(()=>{
    if (!link || !open) return;
    const timeout=setTimeout(()=>{setLink(null);setExpired(true);},Math.max(0,link.expiresAt-Date.now()));
    return ()=>clearTimeout(timeout);
  },[link,open]);

  async function loadLink() {
    if (request.current || !generationId) return;
    const controller=new AbortController();
    request.current=controller;
    setLink(null);
    setExpired(false);
    setLoading(true);
    try {
      const endpoint=temporary || souvenir ? '/api/exhibition/mobile-download' : '/api/spaces/mobile-download';
      const body=JSON.stringify({generationId,...(souvenir && !temporary && {saved:true})});
      const response=await fetch(endpoint,{
        method:'POST',headers:{'Content-Type':'application/json'},body,
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12_000)]),
      });
      const result=await response.json();
      if (controller.signal.aborted) return;
      if (response.status===410 && temporary) onResultExpired?.();
      if (response.ok && result.url) {
        const seconds=Number.isFinite(result.expiresIn) ? Math.max(0,Math.min(300,result.expiresIn)) : 300;
        if (seconds) setLink({url:result.url,expiresAt:Date.now()+seconds*1000});
        else setExpired(true);
      }
    } catch {
      // Offer a fresh link request in the dialog if this one fails.
    } finally {
      if (request.current===controller) {request.current=null;if (!controller.signal.aborted) setLoading(false);}
    }
  }

  return <Dialog open={open} onOpenChange={next=>{
    setOpen(next);
    if (next) void loadLink();
    else {request.current?.abort();request.current=null;setLink(null);setLoading(false);}
  }}>
    <Trigger className={styles.download} disabled={disabled || !generationId} aria-label="スマートフォンに保存">
      <QrCode size={20} aria-hidden="true"/>
    </Trigger>
    <DialogContent className={styles.qrDownloadDialog} overlayClassName={styles.qrDownloadOverlay} closeLabel="QRコードを閉じる" lang="ja">
      <DialogTitle>スマートフォンに保存</DialogTitle>
      <DialogDescription>{temporary || souvenir ? 'スマートフォンのカメラでQRコードを読み取ると、作品ページが開きます。' : 'スマートフォンのカメラでQRコードを読み取ると、画像を保存できます。'}</DialogDescription>
      {loading ? <p role="status">QRコードを準備しています…</p> : link ? <>
        <div className={styles.qrDownloadCode}><QRCodeSVG value={link.url} size={192} marginSize={4} title="画像保存用QRコード"/></div>
        <p>リンクは最大5分間有効です。</p>
      </> : <>
        <p role="alert">{expired ? 'QRコードの有効期限が切れました。' : 'QRコードを準備できませんでした。'}</p>
        <button type="button" className={styles.qrRetry} onClick={loadLink}>もう一度試す</button>
      </>}
    </DialogContent>
  </Dialog>;
}
