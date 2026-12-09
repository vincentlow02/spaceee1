'use client';

import { X, Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { getLibraryMaterials } from '@/lib/materials/materials';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Sheet, SheetContent, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { useIsMobile } from '@/hooks/use-mobile';
import MaterialCard from './MaterialCard';
import styles from './MaterialLibrary.module.css';

export default function MaterialLibrary({onClose, onSelectMaterial, onRemoveMaterial, targetPosition, selectedMaterialIds = [], removableMaterialIds = [], open = true, gallery = false, controller = false}) {
  const t = useTranslations('library');
  const conceptCategories = [
    {value:'Natural',label:t('natural')},
    {value:'Artificial',label:t('artificial')},
    {value:'Cultural',label:t('cultural')},
  ];
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('Natural');
  const [hasOpened, setHasOpened] = useState(open);
  const isMobile = useIsMobile();
  const mobileFocusRef = useRef(null);
  if (open && !hasOpened) setHasOpened(true);
  if (controller && !hasOpened) return null;
  const searchTerm = query.trim().toLowerCase();
  const materials = getLibraryMaterials().filter(material => material.conceptCategory === category && [material.name, material.japaneseName, material.supplier?.name, material.sourceName, material.productCode].some(value => value?.toLowerCase().includes(searchTerm)));

  const content = <Tabs value={category} onValueChange={setCategory} className={`${styles.library} ${gallery ? styles.gallery : ''} ${controller ? styles.controllerLibrary : ''}`} aria-label={t('ariaLabel')}>
    <div className={`${styles.controls} ${gallery ? styles.galleryControls : ''}`}>
      <header className={styles.header}><h2>{t('title')}</h2><button type="button" onClick={onClose} aria-label={t('close')}><X size={18} aria-hidden="true"/></button></header>
      <label className={styles.search}><Search size={18} strokeWidth={1.75} aria-hidden="true"/><Input aria-label={t('search')} placeholder={t('searchPlaceholder')} value={query} onChange={event => setQuery(event.target.value)} /></label>
      <TabsList className={styles.categories} aria-label={t('categories')}>
        {conceptCategories.map(item => <TabsTrigger key={item.value} value={item.value}>{item.label}</TabsTrigger>)}
      </TabsList>
      <p className={styles.hint}>{targetPosition ? t('targetHint',{position:targetPosition}) : t('hint')}</p>
    </div>
    <TabsContent value={category} className={styles.tabContent}>
    <ScrollArea className={styles.results}>
      <div className={styles.resultsInner}>
      <ul className={styles.grid}>{materials.map(material => <li key={material.id}><MaterialCard material={material} selected={selectedMaterialIds.includes(material.id)} onRemove={removableMaterialIds.includes(material.id) ? onRemoveMaterial : undefined} onSelect={onSelectMaterial} targetPosition={targetPosition} useCatalogImage={controller} /></li>)}</ul>
      {materials.length === 0 && <p className={styles.empty} role="status">{query ? t('noMatch') : t('empty')}</p>}
      </div>
    </ScrollArea>
    </TabsContent>
  </Tabs>;

  // Keep query/category state above the responsive Sheet so close/reopen preserves it.
  return isMobile ? <Sheet open={open} onOpenChange={next => {if (!next) onClose?.();}}>
    <SheetContent side="left" className={styles.mobilePanel} showCloseButton={false}
      onOpenAutoFocus={() => {mobileFocusRef.current = document.activeElement;}}
      onCloseAutoFocus={event => {
        if (mobileFocusRef.current?.isConnected) {
          event.preventDefault();
          mobileFocusRef.current.focus();
        }
      }}>
      <SheetTitle className="sr-only">{t('title')}</SheetTitle>
      <SheetDescription className="sr-only">{t('hint')}</SheetDescription>
      {content}
    </SheetContent>
  </Sheet> : content;
}
