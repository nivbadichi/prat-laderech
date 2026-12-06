import { BadgeCheck, Fuel, KeyRound, MapPin, Phone, Sparkles } from 'lucide-react';
import { useGuidelines } from '../lib/queries';
import { ErrorBox, Spinner } from './ui';

const ICONS = [MapPin, Fuel, Sparkles];
function iconFor(line: string, i: number) {
  if (i < ICONS.length) return ICONS[i];
  if (/נעול|ציוד/.test(line)) return KeyRound;
  if (/תקלה|נזק|לעדכן/.test(line)) return Phone;
  return BadgeCheck;
}

/** הנחיות החזרת הרכב – אותן שורות בדיוק שנכנסות להודעת ה-SMS של האישור */
export function GuidelinesList({ dense }: { dense?: boolean }) {
  const q = useGuidelines();
  if (q.isPending) return <Spinner />;
  if (q.isError) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />;
  return (
    <ol className={dense ? 'flex flex-col gap-2' : 'flex flex-col gap-3'}>
      {q.data.map((line, i) => {
        const Icon = iconFor(line, i);
        return (
          <li key={i} className="flex items-start gap-3">
            <span className={'grid shrink-0 place-items-center rounded-xl bg-brand-soft text-brand ' + (dense ? 'size-8' : 'size-10')}>
              <Icon className={dense ? 'size-4' : 'size-5'} aria-hidden />
            </span>
            <span className={'pt-1.5 text-ink ' + (dense ? 'text-[15px]' : 'text-base')}>
              <span className="text-ink-soft">{i + 1}. </span>
              {line}.
            </span>
          </li>
        );
      })}
    </ol>
  );
}
