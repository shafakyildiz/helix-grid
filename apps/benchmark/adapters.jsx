import React, { useLayoutEffect, useRef, useState } from 'react';
import { getCoreRowModel, getFilteredRowModel, getSortedRowModel, useReactTable } from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { DataGrid } from 'react-data-grid';
import 'react-data-grid/lib/styles.css';

const model = getCoreRowModel();
const sorted = getSortedRowModel();
const filtered = getFilteredRowModel();

function Table({ data, columns, api }) {
  const viewport = useRef(null);
  const table = useReactTable({
    data, columns, getCoreRowModel: model, getSortedRowModel: sorted, getFilteredRowModel: filtered,
  });
  const rows = table.getRowModel().rows;
  const virtual = useVirtualizer({
    count: rows.length, getScrollElement: () => viewport.current, estimateSize: () => 36, overscan: 8,
  });
  useLayoutEffect(() => {
    api.count = rows.length;
    api.first = rows[0].original;
    api.sort = () => table.setSorting([{ id: 'score', desc: true }]);
    api.filter = () => table.setColumnFilters([{ id: 'score', value: [90000, Infinity] }]);
  });
  const style = { display: 'grid', gridTemplateColumns: 'repeat(6,180px)', height: 36 };
  return <>
    <div style={{ ...style, height: 40 }}>{columns.map(c => <b key={c.id}>{c.id}</b>)}</div>
    <div ref={viewport} style={{ height: 680, overflow: 'auto' }}>
      <div style={{ height: virtual.getTotalSize(), position: 'relative' }}>
        {virtual.getVirtualItems().map(({ index, start }) => (
          <div key={rows[index].id} data-index={index}
            style={{ ...style, position: 'absolute', transform: 'translateY(' + start + 'px)' }}>
            {columns.map(c => <span key={c.id}>{rows[index].getValue(c.id)}</span>)}
          </div>
        ))}
      </div>
    </div>
  </>;
}

function ControlledGrid({ data, columns, api }) {
  const [rows, setRows] = useState(data);
  useLayoutEffect(() => {
    api.count = rows.length;
    api.first = rows[0];
    api.sort = () => setRows([...rows].sort((a, b) => b.score - a.score));
    api.filter = () => setRows(rows.filter(r => r.score >= 90000));
  });
  return <DataGrid columns={columns} rows={rows} rowHeight={36} headerRowHeight={40} style={{height:720}} />;
}

export function adapter(engine, data) {
  const tanstack = engine === 'TanStack';
  const Component = tanstack ? Table : ControlledGrid;
  const columns = Object.keys(data[0]).map(field => tanstack
    ? { id: field, accessorKey: field, sortingFn: 'basic', filterFn: 'inNumberRange' }
    : { key: field, name: field, width: 180 });
  const api = {};
  return {
    api,
    cell: tanstack ? '[data-index="0"] span:nth-child(2)' : '[aria-rowindex="2"] [aria-colindex="2"]',
    element: <Component data={data} columns={columns} api={api} />,
  };
}
