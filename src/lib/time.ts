// זמנים ותאריכים לפי שעון ישראל (Asia/Jerusalem), כולל שעון קיץ.
// תאריך נשמר כמחרוזת YYYY-MM-DD ושעה כ-HH:MM. לא משתמשים ב-new Date('YYYY-MM-DD')
// כי הוא מתפרש כ-UTC ומזיז את היום.

export const TZ = 'Asia/Jerusalem';

const partsFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** התאריך והשעה בישראל ברגע נתון (ברירת מחדל: עכשיו) */
export function nowIL(at: Date = new Date()): { date: string; time: string } {
  const p = Object.fromEntries(partsFmt.formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

export const todayIL = (at?: Date) => nowIL(at).date;

function toUtc(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
const fromUtc = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(iso: string, n: number): string {
  const d = toUtc(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return fromUtc(d);
}

/** 0 = ראשון ... 6 = שבת */
export const weekday = (iso: string) => toUtc(iso).getUTCDay();
export const startOfWeek = (iso: string) => addDays(iso, -weekday(iso));
export const startOfMonth = (iso: string) => iso.slice(0, 8) + '01';

export function addMonths(iso: string, n: number): string {
  const [y, m] = iso.split('-').map(Number);
  return fromUtc(new Date(Date.UTC(y, m - 1 + n, 1)));
}

/** 6 שבועות × 7 ימים שמכסים את החודש, מיום ראשון */
export function monthGrid(iso: string): string[] {
  const first = startOfWeek(startOfMonth(iso));
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}

export const sameMonth = (a: string, b: string) => a.slice(0, 7) === b.slice(0, 7);

export function diffDays(a: string, b: string): number {
  return Math.round((toUtc(a).getTime() - toUtc(b).getTime()) / 86_400_000);
}

/** 07:30:00 -> 07:30 */
export const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : '');

export const toMinutes = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

/** 2026-12-06 -> 06/12/2026 */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

const HE_DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const HE_MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
export const DAY_LETTERS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

export const dayName = (iso: string) => HE_DAYS[weekday(iso)];

export function monthTitle(iso: string): string {
  const [y, m] = iso.split('-').map(Number);
  return `${HE_MONTHS[m - 1]} ${y}`;
}

/** "יום שני, 7 בדצמבר" */
export function fmtDateLong(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `יום ${dayName(iso)}, ${d} ב${HE_MONTHS[m - 1]}`;
}

/** "היום" / "מחר" / תאריך ארוך */
export function relativeDay(iso: string, today = todayIL()): string {
  const diff = diffDays(iso, today);
  if (diff === 0) return 'היום';
  if (diff === 1) return 'מחר';
  if (diff === -1) return 'אתמול';
  return fmtDateLong(iso);
}

/** חותמת זמן מהשרת -> "06/12/2026, 14:05" לפי שעון ישראל */
export function fmtDateTime(ts: string | null | undefined): string {
  if (!ts) return '';
  const { date, time } = nowIL(new Date(ts));
  return `${fmtDate(date)}, ${time}`;
}

/** "לפני 5 דקות" */
export function timeAgo(ts: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(ts).getTime()) / 1000));
  if (s < 60) return 'עכשיו';
  const m = Math.round(s / 60);
  if (m < 60) return m === 1 ? 'לפני דקה' : `לפני ${m} דקות`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? 'לפני שעה' : h === 2 ? 'לפני שעתיים' : `לפני ${h} שעות`;
  const d = Math.round(h / 24);
  if (d < 7) return d === 1 ? 'אתמול' : `לפני ${d} ימים`;
  return fmtDateTime(ts);
}

/** בדיקת מועד בצד הלקוח – אותם כללים כמו בשרת, למשוב מיידי. השרת בודק שוב בכל מקרה. */
export function validateSlot(date: string, start: string, end: string, now = nowIL()): string | null {
  if (!date || !start || !end) return 'יש למלא תאריך, שעת איסוף ושעת החזרה';
  if (toMinutes(end) <= toMinutes(start)) return 'שעת ההחזרה חייבת להיות מאוחרת משעת האיסוף';
  if (date < now.date) return 'לא ניתן לבחור תאריך שכבר עבר';
  if (date === now.date && toMinutes(start) <= toMinutes(now.time)) return 'שעת האיסוף כבר עברה. יש לבחור שעה מאוחרת יותר';
  if (diffDays(date, now.date) > 366) return 'ניתן לשריין עד שנה מראש';
  return null;
}

export const slotText = (date: string, start: string, end: string) =>
  `${fmtDate(date)}, ${hhmm(start)}–${hhmm(end)}`;

/** תחילת יום (00:00) בישראל כרגע מדויק ב-UTC – לסינון חותמות זמן לפי תאריך ישראלי */
export function ilMidnightUtc(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d);
  const local = nowIL(new Date(guess));
  const [ly, lm, ld] = local.date.split('-').map(Number);
  const offsetMin = (Date.UTC(ly, lm - 1, ld) - guess) / 60000 + toMinutes(local.time);
  return new Date(guess - offsetMin * 60000).toISOString();
}

/** חותמת זמן מהשרת -> התאריך שלה בישראל, בפורמט 06/12/2026 */
export const fmtDayOf = (ts: string | null | undefined) => (ts ? fmtDate(nowIL(new Date(ts)).date) : '');
