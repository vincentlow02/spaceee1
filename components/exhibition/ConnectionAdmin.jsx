'use client';
import {useEffect,useState} from 'react';
import {Check,Copy,Lock,Monitor,RefreshCw} from 'lucide-react';
import {QRCodeSVG} from 'qrcode.react';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';

export default function ConnectionAdmin({open,onClose,onIssueCode,session,code,displayUrl,syncing,onClearCode,guardianEnabled=false}) {
  const [unlocked,setUnlocked]=useState(false);
  const [expires,setExpires]=useState(null);
  const [password,setPassword]=useState('');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [copied,setCopied]=useState('');
  useEffect(()=>{
    if(!open)return;
    let active=true;
    fetch('/api/exhibition/admin',{cache:'no-store'}).then(async response=>{
      if(!active)return;
      if(response.ok){const body=await response.json();if(active){setUnlocked(true);setExpires(body.expiresAt);}}
    }).catch(()=>{});
    return ()=>{active=false;};
  },[open]);
  useEffect(()=>{
    if(!unlocked || !expires)return;
    const timer=window.setTimeout(()=>{setUnlocked(false);setExpires(null);onClearCode();},Math.max(0,Date.parse(expires)-Date.now()));
    return ()=>window.clearTimeout(timer);
  },[unlocked,expires,onClearCode]);
  async function copyValue(value,kind) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(value);
      setCopied(kind);setMessage('');
    } catch {setCopied('');setMessage('コピーできませんでした。長押ししてコピーしてください。');}
  }
  async function unlock(event) {
    event.preventDefault();if(busy)return;
    setBusy(true);setMessage('');
    try {
      const response=await fetch('/api/exhibition/admin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})});
      setPassword('');setCopied('');
      if(response.status===429){setMessage('試行回数が上限に達しました。しばらくしてからお試しください。');return;}
      if(response.status===401){setMessage('パスワードを確認してください。');return;}
      if(!response.ok)throw new Error('unavailable');
      const body=await response.json();setExpires(body.expiresAt);setUnlocked(true);
    } catch {setMessage('管理画面に接続できません。設定を確認してください。');}
    finally {setBusy(false);}
  }
  async function lock() {
    setBusy(true);setMessage('');
    try {
      const response=await fetch('/api/exhibition/admin',{method:'DELETE'});
      if(!response.ok)throw new Error('unavailable');
      setUnlocked(false);setExpires(null);setPassword('');setCopied('');onClearCode();onClose();
    } catch {setMessage('ロックできませんでした。もう一度お試しください。');}
    finally {setBusy(false);}
  }
  async function issue() {
    if(busy || syncing)return;
    setBusy(true);setMessage('');setCopied('');
    try {
      const status=await onIssueCode();
      if(status===401){setUnlocked(false);setExpires(null);onClearCode();setMessage('管理セッションの期限が切れました。');return;}
      if(status!==200)throw new Error('unavailable');
    } catch {setMessage('接続コードを発行できませんでした。');}
    finally {setBusy(false);}
  }
  async function authorizeController() {
    setBusy(true);setMessage('');
    try {
      const response=await fetch('/api/exhibition/admin',{method:'PATCH',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'authorize_controller'})});
      if (!response.ok) throw new Error('Controller authorization failed');
      await fetch('/api/exhibition/admin',{method:'DELETE'}).catch(()=>{});
      window.location.reload();
    } catch {setMessage('端末を認証できませんでした。再度お試しください。');}
    finally {setBusy(false);}
  }
  return <Dialog open={open} onOpenChange={next=>{if(!next&&!busy){if(unlocked)void lock();else {setPassword('');setCopied('');onClearCode();onClose();}}}}>
    <DialogContent className="w-[calc(100vw-32px)] max-w-[480px] rounded-[20px] border border-[#e8e0d6] bg-[#faf9f7] p-6 text-[#29261f]">
      <DialogTitle className="flex items-center gap-2 text-xl font-medium"><Lock size={18}/>接続管理</DialogTitle>
      <DialogDescription className="text-sm text-[#77736d]">展示ディスプレイの接続を管理します。</DialogDescription>
      {!unlocked ? <form className="mt-5 flex flex-col gap-4" onSubmit={unlock}>
        <label htmlFor="admin-password" className="text-sm">管理者パスワード</label>
        <div className="-mt-2 flex items-center gap-2">
          <input id="admin-password" type="password" autoComplete="current-password" required maxLength={256} value={password} onChange={event=>{setPassword(event.target.value);setCopied('');}} className="h-11 min-w-0 flex-1 rounded-xl border border-[#ddd3c6] bg-white px-3"/>
          <button type="button" aria-label="パスワードをコピー" title="パスワードをコピー" disabled={!password} onClick={()=>void copyValue(password,'password')} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[#ddd3c6] bg-white text-[#514638] disabled:opacity-40">{copied==='password'?<Check size={18}/>:<Copy size={18}/>}</button>
        </div>
        {copied==='password'&&<p role="status" className="-mt-2 text-xs text-[#77736d]">コピーしました</p>}
        <button disabled={busy} className="min-h-11 rounded-full bg-[#29261f] px-5 text-white disabled:opacity-50">{busy?'確認中…':'ロックを解除'}</button>
      </form> : <div className="mt-5 flex flex-col gap-4">
        {guardianEnabled && <button type="button" disabled={busy||syncing} onClick={()=>void authorizeController()}
          className="min-h-11 rounded-full border border-[#e8e0d6] px-5 disabled:opacity-50">この端末をコントローラーとして認証</button>}
        <div className="flex items-center gap-3 rounded-xl border border-[#e8e0d6] bg-white p-4 text-sm"><Monitor size={18}/><span className="flex-1">ディスプレイ</span><span>{session?.paired?'接続済み':'未接続'}</span></div>
        {code ? <div className="rounded-xl border border-[#e8e0d6] bg-white p-4"><p className="mb-2 text-sm">接続コード（5分間有効）</p><div className="flex items-center gap-2"><code className="min-w-0 flex-1 break-all text-xs">{code}</code><button type="button" aria-label="接続コードをコピー" title="接続コードをコピー" onClick={()=>void copyValue(code,'code')} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[#ddd3c6] bg-white text-[#514638]">{copied==='code'?<Check size={18}/>:<Copy size={18}/>}</button></div>{copied==='code'&&<p role="status" className="mt-2 text-xs text-[#77736d]">コピーしました</p>}{displayUrl&&<div className="mt-4"><QRCodeSVG value={`${displayUrl}#pair=${encodeURIComponent(code)}`} size={112}/></div>}<p className="mt-3 text-xs text-[#77736d]">展示画面でコードを入力してください。</p></div> : <p className="text-sm text-[#77736d]">接続または再接続には、新しいコードを発行してください。</p>}
        <button type="button" disabled={busy||syncing} onClick={()=>void issue()} className="flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#29261f] px-5 text-sm text-white disabled:opacity-50"><RefreshCw size={15}/>{session?.paired?'コードを再発行して再接続':'接続コードを発行'}</button>
        <button type="button" disabled={busy} onClick={()=>void lock()} className="min-h-11 rounded-full border border-[#ddd3c6] bg-white px-5 text-sm disabled:opacity-50">ロックして終了</button>
      </div>}
      {message&&<p role="alert" className="mt-3 text-sm text-[#a44732]">{message}</p>}
    </DialogContent>
  </Dialog>;
}
