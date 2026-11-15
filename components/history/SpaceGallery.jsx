'use client';
/* Private images use authenticated no-store responses; do not cache through an image optimizer. */
/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowRight, Globe, Lock, LoaderCircle, Search } from 'lucide-react';
import { historyPage } from '@/features/exploration/historyRepository';
import { listSpaces as listLocalSpaces } from '@/features/exploration/spaceHistory';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { getMaterialById } from '@/lib/materials/materials';
import SpaceActions from './SpaceActions';
import SpaceThumbnail from './SpaceThumbnail';
import styles from './SpaceGallery.module.css';

export default function SpaceGallery({scope,onOpen,onRename,onDelete,onShare,onReuse,onCreate,headingClassName,revision=0,initialQuery=''}) {
  const t = useTranslations('history');
  const sidebar = useTranslations('workspace');
  const [spaces,setSpaces] = useState([]);
  const [page,setPage] = useState(0);
  const [more,setMore] = useState(false);
  const [busy,setBusy] = useState(true);
  const [error,setError] = useState('');
  const [query,setQuery] = useState(initialQuery);
  const [search,setSearch] = useState(initialQuery);
  const [selected,setSelected] = useState(null);
  const [retry,setRetry] = useState(0);
  const locale = useLocale();
  const shared=scope==='public';
  useEffect(()=>{
    let active=true;
    async function load() {
      setBusy(true); setError('');
      try {
        const result=await historyPage({scope,page,query:search});
        const legacy = !shared && page===0 ? (await listLocalSpaces()).filter(s=>!s.cloud && (!search || s.title.toLowerCase().includes(search.toLowerCase()))) : [];
        const records=[...result.spaces,...legacy.filter(s=>!result.spaces.some(c=>c.id===s.id))];
        if(active){setSpaces(current=>page ? [...current,...records.filter(s=>!current.some(c=>c.id===s.id))] : records);setMore(result.hasMore);}
      } catch {
        if(active) {
          setError(shared?t('sharedUnavailable'):t('historyUnavailable'));
          if(!shared && page===0) {const local=await listLocalSpaces();if(active)setSpaces(local.filter(s=>!search||s.title.toLowerCase().includes(search.toLowerCase())));}
        }
      } finally {if(active)setBusy(false);}
    }
    void load();return()=>{active=false;};
  },[scope,page,search,revision,retry,shared,t]);
  return <section className={styles.gallery}>
    <header className={styles.header}><div><h1 className={`${styles.title} ${headingClassName || ''}`}>{shared?t('explore'):t('mine')}</h1><p className={styles.subtitle}>{shared?t('sharedDescription'):t('mineDescription')}</p></div>
      {!shared&&<form className={styles.search} onSubmit={e=>{e.preventDefault();setPage(0);setSearch(query);}}><Search size={17} aria-hidden="true"/><input aria-label={t('searchAll')} value={query} onChange={e=>setQuery(e.target.value)} placeholder={t('searchPlaceholder')}/><button type="submit">{t('search')}</button></form>}
    </header>
    {error&&<div role="status" className="mb-6 flex flex-wrap items-center gap-3 text-sm"><p>{error}</p><Button variant="outline" onClick={()=>setRetry(x=>x+1)}>{t('retry')}</Button></div>}
    <div className={styles.grid}>
      {spaces.map(space=><article key={space.id} className={styles.card}>
        <button className="block w-full text-left" onClick={()=>shared?setSelected(space):onOpen(space.id)}>
          <SpaceThumbnail space={space} className="aspect-[4/3] w-full object-cover" alt={space.title}/>
          <div className="px-4 pt-4"><h2 className="break-words text-base font-medium">{space.title}</h2><p className="mt-2 text-sm text-[#626a63]">{space.materials?.map(m=>m.name||getMaterialById(m.materialId)?.name).join(' · ')}</p></div>
        </button>
        <footer className="flex items-center justify-between gap-2 px-4 pb-3 pt-2"><p className="flex items-center gap-2 text-xs text-[#626a63]">{space.published?<Globe size={14}/>:<Lock size={14}/>} {new Date(space.createdAt).toLocaleDateString(locale)} {!space.cloud&&!shared?t('deviceMarker'):''}</p>{!shared&&<SpaceActions space={space} onOpen={onOpen} onRename={onRename} onDelete={onDelete} onShare={onShare}/>}</footer>
      </article>)}
      {busy&&Array.from({length:3},(_,i)=><div key={`loading-${i}`} className="aspect-[4/3] animate-pulse rounded-xl bg-[#e5e7e2]" aria-label={t('loading')}/>)}
    </div>
    {!busy&&!spaces.length&&!error&&<div className={styles.empty}><p>{shared?t('emptyShared'):t('emptyMine')}</p>{!shared&&!search&&onCreate&&<button type="button" onClick={onCreate}>{sidebar('newSpace')} <ArrowRight size={15} aria-hidden="true"/></button>}</div>}
    {more&&<Button className="mt-8" variant="outline" disabled={busy} onClick={()=>setPage(p=>p+1)}>{busy&&<LoaderCircle className="animate-spin"/>}{t('loadMore')}</Button>}
    <Dialog open={Boolean(selected)} onOpenChange={open=>{if(!open)setSelected(null);}}><DialogContent className="max-w-4xl">
      <DialogTitle className="pr-10 text-xl font-medium">{selected?.title}</DialogTitle><DialogDescription className="mt-2 text-sm text-[#626a63]">{selected?.description||t('sharedDetails')}</DialogDescription>
      {selected&&<><img src={selected.thumbnail} alt={selected.title} className="my-5 max-h-[55dvh] w-full rounded-lg object-contain"/>
        <ol className="mb-5 grid gap-3 sm:grid-cols-3">{[...selected.materials].sort((a,b)=>a.position-b.position).map(m=>{const material=getMaterialById(m.materialId);return <li key={m.position} className="rounded-lg border border-[#e5e7e2] p-3"><span className="text-xs text-[#626a63]">{t('position',{position:m.position,priority:m.priority})}</span><h3 className="mt-1 text-sm font-medium">{material?.name||m.name}</h3><p className="mt-1 text-xs text-[#626a63]">{material?.materialType}</p>{material?.sourceUrl&&<a className="mt-2 inline-block text-sm underline" href={material.sourceUrl} target="_blank" rel="noreferrer">{t('materialDetails')}</a>}</li>;})}</ol>
        <Button variant="outline" onClick={()=>{if(onReuse(selected)!==false)setSelected(null);}}>{t('useMaterials')}</Button></>}
    </DialogContent></Dialog>
  </section>;
}
