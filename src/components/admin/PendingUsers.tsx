import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, UserRoundCheck, X } from 'lucide-react';
import { Button, EmptyState, Field, Modal, Textarea } from '../ui';
import { rpc } from '../../lib/rpc';
import { errorMessage } from '../../lib/errors';
import { formatIlPhone } from '../../lib/phone';
import { timeAgo } from '../../lib/time';
import type { Profile } from '../../lib/types';

export function usePendingUserActions() {
  const qc = useQueryClient();
  const done = (msg: string) => () => {
    toast.success(msg);
    qc.invalidateQueries({ queryKey: ['profiles'] });
  };
  const approve = useMutation({ mutationFn: (id: string) => rpc('approve_user', { p_id: id }), onSuccess: done('המשתמש אושר ויכול להתחבר'), onError: (e) => toast.error(errorMessage(e)) });
  const reject = useMutation({ mutationFn: (v: { id: string; reason: string }) => rpc('reject_user', { p_id: v.id, p_reason: v.reason || null }), onSuccess: done('ההרשמה נדחתה'), onError: (e) => toast.error(errorMessage(e)) });
  return { approve, reject };
}

/** משתמשים חדשים שממתינים לאישור */
export function PendingUsers({ users }: { users: Profile[] }) {
  const { approve, reject } = usePendingUserActions();
  const [rejecting, setRejecting] = useState<Profile | null>(null);
  const [reason, setReason] = useState('');

  if (users.length === 0) {
    return <EmptyState icon={<UserRoundCheck className="size-9" />} title="אין משתמשים שממתינים לאישור" />;
  }
  return (
    <>
      <ul className="divide-y divide-line">
        {users.map((u) => (
          <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0">
              <p className="font-medium text-ink">{u.full_name}</p>
              <p className="text-sm text-ink-soft">
                <span className="ltr">{u.username}</span> · <span className="ltr">{formatIlPhone(u.phone)}</span> · <span className="ltr break-all">{u.email}</span>
              </p>
              <p className="text-xs text-ink-faint">נרשם/ה {timeAgo(u.created_at)} · {u.sms_consent ? 'אישר/ה הודעות במייל' : 'לא אישר/ה הודעות במייל'}</p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="success" loading={approve.isPending && approve.variables === u.id} icon={<Check className="size-4" aria-hidden />} onClick={() => approve.mutate(u.id)}>
                אישור
              </Button>
              <Button size="sm" variant="danger" icon={<X className="size-4" aria-hidden />} onClick={() => { setReason(''); setRejecting(u); }}>
                דחייה
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <Modal
        open={Boolean(rejecting)}
        onOpenChange={(v) => !v && setRejecting(null)}
        title="דחיית הרשמה"
        description={rejecting?.full_name}
        footer={
          <>
            <Button variant="danger" loading={reject.isPending} onClick={() => rejecting && reject.mutate({ id: rejecting.id, reason: reason.trim() }, { onSuccess: () => setRejecting(null) })}>
              דחיית ההרשמה
            </Button>
            <Button variant="secondary" onClick={() => setRejecting(null)}>חזרה</Button>
          </>
        }
      >
        <Field label="סיבה" htmlFor="reject-user-reason" optional hint="תוצג למשתמש במסך ההמתנה.">
          <Textarea id="reject-user-reason" rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </Modal>
    </>
  );
}
