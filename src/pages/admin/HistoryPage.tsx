// היסטוריית כל ההזמנות, סינון וייצוא ל-CSV ול-Excel. הסינון נעשה בשרת; הייצוא הוא בדיוק מה שמוצג.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FileSpreadsheet, FileText, History } from 'lucide-react';
import { Button, Card, EmptyState, ErrorBox, Field, Input, PageHeader, Select } from '../../components/ui';
import { LoadingCar } from '../../components/Road';
import { DataTable } from '../../components/DataTable';
import { StatusBadge, TimeRange } from '../../components/ReservationCard';
import { ReservationAdminModal, useProfileNames } from '../../components/admin/ReservationAdminModal';
import { useProfiles } from '../../lib/queries';
import { read } from '../../lib/rpc';
import { supabase } from '../../lib/supabase';
import { RESERVATION_STATUS } from '../../lib/labels';
import { downloadCsv, downloadXlsx, type Column } from '../../lib/export';
import { formatIlPhone } from '../../lib/phone';
import { addDays, fmtDate, fmtDateLong, fmtDateTime, hhmm, todayIL } from '../../lib/time';
import type { Reservation, ReservationStatus } from '../../lib/types';

type Filters = { from: string; to: string; status: '' | ReservationStatus; user: string; source: '' | 'request' | 'direct' };
const LIMIT = 2000;

function useHistory(f: Filters) {
  return useQuery({
    queryKey: ['reservations', 'history-list', f],
    queryFn: () => {
      let q = supabase.from('reservations').select('*');
      if (f.from) q = q.gte('date', f.from);
      if (f.to) q = q.lte('date', f.to);
      if (f.status) q = q.eq('status', f.status);
      if (f.user) q = q.eq('user_id', f.user);
      if (f.source) q = q.eq('source', f.source);
      return read<Reservation[]>(q.order('date', { ascending: false }).order('pickup_time', { ascending: false }).limit(LIMIT));
    },
  });
}

