import { useState, type ReactNode, type RefObject } from 'react';
import {
  heatmap, histogram, linearScale, squarify, sumBy, trendLine, waterfall,
  type Column, type ColumnFilter, type Grid, type HeatmapAggregate,
} from '@helixgrid/core';
import { useText } from './locale';

export type AdvancedKind = 'Scatter' | 'Bubble' | 'Histogram' | 'Heatmap' | 'Treemap' | 'Waterfall';
export const ADVANCED_KINDS: readonly AdvancedKind[] = ['Scatter', 'Bubble', 'Histogram', 'Heatmap', 'Treemap', 'Waterfall'];
/** Groups beyond this many are merged into one "Other" tile or bar. */
const MAX_GROUPS = 30;

interface Props<T> {
  kind: AdvancedKind;
  grid: Grid<T>;
  /** Value (y axis, binned value or heatmap value). */
  measure: Column<T>;
  numeric: Column<T>[];
  categories: Column<T>[];
  /** Display indices of the data rows to chart. */
  rows: number[];
  svg: RefObject<SVGSVGElement | null>;
  footer: ReactNode;
}

const W = 240, H = 100, PAD = 8;
const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
const fmt = (n: number) => (Math.abs(n) >= 1e4 ? compact.format(n) : Math.abs(n) < 0.01 && n !== 0 ? n.toExponential(1) : String(Math.round(n * 100) / 100));

