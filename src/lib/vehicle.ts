// מצב הרכב "כרגע" לפי חסימות היום – בלי שום פרט אישי (רק סוג החסימה ושעות).
import type { Block } from './types';
import { hhmm, toMinutes } from './time';

export type VehicleNow =
  | { state: 'free'; nextStart?: string; nextKind?: Block['kind'] }
  | { state: 'reserved' | 'maintenance'; until: string };

export function vehicleNow(blocks: Block[], today: string, time: string): VehicleNow {
  const now = toMinutes(time);
  const todays = blocks
    .filter((b) => b.day === today)
    .sort((a, b) => toMinutes(a.start_time) - toMinutes(b.start_time));

  const current = todays.find((b) => toMinutes(b.start_time) <= now && now < toMinutes(b.end_time));
  if (current) {
    // חסימות צמודות (למשל טיפול מיד אחרי הזמנה) – מציגים עד מתי הרכב לא זמין ברצף
    let until = current.end_time;
    for (const b of todays) if (b.start_time.slice(0, 5) === hhmm(until)) until = b.end_time;
    return { state: current.kind === 'maintenance' ? 'maintenance' : 'reserved', until: hhmm(until) };
  }
  const next = todays.find((b) => toMinutes(b.start_time) > now);
  return next ? { state: 'free', nextStart: hhmm(next.start_time), nextKind: next.kind } : { state: 'free' };
}
