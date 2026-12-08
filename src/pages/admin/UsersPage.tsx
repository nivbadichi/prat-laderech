import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { History, Pencil, Power, Search, ShieldCheck, UserPlus } from 'lucide-react';
import { useMe } from '../../auth/AuthProvider';
import { Badge, Button, Card, CardHeader, Checkbox, EmptyState, ErrorBox, Field, Input, Modal, PageHeader, Select } from '../../components/ui';
import { LoadingCar } from '../../components/Road';
import { DataTable } from '../../components/DataTable';
import { PendingUsers } from '../../components/admin/PendingUsers';
import { useProfiles } from '../../lib/queries';
import { rpc } from '../../lib/rpc';
import { errorMessage } from '../../lib/errors';
import { formatIlPhone, normalizeIlPhone } from '../../lib/phone';
import { fmtDayOf } from '../../lib/time';
import type { Profile, Role } from '../../lib/types';

// כתובת ארוכה נשברת לפני ה-@ ולא באמצע מילה
function EmailText({ email }: { email: string }) {
  const at = email.indexOf('@');
  if (at < 1) return <span className="ltr [overflow-wrap:anywhere]">{email}</span>;
  return <span className="ltr [overflow-wrap:anywhere]">{email.slice(0, at)}<wbr />{email.slice(at)}</span>;
}

function StatusOf({ p }: { p: Profile }) {
  if (p.approval_status === 'pending') return <Badge tone="pending">ממתין לאישור</Badge>;
  if (p.approval_status === 'rejected') return <Badge tone="rejected">הרשמה נדחתה</Badge>;
  return p.active ? <Badge tone="approved">פעיל</Badge> : <Badge tone="cancelled">מושבת</Badge>;
}