/** Scatter, bubble, histogram, heatmap, treemap and waterfall views of the grid's current rows. */
export function AdvancedChart<T>(p: Props<T>) {
  const tr = useText();
  const { grid, measure, numeric, categories, rows, kind } = p;
  const layout = grid.getLayout(0);
  const others = numeric.filter((c) => c !== measure);
  const [xId, setXId] = useState('');
  const [sizeId, setSizeId] = useState('');
  const [trend, setTrend] = useState(false);
  const [bins, setBins] = useState(0);
  const [rowId, setRowId] = useState('');
  const [colId, setColId] = useState('');
  const [agg, setAgg] = useState<HeatmapAggregate>('sum');
  const [active, setActive] = useState(-1);
  const [filtered, setFiltered] = useState<string[]>([]);
  const [groupId, setGroupId] = useState('');
  const [showTotal, setShowTotal] = useState(true);
  const data = (i: number) => { const r = grid.getRowModel().get(i); return r?.kind === 'data' ? r.data : undefined; };
  const focus = (i: number, col: Column<T>) => grid.setFocusedCell({ row: i, col: layout.ordered.indexOf(col) });
  const filter = (entries: [Column<T>, ColumnFilter][]) => {
    for (const [col, f] of entries) grid.setFilter(col.id, f);
    setFiltered((ids) => [...new Set([...ids, ...entries.map(([c]) => c.id)])]);
    setActive(-1);
  };
  const clear = filtered.length > 0 && (
    <button type="button" onClick={() => { for (const id of filtered) grid.setFilter(id, null); setFiltered([]); }}>
      {tr('Clear chart filter')}
    </button>
  );
  const select = (label: string, value: string, set: (v: string) => void, options: [string, string][]) => (
    <select aria-label={tr(label)} value={value} onChange={(e) => set(e.target.value)}>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
  const keys = (run: () => void) => (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); run(); }
  };

  // Default to the categories with the fewest distinct values: they make readable grids.
  const distinct = (col: Column<T>) => {
    const seen = new Set<unknown>();
    for (const i of rows) { const d = data(i); if (d !== undefined) seen.add(col.getValue(d)); if (seen.size > 60) break; }
    // Two-value columns (yes/no) make thin grids: rank them after richer ones.
    return seen.size < 2 ? 1e9 : seen.size < 3 ? 1e3 + seen.size : seen.size;
  };
  // Numeric columns are categories of last resort.
  const score = (c: Column<T>) => distinct(c) + (numeric.includes(c) ? 1e6 : 0);
  const ranked = () => [...categories].sort((a, b) => score(a) - score(b));
  const groupFilter = (col: Column<T>, key: unknown): [Column<T>, ColumnFilter] =>
    [col, key == null || key === '' ? { kind: 'empty' } : { kind: 'set', values: [key] }];

  if (kind === 'Treemap' || kind === 'Waterfall') {
    const col = categories.find((c) => c.id === groupId) ?? ranked()[0];
    if (!col) return <p>{tr('Show a category column to group by.')}</p>;
    const sums = sumBy(rows.flatMap((i) => { const d = data(i); return d === undefined ? [] : [{ key: col.getValue(d), value: measure.getValue(d) }]; }));
    const OTHER = Symbol('other');
    const top: { key: unknown; label: string; value: number; count: number }[] = kind === 'Treemap' ? [...sums].sort((a, b) => b.value - a.value) : sums;
    const groups = top.length > MAX_GROUPS ? [...top.slice(0, MAX_GROUPS - 1), top.slice(MAX_GROUPS - 1).reduce(
      (o, g) => ({ ...o, value: o.value + g.value, count: o.count + g.count }), { key: OTHER as unknown, label: tr('Other'), value: 0, count: 0 })] : top;
    const pick = (key: unknown) => {
      if (key === OTHER) return;
      setGroupId(col.id);
      filter([groupFilter(col, key)]);
    };
    const options = <div className="hx-chart-options">
      {select('Chart group by', col.id, setGroupId, categories.map((c) => [c.id, tr('Group') + ': ' + c.header]))}
      {kind === 'Waterfall' && <label><input type="checkbox" checked={showTotal} onChange={(e) => setShowTotal(e.target.checked)} />{tr('Total')}</label>}
      {clear}
    </div>;

    if (kind === 'Treemap') {
      const tiles = squarify(groups, 100, 100);
      const left = groups.filter((g) => !(g.value > 0)).length;
      const vmax = tiles[0]?.value ?? 1;
      const current = tiles[active];
      return <>
        {options}
        {tiles.length ? <>
          <div className="hx-treemap" role="group" aria-label={`${measure.header} by ${col.header}, ${tiles.length} groups`}>
            {tiles.map((t, k) => (
              <button key={k} type="button" className="hx-tile" data-active={k === active || undefined} disabled={t.key === OTHER}
                aria-label={`${t.label}: ${t.value.toLocaleString()}${t.key === OTHER ? '' : '. Filter the grid to this group.'}`}
                style={{ left: t.x + '%', top: t.y + '%', width: t.w + '%', height: t.h + '%',
                  background: `color-mix(in srgb, var(--hx-accent) ${Math.round(35 + 60 * Math.sqrt(t.value / vmax))}%, var(--hx-bg))` }}
                onMouseEnter={() => setActive(k)} onFocus={() => setActive(k)} onClick={() => pick(t.key)}>
                {t.w > 14 && t.h > 10 && <><span>{t.label}</span>{t.h > 18 && <small>{fmt(t.value)}</small>}</>}
              </button>
            ))}
          </div>
          <output>{current ? `${current.label} · ${current.value.toLocaleString()} · ${Math.round((current.value / tiles.reduce((n, t) => n + t.value, 0)) * 1000) / 10}%`
            : `${tiles.length} ${tr('groups')}${left ? ` · ${left} ${tr('zero or negative left out')}` : ''} · ${tr('click a tile to filter')}`}</output>
        </> : <p>{tr('Treemaps need positive totals.')}</p>}
        {p.footer}
      </>;
    }

    const steps = waterfall(groups, showTotal ? tr('Total') : false);
    const lo = Math.min(0, ...steps.map((st) => Math.min(st.start, st.end)));
    const hi = Math.max(0, ...steps.map((st) => Math.max(st.start, st.end)));
    const sy = linearScale(lo, hi === lo ? lo + 1 : hi, H - PAD, PAD);
    const bw = (W - 2 * PAD) / Math.max(1, steps.length);
    const current = steps[active];
    return <>
      {options}
      {steps.length ? <>
        <Scale label={'↑ ' + measure.header} from={lo} to={hi} />
        <svg ref={p.svg} viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`${measure.header} running total by ${col.header}`}>
          <line className="hx-chart-axis" x1={PAD} x2={W - PAD} y1={sy(0)} y2={sy(0)} />
          {steps.map((st, k) => {
            const x = PAD + k * bw, y = sy(Math.max(st.start, st.end));
            const next = steps[k + 1];
            const clickable = st.kind !== 'total' && st.key !== OTHER;
            return <g key={k} role="button" tabIndex={0} className={'hx-wf-' + st.kind}
              aria-label={`${st.label}: ${st.value > 0 && st.kind !== 'total' ? '+' : ''}${st.value.toLocaleString()}, running total ${st.end.toLocaleString()}`}
              onMouseEnter={() => setActive(k)} onFocus={() => setActive(k)}
              onClick={() => clickable && pick(st.key)} onKeyDown={keys(() => clickable && pick(st.key))}>
              <rect x={x} width={bw} y={PAD} height={H - 2 * PAD} fill="transparent" />
              <rect x={x + bw * 0.12} width={Math.max(0.5, bw * 0.76)} y={y} height={Math.max(0.6, Math.abs(sy(st.start) - sy(st.end)))} rx="0.8" data-active={k === active || undefined} />
              {next && next.kind !== 'total' && <line className="hx-wf-link" x1={x + bw * 0.88} x2={x + bw * 1.12} y1={sy(st.end)} y2={sy(st.end)} />}
            </g>;
          })}
        </svg>
        <output>{current ? `${current.label} · ${current.kind === 'total' ? '' : (current.value > 0 ? '+' : '') + current.value.toLocaleString() + ' → '}${current.end.toLocaleString()}`
          : `${steps.length} ${tr('steps')} · ${tr('in grid order')} · ${tr('click a bar to filter')}`}</output>
      </> : <p>{tr('No numeric values in this range.')}</p>}
      {p.footer}
    </>;
  }

  if (kind === 'Scatter' || kind === 'Bubble') {
    const xCol = others.find((c) => c.id === xId) ?? others[0];
    if (!xCol) return <p>{tr('Show two numeric columns to plot one against the other.')}</p>;
    const sizeCol = kind === 'Bubble' ? numeric.find((c) => c.id === sizeId) ?? others.find((c) => c !== xCol) ?? measure : undefined;
    const pts: { i: number; x: number; y: number; s: number }[] = [];
    for (const i of rows) {
      const d = data(i);
      if (d === undefined) continue;
      const x = xCol.getValue(d), y = measure.getValue(d), s = sizeCol ? sizeCol.getValue(d) : 1;
      if (typeof x === 'number' && typeof y === 'number' && typeof s === 'number' && Number.isFinite(x + y + s)) pts.push({ i, x, y, s });
    }
    const ext = (f: (q: (typeof pts)[number]) => number) => pts.reduce((m, q) => [Math.min(m[0], f(q)), Math.max(m[1], f(q))], [Infinity, -Infinity]);
    const [x0, x1] = ext((q) => q.x), [y0, y1] = ext((q) => q.y), [s0, s1] = ext((q) => Math.max(0, q.s));
    const sx = linearScale(x0, x1, PAD + 10, W - PAD), sy = linearScale(y0, y1, H - PAD - 6, PAD);
    const radius = (s: number) => (sizeCol ? 1.5 + 7 * Math.sqrt(s1 > 0 ? Math.max(0, s) / s1 : 0) : 2.2);
    const fit = trend ? trendLine(pts) : null;
    const current = pts[active];
    return <>
      <div className="hx-chart-options">
        {select('Chart x value', xCol.id, setXId, others.map((c) => [c.id, 'X: ' + c.header]))}
        {sizeCol && select('Chart bubble size', sizeCol.id, setSizeId, numeric.map((c) => [c.id, tr('Size') + ': ' + c.header]))}
        {kind === 'Scatter' && <label><input type="checkbox" checked={trend} onChange={(e) => setTrend(e.target.checked)} />{tr('Trend line')}</label>}
      </div>
      {pts.length ? <>
        <Scale label={'↑ ' + measure.header} from={y0} to={y1} />
        <svg ref={p.svg} viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`${measure.header} by ${xCol.header}, ${pts.length} points`}>
          <path className="hx-chart-axis" d={`M${PAD + 10} ${PAD}V${H - PAD - 6}H${W - PAD}`} />
          {fit && <line className="hx-chart-trend" x1={sx(x0)} y1={sy(fit.slope * x0 + fit.intercept)} x2={sx(x1)} y2={sy(fit.slope * x1 + fit.intercept)} />}
          {pts.map((q, k) => (
            <g key={q.i} role="button" tabIndex={0} aria-label={`${xCol.header} ${q.x}, ${measure.header} ${q.y}${sizeCol ? `, ${sizeCol.header} ${q.s}` : ''}`}
              onMouseEnter={() => setActive(k)} onFocus={() => setActive(k)} onClick={() => focus(q.i, measure)} onKeyDown={keys(() => focus(q.i, measure))}>
              <circle cx={sx(q.x)} cy={sy(q.y)} r={radius(q.s)} fillOpacity={sizeCol ? 0.45 : 0.75} data-active={k === active || undefined} />
            </g>
          ))}
        </svg>
        <Scale label={xCol.header + ' →'} from={x0} to={x1} />
        <output>{current ? `${xCol.header} ${current.x.toLocaleString()} · ${measure.header} ${current.y.toLocaleString()}${sizeCol ? ` · ${sizeCol.header} ${current.s.toLocaleString()}` : ''}` : `${pts.length} ${tr('points')}`}</output>
      </> : <p>{tr('No numeric values in this range.')}</p>}
      {p.footer}
    </>;
  }

  if (kind === 'Histogram') {
    const values = rows.map((i) => { const d = data(i); return d === undefined ? undefined : measure.getValue(d); });
    const result = histogram(values, bins || undefined);
    const peak = Math.max(1, ...result.map((b) => b.count));
    const step = (W - 2 * PAD) / Math.max(1, result.length);
    const sy = linearScale(0, peak, H - PAD - 6, PAD);
    const current = result[active];
    const apply = (k: number) => {
      const b = result[k];
      filter([[measure, b.from === b.to ? { kind: 'number', op: 'eq', value: b.from } : {
        kind: 'multi', join: 'and', filters: [{ kind: 'number', op: 'gte', value: b.from }, { kind: 'number', op: k === result.length - 1 ? 'lte' : 'lt', value: b.to }],
      }]]);
    };
    return <>
      <div className="hx-chart-options">
        {select('Chart bins', String(bins), (v) => setBins(Number(v)), [['0', tr('Auto bins')], ...[5, 10, 20, 30].map((n): [string, string] => [String(n), n + ' ' + tr('bins')])])}
        {clear}
      </div>
      {result.length ? <>
        <svg ref={p.svg} viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`${measure.header} distribution, ${result.length} bins`}>
          <path className="hx-chart-axis" d={`M${PAD} ${H - PAD - 6}H${W - PAD}`} />
          {result.map((b, k) => (
            <g key={k} role="button" tabIndex={0} aria-label={`${fmt(b.from)} to ${fmt(b.to)}: ${b.count}. Filter the grid to this range.`}
              onMouseEnter={() => setActive(k)} onFocus={() => setActive(k)} onClick={() => apply(k)} onKeyDown={keys(() => apply(k))}>
              <rect x={PAD + k * step} width={step} y={PAD} height={H - 2 * PAD - 6} fill="transparent" />
              <rect x={PAD + k * step + 0.5} width={Math.max(0.5, step - 1)} y={sy(b.count)} height={Math.max(b.count ? 1 : 0, H - PAD - 6 - sy(b.count))} rx="1" />
            </g>
          ))}
        </svg>
        <Scale label={measure.header + ' →'} from={result[0].from} to={result[result.length - 1].to} />
        <output>{current ? `${fmt(current.from)} – ${fmt(current.to)} · ${current.count} ${tr('rows')}` : `${values.filter((v) => typeof v === 'number').length} ${tr('values')} · ${tr('click a bar to filter')}`}</output>
      </> : <p>{tr('No numeric values in this range.')}</p>}
      {p.footer}
    </>;
  }

  // Heatmap: rows by one category, columns by another, colored by the aggregated measure.
  const order = ranked();
  const rowCol = categories.find((c) => c.id === rowId) ?? order[0];
  const colCol = categories.find((c) => c.id === colId && c !== rowCol) ?? order.find((c) => c !== rowCol);
  if (!rowCol || !colCol) return <p>{tr('Show two category columns to draw a heatmap.')}</p>;
  const raw = new Map<string, unknown>();
  const records = rows.flatMap((i) => {
    const d = data(i);
    if (d === undefined) return [];
    const r = rowCol.getValue(d), c = colCol.getValue(d);
    raw.set('r' + String(r ?? ''), r);
    raw.set('c' + String(c ?? ''), c);
    return [{ row: r, col: c, value: measure.getValue(d) }];
  });
  const map = heatmap(records, agg, 30);
  const shade = linearScale(map.min, map.max, 0.12, 1);
  const cells = map.rows.flatMap((r, ri) => map.cols.map((c, ci) => ({ r, c, ri, ci, v: map.values[ri][ci] })));
  const current = cells[active];
  const valueOf = (label: string, prefix: string) => (label === '(Blanks)' ? undefined : raw.get(prefix + label) ?? label);
  const apply = (k: number) => {
    const cell = cells[k];
    const one = (col: Column<T>, label: string, prefix: string): [Column<T>, ColumnFilter] =>
      [col, label === '(Blanks)' ? { kind: 'empty' } : { kind: 'set', values: [valueOf(label, prefix)] }];
    // Keep this view: filtered rows would otherwise re-rank the default categories.
    setRowId(rowCol.id);
    setColId(colCol.id);
    filter([one(rowCol, cell.r, 'r'), one(colCol, cell.c, 'c')]);
  };
  return <>
    <div className="hx-chart-options">
      {select('Chart heatmap rows', rowCol.id, setRowId, categories.map((c) => [c.id, tr('Rows') + ': ' + c.header]))}
      {select('Chart heatmap columns', colCol.id, setColId, categories.filter((c) => c !== rowCol).map((c) => [c.id, tr('Columns') + ': ' + c.header]))}
    </div>
    <div className="hx-chart-options">
      {select('Chart heatmap aggregation', agg, (v) => setAgg(v as HeatmapAggregate), (['sum', 'avg', 'min', 'max', 'count'] as const).map((a) => [a, tr(a === 'avg' ? 'Average' : a[0].toUpperCase() + a.slice(1))]))}
      {clear}
    </div>
    {cells.length ? <>
      <div className="hx-heatmap" role="grid" aria-label={`${measure.header} by ${rowCol.header} and ${colCol.header}`}
        style={{ gridTemplateColumns: `minmax(0, max-content) repeat(${map.cols.length}, minmax(14px, 1fr))` }}>
        <span role="row" className="hx-heat-row">
          <span role="columnheader" />
          {map.cols.map((c) => <span key={c} role="columnheader" className="hx-heat-label" title={c}>{c}</span>)}
        </span>
        {map.rows.map((r, ri) => (
          <span key={r} role="row" className="hx-heat-row">
            <span role="rowheader" className="hx-heat-label" title={r}>{r}</span>
            {map.cols.map((c, ci) => {
              const k = ri * map.cols.length + ci, v = map.values[ri][ci];
              return <button key={c} type="button" role="gridcell" className="hx-heat-cell" disabled={v == null}
                aria-label={`${r}, ${c}: ${v ?? tr('no rows')}. Filter the grid to this cell.`}
                data-active={k === active || undefined}
                style={v == null ? undefined : { background: `color-mix(in srgb, var(--hx-accent) ${Math.round(shade(v) * 100)}%, transparent)` }}
                onMouseEnter={() => setActive(k)} onFocus={() => setActive(k)} onClick={() => apply(k)} />;
            })}
          </span>
        ))}
      </div>
      <div className="hx-heat-legend" aria-hidden><span>{fmt(map.min)}</span><i /><span>{fmt(map.max)}</span></div>
      <output>{current ? `${current.r} · ${current.c} · ${current.v == null ? tr('no rows') : current.v.toLocaleString()}` : tr('Click a cell to filter the grid')}</output>
    </> : <p>{tr('No values in this range.')}</p>}
    {p.footer}
  </>;
}

/** An axis range in readable HTML text, so it stays legible however small the chart is drawn. */
function Scale({ label, from, to }: { label: string; from: number; to: number }) {
  return <div className="hx-chart-scale"><span>{fmt(from)}</span><b>{label}</b><span>{fmt(to)}</span></div>;
}
