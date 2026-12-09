'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useTranslations } from 'next-intl';
import { ArrowUpRight, Check, Grid3X3, Info, Layers, Plus, X } from 'lucide-react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { MATERIAL_DRAG_TYPE } from '@/features/materials/materialSelectionState';
import { Dialog, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import MaterialPhoto from '../MaterialPhoto';
import styles from './MaterialLibrary.module.css';

export default function MaterialCard({material, selected = false, onSelect, onRemove, targetPosition, useCatalogImage=false}) {
  const t = useTranslations('library');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [origin, setOrigin] = useState(null);
  const [returnToSource, setReturnToSource] = useState(true);
  const sourceRef = useRef(null);
  const previewRef = useRef(null);
  const reduceMotion = useReducedMotion();
  const supplier = material.sourceName || material.supplier?.name;
  const addLabel = targetPosition ? t('useAtPosition',{position:targetPosition}) : t('useMaterial');

  function closeDetails() {
    if (closing) return;
    const source = sourceRef.current;
    const viewport = source?.closest('[data-slot="scroll-area-viewport"]');
    const rect = source?.getBoundingClientRect();
    const bounds = viewport?.getBoundingClientRect();
    const visible = rect && bounds && rect.bottom > bounds.top && rect.top < bounds.bottom && rect.right > bounds.left && rect.left < bounds.right;
    setReturnToSource(Boolean(visible));
    setClosing(true);
    window.setTimeout(() => { setDetailsOpen(false); setClosing(false); setOrigin(null); }, reduceMotion ? 0 : 330);
  }

  useLayoutEffect(() => {
    if (!detailsOpen || !previewRef.current || !sourceRef.current) return;
    const source = sourceRef.current.getBoundingClientRect();
    const target = previewRef.current.getBoundingClientRect();
    setOrigin({x: source.left + source.width / 2 - target.left - target.width / 2, y: source.top + source.height / 2 - target.top - target.height / 2, scaleX: source.width / target.width, scaleY: source.height / target.height});
    setReturnToSource(true);
  }, [detailsOpen]);

  function selectMaterial() {
    if (selected) return;
    onSelect?.(material.id);
    closeDetails();
  }

  return <Dialog open={detailsOpen} onOpenChange={open => open ? setDetailsOpen(true) : closeDetails()}>
    <article
      className={[styles.card, selected ? styles.cardSelected : ''].join(' ')}
      draggable={!selected}
      data-selected={selected}
      onDragStart={event => {
        event.dataTransfer.setData(MATERIAL_DRAG_TYPE, material.id);
        event.dataTransfer.effectAllowed = 'copy';
      }}
      onClick={event => {if (!selected && !event.target.closest('button')) onSelect?.(material.id);}}
      onKeyDown={event => {if (!selected && event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {event.preventDefault(); onSelect?.(material.id);}}}
      tabIndex={0}
      aria-label={selected ? `${material.name} · ${t('alreadySelected')}` : t('selectOrDrag',{name:material.name})}
    >
      <div ref={sourceRef} className={styles.imageFrame} style={{'--material-image-scale':material.imageScale ?? 1}}>
        <div className={styles.cardPhoto} style={{visibility:detailsOpen ? 'hidden' : 'visible'}}><MaterialPhoto material={material} className={styles.productImage} placeholderClassName={styles.imageFallback} useCatalogImage={useCatalogImage}/></div>
        <button type="button" className={[styles.addButton, selected ? styles.addButtonSelected : ''].join(' ')} disabled={selected && !onRemove} onClick={event => {event.stopPropagation(); if (selected) onRemove?.(material.id); else onSelect?.(material.id);}} title={selected ? (onRemove ? t('removeSelection') : t('alreadySelected')) : addLabel} aria-label={selected ? (onRemove ? t('removeSelection') : t('alreadySelected')) : addLabel} aria-pressed={selected}>
          {selected ? <Check size={16} strokeWidth={2} aria-hidden="true"/> : <Plus size={17} strokeWidth={1.8} aria-hidden="true"/>}
        </button>
      </div>
      <div className={styles.cardFooter}>
        <div className={styles.cardNames}>
          <Tooltip>
            <TooltipTrigger asChild><button type="button" className={styles.name} onClick={() => {if (!selected) onSelect?.(material.id);}}>{material.japaneseName || material.name}</button></TooltipTrigger>
            <TooltipContent side="top">{material.japaneseName ? `${material.japaneseName} · ${material.name}` : material.name}</TooltipContent>
          </Tooltip>
          {material.japaneseName && <p className={styles.englishName}>{material.name}</p>}
        </div>
        <DialogPrimitive.Trigger asChild><button type="button" className={styles.detailsButton} onClick={event => event.stopPropagation()} aria-label={t('viewDetails',{name:material.name})}>
          <Info size={16} strokeWidth={1.7} aria-hidden="true"/>
        </button></DialogPrimitive.Trigger>
      </div>
    </article>

    <DialogPrimitive.Portal>
    <DialogPrimitive.Overlay asChild><motion.div className={styles.dialogOverlay} initial={{opacity:0}} animate={{opacity:closing ? 0 : 1}} transition={{duration:reduceMotion ? 0 : .33}}/></DialogPrimitive.Overlay>
    <DialogPrimitive.Content className={styles.dialogContent} onEscapeKeyDown={event => {event.preventDefault(); closeDetails();}} onPointerDownOutside={event => {event.preventDefault(); closeDetails();}}>
      <motion.div className={styles.dialogSurface} initial={{opacity:0,scale:.97}} animate={{opacity:closing ? 0 : 1,scale:closing ? .97 : 1}} transition={{duration:reduceMotion ? 0 : .33,ease:[.22,1,.36,1]}}/>
      <DialogPrimitive.Close className={styles.dialogClose} aria-label={t('close')}><X size={20}/></DialogPrimitive.Close>
      <div className={styles.dialogLayout}>
        <div ref={previewRef} className={styles.dialogImageFrame} data-material={material.id}>
          <motion.div className={styles.dialogImageMotion} initial={false} animate={closing ? (origin && returnToSource && !reduceMotion ? origin : {opacity:0}) : origin && !reduceMotion ? {x:0,y:0,scaleX:1,scaleY:1,opacity:1} : {opacity:1}} transition={{duration:reduceMotion ? 0 : .33,ease:[.22,1,.36,1]}}><MaterialPhoto material={material} className={useCatalogImage ? `${styles.dialogImage} ${styles.catalogPhoto}` : styles.dialogImage} placeholderClassName={styles.imageFallback} useCatalogImage={useCatalogImage}/></motion.div>
        </div>
        <motion.section className={styles.dialogInfo} initial={{opacity:0}} animate={{opacity:closing ? 0 : 1}} transition={{duration:reduceMotion ? 0 : .2,delay:closing ? 0 : .1}}>
          <div className={styles.dialogIdentity}>
            <p className={styles.dialogEyebrow}>MATERIAL</p>
            <DialogTitle className={styles.dialogTitle}>{material.japaneseName || material.name}</DialogTitle>
            {material.japaneseName && <p className={styles.dialogSubtitle}>{material.name}</p>}
          </div>
          <DialogDescription asChild><div className={styles.dialogDescription}>
            <dl>
              <div><dt><Grid3X3 size={17} aria-hidden="true"/>{t('categoryLabel')}</dt><dd>{material.category || t('unspecified')}</dd></div>
              <div><dt><Layers size={17} aria-hidden="true"/>{t('supplier')}</dt><dd>{supplier || t('unspecified')}{material.sourceUrl && <a className={styles.supplierLink} href={material.sourceUrl} target="_blank" rel="noopener noreferrer" aria-label={t('supplierTitle')}><ArrowUpRight size={15} aria-hidden="true"/></a>}</dd></div>
            </dl>
          </div></DialogDescription>
          <button type="button" className={styles.useButton} disabled={selected} onClick={selectMaterial}>
            {selected ? <Check size={17} strokeWidth={1.7} aria-hidden="true"/> : <Plus size={17} strokeWidth={1.7} aria-hidden="true"/>}
            <span>{selected ? t('alreadySelected') : addLabel}</span>
          </button>
        </motion.section>
      </div>
    </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </Dialog>;
}
