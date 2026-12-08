// כל קריאות הנתונים במקום אחד, עם מפתחות react-query שה-Realtime מרענן.
import { useQuery } from '@tanstack/react-query';
import { supabase } from './supabase';
import { read, rpc } from './rpc';
import { addDays, ilMidnightUtc } from './time';
import type {
  AppNotification, AuditEntry, Block, Maintenance, Profile, Reservation, EmailAttempt, EmailMessage, VehicleSettings,
} from './types';

export const qk = {
  profile: (id?: string) => ['profile', id] as const,
  blocks: (from: string, to: string) => ['blocks', from, to] as const,
  myReservations: ['reservations', 'mine'] as const,
  reservations: (scope: string, extra?: unknown) => ['reservations', scope, extra] as const,
  notifications: ['notifications'] as const,
  settings: ['settings'] as const,
  guidelines: ['guidelines'] as const,
  maintenance: (scope: string) => ['maintenance', scope] as const,
  profiles: ['profiles'] as const,
  emails: (filter: string) => ['emails', filter] as const,
  emailAttempts: (id: string) => ['emails', 'attempts', id] as const,
  audit: (filter: unknown) => ['audit', filter] as const,
  history: (id: string) => ['reservations', 'history', id] as const,
};

export function useBlocks(from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: qk.blocks(from, to),
    enabled,
    queryFn: () =>
      read<Block[]>(
        supabase
          .from('availability_blocks')
          .select('id, kind, day, start_time, end_time')
          .gte('day', from)
          .lte('day', to)
          .order('day')
          .order('start_time'),
      ),
  });
}

export function useMyReservations(userId?: string) {
  return useQuery({
    queryKey: qk.myReservations,
    enabled: Boolean(userId),
    queryFn: () =>
      read<Reservation[]>(
        supabase.from('reservations').select('*').eq('user_id', userId!).order('date', { ascending: false }).order('pickup_time', { ascending: false }).limit(200),
      ),
  });
}

export function useNotifications(userId?: string) {
  return useQuery({
    queryKey: qk.notifications,
    enabled: Boolean(userId),
    queryFn: () =>
      read<AppNotification[]>(
        supabase.from('notifications').select('*').eq('user_id', userId!).order('created_at', { ascending: false }).limit(100),
      ),
  });
}

export function useSettings() {
  return useQuery({
    queryKey: qk.settings,
    queryFn: () => read<VehicleSettings>(supabase.from('vehicle_settings').select('*').eq('id', 1).single()),
  });
}

/** אותן שורות שנכנסות למייל האישור – מקור יחיד */
export function useGuidelines() {
  return useQuery({ queryKey: qk.guidelines, queryFn: () => rpc<string[]>('return_guideline_lines') });
}

// ----------------------------- מנהל ------------------------------------

export function useAdminReservations(scope: 'pending' | 'upcoming' | 'range', opts: { from?: string; to?: string; enabled?: boolean } = {}) {
  return useQuery({
    queryKey: qk.reservations(scope, { from: opts.from, to: opts.to }),
    enabled: opts.enabled ?? true,
    queryFn: () => {
      let q = supabase.from('reservations').select('*');
      if (scope === 'pending') q = q.eq('status', 'pending').order('date').order('pickup_time');
      if (scope === 'upcoming') q = q.eq('status', 'approved').gte('date', opts.from!).order('date').order('pickup_time');
      if (scope === 'range') q = q.gte('date', opts.from!).lte('date', opts.to!).in('status', ['pending', 'approved']).order('date').order('pickup_time');
      return read<Reservation[]>(q.limit(500));
    },
  });
}

export function useMaintenance(scope: 'upcoming' | 'all' | 'range', opts: { from?: string; to?: string; enabled?: boolean } = {}) {
  return useQuery({
    queryKey: [...qk.maintenance(scope), { from: opts.from, to: opts.to }],
    enabled: opts.enabled ?? true,
    queryFn: () => {
      let q = supabase.from('maintenance').select('*');
      if (scope === 'upcoming') q = q.eq('status', 'active').gte('date', opts.from!);
      if (scope === 'range') q = q.eq('status', 'active').gte('date', opts.from!).lte('date', opts.to!);
      return read<Maintenance[]>(q.order('date', { ascending: scope !== 'all' }).order('start_time').limit(500));
    },
  });
}

export function useProfiles(enabled = true) {
  return useQuery({
    queryKey: qk.profiles,
    enabled,
    queryFn: () => read<Profile[]>(supabase.from('profiles').select('*').order('created_at', { ascending: false })),
  });
}

export function useEmails(filter: string) {
  return useQuery({
    queryKey: qk.emails(filter),
    queryFn: () => {
      let q = supabase.from('email_outbox').select('*');
      if (filter !== 'all') q = q.eq('status', filter);
      return read<EmailMessage[]>(q.order('created_at', { ascending: false }).limit(300));
    },
  });
}

export function useEmailAttempts(id: string) {
  return useQuery({
    queryKey: qk.emailAttempts(id),
    queryFn: () =>
      read<EmailAttempt[]>(supabase.from('email_attempts').select('*').eq('outbox_id', id).order('attempt_no')),
  });
}

export type AuditFilter = { from?: string; to?: string; action?: string; actor?: string; entity?: string; subject?: string };
export function useAudit(f: AuditFilter) {
  return useQuery({
    queryKey: qk.audit(f),
    queryFn: () => {
      let q = supabase.from('audit_log').select('*');
      if (f.from) q = q.gte('created_at', ilMidnightUtc(f.from));
      if (f.to) q = q.lt('created_at', ilMidnightUtc(addDays(f.to, 1)));
      if (f.action) q = q.eq('action', f.action);
      if (f.actor) q = q.eq('actor_id', f.actor);
      if (f.entity) q = q.eq('entity_id', f.entity);
      // פעילות של משתמש: מה שהוא עשה, ומה שנעשה לחשבון שלו
      if (f.subject && /^[0-9a-f-]{36}$/i.test(f.subject)) q = q.or(`actor_id.eq.${f.subject},entity_id.eq.${f.subject}`);
      return read<AuditEntry[]>(q.order('created_at', { ascending: false }).limit(500));
    },
  });
}

export type HistoryRow = { id: number; change_type: string; changed_by: string | null; old_values: Record<string, unknown> | null; new_values: Record<string, unknown> | null; created_at: string };
export function useReservationHistory(id: string) {
  return useQuery({
    queryKey: qk.history(id),
    queryFn: () =>
      read<HistoryRow[]>(supabase.from('reservation_history').select('*').eq('reservation_id', id).order('created_at')),
  });
}
