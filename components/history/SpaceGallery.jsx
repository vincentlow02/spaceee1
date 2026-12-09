'use client';
/* Private images use authenticated no-store responses; do not cache through an image optimizer. */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Armchair, Bath, BedDouble, Brush, Coffee, LoaderCircle, Search, Sofa } from 'lucide-react';
import { historyPage } from '@/features/exploration/historyRepository';
import { exhibitionLibraryCache, LIBRARY_PAGE_WINDOW } from '@/features/exploration/libraryCache';
import { listSpaces as listLocalSpaces } from '@/features/exploration/spaceHistory';
import { listGenerations as listLocalGenerations } from '@/features/exploration/spaceHistory';
import { SPACE_TYPES } from '@/features/exploration/spaceTypes';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { getMaterialById } from '@/lib/materials/materials';
import SpaceActions from './SpaceActions';
import SpaceThumbnail from './SpaceThumbnail';
import styles from './SpaceGallery.module.css';

const serverRevision=()=>0;
const pageKey=(query,page)=>JSON.stringify([query,page]);
function cachedPages(owner,query) {
  const result=[];
  for (let index=0;owner;index++) {
    const page=exhibitionLibraryCache.page(owner,pageKey(query,index));
    if (!page) break;
    result.push(page.value);
    if (!page.value.hasMore) break;
  }
  return result;
}

