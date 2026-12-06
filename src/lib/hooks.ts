import { useEffect, useState, useSyncExternalStore } from 'react';
import { nowIL } from './time';

function subscribeOnline(cb: () => void) {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
}

export function useOnline() {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
}

/** השעה בישראל, מתעדכנת כל 30 שניות (למצב הרכב "כרגע") */
export function useNowIL() {
  const [now, setNow] = useState(() => nowIL());
  useEffect(() => {
    const id = setInterval(() => setNow(nowIL()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export function useMediaQuery(q: string) {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(q);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(q).matches,
    () => false,
  );
}
