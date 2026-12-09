import styles from './orientation.module.css';

export const viewport = {width:'device-width',initialScale:1,viewportFit:'cover'};

export default function ControlLayout({children}) {
  return <>
    <div className={styles.content}>{children}</div>
    <div className={styles.rotate} role="status" aria-live="polite">
      <svg width="46" height="46" viewBox="0 0 46 46" fill="none" aria-hidden="true">
        <rect x="13" y="6" width="20" height="30" rx="3" stroke="currentColor" strokeWidth="1.5"/>
        <path d="M36 15a16 16 0 0 1-3 24M33 39h6m-6 0v-6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
      <h1>横向きでご利用ください</h1>
      <p>iPadを横向きにすると、空間を操作できます。</p>
    </div>
  </>;
}
