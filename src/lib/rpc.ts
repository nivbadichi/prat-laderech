// כל פעולה שמשנה נתונים עוברת דרך פונקציית RPC מאובטחת במסד הנתונים.
import { supabase } from './supabase';
import { AppError, OFFLINE_MESSAGE, toAppError } from './errors';

export async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) throw new AppError(OFFLINE_MESSAGE, { code: 'OFFLINE' });
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw toAppError(error);
  return data as T;
}

/** שאילתת קריאה רגילה (מסוננת ב-RLS) עם טיפול שגיאות אחיד */
export async function read<T>(q: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await q;
  if (error) throw toAppError(error);
  return data as T;
}
