// העולם הקטן של "פרט לדרך": מכונית, כביש מעוגל ועננים. איורים וקטוריים קלים, בלי תמונות.
import clsx from 'clsx';

/** מכונית קטנה הפונה שמאלה – כיוון הנסיעה בממשק מימין לשמאל */
export function Car({ className, title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 64 36" className={className} role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <ellipse cx="33" cy="33.5" rx="27" ry="2" fill="#10304f" opacity="0.08" />
      <path d="M16 16.5 23.2 7.4c1-1.2 2.4-1.9 4-1.9h16.4c1.6 0 3 .7 4 1.9l6.6 9.1Z" fill="#3e97dc" />
      <rect x="4" y="15.5" width="56" height="12.5" rx="5" fill="#3e97dc" />
      <path d="M20.6 15.5 25.6 9c.5-.7 1.3-1.1 2.2-1.1H34v7.6Z" fill="#fff" opacity="0.95" />
      <path d="M36.4 7.9h7.1c.9 0 1.8.4 2.3 1.2l4.6 6.4h-14Z" fill="#fff" opacity="0.9" />
      <path d="M35.2 16v10" stroke="#fff" strokeOpacity="0.35" strokeWidth="1" />
      <rect x="4" y="18.4" width="4.2" height="3" rx="1.3" fill="#ffe08a" />
      <rect x="56.6" y="18.4" width="3.4" height="3" rx="1.1" fill="#f2735e" />
      <rect x="4" y="24.6" width="56" height="1.6" rx=".8" fill="#2a7fc4" opacity="0.5" />
      <circle cx="17" cy="28" r="5.6" fill="#10304f" />
      <circle cx="17" cy="28" r="2.3" fill="#e8f3fc" />
      <circle cx="48" cy="28" r="5.6" fill="#10304f" />
      <circle cx="48" cy="28" r="2.3" fill="#e8f3fc" />
    </svg>
  );
}

export function Cloud({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 60 24" className={className} aria-hidden>
      <path
        d="M14 22h34a10 10 0 0 0 0-20 12 12 0 0 0-22 3A9 9 0 0 0 14 22Z"
        fill="#fff"
        stroke="#d6e8f7"
        strokeWidth="1.2"
      />
    </svg>
  );
}

/** כביש מעוגל עם קו הפרדה מקווקו ומכונית עליו – לכותרת מסך הכניסה ומסך הבית */
export function RoadHero({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <div className={clsx('pointer-events-none relative select-none', className)} aria-hidden>
      <svg viewBox="0 0 360 120" preserveAspectRatio="xMidYMax slice" className="block h-full w-full">
        <path d="M380 116 C 300 118 260 70 196 70 S 90 40 -20 52" fill="none" stroke="#dce7f2" strokeWidth="22" strokeLinecap="round" />
        <path d="M380 116 C 300 118 260 70 196 70 S 90 40 -20 52" fill="none" stroke="#fff" strokeWidth="2" strokeDasharray="9 9" strokeLinecap="round" />
        {!compact && (
          <>
            <circle cx="300" cy="86" r="2" fill="#bfe0f7" />
            <circle cx="70" cy="80" r="2" fill="#bfe0f7" />
          </>
        )}
      </svg>
      <Cloud className="absolute top-1 right-[12%] w-14 opacity-90" />
      {!compact && <Cloud className="absolute top-6 left-[18%] w-10 opacity-80" />}
      <Car className="absolute bottom-[34%] left-[42%] w-16 -rotate-[8deg] sm:w-[72px]" />
    </div>
  );
}

/** טעינה: מכונית קטנה נוסעת לאורך קו דרך */
export function LoadingCar({ label = 'טוען…' }: { label?: string }) {
  return (
    <div role="status" className="flex flex-col items-center gap-3 py-12">
      <div className="relative h-10 w-40 overflow-hidden" aria-hidden>
        <div className="absolute inset-x-0 bottom-1.5 border-t-2 border-dashed border-line-strong" />
        <Car className="absolute bottom-0 left-1/2 -ml-6 w-12 motion-safe:animate-[drive-loop_1.8s_linear_infinite]" />
      </div>
      <span className="text-sm text-ink-soft">{label}</span>
    </div>
  );
}
