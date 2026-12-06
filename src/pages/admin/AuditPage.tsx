// יומן פעילות: קריאה בלבד. אין כאן (ואין בשרת) שום דרך לערוך או למחוק רשומה.
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { FileSpreadsheet, FileText, ScrollText, X } from 'lucide-react';
import { Button, Card, EmptyState, ErrorBox, Field, Input, PageHeader, Select } from '../../components/ui';
import { LoadingCar } from '../../components/Road';
import { DataTable } from '../../components/DataTable';
import { useProfileNames } from '../../components/admin/ReservationAdminModal';
import { useAudit, useProfiles, type AuditFilter } from '../../lib/queries';
import { AUDIT_ACTION, ENTITY_TYPE, auditLabel } from '../../lib/labels';
import { downloadCsv, downloadXlsx, type Column } from '../../lib/export';
import { addDays, fmtDateTime, todayIL } from '../../lib/time';
import type { AuditEntry } from '../../lib/types';

const DETAIL_LABEL: Record<string, string> = {
  date: 'תאריך', start_time: 'התחלה', end_time: 'סיום', pickup_time: 'איסוף', return_time: 'החזרה',
  reason: 'סיבה', category: 'סוג', status: 'סטטוס', role: 'תפקיד', old_role: 'תפקיד קודם', new_role: 'תפקיד חדש',
  username: 'שם משתמש', full_name: 'שם', phone: 'טלפון', message_type: 'סוג הודעה', error: 'שגיאה',
  attempt: 'ניסיון', provider: 'ספק', requester_name: 'מבקש', source: 'מקור', changes: 'שינויים', fields: 'שדות',
};

function detailText(d: Record<string, unknown> | null | undefined): string {
  if (!d) return '';
  return Object.entries(d)
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => `${DETAIL_LABEL[k] ?? k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
    .join(' · ');
}

export default function AuditPage() {
  const [params, setParams] = useSearchParams();
  const subject = params.get('user') ?? '';
  const today = todayIL();
  const [f, setF] = useState<AuditFilter>({ from: addDays(today, -30), to: today, action: '', actor: '' });
  const filter = useMemo(() => ({ ...f, action: f.action || undefined, actor: f.actor || undefined, subject: subject || undefined }), [f, subject]);
  const q = useAudit(filter);
  const profiles = useProfiles();
  const nameOf = useProfileNames();
  const rows = q.data ?? [];
  const set = (k: keyof AuditFilter, v: string) => setF((p) => ({ ...p, [k]: v }));
  const actorName = (e: AuditEntry) => (e.actor_id ? nameOf(e.actor_id) : 'המערכת');

  const columns: Column<AuditEntry>[] = [
    { header: 'מועד', value: (e) => fmtDateTime(e.created_at), width: 18 },
    { header: 'פעולה', value: (e) => auditLabel(e.action), width: 26 },
    { header: 'בוצע על ידי', value: actorName, width: 20 },
    { header: 'סוג רשומה', value: (e) => ENTITY_TYPE[e.entity_type] ?? e.entity_type, width: 12 },
    { header: 'מזהה רשומה', value: (e) => e.entity_id, width: 38 },
    { header: 'פרטים', value: (e) => detailText(e.details), width: 60 },
  ];
  function exportAs(kind: 'csv' | 'xlsx') {
    const name = `prat-laderech-audit-${f.from || 'all'}-${f.to || 'all'}`;
    if (kind === 'csv') downloadCsv(rows, columns, name);
    else downloadXlsx(rows, columns, name, 'יומן פעילות');
    toast.success(`הקובץ ירד: ${rows.length} רשומות`);
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="יומן פעילות"
        sub="כל פעולה רגישה במערכת נרשמת כאן. היומן לקריאה בלבד ולא ניתן לערוך או למחוק בו רשומות."
        action={
          <div className="flex gap-2">
            <Button variant="secondary" icon={<FileText className="size-4" aria-hidden />} disabled={!rows.length} onClick={() => exportAs('csv')}>CSV</Button>
            <Button variant="secondary" icon={<FileSpreadsheet className="size-4" aria-hidden />} disabled={!rows.length} onClick={() => exportAs('xlsx')}>Excel</Button>
          </div>
        }
      />

      {subject && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-brand-soft px-3.5 py-2.5 text-[15px] text-brand-strong">
          מוצגת רק הפעילות של {nameOf(subject)} ושל החשבון שלו/ה
          <Button size="sm" variant="ghost" icon={<X className="size-4" aria-hidden />} onClick={() => setParams({}, { replace: true })}>הצגת הכול</Button>
        </div>
      )}

      <Card className="p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="מתאריך" htmlFor="a-from"><Input id="a-from" type="date" value={f.from} onChange={(e) => set('from', e.target.value)} /></Field>
          <Field label="עד תאריך" htmlFor="a-to"><Input id="a-to" type="date" value={f.to} onChange={(e) => set('to', e.target.value)} /></Field>
          <Field label="פעולה" htmlFor="a-action">
            <Select id="a-action" value={f.action} onChange={(e) => set('action', e.target.value)}>
              <option value="">כל הפעולות</option>
              {Object.entries(AUDIT_ACTION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field label="בוצע על ידי" htmlFor="a-actor">
            <Select id="a-actor" value={f.actor} onChange={(e) => set('actor', e.target.value)}>
              <option value="">כולם</option>
              {(profiles.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
            </Select>
          </Field>
        </div>
        <p className="mt-3 text-sm text-ink-soft" aria-live="polite">
          {q.isPending ? 'טוען…' : `${rows.length} רשומות${rows.length >= 500 ? ' (מוצגות 500 האחרונות, כדאי לצמצם את הטווח)' : ''}`}
        </p>
      </Card>

      {q.isPending ? (
        <LoadingCar />
      ) : q.isError ? (
        <ErrorBox error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <DataTable
          rows={rows}
          rowKey={(e) => e.id}
          empty={<Card><EmptyState icon={<ScrollText className="size-10" />} title="אין פעילות בטווח הזה" /></Card>}
          cols={[
            { key: 'action', header: 'פעולה', primary: true, className: 'w-[24%]', cell: (e) => auditLabel(e.action) },
            { key: 'when', header: 'מועד', className: 'w-[16%]', cell: (e) => <span className="ltr">{fmtDateTime(e.created_at)}</span> },
            { key: 'actor', header: 'בוצע על ידי', className: 'w-[16%]', cell: actorName },
            { key: 'entity', header: 'רשומה', className: 'w-[10%]', cell: (e) => ENTITY_TYPE[e.entity_type] ?? e.entity_type },
            { key: 'details', header: 'פרטים', cell: (e) => <span className="text-sm text-ink-soft break-words">{detailText(e.details) || '—'}</span> },
          ]}
        />
      )}
    </div>
  );
}
