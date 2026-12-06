// שדות התאריך והשעות, עם תצוגת השעות התפוסות באותו יום (בלי פרטים אישיים)
import { CalendarDays, CheckCircle2 } from 'lucide-react';
import { Field, Input } from './ui';
import { useBlocks } from '../lib/queries';
import { addDays, fmtDateLong, hhmm, todayIL, toMinutes } from '../lib/time';
import type { Block } from '../lib/types';

export type Slot = { date: string; pickup: string; ret: string };

export function overlaps(blocks: Block[] | undefined, s: Slot, ignore?: { start: string; end: string; date: string }) {
  if (!blocks || !s.date || !s.pickup || !s.ret) return null;
  const a = toMinutes(s.pickup);
  const b = toMinutes(s.ret);
  return (
    blocks.find((x) => {
      if (x.day !== s.date) return false;
      if (ignore && ignore.date === x.day && hhmm(ignore.start) === hhmm(x.start_time) && hhmm(ignore.end) === hhmm(x.end_time)) return false;
      return toMinutes(x.start_time) < b && a < toMinutes(x.end_time);
    }) ?? null
  );
}

export function SlotFields({ value, onChange, errors, blocks, labels }: {
  value: Slot;
  onChange: (s: Slot) => void;
  errors?: Partial<Record<keyof Slot, string>>;
  blocks?: Block[];
  labels?: { date: string; start: string; end: string };
}) {
  const today = todayIL();
  const L = labels ?? { date: 'תאריך השימוש', start: 'שעת איסוף', end: 'שעת החזרה' };
  return (
    <div className="grid gap-4">
      <Field label={L.date} htmlFor="date" error={errors?.date}>
        <Input id="date" type="date" min={today} max={addDays(today, 366)} value={value.date} onChange={(e) => onChange({ ...value, date: e.target.value })} invalid={!!errors?.date} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={L.start} htmlFor="pickup" error={errors?.pickup}>
          <Input id="pickup" type="time" step={900} value={value.pickup} onChange={(e) => onChange({ ...value, pickup: e.target.value })} invalid={!!errors?.pickup} />
        </Field>
        <Field label={L.end} htmlFor="ret" error={errors?.ret}>
          <Input id="ret" type="time" step={900} value={value.ret} onChange={(e) => onChange({ ...value, ret: e.target.value })} invalid={!!errors?.ret} />
        </Field>
      </div>
      {value.date && <DayAvailability date={value.date} blocks={blocks} />}
    </div>
  );
}

/** "מה תפוס ביום הזה" – מבוסס על טבלת הזמינות הציבורית */
export function DayAvailability({ date, blocks }: { date: string; blocks?: Block[] }) {
  const own = useBlocks(date, date, !blocks);
  const list = (blocks ?? own.data ?? []).filter((b) => b.day === date);
  return (
    <div className="rounded-xl border border-line bg-cloud/50 p-3.5">
      <p className="flex items-center gap-2 text-sm font-medium text-ink">
        <CalendarDays className="size-4 text-brand" aria-hidden />
        זמינות הרכב – {fmtDateLong(date)}
      </p>
      {list.length === 0 ? (
        <p className="mt-1.5 flex items-center gap-1.5 text-sm text-approved">
          <CheckCircle2 className="size-4" aria-hidden />
          הרכב פנוי כל היום (נכון לעכשיו)
        </p>
      ) : (
        <ul className="mt-2 flex flex-wrap gap-2">
          {list.map((b) => (
            <li key={b.id} className={'rounded-lg px-2.5 py-1 text-sm ' + (b.kind === 'maintenance' ? 'bg-rejected-bg text-rejected' : 'bg-approved-bg text-approved')}>
              <span className="ltr">{hhmm(b.start_time)}–{hhmm(b.end_time)}</span> · {b.kind === 'maintenance' ? 'טיפול' : 'משוריין'}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
