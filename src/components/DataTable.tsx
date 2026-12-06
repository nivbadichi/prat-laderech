// טבלה במחשב, כרטיסיות בטלפון – בלי גלילה אופקית של הדף
import type { ReactNode } from 'react';
import clsx from 'clsx';

export type Col<T> = { key: string; header: string; cell: (row: T) => ReactNode; className?: string; hideOnCard?: boolean; primary?: boolean };

export function DataTable<T>({ rows, cols, rowKey, onRowClick, actions, actionsWidth = 'w-36', empty }: {
  rows: T[];
  cols: Col<T>[];
  rowKey: (r: T) => string | number;
  onRowClick?: (r: T) => void;
  actions?: (r: T, mode: 'table' | 'card') => ReactNode;
  /** רוחב עמודת הפעולות בטבלה (הטבלה ברוחב קבוע, אז חייבים לתת לה מקום) */
  actionsWidth?: string;
  empty?: ReactNode;
}) {
  if (rows.length === 0) return <>{empty}</>;
  const primary = cols.find((c) => c.primary) ?? cols[0];
  return (
    <>
      <div className="hidden overflow-hidden rounded-2xl border border-line/70 bg-surface shadow-card md:block">
        <table className="w-full table-fixed border-collapse text-[15px]">
          <thead className="bg-cloud/60 text-start text-sm text-ink-soft">
            <tr>
              {cols.map((c) => (
                <th key={c.key} scope="col" className={clsx('px-3 py-2.5 text-start font-medium first:ps-4', c.className)}>{c.header}</th>
              ))}
              {actions && <th scope="col" className={clsx(actionsWidth, 'px-3 py-2.5')}><span className="sr-only">פעולות</span></th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined} className={clsx('align-top', onRowClick && 'cursor-pointer hover:bg-cloud/40')}>
                {cols.map((c) => (
                  <td key={c.key} className={clsx('px-3 py-3 break-words first:ps-4', c.className)}>{c.cell(r)}</td>
                ))}
                {actions && <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>{actions(r, 'table')}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="flex flex-col gap-3 md:hidden">
        {rows.map((r) => (
          <li key={rowKey(r)} className="rounded-2xl border border-line/70 bg-surface p-4 shadow-card">
            <div onClick={onRowClick ? () => onRowClick(r) : undefined} className={onRowClick ? 'cursor-pointer' : undefined}>
              <div className="font-semibold text-ink">{primary.cell(r)}</div>
              <dl className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-1">
                {cols.filter((c) => c !== primary && !c.hideOnCard).map((c) => (
                  <div key={c.key} className="flex min-w-0 gap-2 text-[15px]">
                    <dt className="w-28 shrink-0 text-sm text-ink-soft">{c.header}</dt>
                    <dd className="min-w-0 flex-1 text-ink [overflow-wrap:anywhere]">{c.cell(r)}</dd>
                  </div>
                ))}
              </dl>
            </div>
            {actions && <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">{actions(r, 'card')}</div>}
          </li>
        ))}
      </ul>
    </>
  );
}
