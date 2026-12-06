import { useNavigate } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import clsx from 'clsx';
import { Bell, CheckCheck } from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { Button, Card, EmptyState, ErrorBox, PageHeader } from '../../components/ui';
import { LoadingCar } from '../../components/Road';
import { useNotifications } from '../../lib/queries';
import { rpc } from '../../lib/rpc';
import { errorMessage } from '../../lib/errors';
import { fmtDateTime, timeAgo } from '../../lib/time';
import type { AppNotification } from '../../lib/types';

export default function Notifications() {
  const { profile, isAdmin } = useAuth();
  const q = useNotifications(profile?.id);
  const qc = useQueryClient();
  const nav = useNavigate();
  const unread = (q.data ?? []).filter((n) => !n.read);

  const mark = useMutation({
    mutationFn: (ids: string[] | null) => rpc<number>('mark_notifications_read', { p_ids: ids }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
    onError: (e) => toast.error(errorMessage(e)),
  });

  function open(n: AppNotification) {
    if (!n.read) mark.mutate([n.id]);
    let to = n.link ?? null;
    if (to === '/reservations' && isAdmin) to = '/admin/bookings';
    if (to?.startsWith('/admin') && !isAdmin) to = '/reservations';
    if (to) nav(to);
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="התראות"
        sub="עדכונים על הבקשות שלך ועל פעילות המערכת."
        action={
          unread.length > 0 && (
            <Button variant="secondary" size="sm" loading={mark.isPending} icon={<CheckCheck className="size-4" aria-hidden />} onClick={() => mark.mutate(null)}>
              סימון הכול כנקרא
            </Button>
          )
        }
      />
      {q.isPending ? (
        <LoadingCar />
      ) : q.isError ? (
        <ErrorBox error={q.error} onRetry={() => q.refetch()} />
      ) : q.data.length === 0 ? (
        <Card><EmptyState icon={<Bell className="size-10" />} title="אין התראות עדיין" /></Card>
      ) : (
        <Card as="div" className="overflow-hidden">
          <ul className="divide-y divide-line">
            {q.data.map((n) => (
              <li key={n.id}>
                <button onClick={() => open(n)} className={clsx('flex w-full gap-3 px-4 py-3.5 text-start transition-colors duration-150 hover:bg-cloud/60 sm:px-5', !n.read && 'bg-brand-soft/40')}>
                  <span className={clsx('mt-2 size-2.5 shrink-0 rounded-full', n.read ? 'bg-line-strong' : 'bg-brand')} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className={clsx('block text-[15px] text-ink', !n.read && 'font-semibold')}>
                      {n.title}
                      {!n.read && <span className="sr-only"> (חדשה)</span>}
                    </span>
                    <span className="mt-0.5 block text-[15px] text-ink-soft">{n.message}</span>
                    <span className="mt-1 block text-xs text-ink-faint" title={fmtDateTime(n.created_at)}>{timeAgo(n.created_at)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
