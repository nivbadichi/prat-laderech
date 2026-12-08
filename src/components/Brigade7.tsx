// הפתעה נסתרת: שבע הקשות מהירות על סמל המכונית בסרגל העליון מוציאות טנק קטן לדרך, ואז "חטיבה 7".
// לא משפיע על שום פעולה במערכת, לא נשמר ולא נשלח לשרת. בתנועה מופחתת – בלי נסיעה, רק הכיתוב.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Cloud } from './Road';
// סמל חטיבה 7 מוויקישיתוף (File:7thArmoredBrigade.svg), Haganah/Israel Defense Forces, ברישיון CC BY-SA 3.0.
// הקובץ נשמר כמו שהוא, בלי שינוי; הקרדיט מופיע בכרטיס עצמו.
import emblem from '../assets/brigade7-emblem.svg';

const TAPS = 7;
const GAP_MS = 1200;

/** סופר הקשות רצופות; כל הפסקה של יותר מ-GAP_MS מתחילה את הספירה מחדש */
export function useSevenTaps(onSeven: () => void) {
  const count = useRef(0);
  const last = useRef(0);
  return useCallback(() => {
    const now = Date.now();
    count.current = now - last.current > GAP_MS ? 1 : count.current + 1;
    last.current = now;
    if (count.current >= TAPS) {
      count.current = 0;
      onSeven();
    }
  }, [onSeven]);
}

/** טנק קטן באותו סגנון של המכונית, פונה שמאלה */
function Tank({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 72 40" className={className} aria-hidden>
      <ellipse cx="36" cy="37.5" rx="31" ry="2" fill="#10304f" opacity="0.08" />
      <rect x="4" y="11" width="27" height="3.2" rx="1.6" fill="#2a7fc4" />
      <path d="M27 18.5V12c0-2.2 1.8-4 4-4h16c2.2 0 4 1.8 4 4v6.5Z" fill="#3e97dc" />
      <rect x="35.5" y="5.2" width="8" height="3.4" rx="1.7" fill="#2a7fc4" />
      <text x="42.5" y="16.6" textAnchor="middle" fontSize="8" fontWeight="700" fill="#fff" fontFamily="Rubik, sans-serif">7</text>
      <path d="M7 25.5 11.5 18h50l4.5 7.5Z" fill="#3e97dc" />
      <rect x="5" y="25" width="62" height="11" rx="5.5" fill="#10304f" />
      {[12, 21.5, 31, 40.5, 50, 59.5].map((cx) => (
        <circle key={cx} cx={cx} cy="30.5" r="3" fill="#e8f3fc" />
      ))}
    </svg>
  );
}

const ROAD = 'M252 100 C 196 102 172 60 128 60 S 60 30 -8 38';
const DRIVE_MS = 1600;
const VISIBLE_MS = 3400;

export function Brigade7Moment() {
  const tankRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<'drive' | 'done' | 'leaving' | 'gone'>('drive');

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tank = tankRef.current;
    let anim: Animation | undefined;
    if (tank && !reduce && 'offsetDistance' in tank.style) {
      anim = tank.animate(
        [{ offsetDistance: '4%' }, { offsetDistance: '70%' }],
        { duration: DRIVE_MS, easing: 'cubic-bezier(0.45, 0, 0.25, 1)', fill: 'forwards' },
      );
    } else if (tank) {
      tank.style.offsetDistance = '70%';
    }
    const t1 = setTimeout(() => setPhase('done'), reduce ? 0 : DRIVE_MS - 200);
    const t2 = setTimeout(() => setPhase('leaving'), VISIBLE_MS);
    const t3 = setTimeout(() => setPhase('gone'), VISIBLE_MS + 220);
    return () => {
      anim?.cancel();
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, []);

  if (phase === 'gone') return null;

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[70] grid place-items-center px-4" role="status" aria-live="polite">
      <div
        className={
          'celebration-card w-[280px] rounded-3xl border border-line/70 bg-surface p-5 text-center shadow-float ' +
          (phase === 'leaving' ? 'celebration-leave' : '')
        }
      >
        <div className="relative mx-auto h-[120px] w-[240px] overflow-hidden rounded-2xl bg-gradient-to-b from-cloud to-white">
          <Cloud className="absolute top-2 right-6 w-12" />
          <Cloud className="absolute top-8 left-10 w-8 opacity-80" />
          <svg viewBox="0 0 240 120" width="240" height="120" className="absolute inset-0" aria-hidden>
            <path d={ROAD} fill="none" stroke="#dce7f2" strokeWidth="20" strokeLinecap="round" />
            <path d={ROAD} fill="none" stroke="#fff" strokeWidth="2" strokeDasharray="8 8" strokeLinecap="round" />
          </svg>
          <div
            ref={tankRef}
            className="absolute top-0 left-0 w-[60px]"
            style={{ offsetPath: `path('${ROAD}')`, offsetRotate: 'auto 180deg', offsetAnchor: '50% 80%', offsetDistance: '4%' }}
          >
            <Tank className="block w-full" />
          </div>
        </div>

        <div className={'mt-4 flex flex-col items-center gap-2 ' + (phase === 'drive' ? 'opacity-0' : 'celebration-pop')}>
          <img src={emblem} alt="סמל חטיבה 7" width={56} height={79} className="h-[79px] w-[56px] drop-shadow-sm" />
          <p className="text-lg font-semibold text-ink">חטיבה 7</p>
          <p className="text-sm text-ink-soft">ההפתעה הנסתרת נמצאה</p>
          <p className="text-[10px] leading-tight text-ink-soft/80 ltr">Emblem: Haganah/IDF, CC BY-SA 3.0</p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
