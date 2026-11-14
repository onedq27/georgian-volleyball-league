import type { StatTable } from '@gnvf/parser';
import { t } from '../strings';

const tr = (s: string) => t.tableHead[s] ?? s;

export function StatTables({ tables }: { tables: StatTable[] }) {
  return (
    <>
      {tables.map((table, i) => (
        <div key={i} className="card table-card">
          {table.title && <h3 className="table-title">{tr(table.title)}</h3>}
          <div className="table-scroll">
            <table className="plain">
              <thead><tr>{table.columns.map((c) => <th key={c}>{tr(c)}</th>)}</tr></thead>
              <tbody>
                {table.rows.map((row, r) => <tr key={r}>{row.map((cell, c) => <td key={c}>{cell}</td>)}</tr>)}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </>
  );
}