export default function UsersPage() {
  const me = useMe();
  const qc = useQueryClient();
  const q = useProfiles();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Profile | null>(null);
  const [roleFor, setRoleFor] = useState<Profile | null>(null);

  const all = q.data ?? [];
  const pending = all.filter((p) => p.approval_status === 'pending');
  const others = useMemo(() => {
    const s = search.trim().toLowerCase();
    return all
      .filter((p) => p.approval_status !== 'pending')
      .filter((p) => !s || [p.full_name, p.username, p.email, p.phone ?? '', formatIlPhone(p.phone)].some((v) => v.toLowerCase().includes(s)));
  }, [all, search]);

  const refresh = () => qc.invalidateQueries({ queryKey: ['profiles'] });
  const setActive = useMutation({
    mutationFn: (v: { id: string; active: boolean }) => rpc('set_user_active', { p_id: v.id, p_active: v.active }),
    onSuccess: (_d, v) => { toast.success(v.active ? 'המשתמש הופעל' : 'המשתמש הושבת'); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const reapprove = useMutation({
    mutationFn: (id: string) => rpc('approve_user', { p_id: id }),
    onSuccess: () => { toast.success('המשתמש אושר והופעל'); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="משתמשים" sub="אישור משתמשים חדשים, השבתה, עריכת פרטים והרשאות." />

      <Card>
        <CardHeader title={`ממתינים לאישור (${pending.length})`} icon={<UserPlus className="size-5" aria-hidden />} />
        <div className="p-4 sm:p-5">{q.isPending ? <LoadingCar /> : <PendingUsers users={pending} />}</div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-ink">כל המשתמשים</h2>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-ink-faint" aria-hidden />
          <Input aria-label="חיפוש משתמש" placeholder="חיפוש לפי שם, טלפון או דוא״ל" className="ps-10" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      {q.isError ? (
        <ErrorBox error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <DataTable
          rows={others}
          rowKey={(p) => p.id}
          empty={<Card><EmptyState title="לא נמצאו משתמשים" /></Card>}
          cols={[
            { key: 'name', header: 'שם מלא', primary: true, cell: (p) => <>{p.full_name}{p.id === me.id && <span className="ms-1 text-sm font-normal text-ink-soft">(את/ה)</span>}<span className="block text-sm font-normal text-ink-soft ltr text-end">{p.username}</span></> },
            { key: 'email', header: 'דוא"ל', className: 'w-[19%]', cell: (p) => <EmailText email={p.email} /> },
            { key: 'phone', header: 'טלפון', className: 'w-[8rem]', cell: (p) => <><span className="ltr whitespace-nowrap">{formatIlPhone(p.phone) || '—'}</span><span className="block text-sm text-ink-soft">{p.sms_consent ? 'מאשר/ת הודעות במייל' : 'לא מאשר/ת הודעות במייל'}</span></> },
            { key: 'role', header: 'תפקיד', className: 'w-[5rem]', cell: (p) => (p.role === 'ADMIN' ? <Badge tone="info">מנהל</Badge> : 'משתמש') },
            { key: 'status', header: 'סטטוס', className: 'w-[7rem]', cell: (p) => <StatusOf p={p} /> },
            { key: 'created', header: 'נרשם/ה', className: 'w-[7rem]', cell: (p) => <span className="whitespace-nowrap">{fmtDayOf(p.created_at)}</span> },
          ]}
          actionsWidth="w-[13rem]"
          actions={(p, mode) => (
            <div className={mode === 'table' ? 'grid grid-cols-2 gap-1.5 [&_svg]:shrink-0' : 'flex flex-wrap gap-1.5'}>
              <Button size="sm" variant="secondary" icon={<Pencil className="size-4" aria-hidden />} onClick={() => setEditing(p)}>עריכה</Button>
              {p.id !== me.id && p.approval_status === 'approved' && (
                <Button size="sm" variant={p.active ? 'danger' : 'secondary'} icon={<Power className="size-4" aria-hidden />} loading={setActive.isPending && setActive.variables?.id === p.id} onClick={() => setActive.mutate({ id: p.id, active: !p.active })}>
                  {p.active ? 'השבתה' : 'הפעלה'}
                </Button>
              )}
              {p.id !== me.id && p.approval_status === 'rejected' && (
                <Button size="sm" variant="secondary" icon={<Power className="size-4" aria-hidden />} loading={reapprove.isPending && reapprove.variables === p.id} onClick={() => reapprove.mutate(p.id)}>אישור והפעלה</Button>
              )}
              {p.id !== me.id && p.approval_status === 'approved' && (
                <Button size="sm" variant="ghost" icon={<ShieldCheck className="size-4" aria-hidden />} onClick={() => setRoleFor(p)}>הרשאות</Button>
              )}
              <Link to={`/admin/audit?user=${p.id}`} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-medium text-brand hover:bg-brand-soft">
                <History className="size-4" aria-hidden />
                פעילות
              </Link>
            </div>
          )}
        />
      )}

      {editing && <EditUser user={editing} onClose={() => setEditing(null)} />}
      {roleFor && <RoleDialog user={roleFor} onClose={() => setRoleFor(null)} />}
    </div>
  );
}

function EditUser({ user, onClose }: { user: Profile; onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(user.full_name);
  const [phone, setPhone] = useState(formatIlPhone(user.phone));
  const [consent, setConsent] = useState(user.sms_consent);
  const [err, setErr] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: () => rpc('admin_update_user', { p_id: user.id, p_full_name: name.trim(), p_phone: phone.trim() ? normalizeIlPhone(phone) : null, p_sms_consent: consent }),
    onSuccess: () => { toast.success('הפרטים עודכנו'); qc.invalidateQueries({ queryKey: ['profiles'] }); onClose(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  function submit() {
    const e: Record<string, string> = {};
    if (name.trim().length < 2) e.name = 'יש למלא שם מלא';
    if (phone.trim() && !normalizeIlPhone(phone)) e.phone = 'מספר נייד ישראלי לא תקין';
    setErr(e);
    if (!Object.keys(e).length) save.mutate();
  }
  return (
    <Modal
      open
      onOpenChange={(v) => !v && onClose()}
      title="עריכת פרטי משתמש"
      description={user.username}
      footer={<><Button loading={save.isPending} onClick={submit}>שמירה</Button><Button variant="secondary" onClick={onClose}>ביטול</Button></>}
    >
      <div className="grid gap-4 pt-1">
        <Field label="שם מלא" htmlFor="eu-name" error={err.name}><Input id="eu-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="טלפון נייד" htmlFor="eu-phone" error={err.phone}><Input id="eu-phone" type="tel" dir="ltr" className="text-right" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
        <Checkbox checked={consent} onChange={setConsent}>המשתמש אישר קבלת הודעות תפעוליות במייל</Checkbox>
      </div>
    </Modal>
  );
}

function RoleDialog({ user, onClose }: { user: Profile; onClose: () => void }) {
  const qc = useQueryClient();
  const [role, setRole] = useState<Role>(user.role);
  const save = useMutation({
    mutationFn: () => rpc('set_user_role', { p_id: user.id, p_role: role }),
    onSuccess: () => { toast.success('ההרשאות עודכנו ונרשמו ביומן הפעילות'); qc.invalidateQueries({ queryKey: ['profiles'] }); onClose(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Modal
      open
      onOpenChange={(v) => !v && onClose()}
      title="שינוי הרשאות"
      description={user.full_name}
      footer={<><Button loading={save.isPending} disabled={role === user.role} onClick={() => save.mutate()}>שמירה</Button><Button variant="secondary" onClick={onClose}>ביטול</Button></>}
    >
      <Field label="תפקיד" htmlFor="role" hint="מנהל מערכת יכול לאשר הזמנות, לנהל משתמשים ולראות את כל הנתונים.">
        <Select id="role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
          <option value="USER">משתמש</option>
          <option value="ADMIN">מנהל מערכת</option>
        </Select>
      </Field>
    </Modal>
  );
}
