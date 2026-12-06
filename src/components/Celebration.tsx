// הרגע המיוחד של אישור הזמנה: מכונית יוצאת לדרך על כביש מעוגל, ואז סימן הצלחה ו"הנסיעה אושרה! 🚗".
// מופעל רק מתוך onSuccess של פעולת האישור (אחרי שהשרת שמר), פעם אחת לכל פעולה – לעולם לא מתוך נתונים שנטענו.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { Car, Cloud } from './Road';

const Ctx = createContext<(() => void) | null>(null);

export function useCelebrate() {
  const fn = useContext(Ctx);
  if (!fn) throw new Error('useCelebrate outside CelebrationProvider');
  return fn;
}

// הכביש: 240×120, מימין למטה לשמאל למעלה
const ROAD = 'M252 100 C 196 102 172 60 128 60 S 60 30 -8 38';
const DRIVE_MS = 1350;
const VISIBLE_MS = 2900;

export function CelebrationProvider({ children }: { children: ReactNode }) {
  const [run, setRun] = useState(0);
  const celebrate = useCallback(() => setRun((n) => n + 1), []);
  return (
    <Ctx.Provider value={celebrate}>
      {children}
      {run > 0 && <ApprovalMoment key={run} />}
    </Ctx.Provider>
  );
}

function ApprovalMoment() {
  const carRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<'drive' | 'done' | 'leaving' | 'gone'>('drive');

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const car = carRef.current;
    let anim: Animation | undefined;
    if (car && !reduce && 'offsetDistance' in car.style) {
      anim = car.animate(
        [{ offsetDistance: '6%' }, { offsetDistance: '74%' }],
        { duration: DRIVE_MS, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', fill: 'forwards' },
      );
    } else if (car) {
      car.style.offsetDistance = '74%';
    }
    const t1 = setTimeout(() => setPhase('done'), reduce ? 0 : DRIVE_MS - 150);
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

  return (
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
            ref={carRef}
            className="absolute top-0 left-0 w-[52px]"
            style={{ offsetPath: `path('${ROAD}')`, offsetRotate: 'auto 180deg', offsetAnchor: '50% 78%', offsetDistance: '6%' }}
          >
            <Car className="block w-full" />
          </div>
        </div>

        <div className={'mt-4 flex flex-col items-center gap-2 ' + (phase === 'drive' ? 'opacity-0' : 'celebration-pop')}>
          <span className="grid size-11 place-items-center rounded-full bg-approved text-white shadow-sm">
            <Check className="size-6" strokeWidth={3} aria-hidden />
          </span>
          <p className="text-lg font-semibold text-ink">הנסיעה אושרה! 🚗</p>
          <p className="text-sm text-ink-soft">הרכב מוכן לצאת לדרך!</p>
        </div>
      </div>
    </div>
  );
}
