// סנכרון בזמן אמת: כל שינוי בטבלאות הרלוונטיות מרענן את הנתונים במסך.
// הנתונים עצמם תמיד נקראים מחדש מהשרת (דרך RLS) – האירוע רק אומר "משהו השתנה".
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from './supabase';

export function useRealtime(userId: string | undefined, isAdmin: boolean) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!userId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pending = new Set<string>();
    const bump = (key: string) => {
      pending.add(key);
      clearTimeout(timer);
      timer = setTimeout(() => {
        for (const k of pending) qc.invalidateQueries({ queryKey: [k] });
        pending.clear();
      }, 150);
    };

    const ch = supabase.channel(`app-${userId}`);
    ch.on('postgres_changes', { event: '*', schema: 'public', table: 'availability_blocks' }, () => bump('blocks'));
    ch.on('postgres_changes', { event: '*', schema: 'public', table: 'reservations' }, () => bump('reservations'));
    ch.on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, () => bump('notifications'));
    ch.on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => {
      bump('profile');
      if (isAdmin) bump('profiles');
    });
    if (isAdmin) {
      ch.on('postgres_changes', { event: '*', schema: 'public', table: 'maintenance' }, () => bump('maintenance'));
      ch.on('postgres_changes', { event: '*', schema: 'public', table: 'email_outbox' }, () => bump('emails'));
    }
    ch.subscribe((status) => {
      // אחרי חיבור מחדש – טוענים הכול מחדש, כדי לא לפספס שינויים שקרו בזמן הניתוק
      if (status === 'SUBSCRIBED') qc.invalidateQueries();
    });
    return () => {
      clearTimeout(timer);
      supabase.removeChannel(ch);
    };
  }, [userId, isAdmin, qc]);
}
