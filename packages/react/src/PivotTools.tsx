import { useText } from './locale';
import { useState } from 'react';
import { isInternalColumn, type Grid } from '@helixgrid/core';
import { useGridState } from './hooks';

export function PivotTools<T>({grid}: {grid: Grid<T>}) {
  const tr = useText();
  const state = useGridState(grid, s => s);
  const pivot = grid.getPivotResult();
  const pos = state.focusedCell;
  const row = pos && pivot?.model?.get(pos.row);
  const column = pos && grid.getLayout(0).ordered[pos.col];
  const [detail, setDetail] = useState<{source: typeof pivot; rows: T[]; page: number}>();
  const fields = state.columns.filter(c => !isInternalColumn(c.id));
  const limit = 20;
  return <div className="hx-pivot-tools">
    <label><input type="checkbox" checked={grid.getPivotTotals()}
      onChange={e => grid.setPivotTotals(e.target.checked)} /> {tr('Pivot totals')}</label>
    {!grid.remoteData && pivot && !pivot.overflow && <>
      <button type="button" disabled={!row || !column} onClick={() => {
        if (row && column) setDetail({source:pivot, rows:pivot.drillDown(String(row.id),column.id),page:0});
      }}>{tr('Show source rows')}</button>
      {detail?.source === pivot && <div>
        <button type="button" onClick={() => setDetail(undefined)}>{tr('Close')}</button>
        <span role="status">{detail.rows.length} records</span>
        <div className="hx-pivot-scroll">
          <table><thead><tr>{fields.map(c => <th key={c.id}>{c.header}</th>)}</tr></thead>
          <tbody>{detail.rows.slice(detail.page, detail.page + limit).map((record,i) =>
            <tr key={i}>{fields.map(c => <td key={c.id}>{c.format(c.getValue(record),record)}</td>)}</tr>)}</tbody></table>
        </div>
        {detail.rows.length > limit && <>
          <button type="button" disabled={!detail.page} onClick={() => setDetail({...detail,page:detail.page-limit})}>{tr('Previous')}</button>
          <button type="button" disabled={detail.page+limit >= detail.rows.length} onClick={() => setDetail({...detail,page:detail.page+limit})}>{tr('Next')}</button>
        </>}
      </div>}
    </>}
  </div>;
}
