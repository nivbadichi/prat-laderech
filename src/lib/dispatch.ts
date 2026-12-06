// מצב שולח ההודעות (SMS ו-Push) – נבדק בשרת, למנהל בלבד. אין כאן שום מפתח.
import { useQuery } from '@tanstack/react-query';
import { functionsUrl, supabase, SUPABASE_ANON_KEY } from './supabase';

export type DispatchStatus = {
  sms: { configured: true; provider: string; devMode: boolean } | { configured: false; provider: string | null; missing: string[] };
  push: { configured: boolean; missing: string[] };
  dispatchSecretSet: boolean;
};

async function call(body: unknown) {
  const { data } = await supabase.auth.getSession();
  const res = await fetch(functionsUrl('dispatch'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${data.session?.access_token ?? ''}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error('שירות השליחה לא זמין כרגע');
  return res.json();
}

export function useDispatchStatus() {
  return useQuery({ queryKey: ['dispatch-status'], queryFn: () => call({ action: 'status' }) as Promise<DispatchStatus>, staleTime: 60_000, retry: 0 });
}

/** הפעלה מיידית של השולח (למשל אחרי ניסיון חוזר) – בנוסף להפעלה האוטומטית מהמסד */
export const runDispatch = () => call({}).catch(() => null);