export default function SpaceGallery({scope,ownerId,onRecent,onOpen,onRename,onDelete,onShare,onReuse,headingClassName,revision=0,initialQuery=''}) {
  const t = useTranslations('history');
  const shared=scope==='public';
  const cacheOwner=shared ? null : ownerId;
  const cacheRevision=useSyncExternalStore(exhibitionLibraryCache.subscribe,
    cacheOwner ? exhibitionLibraryCache.revision : serverRevision,serverRevision);
  const [initialPages] = useState(()=>cachedPages(cacheOwner,initialQuery));
  const [spaces,setSpaces] = useState(()=>initialPages.flatMap(entry=>entry.spaces));
  const [page,setPage] = useState(()=>Math.max(0,initialPages.length-1));
  const [more,setMore] = useState(()=>Boolean(initialPages.at(-1)?.hasMore));
  const [busy,setBusy] = useState(()=>!initialPages.length);
  const [error,setError] = useState('');
  const [query,setQuery] = useState(initialQuery);
  const [search,setSearch] = useState(initialQuery);
  const [selected,setSelected] = useState(null);
  const [retry,setRetry] = useState(0);
  const [spaceFilter,setSpaceFilter] = useState('all');
  const locale = useLocale();
  useEffect(()=>{
    let active=true;
    async function fetchPage(index) {
        const result=await historyPage({scope,page:index,query:search});
        const legacy = !shared && index===0 ? (await listLocalSpaces()).filter(s=>!s.cloud &&
          (!cacheOwner || !s.ownerId || s.ownerId===cacheOwner) && (!search || s.title.toLowerCase().includes(search.toLowerCase()))) : [];
        const localRecords=await Promise.all(legacy.filter(s=>!result.spaces.some(c=>c.id===s.id)).map(async space=>{
          const generations=await listLocalGenerations(space.id).catch(()=>[]);
          return {...space,spaceType:generations.at(-1)?.snapshot?.spaceType || null};
        }));
        const cloud=cacheOwner ? result.spaces.filter(space=>space.ownerId===cacheOwner) : result.spaces;
        return {spaces:[...cloud,...localRecords],hasMore:result.hasMore};
    }
    async function load() {
      setBusy(true); setError('');
      try {
        if (cacheOwner) {
          const first=Math.max(0,page-LIBRARY_PAGE_WINDOW+1);
          const pages=[];
          for (let index=first;active && index<=page;index++) {
            pages.push(await exhibitionLibraryCache.loadPage(cacheOwner,pageKey(search,index),()=>fetchPage(index)));
          }
          if (!active) return;
          const records=pages.flatMap(value=>value.spaces);
          if (!first && !search) onRecent?.(pages[0].spaces);
          setSpaces([...new Map(records.map(space=>[space.id,space])).values()].slice(0,20*LIBRARY_PAGE_WINDOW));
          setMore(pages.at(-1).hasMore);
          return;
        }
        const {spaces:records,hasMore}=await fetchPage(page);
        if(active){setSpaces(current=>page ? [...current,...records.filter(s=>!current.some(c=>c.id===s.id))] : records);setMore(hasMore);}
      } catch {
        if(active) {
          setError(shared?t('sharedUnavailable'):t('historyUnavailable'));
          if(!shared && !cacheOwner && page===0) {
            const local=await listLocalSpaces();
            const records=await Promise.all(local.filter(space=>!search||space.title.toLowerCase().includes(search.toLowerCase())).map(async space=>{
              const generations=await listLocalGenerations(space.id).catch(()=>[]);
              return {...space,spaceType:generations.at(-1)?.snapshot?.spaceType || null};
            }));
            if(active)setSpaces(records);
          }
        }
      } finally {if(active)setBusy(false);}
    }
    void load();return()=>{active=false;};
  },[scope,page,search,revision,retry,shared,cacheOwner,cacheRevision,onRecent,t]);
  const localizedNames={
    ja:['リビング','パーソナルラウンジ','茶室','寝室','バスルーム','スタジオ'],
    zh:['客厅','个人休闲室','茶室','卧室','浴室','工作室'],
  };
  const icons=[Sofa,Armchair,Coffee,BedDouble,Bath,Brush];
  const allLabel=locale==='ja'?'すべて':locale==='zh'?'全部':'All';
  const historyLabel=locale==='ja'?'生成履歴':locale==='zh'?'生成记录':'Generation history';
  const visibleSpaces=spaceFilter==='all' ? spaces : spaces.filter(space=>space.spaceType===spaceFilter);
  const selectedNames=(selected?.materials || []).map(item=>item.name || getMaterialById(item.materialId)?.name || item.materialId);
  const selectedDefault=selected?.title===`Space with ${selectedNames.slice(0,2).join(' + ')}`;
  const selectedRoomIndex=SPACE_TYPES.findIndex(item=>item.id===selected?.spaceType);
  const selectedTitle=selectedDefault && locale==='ja'
    ? localizedNames.ja[selectedRoomIndex] || 'つくった空間'
    : selected?.title;
  return <section className={styles.gallery}>
    <header className={styles.header}><div><p className={styles.brand}>SPACEEE</p><h1 className={`${styles.title} ${headingClassName || ''}`}>{shared?t('explore'):t('mine')}</h1><p className={styles.subtitle}>{shared?t('sharedDescription'):t('mineDescription')}</p></div>
      {!shared&&<form className={styles.search} onSubmit={e=>{e.preventDefault();setPage(0);setSearch(query);if(cacheOwner && query!==search)setSpaces(exhibitionLibraryCache.page(cacheOwner,pageKey(query,0))?.value.spaces || []);}}><Search size={17} aria-hidden="true"/><input aria-label={t('searchAll')} value={query} onChange={e=>setQuery(e.target.value)} placeholder={t('searchPlaceholder')}/><button type="submit">{t('search')}</button></form>}
    </header>
    {!shared&&<><nav className={styles.filters} aria-label={locale==='ja'?'スペースの種類':locale==='zh'?'空间类型':'Space type'}>
      <button type="button" aria-pressed={spaceFilter==='all'} onClick={()=>setSpaceFilter('all')}>{allLabel}</button>
      {SPACE_TYPES.map((space,index)=>{const Icon=icons[index];return <button key={space.id} type="button" aria-pressed={spaceFilter===space.id} onClick={()=>setSpaceFilter(space.id)}><Icon size={19}/>{localizedNames[locale]?.[index] || space.name}</button>;})}
    </nav></>}
    {error&&<div role="status" className="mb-6 flex flex-wrap items-center gap-3 text-sm"><p>{error}</p><Button variant="outline" onClick={()=>setRetry(x=>x+1)}>{t('retry')}</Button></div>}
    <>
    {!shared&&<h2 className={styles.collectionTitle}>{historyLabel}</h2>}
    {!shared&&more&&<p className={styles.filterNotice}>{locale==='ja'?'読み込み済みのスペースを表示しています。さらに表示するには下のボタンを押してください。':locale==='zh'?'正在显示已加载的记录，可在下方加载更多。':'Showing loaded records. Load more below to include older results.'}</p>}
    <div className={styles.grid}>
      {visibleSpaces.map(space=>{
        const index=SPACE_TYPES.findIndex(item=>item.id===space.spaceType);
        const room=index>=0 ? (localizedNames[locale]?.[index] || SPACE_TYPES[index].name) : null;
        const names=(space.materials || []).map(item=>item.name || getMaterialById(item.materialId)?.name || item.materialId);
        const isDefaultTitle=space.title===`Space with ${names.slice(0,2).join(' + ')}`;
        const title=isDefaultTitle && locale==='ja' ? (room || 'つくった空間') : space.title;
        return <article key={space.id} className={styles.card}>
          <button className={styles.historyOpen} aria-label={title} onClick={()=>setSelected(space)}>
            <span className={styles.historyImage}><SpaceThumbnail space={space} ownerId={cacheOwner} className={styles.historyPhoto} alt=""/></span>
          </button>
        </article>;
      })}
      {busy&&(!cacheOwner || !initialPages.length && !spaces.length)&&Array.from({length:3},(_,i)=><div key={`loading-${i}`} className="aspect-[4/3] animate-pulse rounded-xl bg-[#e5e7e2]" aria-label={t('loading')}/>)}
    </div>
    {!busy&&!visibleSpaces.length&&!error&&<div className={`${styles.empty} ${spaceFilter!=='all' ? styles.emptyCategory : ''}`}><p>{spaceFilter!=='all'?(locale==='ja'?'この種類の保存したスペースはまだありません。':locale==='zh'?'此类型还没有已保存的空间。':'No saved spaces in this category yet.'):(shared?t('emptyShared'):t('emptyMine'))}</p></div>}
    {more&&<Button className="mt-8" variant="outline" disabled={busy} onClick={()=>setPage(p=>p+1)}>{busy&&<LoaderCircle className="animate-spin"/>}{t('loadMore')}</Button>}
    </>
    <Dialog open={Boolean(selected)} onOpenChange={open=>{if(!open)setSelected(null);}}><DialogContent className={styles.detailDialog}>
      <DialogTitle className={styles.detailTitle}>{selectedTitle}</DialogTitle>
      <DialogDescription className={styles.detailDate}>{selected?.createdAt && !Number.isNaN(new Date(selected.createdAt).valueOf()) ? new Date(selected.createdAt).toLocaleDateString(locale,{year:'numeric',month:'long',day:'numeric'}) : t('sharedDetails')}</DialogDescription>
      {selected&&<><SpaceThumbnail space={selected} ownerId={cacheOwner} alt={selected.title} className={styles.detailImage} eager/>
        <div className={styles.detailMaterials}><p>{locale==='ja'?'使用した素材':locale==='zh'?'使用的材质':'Materials used'}</p><ul>{(selected.materials || []).map((m,index)=>{const material=getMaterialById(m.materialId);return <li key={m.position ?? index}>{locale==='ja' ? material?.japaneseName || m.name || material?.name || m.materialId : m.name || material?.name || m.materialId}</li>;})}</ul></div>
        <div className={styles.detailActions}>{shared?<Button variant="outline" onClick={()=>{if(onReuse(selected)!==false)setSelected(null);}}>{t('useMaterials')}</Button>:<><Button onClick={async()=>{if(await onOpen(selected.id)!==false)setSelected(null);}}>{locale==='ja'?'空間を開く':locale==='zh'?'打开空间':'Open space'}</Button><SpaceActions space={selected} onOpen={async id=>{if(await onOpen(id)!==false)setSelected(null);}} onRename={space=>{setSelected(null);onRename(space);}} onDelete={space=>{setSelected(null);onDelete(space);}} onShare={space=>{setSelected(null);onShare(space);}}/></>}</div></>}
    </DialogContent></Dialog>
  </section>;
}
