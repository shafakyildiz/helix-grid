import { useText } from './locale';
import { useState } from 'react';
import { isInternalColumn, type Grid } from '@helixgrid/core';
import { useGridState } from './hooks';

export function Sparkline({ values }: { values: readonly number[] }) {
  let min = Infinity, max = -Infinity;
  const numbers = values.filter(Number.isFinite);
  if (!numbers.length) return null;
  for (const n of numbers) {
    min = Math.min(min, n);
    max = Math.max(max, n);
  }
  const points = numbers.map((n, i) => {
    const x = numbers.length === 1 ? 60 : 2 + 116 * i / (numbers.length - 1);
    return x + ',' + (max === min ? 12 : 22 - 20 * (n - min) / (max - min));
  });
  return <svg role="img" aria-label={'Trend: ' + numbers.join(', ')} viewBox="0 0 120 24"
      width="100%" height="100%" preserveAspectRatio="none">
    {numbers.length === 1 ? <circle cx="60" cy="12" r="2" fill="var(--hx-accent)" /> :
      <polyline fill="none" stroke="var(--hx-accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" points={points.join(' ')} />}
  </svg>;
}

/** Linked view of a numeric column in current display order. */
export function GridChart<T>({ grid }: { grid: Grid<T> }) {
  const tr = useText();
  useGridState(grid, state => state);
  const [measure, setMeasure] = useState('');
  const [kind, setKind] = useState('Bar');
  const [sample, setSample] = useState(50);
  const [selected, setSelected] = useState(false);
  const line = kind === 'Line' || kind === 'Area';
  const pie = kind === 'Pie';
  const [active, setActive] = useState(0);
  const model = grid.getRowModel();
  const layout = grid.getLayout(0);
  const columns = layout.ordered.filter(c => !isInternalColumn(c.id) || c.id.startsWith('__hx_pivot_'));
  const first = model.get(0);
  const numeric = columns.filter(c => c.def.type === 'number' ||
    (first?.kind === 'data' && typeof c.getValue(first.data) === 'number'));
  const column = numeric.find(c => c.id === measure) ?? numeric[0];
  if (!column) return <p>{tr('Show a numeric column to chart values.')}</p>;
  const category = columns.find(c => c !== column && !numeric.includes(c));
  const points = [];
  const range = selected ? grid.state.selection : null;
  const start = range ? Math.min(range.start.row, range.end.row) : 0;
  const end = range ? Math.max(range.start.row, range.end.row) + 1 : model.count;
  const limit = Math.min(start + sample, end, model.count);
  let total = 0;
  for (let i = start; i < limit; i++) {
    const row = model.get(i)!;
    const value = row.kind === 'data' ? column.getValue(row.data) : row.aggregates[column.id];
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    const label = row.kind === 'group' ? row.value : category?.getValue(row.data) ?? row.id;
    points.push({ index: i, label: String(label), value, offset: total });
    total += value;
  }
  const min = Math.min(0, ...points.map(p => p.value));
  const max = Math.max(0, ...points.map(p => p.value));
  const y = (v: number) => 94 - 88 * (v - min) / (max - min || 1);
  const step = 240 / Math.max(1, points.length);
  const x = (i: number) => step * (i + 0.5);
  const current = points[active] ?? points[0];
  return <div className="hx-chart">
    <div className="hx-chart-options">
      <select aria-label={tr('Chart value')} value={column.id} onChange={e => setMeasure(e.target.value)}>
        {numeric.map(c => <option key={c.id} value={c.id}>{c.header}</option>)}
      </select>
      <select aria-label={tr('Chart type')} value={kind} onChange={e => setKind(e.target.value)}>
        <option value="Bar">{tr('Bar')}</option><option value="Line">{tr('Line')}</option><option value="Area">{tr('Area')}</option><option value="Pie">{tr('Pie')}</option>
      </select>
    </div>
    <div className="hx-chart-options">
      <select aria-label={tr('Chart sample size')} value={sample} onChange={e => setSample(Number(e.target.value))}>
        {[50,100,250,500,1000].map(n => <option key={n} value={n}>{n} rows</option>)}
      </select>
      <label><input type="checkbox" checked={selected} onChange={e=>setSelected(e.target.checked)} />{tr('Range only')}</label>
    </div>
    {selected && !range ? <p>{tr('Select a range of cells.')}</p> :
      pie && (min < 0 || total <= 0) ? <p>{tr('Pie charts require nonnegative data with a positive total.')}</p> :
      current ? <>
      <svg viewBox="0 0 240 100" role="group" aria-label={column.header + ', rows ' + (start+1) + '–' + limit}>
        {!pie && <path stroke="var(--hx-border-strong)" d={'M0 ' + y(0) + 'h240'} />}
        {kind === 'Area' && <polygon fill="currentColor" opacity=".2" points={[
          x(0)+','+y(0), ...points.map((p,i)=>x(i)+','+y(p.value)), x(points.length-1)+','+y(0)
        ].join(' ')} />}
        {line && <polyline fill="none" stroke="currentColor" points={points.map((p, i) => x(i) + ',' + y(p.value)).join(' ')} />}
        {points.map((p, i) => {
          const focus = () => grid.setFocusedCell({ row: p.index, col: layout.ordered.indexOf(column) });
          const position = (v:number) => {
            const angle = Math.PI * 2 * v / total;
            return (120 + 46*Math.sin(angle)) + ' ' + (50 - 46*Math.cos(angle));
          };
          const slice = pie && p.value > 0 && <path
            fill={current === p ? 'var(--hx-accent)' : 'hsl(' + (i*137+35)%360 + ' 55% 55%)'}
            d={p.value === total ? 'M120 4a46 46 0 1 1 0 92a46 46 0 1 1 0 -92Z' :
              'M120 50L' + position(p.offset) + 'A46 46 0 ' + (p.value > total/2 ? 1 : 0) + ' 1 ' + position(p.offset+p.value)+'Z'} />;
          return <g key={p.index} role="button" tabIndex={0} aria-label={p.label + ': ' + p.value}
              onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)}
              onClick={focus} onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); focus(); }
              }}>
            {pie ? slice : <>
            <rect x={i * step} width={step} height="100" fill="transparent" />
            {line ? <circle cx={x(i)} cy={y(p.value)} r="2" /> :
              <rect x={i * step + step * .1} width={step * .8} y={Math.min(y(0), y(p.value))}
                height={Math.max(1, Math.abs(y(0) - y(p.value)))} />}
            </>}
          </g>;
        })}
      </svg>
      <output>{current.label} · {current.value.toLocaleString()}</output>
      <small>Rows {start+1}–{limit} of {model.count}</small>
    </> : <p>{tr('No numeric values in this range.')}</p>}
  </div>;
}

export function ChartPanel<T>({ grid }: { grid: Grid<T> }) {
  const tr = useText();
  const [open, setOpen] = useState(false);
  const overflow = useGridState(grid, () => grid.getPivotResult()?.overflow);
  return <>
    {overflow && <div role="alert">{tr('Pivot exceeds 1,000 value columns. Showing source rows. Filter data or remove column labels.')}</div>}
    <details className="hx-chart-panel" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>{tr('Chart')}</summary>
      {open && <GridChart grid={grid} />}
    </details>
  </>;
}
