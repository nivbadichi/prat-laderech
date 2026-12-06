import type { ReactNode } from 'react';
import { RoadHero } from '../../components/Road';

/** מסגרת מסכי הכניסה: שם המערכת, איור הכביש והכרטיס */
export function AuthLayout({ title, sub, children, footer }: { title: string; sub?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="pt-safe min-h-dvh bg-gradient-to-b from-cloud via-canvas to-canvas">
      <div className="px-safe mx-auto flex w-full max-w-md flex-col pb-10">
        <div className="pt-8 text-center sm:pt-12">
          <p className="text-[28px] font-semibold tracking-tight text-ink">פרט לדרך 🚗</p>
          <p className="mt-1 text-[15px] text-ink-soft">מערכת שריון הרכב של מחלקת פרט</p>
        </div>
        <RoadHero className="-mb-3 h-28" />
        <div className="relative rounded-2xl border border-line/70 bg-surface p-5 shadow-card sm:p-6">
          <h1 className="text-xl font-semibold text-ink">{title}</h1>
          {sub && <p className="mt-1 text-[15px] text-ink-soft">{sub}</p>}
          <div className="mt-5">{children}</div>
        </div>
        {footer && <div className="mt-5 text-center text-[15px] text-ink-soft">{footer}</div>}
      </div>
    </div>
  );
}
