/* eslint-disable @next/next/no-img-element */
import {useState} from 'react';
import styles from '@/components/GenerationAnimationPreview.module.css';

export default function ExhibitionGenerationBackdrop({image,resultImage,label,headingClassName,generating,ready,error,ref,children}) {
  const [startedWhileGenerating]=useState(Boolean(generating));
  const revealing=startedWhileGenerating && ready && Boolean(resultImage);
  return <section ref={ref} className={styles.generationBackdrop} data-ready={ready} data-error={error}
    data-reveal={revealing} aria-label={label} aria-hidden={ready || undefined} inert={ready}>
    {image && <img className={styles.generationBase} src={image} alt=""/>}
    {revealing && <img className={styles.result} data-generation-reveal src={resultImage} alt=""/>}
    {startedWhileGenerating && !error && (!ready || revealing) &&
      <div className={styles.sunlight} data-phase={revealing ? 'revealing' : 'imagining'} aria-hidden="true"/>}
    <div className={`${styles.status} ${error ? styles.errorStatus : ''}`} role="status">
      {children ?? <p lang="ja" className={headingClassName}>空間をつくっています…</p>}
    </div>
  </section>;
}
