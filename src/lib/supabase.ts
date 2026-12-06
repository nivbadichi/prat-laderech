// לקוח Supabase יחיד לאפליקציה. רק המפתח הציבורי (anon) נמצא כאן – אף פעם לא service role.
// Supabase Auth שומר את הסשן בלבד; שום מידע עסקי לא נשמר בדפדפן.
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isConfigured = Boolean(url && key);
export const SUPABASE_URL = url ?? '';
export const SUPABASE_ANON_KEY = key ?? '';

export const supabase = createClient(url || 'http://localhost', key || 'missing-key', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  realtime: { params: { eventsPerSecond: 5 } },
});

export const functionsUrl = (name: string) => `${SUPABASE_URL}/functions/v1/${name}`;
