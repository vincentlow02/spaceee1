'use client';

import { ArrowRight, Check, Plus, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { MATERIAL_DRAG_TYPE } from '@/features/materials/materialSelectionState';
import MaterialPhoto from '../MaterialPhoto';
import styles from './MaterialComposer.module.css';

function sampleKind(material) {
  const description = `${material?.id || ''} ${material?.category || ''} ${material?.materialType || ''}`.toLowerCase();
  if (/jute/.test(description)) return 'jute';
  if (/acrylic|pvc|transparent/.test(description)) return 'transparent';
  if (/metal/.test(description)) return 'metal';
  if (/cork/.test(description)) return 'cork';
  if (/fabric|felt|jute|linen|fiber|paper/.test(description)) return 'soft';
  if (/stone|marble|cement|tile/.test(description)) return 'stone';
  return 'solid';
}

export default function MaterialComposer({
  materials, activePosition, onSelectPosition, onOpenLibrary, onDropMaterial, onRemoveLibrary,
  onGenerate, canGenerate, hint = '', showHint = false, presentation = 'default',
  selectedSpace, headingClassName, onChangeSpace, spaceChangeDisabled,
}) {
  const t = useTranslations('composer');
  const reduceMotion = useReducedMotion();
  const selectedCount = materials.filter(entry => entry.material).length;

  return <form className={`${styles.composer} ${presentation === 'exhibition' ? styles.exhibitionComposer : ''}`} aria-label={t('form')} onSubmit={event => {event.preventDefault(); if (canGenerate) onGenerate();}}>
    <section className={styles.selection} aria-label={t('selected')}>
      <div className={styles.sectionHeading}>
        <div className={styles.headingText}><h2>{t('recognizedMaterials')}</h2><span className={styles.selectionCount} aria-label={t('selectedCount',{count:selectedCount})}>{selectedCount}/3</span></div>
        {presentation !== 'exhibition' && <button type="button" className={styles.libraryButton} onClick={onOpenLibrary}><Plus size={15} strokeWidth={1.7} aria-hidden="true"/>{t('addMaterial')}</button>}
      </div>
      <div className={styles.materialChips} aria-label={t('positions')}>
        {materials.map(entry => {
          const selected = Boolean(entry.material);
          const name = entry.material?.name;
          const slotNumber = presentation === 'exhibition' ? String(entry.position) : String(entry.position).padStart(2,'0');
          const position = entry.position;
          return <div key={position} className={styles.chipGroup} onDragOver={event => {if (event.dataTransfer.types.includes(MATERIAL_DRAG_TYPE)) {event.preventDefault(); event.dataTransfer.dropEffect = 'copy';}}} onDrop={event => {const id = event.dataTransfer.getData(MATERIAL_DRAG_TYPE); if (id) {event.preventDefault(); onDropMaterial?.(id,position);}}}>
            <button
              type="button"
              className={styles.materialChip}
              data-occupied={selected}
              aria-label={selected ? t('changePosition',{position,name}) : t('addAtPosition',{position})}
              aria-pressed={activePosition === position}
              title={selected ? name : undefined}
              onClick={() => onSelectPosition(position)}
            >
              {presentation === 'exhibition' && <AnimatePresence initial={false} mode="wait">{selected && <motion.span key={entry.material.id} className={styles.sampleImage} data-kind={sampleKind(entry.material)} aria-hidden="true" initial={reduceMotion ? false : {opacity:0,y:-8,scale:1.04}} animate={{opacity:1,y:0,scale:1}} exit={reduceMotion ? {opacity:0} : {opacity:0,y:-5,scale:.97}} transition={{duration:reduceMotion ? 0 : .28,ease:[.22,1,.36,1]}}><MaterialPhoto material={entry.material} className={styles.samplePhoto} placeholderClassName={styles.sampleFallback}/></motion.span>}</AnimatePresence>}
              <span className={styles.chipNumber}>{slotNumber}</span>
              <span className={styles.chipName}>{name || t('addMaterialShort')}</span>
              {selected ? entry.source === 'library' ? <small className={styles.chipManual}>{t('manual')}</small> : <Check size={14} className={styles.chipCheck} strokeWidth={2} aria-hidden="true"/> : <Plus size={14} className={styles.chipPlus} strokeWidth={1.7} aria-hidden="true"/>}
            </button>
            {selected && entry.source === 'library' && <button type="button" className={styles.removeButton} aria-label={t('removeMaterial',{position})} title={t('removeTitle')} onClick={() => onRemoveLibrary?.(position)}><X size={13} strokeWidth={1.8} aria-hidden="true"/></button>}
          </div>;
        })}
      </div>
    </section>
    <div className={styles.generationActions}>
      {selectedSpace && <button
        className={styles.selectedSpace}
        type="button"
        aria-label={t('changeSpace',{name:selectedSpace.name})}
        disabled={spaceChangeDisabled}
        onClick={onChangeSpace}
      >
        <span className={styles.spaceCopy}>
          <span className={styles.spaceLabel}>{t('selectedSpace')}</span>
          <span className={`${styles.spaceName} ${headingClassName || ''}`}>{selectedSpace.name}</span>
        </span>
        <Image className={styles.spaceImage} src={selectedSpace.displayImage} alt="" width={112} height={80} style={{objectPosition:selectedSpace.position}}/>
      </button>}
      <Button className={styles.generateButton} type="submit" disabled={!canGenerate}>
        {t('generate')}<ArrowRight size={16} strokeWidth={1.7} aria-hidden="true"/>
      </Button>
      <p className={styles.hint} data-visible={showHint} role="status" aria-live="polite">
        {hint || (selectedCount === 0 ? t('addFromLibrary') : '')}
        <span className="sr-only"> {t('selectedCount',{count:selectedCount})}</span>
      </p>
    </div>
  </form>;
}
