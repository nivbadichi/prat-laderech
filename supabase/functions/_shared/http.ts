// כותרות CORS ותשובות JSON משותפות לפונקציות השרת.
// ALLOWED_ORIGIN מגביל את הדומיין שמותר לו לקרוא לפונקציות (ב-Production: כתובת האתר).

const allowedOrigin = Deno.env.get('ALLOWED_ORIGIN') ?? '*';

export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': allowedOrigin,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-dispatch-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export function preflight(req: Request): Response | null {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  return null;
}

/** השוואה בזמן קבוע, כדי שזמן התגובה לא יסגיר את הסוד */
export function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export function env(name: string): string | undefined {
  const v = Deno.env.get(name);
  return v && v.trim() !== '' ? v.trim() : undefined;
}

export function serviceKey(): string {
  const key = env('SUPABASE_SERVICE_ROLE_KEY') ?? env('SB_SERVICE_ROLE_KEY');
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not available to the function');
  return key;
}

export function anonKey(): string {
  const key = env('SUPABASE_ANON_KEY') ?? env('SB_ANON_KEY');
  if (!key) throw new Error('SUPABASE_ANON_KEY is not available to the function');
  return key;
}
