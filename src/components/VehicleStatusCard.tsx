import clsx from 'clsx';
import { Ban, CheckCircle2, Clock, Wrench } from 'lucide-react';
import { useBlocks } from '../lib/queries';
import { useNowIL } from '../lib/hooks';
import { vehicleNow } from '../lib/vehicle';
import { Car, Cloud } from './Road';

/** כרטיס גדול: האם הרכב פנוי עכשיו. משתמש רגיל רואה רק שעות וסוג חסימה. */
export function VehicleStatusCard({ compact }: { compact?: boolean }) {
  const now = useNowIL();
  const blocks = useBlocks(now.date, now.date);

  let title = 'בודקים את מצב הרכב…';
  let detail = '';
  let tone: 'free' | 'busy' | 'maintenance' | 'unknown' = 'unknown';
  let Icon = Clock;

  if (blocks.isError) {
    title = 'לא זמין';
    detail = 'לא הצלחנו לבדוק את מצב הרכב כרגע. נסו לרענן.';
    tone = 'unknown';
    Icon = Ban;
  } else if (blocks.data) {
    const s = vehicleNow(blocks.data, now.date, now.time);
    if (s.state === 'free') {
      tone = 'free';
      Icon = CheckCircle2;
      title = 'הרכב פנוי';
      detail = s.nextStart
        ? `פנוי עד ${s.nextStart}, אז ${s.nextKind === 'maintenance' ? 'מתחיל טיפול' : 'הוא משוריין'}.`
        : 'אין שריונים נוספים להיום.';
    } else if (s.state === 'reserved') {
      tone = 'busy';
      Icon = Clock;
      title = 'משוריין כרגע';
      detail = `הרכב בשימוש עד ${s.until}.`;
    } else {
      tone = 'maintenance';
      Icon = Wrench;
      title = 'בטיפול / תחזוקה';
      detail = `הרכב לא זמין עד ${s.until}.`;
    }
  }

  return (
    <section
      aria-live="polite"
      className={clsx(
        'relative overflow-hidden rounded-2xl border p-5 shadow-card',
        tone === 'free' && 'border-approved/20 bg-gradient-to-l from-approved-bg/70 to-white',
        tone === 'busy' && 'border-brand/20 bg-gradient-to-l from-brand-soft to-white',
        tone === 'maintenance' && 'border-rejected/20 bg-gradient-to-l from-rejected-bg/80 to-white',
        tone === 'unknown' && 'border-line bg-white',
      )}
    >
      {!compact && <Cloud className="absolute top-3 left-24 w-12 opacity-80" />}
      <div className="relative flex items-center gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-ink-soft">מצב הרכב עכשיו · <span className="ltr">{now.time}</span></p>
          <p
            className={clsx(
              'mt-1 flex items-center gap-2 text-2xl font-semibold',
              tone === 'free' && 'text-approved',
              tone === 'busy' && 'text-brand-strong',
              tone === 'maintenance' && 'text-rejected',
              tone === 'unknown' && 'text-ink',
            )}
          >
            <Icon className="size-6 shrink-0" aria-hidden />
            {title}
          </p>
          {detail && <p className="mt-1 text-[15px] text-ink-soft">{detail}</p>}
        </div>
        {!compact && <Car className={clsx('w-24 shrink-0 sm:w-28', tone === 'maintenance' && 'opacity-60 grayscale-[0.4]')} />}
      </div>
    </section>
  );
}
