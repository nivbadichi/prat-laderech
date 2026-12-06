// בדיקות יחידה לעזרים של צד הלקוח: זמן ישראל, טלפונים וייצוא קבצים.
import { describe, expect, it } from 'vitest';
import {
  addDays, fmtDate, fmtDateLong, fmtDateTime, fmtDayOf, ilMidnightUtc, monthGrid, nowIL, startOfWeek, validateSlot,
} from './time';
import { formatIlPhone, normalizeIlPhone } from './phone';
import { safeCell, toCsv, toXlsx, xmlEscape, type Column } from './export';
import { crc32 } from './zip';

describe('זמן ישראל', () => {
  it('nowIL מחזיר תאריך ושעה בישראל, כולל שעון חורף וקיץ', () => {
    expect(nowIL(new Date('2026-12-05T22:30:00Z'))).toEqual({ date: '2026-12-06', time: '00:30' }); // חורף, UTC+2
    expect(nowIL(new Date('2026-06-30T21:15:00Z'))).toEqual({ date: '2026-07-01', time: '00:15' }); // קיץ, UTC+3
  });
  it('ilMidnightUtc מחזיר את חצות בישראל כרגע ב-UTC', () => {
    expect(ilMidnightUtc('2026-12-06')).toBe('2026-12-05T22:00:00.000Z');
    expect(ilMidnightUtc('2026-07-01')).toBe('2026-06-30T21:00:00.000Z');
  });
  it('חשבון תאריכים לא זז בגלל אזור זמן', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-27', 1)).toBe('2026-03-28'); // מעבר לשעון קיץ
    expect(startOfWeek('2026-12-09')).toBe('2026-12-06'); // השבוע מתחיל ביום ראשון
    const grid = monthGrid('2026-12-15');
    expect(grid).toHaveLength(42);
    expect(grid[0]).toBe('2026-11-29');
  });
  it('תצוגת תאריכים בעברית', () => {
    expect(fmtDate('2026-12-06')).toBe('06/12/2026');
    expect(fmtDateLong('2026-12-07')).toBe('יום שני, 7 בדצמבר');
    expect(fmtDateTime('2026-12-06T12:05:00Z')).toBe('06/12/2026, 14:05');
    expect(fmtDayOf('2026-12-05T23:30:00Z')).toBe('06/12/2026'); // אחרי חצות בישראל
  });
  it('בדיקת מועד: אותם כללים כמו בשרת', () => {
    const now = { date: '2026-12-06', time: '10:00' };
    expect(validateSlot('2026-12-07', '09:00', '11:00', now)).toBeNull();
    expect(validateSlot('2026-12-07', '11:00', '11:00', now)).toMatch('מאוחרת');
    expect(validateSlot('2026-12-05', '09:00', '11:00', now)).toMatch('עבר');
    expect(validateSlot('2026-12-06', '09:30', '11:00', now)).toMatch('כבר עברה');
    expect(validateSlot('2028-01-01', '09:00', '11:00', now)).toMatch('שנה');
  });
});

describe('טלפונים', () => {
  // אותם מקרים שהשרת בודק (public.normalize_il_phone)
  const cases: [string, string | null][] = [
    ['050-123-4567', '+972501234567'],
    ['+972 52 765 4321', '+972527654321'],
    ['0527654321', '+972527654321'],
    ['00972501234567', '+972501234567'],
    ['972501234567', '+972501234567'],
    ['(054) 111-2222', '+972541112222'],
    ['02-1234567', null], // קווי, לא נייד
    ['05012345', null],
    ['', null],
    ['abc', null],
  ];
  it.each(cases)('normalizeIlPhone(%s) = %s', (input, out) => {
    expect(normalizeIlPhone(input)).toBe(out);
  });
  it('תצוגה 05X-XXXXXXX', () => {
    expect(formatIlPhone('+972501234567')).toBe('050-1234567');
    expect(formatIlPhone(null)).toBe('');
  });
});

describe('ייצוא', () => {
  type Row = { name: string; note: string | null; n: number };
  const cols: Column<Row>[] = [
    { header: 'שם', value: (r) => r.name },
    { header: 'הערה', value: (r) => r.note },
    { header: 'מספר', value: (r) => r.n },
  ];
  const rows: Row[] = [
    { name: 'דנה כהן', note: '=HYPERLINK("http://evil")', n: 3 },
    { name: '+972501234567', note: 'שורה, עם "מירכאות"\nושורה שנייה', n: 0 },
    { name: '@SUM(A1)', note: null, n: -1 },
  ];

  it('CSV: BOM, שורות CRLF ומניעת נוסחאות', () => {
    const csv = toCsv(rows, cols);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('\r\n');
    expect(csv).toContain(`"'=HYPERLINK(""http://evil"")"`);
    expect(csv).toContain("'+972501234567");
    expect(csv).toContain("'@SUM(A1)");
    expect(csv).toContain('"שורה, עם ""מירכאות""\nושורה שנייה"');
    expect(safeCell('\tx')).toBe("'\tx");
    expect(safeCell('-5')).toBe("'-5");
    expect(safeCell('רגיל')).toBe('רגיל');
  });

  it('XML: בריחה ותווי בקרה', () => {
    expect(xmlEscape('a<b>&"c"')).toBe('a&lt;b&gt;&amp;&quot;c&quot;');
    expect(xmlEscape('x\u0001y\u0008z')).toBe('xyz');
  });

  it('CRC32 תקני', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('XLSX: קובץ ZIP תקין עם כל החלקים, גיליון מימין לשמאל ותאים כטקסט', () => {
    const bytes = toXlsx(rows, cols, 'היסטוריה');
    const files = readStoredZip(bytes);
    expect(Object.keys(files).sort()).toEqual(
      ['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml'].sort(),
    );
    const sheet = files['xl/worksheets/sheet1.xml'];
    expect(sheet).toContain('rightToLeft="1"');
    expect(sheet).toContain('state="frozen"');
    expect(sheet).toContain('t="inlineStr"');
    expect(sheet).toContain('דנה כהן');
    expect(sheet).toContain('&quot;'); // הנוסחה נשמרה כטקסט
    expect(sheet).not.toMatch(/<f>/); // אין נוסחאות בקובץ
    expect(files['xl/workbook.xml']).toContain('name="היסטוריה"');
  });
});

/** קורא ZIP לא דחוס (stored) ובודק CRC לכל קובץ */
function readStoredZip(b: Uint8Array): Record<string, string> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const dec = new TextDecoder();
  const out: Record<string, string> = {};
  let p = 0;
  while (v.getUint32(p, true) === 0x04034b50) {
    expect(v.getUint16(p + 8, true)).toBe(0); // stored
    const crc = v.getUint32(p + 14, true);
    const size = v.getUint32(p + 18, true);
    const nameLen = v.getUint16(p + 26, true);
    const extraLen = v.getUint16(p + 28, true);
    const name = dec.decode(b.subarray(p + 30, p + 30 + nameLen));
    const start = p + 30 + nameLen + extraLen;
    const data = b.subarray(start, start + size);
    expect(crc32(data)).toBe(crc);
    out[name] = dec.decode(data);
    p = start + size;
  }
  expect(v.getUint32(p, true)).toBe(0x02014b50); // מדריך מרכזי
  return out;
}
