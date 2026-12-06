// הפיכת שגיאות מהשרת להודעות בעברית. הודעות שהשרת כתב בעברית מוצגות כמו שהן.
import type { Conflict } from './types';

export class AppError extends Error {
  code?: string;
  hint?: string;
  conflict: Conflict | null = null;
  constructor(message: string, opts: { code?: string; hint?: string; conflict?: Conflict | null } = {}) {
    super(message);
    this.code = opts.code;
    this.hint = opts.hint;
    this.conflict = opts.conflict ?? null;
  }
  get isConflict() {
    return this.hint === 'VEHICLE_CONFLICT' || this.code === 'PT409' || this.code === '23P01';
  }
}

export const CONFLICT_MESSAGE = 'לא ניתן לאשר את ההזמנה – הרכב כבר משוריין במועד הזה.';
export const OFFLINE_MESSAGE = 'אין חיבור לאינטרנט. הפעולה לא בוצעה – נסו שוב כשהחיבור יחזור.';
const GENERIC = 'משהו השתבש. נסו שוב בעוד רגע.';

const hasHebrew = (s: string) => /[֐-׿]/.test(s);

type PgErr = { message?: string; code?: string; hint?: string | null; details?: string | null; name?: string };

export function toAppError(e: unknown): AppError {
  if (e instanceof AppError) return e;
  const err = (e ?? {}) as PgErr;
  const msg = err.message ?? '';

  if (typeof navigator !== 'undefined' && !navigator.onLine) return new AppError(OFFLINE_MESSAGE, { code: 'OFFLINE' });
  if (/Failed to fetch|NetworkError|Load failed|fetch failed/i.test(msg)) return new AppError(OFFLINE_MESSAGE, { code: 'NETWORK' });

  const code = err.code ?? undefined;
  const hint = err.hint ?? undefined;

  // פרטי ההתנגשות מגיעים רק לפעולות מנהל (השרת לא שולח אותם למשתמש רגיל)
  let conflict: Conflict | null = null;
  if (hint === 'VEHICLE_CONFLICT' && err.details) {
    try {
      const parsed = JSON.parse(err.details);
      if (parsed && typeof parsed === 'object' && parsed.date) conflict = parsed as Conflict;
    } catch {
      /* בלי פרטים */
    }
  }

  if (code === '23P01') return new AppError(CONFLICT_MESSAGE, { code, hint: 'VEHICLE_CONFLICT' });
  if (code === '42501') return new AppError('אין לך הרשאה לבצע את הפעולה הזו.', { code });
  if (code === 'PGRST301' || /JWT expired/i.test(msg)) return new AppError('פג תוקף ההתחברות. יש להתחבר מחדש.', { code });
  if (msg && hasHebrew(msg)) return new AppError(msg, { code, hint, conflict });
  return new AppError(GENERIC, { code, hint });
}

export const errorMessage = (e: unknown) => toAppError(e).message;
