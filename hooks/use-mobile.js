// Adapted from shadcn/ui use-mobile (MIT); retain Spaceee's 700px breakpoint.
// useSyncExternalStore makes the media query hydration-safe under React 19.
'use client';
import { useSyncExternalStore } from 'react';
const QUERY = '(max-width: 700px)';
function subscribe(onChange) {
  const query = window.matchMedia(QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}
function getSnapshot() { return window.matchMedia(QUERY).matches; }
function getServerSnapshot() { return false; }
export function useIsMobile() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