export default function HistoryPage() {
  const today = todayIL();
  const [f, setF] = useState<Filters>({ from: addDays(today, -90), to: addDays(today, 30), status: '', user: '', source: '' });
  const q = useHistory(f);
  const profiles = useProfiles();
  const nameOf = useProfileNames();
  const [open, setOpen] = useState<Reservation | null>(null);
  const rows = q.data ?? [];
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setF((p) => ({ ...p, [k]: v }));

  const columns: Column<Reservation>[] = [
    { header: 'תאריך', value: (r) => fmtDate(r.date), width: 12 },
    { header: 'שעת איסוף', value: (r) => hhmm(r.pickup_time), width: 10 },
    { header: 'שעת החזרה', value: (r) => hhmm(r.return_time), width: 10 },
    { header: 'סטטוס', value: (r) => RESERVATION_STATUS[r.status].label, width: 12 },
    { header: 'שם המבקש', value: (r) => r.requester_name, width: 20 },
    { header: 'טלפון', value: (r) => formatIlPhone(r.phone), width: 14 },
    { header: 'חתום על שם', value: (r) => r.vehicle_signed_to_name, width: 20 },
    { header: 'מטרת הנסיעה', value: (r) => r.purpose, width: 36 },
    { header: 'גורם מאשר', value: (r) => r.approver_name, width: 18 },
    { header: 'דרגה / תפקיד', value: (r) => r.approver_rank_role, width: 16 },
    { header: 'מקור', value: (r) => (r.source === 'direct' ? 'שריון ישיר' : 'בקשה'), width: 11 },
    { header: 'הוגשה', value: (r) => fmtDateTime(r.submitted_at), width: 18 },
    { header: 'הוחלט', value: (r) => fmtDateTime(r.decided_at), width: 18 },
    { header: 'הוחלט על ידי', value: (r) => (r.decided_by ? nameOf(r.decided_by) : ''), width: 18 },
    { header: 'סיבת דחייה', value: (r) => r.rejection_reason, width: 28 },
    { header: 'סיבת ביטול', value: (r) => r.cancellation_reason, width: 28 },
    { header: 'הערות המבקש', value: (r) => r.notes, width: 28 },
    { header: 'הערות ניהוליות', value: (r) => r.admin_notes, width: 28 },
  ];
  const fileBase = `prat-laderech-history-${f.from || 'all'}-${f.to || 'all'}`;
  function exportAs(kind: 'csv' | 'xlsx') {
    if (!rows.length) return;
    if (kind === 'csv') downloadCsv(rows, columns, fileBase);
    else downloadXlsx(rows, columns, fileBase, 'היסטוריית הזמנות');
    toast.success(`הקובץ ירד: ${rows.length} הזמנות`);
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="היסטוריה וייצוא"
        sub="כל ההזמנות, כולל שנדחו ובוטלו: מי ביקש, מתי הוחלט ועל ידי מי."
        action={
          <div className="flex gap-2">
            <Button variant="secondary" icon={<FileText className="size-4" aria-hidden />} disabled={!rows.length} onClick={() => exportAs('csv')}>CSV</Button>
            <Button variant="secondary" icon={<FileSpreadsheet className="size-4" aria-hidden />} disabled={!rows.length} onClick={() => exportAs('xlsx')}>Excel</Button>
          </div>
        }
      />

      <Card className="p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="מתאריך" htmlFor="h-from"><Input id="h-from" type="date" value={f.from} onChange={(e) => set('from', e.target.value)} /></Field>
          <Field label="עד תאריך" htmlFor="h-to"><Input id="h-to" type="date" value={f.to} onChange={(e) => set('to', e.target.value)} /></Field>
          <Field label="סטטוס" htmlFor="h-status">
            <Select id="h-status" value={f.status} onChange={(e) => set('status', e.target.value as Filters['status'])}>
              <option value="">כל הסטטוסים</option>
              {(Object.keys(RESERVATION_STATUS) as ReservationStatus[]).map((s) => <option key={s} value={s}>{RESERVATION_STATUS[s].label}</option>)}
            </Select>
          </Field>
          <Field label="משתמש" htmlFor="h-user">
            <Select id="h-user" value={f.user} onChange={(e) => set('user', e.target.value)}>
              <option value="">כל המשתמשים</option>
              {(profiles.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
            </Select>
          </Field>
          <Field label="סוג" htmlFor="h-source">
            <Select id="h-source" value={f.source} onChange={(e) => set('source', e.target.value as Filters['source'])}>
              <option value="">בקשות ושריון ישיר</option>
              <option value="request">בקשות של משתמשים</option>
              <option value="direct">שריון ישיר של מנהל</option>
            </Select>
          </Field>
        </div>
        <p className="mt-3 text-sm text-ink-soft" aria-live="polite">
          {q.isPending ? 'טוען…' : `${rows.length} הזמנות${rows.length >= LIMIT ? ` (מוצגות ${LIMIT} הראשונות, כדאי לצמצם את הטווח)` : ''}`}
        </p>
      </Card>

      {q.isPending ? (
        <LoadingCar />
      ) : q.isError ? (
        <ErrorBox error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <DataTable
          rows={rows}
          rowKey={(r) => r.id}
          onRowClick={setOpen}
          empty={<Card><EmptyState icon={<History className="size-10" />} title="אין הזמנות בטווח הזה">אפשר להרחיב את טווח התאריכים או לנקות את הסינון.</EmptyState></Card>}
          cols={[
            { key: 'date', header: 'מועד', primary: true, className: 'w-[22%]', cell: (r) => <>{fmtDateLong(r.date)}<div className="text-sm font-normal text-ink-soft"><TimeRange start={r.pickup_time} end={r.return_time} /></div></> },
            { key: 'who', header: 'מבקש / חתום', cell: (r) => <>{r.requester_name}{r.vehicle_signed_to_name !== r.requester_name && <div className="text-sm text-ink-soft">חתום: {r.vehicle_signed_to_name}</div>}</> },
            { key: 'purpose', header: 'מטרה', className: 'w-[22%]', cell: (r) => r.purpose },
            { key: 'status', header: 'סטטוס', cell: (r) => <StatusBadge status={r.status} /> },
            { key: 'decided', header: 'החלטה', cell: (r) => (r.decided_at ? <><span className="ltr">{fmtDateTime(r.decided_at)}</span><div className="text-sm text-ink-soft">{nameOf(r.decided_by)}</div></> : <span className="text-ink-faint">—</span>) },
            { key: 'reason', header: 'סיבה', cell: (r) => r.rejection_reason || r.cancellation_reason || <span className="text-ink-faint">—</span> },
          ]}
        />
      )}

      {open && <ReservationAdminModal reservation={open} open onOpenChange={(v) => !v && setOpen(null)} />}
    </div>
  );
}
