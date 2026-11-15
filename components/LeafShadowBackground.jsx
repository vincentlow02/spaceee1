'use client';

import { useEffect, useState } from 'react';
import styles from './LeafShadowBackground.module.css';

export default function LeafShadowBackground() {
  const [showVideo, setShowVideo] = useState(false);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setShowVideo(!preference.matches);
    update();
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);
  return <div className={styles.background} aria-hidden="true">
    <div className={styles.leaves} />
    <div className={styles.edge} />
    {showVideo && <div className={styles.videoLayer}>
      <video src="https://theme-switch.pages.dev/assets/leaves.mp4" autoPlay muted loop playsInline preload="metadata" />
    </div>}
  </div>;
}
