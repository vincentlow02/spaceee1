'use client';

/* Catalog views and the detail panel share the original static material photo. */
/* eslint-disable @next/next/no-img-element */
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { getMaterialPresentation } from '@/features/materials/materialPresentation';
import { resolveTemporaryMaterialInformation } from '@/features/materials/temporaryMaterialInformation';

export default function MaterialPhoto({ materialId, material, className, placeholderClassName, useCatalogImage=false }) {
  const t = useTranslations('library');
  const resolvedMaterialId = material?.id ?? materialId;
  const imageSrc = useCatalogImage && resolvedMaterialId !== 'jute'
    ? material?.imageSrc
    : getMaterialPresentation(resolvedMaterialId).imageSrc;
  const [failed, setFailed] = useState(false);
  if (!imageSrc || failed) return <span className={placeholderClassName} aria-label={t('photoUnavailable')}>{t('photoSoon')}</span>;
  return <img className={className} src={imageSrc} alt={material?.name || resolveTemporaryMaterialInformation(materialId)?.name || materialId} onError={() => setFailed(true)} />;
}
