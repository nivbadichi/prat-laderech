// מספרי טלפון ניידים בישראל: נשמרים כ-+9725XXXXXXXX (פורמט בינלאומי) ומוצגים כ-05X-XXXXXXX.
// אותו כלל כמו public.normalize_il_phone במסד הנתונים.

export function normalizeIlPhone(input: string | null | undefined): string | null {
  if (!input) return null;
  let d = input.replace(/[^0-9+]/g, '');
  if (d.startsWith('+972')) d = d.slice(4);
  else if (d.startsWith('00972')) d = d.slice(5);
  else if (d.startsWith('972') && d.length >= 12) d = d.slice(3);
  d = d.replace(/^0/, '');
  return /^5\d{8}$/.test(d) ? `+972${d}` : null;
}

export function formatIlPhone(e164: string | null | undefined): string {
  if (!e164) return '';
  const local = e164.startsWith('+972') ? '0' + e164.slice(4) : e164;
  return /^05\d{8}$/.test(local) ? `${local.slice(0, 3)}-${local.slice(3)}` : local;
}
