// מצב ההתחברות והפרופיל של המשתמש המחובר. הפרופיל נקרא מהשרת בכל טעינה – לא נשמר בדפדפן.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { read } from '../lib/rpc';
import { qk } from '../lib/queries';
import type { Profile } from '../lib/types';

type AuthValue = {
  session: Session | null;
  ready: boolean;
  profile: Profile | null;
  profileLoading: boolean;
  profileError: unknown;
  retryProfile: () => void;
  isAdmin: boolean;
  isActive: boolean;
  recovering: boolean;
  clearRecovering: () => void;
  signOut: () => Promise<void>;
};

const Ctx = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      setReady(true);
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      if (event === 'SIGNED_OUT') qc.clear();
    });
    return () => data.subscription.unsubscribe();
  }, [qc]);

  const uid = session?.user.id;
  const profileQ = useQuery({
    queryKey: qk.profile(uid),
    enabled: Boolean(uid),
    queryFn: () => read<Profile>(supabase.from('profiles').select('*').eq('id', uid!).single()),
  });

  // חשבון שנמחק או התחברות שפג תוקפה: יוצאים מקומית, וכך מגיעים שוב לדף הכניסה במקום להיתקע
  const profileCode = (profileQ.error as { code?: string } | null)?.code;
  useEffect(() => {
    if (profileCode === 'PGRST116' || profileCode === 'PGRST301') {
      void supabase.auth.signOut({ scope: 'local' }).then(() => qc.clear());
    }
  }, [profileCode, qc]);

  // נפתח בלי חיבור? כשהחיבור חוזר טוענים שוב את החשבון, בלי שהמשתמש יצטרך לרענן
  const { isError: profileFailed, refetch: refetchProfile } = profileQ;
  useEffect(() => {
    if (!profileFailed) return;
    const again = () => void refetchProfile();
    window.addEventListener('online', again);
    const t = window.setInterval(() => navigator.onLine && again(), 10_000);
    return () => {
      window.removeEventListener('online', again);
      window.clearInterval(t);
    };
  }, [profileFailed, refetchProfile]);

  const value = useMemo<AuthValue>(() => {
    const profile = profileQ.data ?? null;
    return {
      session,
      ready,
      profile,
      profileLoading: Boolean(uid) && profileQ.isPending,
      profileError: profileQ.error,
      retryProfile: () => void profileQ.refetch(),
      isAdmin: profile?.role === 'ADMIN' && profile.active,
      isActive: Boolean(profile?.active && profile.approval_status === 'approved'),
      recovering,
      clearRecovering: () => setRecovering(false),
      signOut: async () => {
        await supabase.auth.signOut();
        qc.clear();
      },
    };
  }, [session, ready, uid, profileQ.data, profileQ.isPending, profileQ.error, profileQ.refetch, recovering, qc]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}

/** בעמודים שמוגנים ב-RequireActive הפרופיל תמיד קיים */
export function useMe(): Profile {
  const { profile } = useAuth();
  if (!profile) throw new Error('no profile');
  return profile;
}
