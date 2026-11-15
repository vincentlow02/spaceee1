'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowUpRight, Check, Info, Plus } from 'lucide-react';
import { Trigger as DialogTrigger } from '@radix-ui/react-dialog';
import { MATERIAL_DRAG_TYPE } from '@/features/materials/materialSelectionState';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import MaterialPhoto from '../MaterialPhoto';
import styles from './MaterialLibrary.module.css';

export default function MaterialCard({material, selected = false, onSelect, targetPosition}) {
  const t = useTranslations('library');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const supplier = material.sourceName || material.supplier?.name;
  const addLabel = targetPosition ? t('useAtPosition',{position:targetPosition}) : t('useMaterial');

  function selectMaterial() {
    onSelect?.(material.id);
    setDetailsOpen(false);
  }

  return <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
    <article
      className={[styles.card, selected ? styles.cardSelected : ''].join(' ')}
      draggable
      data-selected={selected}
      onDragStart={event => {
        event.dataTransfer.setData(MATERIAL_DRAG_TYPE, material.id);
        event.dataTransfer.effectAllowed = 'copy';
      }}
      onClick={event => {if (!event.target.closest('button')) onSelect?.(material.id);}}
      onKeyDown={event => {if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {event.preventDefault(); onSelect?.(material.id);}}}
      tabIndex={0}
      aria-label={t('selectOrDrag',{name:material.name})}
    >
      <div className={styles.imageFrame} style={{'--material-image-scale':material.imageScale ?? 1}}>
        <MaterialPhoto material={material} className={styles.productImage} placeholderClassName={styles.imageFallback}/>
        <button type="button" className={[styles.addButton, selected ? styles.addButtonSelected : ''].join(' ')} onClick={event => {event.stopPropagation(); onSelect?.(material.id);}} title={addLabel} aria-label={addLabel}>
          {selected ? <Check size={16} strokeWidth={2} aria-hidden="true"/> : <Plus size={17} strokeWidth={1.8} aria-hidden="true"/>}
        </button>
      </div>
      <div className={styles.cardFooter}>
        <div className={styles.cardNames}>
          <Tooltip>
            <TooltipTrigger asChild><button type="button" className={styles.name} onClick={() => onSelect?.(material.id)}>{material.name}</button></TooltipTrigger>
            <TooltipContent side="top">{material.name}</TooltipContent>
          </Tooltip>
          {material.japaneseName && <p className={styles.japaneseName}>{material.japaneseName}</p>}
        </div>
        <DialogTrigger asChild><button type="button" className={styles.detailsButton} onClick={event => event.stopPropagation()} aria-label={t('viewDetails',{name:material.name})}>
          <Info size={16} strokeWidth={1.7} aria-hidden="true"/>
        </button></DialogTrigger>
      </div>
    </article>

    <DialogContent className={styles.dialogContent}>
      <div className={styles.dialogLayout}>
        <div className={styles.dialogImageFrame}>
          <MaterialPhoto material={material} className={styles.dialogImage} placeholderClassName={styles.imageFallback}/>
        </div>
        <section className={styles.dialogInfo}>
          <div className={styles.dialogIdentity}>
            <DialogTitle className={styles.dialogTitle}>{material.name}</DialogTitle>
            {material.japaneseName && <p className={styles.dialogSubtitle}>{material.japaneseName}</p>}
          </div>
          <DialogDescription asChild><div className={styles.dialogDescription}>
            <dl>
              <div><dt>{t('categoryLabel')}</dt><dd>{material.category || t('unspecified')}</dd></div>
              <div><dt>{t('typeLabel')}</dt><dd>{material.materialType || t('unspecified')}</dd></div>
              <div><dt>{t('supplier')}</dt><dd>{supplier || t('unspecified')}</dd></div>
            </dl>
            {material.productCode && <p className={styles.productCode}>{t('productCodeLabel')}: {material.productCode}</p>}
          </div></DialogDescription>
          {material.sourceUrl && <a className={styles.supplierLink} href={material.sourceUrl} target="_blank" rel="noopener noreferrer">
            <span>{t('supplierTitle')}</span><ArrowUpRight size={15} aria-hidden="true"/>
          </a>}
          <button type="button" className={styles.useButton} onClick={selectMaterial}>
            <Plus size={17} strokeWidth={1.7} aria-hidden="true"/>
            <span>{targetPosition ? t('useAtPosition',{position:targetPosition}) : t('useMaterial')}</span>
          </button>
        </section>
      </div>
    </DialogContent>
  </Dialog>;
}
