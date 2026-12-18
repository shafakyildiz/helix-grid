import { useText } from './locale';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Column, ColumnFilter, Grid } from '@helixgrid/core';

// Keep the default condition editor cheap on high-cardinality columns.
const AUTO_VALUES = 200;
const ITEM_HEIGHT = 28;
const DEBOUNCE_MS = 150;
const DAY = 86_400_000;

type Kind = 'text' | 'number' | 'date';
type Mode = 'values' | 'condition';

interface Condition {
  op: string;
  a: string;
  b: string;
}

const OPS: Record<Kind, [string, string][]> = {
  text: [
    ['contains', 'Contains'],
    ['notContains', 'Does not contain'],
    ['equals', 'Equals'],
    ['startsWith', 'Starts with'],
    ['endsWith', 'Ends with'],
    ['empty', 'Is empty'],
    ['notEmpty', 'Is not empty'],
  ],
  number: [
    ['eq', '='],
    ['neq', '≠'],
    ['gt', '>'],
    ['gte', '≥'],
    ['lt', '<'],
    ['lte', '≤'],
    ['between', 'Between'],
    ['empty', 'Is empty'],
    ['notEmpty', 'Is not empty'],
  ],
  date: [
    ['on', 'On'],
    ['before', 'Before'],
    ['after', 'After'],
    ['between', 'Between'],
    ['empty', 'Is empty'],
    ['notEmpty', 'Is not empty'],
  ],
};

/** Date filters are `custom` predicates; remember their UI state here. */
const dateConditions = new WeakMap<ColumnFilter, Condition>();

const toTime = (v: unknown): number =>
  v instanceof Date ? v.getTime() : typeof v === 'number' ? v : typeof v === 'string' && v ? Date.parse(v) : NaN;
const dayStart = (s: string): number => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : NaN;
};
const parseNum = (s: string): number => (s.trim() === '' ? NaN : Number(s.replace(/[,\s_]/g, '')));

function buildFilter(kind: Kind, c: Condition): ColumnFilter | null {
  if (c.op === 'empty' || c.op === 'notEmpty') return { kind: 'empty', not: c.op === 'notEmpty' || undefined };
  if (kind === 'text') return c.a === '' ? null : { kind: 'text', op: c.op as 'contains', value: c.a };
  if (kind === 'number') {
    const a = parseNum(c.a);
    const b = parseNum(c.b);
    if (c.op === 'between') {
      if (Number.isFinite(a)) return { kind: 'number', op: 'between', value: a, value2: Number.isFinite(b) ? b : undefined };
      return Number.isFinite(b) ? { kind: 'number', op: 'lte', value: b } : null;
    }
    return Number.isFinite(a) ? { kind: 'number', op: c.op as 'eq', value: a } : null;
  }
  // date
  const a = dayStart(c.a);
  const b = dayStart(c.b);
  let test: ((t: number) => boolean) | null = null;
  if (c.op === 'between') {
    const lo = Number.isFinite(a) ? a : -Infinity;
    const hi = Number.isFinite(b) ? b + DAY : Infinity;
    if (Number.isFinite(a) || Number.isFinite(b)) test = (t) => t >= lo && t < hi;
  } else if (Number.isFinite(a)) {
    if (c.op === 'on') test = (t) => t >= a && t < a + DAY;
    else if (c.op === 'before') test = (t) => t < a;
    else test = (t) => t >= a + DAY;
  }
  if (!test) return null;
  const pred = test;
  const f: ColumnFilter = { kind: 'custom', test: (v) => pred(toTime(v)) };
  dateConditions.set(f, { ...c });
  return f;
}

function conditionFrom(kind: Kind, f: ColumnFilter | undefined): Condition {
  const def: Condition = { op: OPS[kind][0][0], a: '', b: '' };
  if (!f) return def;
  if (f.kind === 'empty') return { ...def, op: f.not ? 'notEmpty' : 'empty' };
  if (f.kind === 'text' && kind === 'text') return { op: f.op, a: f.value, b: '' };
  if (f.kind === 'number' && kind === 'number') return { op: f.op, a: String(f.value), b: f.value2 != null ? String(f.value2) : '' };
  if (f.kind === 'custom') return dateConditions.get(f) ?? def;
  return def;
}

interface Entry {
  value: unknown;
  label: string;
  count: number;
}

function useDistinct<T>(grid: Grid<T>, column: Column<T>, enabled: boolean): Entry[] | null {
  return useMemo(() => {
    if (!enabled) return null;
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    const map = new Map<unknown, Entry>();
    for (const row of grid.state.data) {
      const v = column.getValue(row);
      const e = map.get(v);
      if (e) e.count++;
      else {
        const empty = v == null || v === '' || (typeof v === 'number' && Number.isNaN(v));
        map.set(v, { value: v, label: empty ? '' : column.format(v, row), count: 1 });
      }
    }
    const entries = [...map.values()];
    const numeric = entries.every((e) => e.value == null || typeof e.value === 'number');
    entries.sort((x, y) => {
      if (!x.label !== !y.label) return x.label ? -1 : 1; // blanks last
      if (numeric) return ((x.value as number) ?? 0) - ((y.value as number) ?? 0);
      return collator.compare(x.label, y.label);
    });
    return entries;
  }, [grid.state.data, column, enabled]);
}

export interface FilterPanelProps<T> {
  grid: Grid<T>;
  column: Column<T>;
  onClose: (restoreFocus?: boolean) => void;
  labelledBy?: string;
  id?: string;
  /** Rendered inside a tool panel: no dialog role, no focus stealing. */
  inline?: boolean;
  /** Called right before the panel applies (or clears) its filter. */
  onApply?: (filter: ColumnFilter | null) => void;
}

export function FilterPanel<T>({ grid, column, onClose, labelledBy, id, inline, onApply }: FilterPanelProps<T>) {
  const tr = useText();
  const type = column.def.type;
  const kind: Kind = type === 'number' ? 'number' : type === 'date' ? 'date' : 'text';
  const initial = grid.state.filters[column.id] as ColumnFilter | undefined;
  // Dates rarely repeat exactly and may be rebuilt per read, so no value list.
  const [mode, setMode] = useState<Mode>(() => {
    if (initial?.kind === 'set') return 'values';
    if (initial || kind !== 'text') return 'condition';
    return grid.getDistinctValues(column.id, AUTO_VALUES + 1).length > AUTO_VALUES ? 'condition' : 'values';
  });
  const effectiveMode = kind === 'date' ? 'condition' : mode;
  const entries = useDistinct(grid, column, effectiveMode === 'values');
  const [cond, setCond] = useState<Condition>(() => conditionFrom(kind, initial));
  const [selection, setSelected] = useState<Set<unknown> | null>(() =>
    initial?.kind === 'set' ? new Set(initial.values) : null,
  );
  const selected = useMemo(() => selection ?? new Set(entries?.map(e => e.value)), [selection, entries]);
  const [scroll, setScroll] = useState(0);
  const [query, setQuery] = useState('');
  const active = column.id in grid.state.filters;
  const [, force] = useState(0);

  /* ---------- applying ---------- */

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<(() => void) | null>(null);
  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const fn = pending.current;
    pending.current = null;
    fn?.();
  };
  const apply = (f: ColumnFilter | null, delay = 0) => {
    pending.current = () => {
      onApply?.(f);
      grid.setFilter(column.id, f);
      force((n) => n + 1);
    };
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (delay) timer.current = setTimeout(flush, delay);
    else flush();
  };
  // Commit a pending debounced change if the panel closes mid-typing.
  useEffect(() => () => flush(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const setFromSelection = (next: Set<unknown>) => {
    const all = entries && next.size === entries.length && entries.every(e => next.has(e.value));
    setSelected(all ? null : next);
    apply(all ? null : { kind: 'set', values: [...next] });
  };
  const updateCond = (patch: Partial<Condition>, typed: boolean) => {
    const next = { ...cond, ...patch };
    setCond(next);
    apply(buildFilter(kind, next), typed ? DEBOUNCE_MS : 0);
  };
  const switchMode = (m: Mode) => {
    if (m === effectiveMode) return;
    setMode(m);
    setScroll(0);
    if (m === 'values') apply(selection ? { kind: 'set', values: [...selection] } : null);
    else apply(buildFilter(kind, cond));
  };
  const clear = () => {
    setCond({ op: cond.op, a: '', b: '' });
    setSelected(null);
    setScroll(0);
    setQuery('');
    apply(null);
  };

  /* ---------- focus ---------- */

  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (inline) return;
    const el = rootRef.current?.querySelector<HTMLElement>('input:not([type=checkbox]), select');
    el?.focus({ preventScroll: true });
    if (el instanceof HTMLInputElement) el.select();
  }, [effectiveMode, inline]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
      e.preventDefault();
      flush();
      onClose(true);
    }
  };

  /* ---------- render ---------- */

  const visible = useMemo(() => {
    if (!entries) return [];
    const q = query.trim().toLowerCase();
    return q ? entries.filter((e) => (e.label || '(blank)').toLowerCase().includes(q)) : entries;
  }, [entries, query]);
  const visibleSelected = useMemo(() => visible.reduce((n, e) => n + (selected.has(e.value) ? 1 : 0), 0), [visible, selected]);
  const start = Math.max(0, Math.min(Math.floor(scroll / ITEM_HEIGHT) - 6, visible.length - 20));
  const end = Math.min(start + 20, visible.length);
  const allState = visibleSelected === 0 ? 'off' : visibleSelected === visible.length ? 'on' : 'mixed';

  const toggleAllVisible = () => {
    const next = new Set(selected);
    if (allState === 'on') for (const e of visible) next.delete(e.value);
    else for (const e of visible) next.add(e.value);
    setFromSelection(next);
  };

  const inputType = kind === 'date' ? 'date' : 'text';
  const inputMode = kind === 'number' ? 'decimal' : undefined;
  const needsValue = cond.op !== 'empty' && cond.op !== 'notEmpty';

  return (
    <div ref={rootRef} id={id} className="hx-filter" role={inline ? 'group' : 'dialog'} aria-labelledby={labelledBy} onKeyDown={onKeyDown}>
      <div className="hx-filter-head">
        <span className="hx-filter-title">
          {tr('Filter')} <b>{column.header}</b>
        </span>
        <button type="button" className="hx-btn-ghost" disabled={!active} onClick={clear}>
          {tr('Clear')}
        </button>
      </div>

      {kind !== 'date' && (
        <div className="hx-segmented" role="tablist">
          {(['values', 'condition'] as const).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={effectiveMode === m} data-active={effectiveMode === m || undefined} onClick={() => switchMode(m)}>
              {m === 'values' ? tr('Values') : tr('Condition')}
            </button>
          ))}
        </div>
      )}

      {effectiveMode === 'condition' ? (
        <div className="hx-filter-body">
          <div className="hx-select-wrap">
            <select className="hx-input hx-select" value={cond.op} aria-label={tr('Operator')} onChange={(e) => updateCond({ op: e.target.value }, false)}>
              {OPS[kind].map(([v, l]) => (
                <option key={v} value={v}>
                  {tr(l)}
                </option>
              ))}
            </select>
            <svg className="hx-select-chevron" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M5 6.5 8 9.5l3-3" />
            </svg>
          </div>
          {needsValue && (
            <div className={cond.op === 'between' ? 'hx-filter-range' : undefined}>
              <input
                className="hx-input"
                type={inputType}
                inputMode={inputMode}
                placeholder={cond.op === 'between' ? 'From' : kind === 'number' ? 'Value' : kind === 'text' ? 'Type to filter…' : undefined}
                aria-label={cond.op === 'between' ? 'From' : 'Value'}
                value={cond.a}
                onChange={(e) => updateCond({ a: e.target.value }, kind !== 'date')}
              />
              {cond.op === 'between' && (
                <>
                  <span className="hx-filter-and">and</span>
                  <input
                    className="hx-input"
                    type={inputType}
                    inputMode={inputMode}
                    placeholder={tr('To')}
                    aria-label={tr('To')}
                    value={cond.b}
                    onChange={(e) => updateCond({ b: e.target.value }, kind !== 'date')}
                  />
                </>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="hx-filter-body">
          <div className="hx-search">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
              <circle cx="7" cy="7" r="4.25" />
              <path d="m10.25 10.25 3 3" />
            </svg>
            <input className="hx-input" type="text" placeholder={tr('Search values…')} aria-label={tr('Search values')} value={query} onChange={(e) => { setScroll(0); setQuery(e.target.value); }} />
          </div>
          <div key={query} className="hx-set-list" style={{ overflowAnchor: 'none' }} onScroll={e => setScroll(e.currentTarget.scrollTop)} role="group" aria-label={`${column.header} values`}>
            {visible.length > 0 && (
              <label className="hx-set-item hx-set-all">
                <SetCheck state={allState} onToggle={toggleAllVisible} label={query ? tr('Select all results') : tr('Select all')} />
                <span className="hx-set-label">{query ? tr('Select all results') : tr('Select all')}</span>
              </label>
            )}
            {start > 0 && <div aria-hidden style={{ flex: 'none', height: start * ITEM_HEIGHT }} />}
            {visible.slice(start, end).map((e, i) => {
              const on = selected.has(e.value);
              const toggle = () => {
                const next = new Set(selected);
                if (on) next.delete(e.value);
                else next.add(e.value);
                setFromSelection(next);
              };
              return (
                <label key={start + i} className="hx-set-item" style={{ flex: 'none', height: ITEM_HEIGHT }}>
                  <SetCheck state={on ? 'on' : 'off'} onToggle={toggle} label={e.label || '(Blank)'} />
                  <span className="hx-set-label" data-blank={!e.label || undefined}>
                    {e.label || '(Blank)'}
                  </span>
                  <button
                    type="button"
                    className="hx-set-only"
                    tabIndex={-1}
                    onClick={(ev) => {
                      ev.preventDefault();
                      setFromSelection(new Set([e.value]));
                    }}
                  >
                    {tr('Only')}
                  </button>
                  <span className="hx-set-count">{e.count.toLocaleString()}</span>
                </label>
              );
            })}
            {end < visible.length && <div aria-hidden style={{ flex: 'none', height: (visible.length - end) * ITEM_HEIGHT }} />}
            {visible.length === 0 && <div className="hx-set-empty">{tr('No matching values')}</div>}
          </div>
          <div className="hx-filter-foot">
            {selected.size.toLocaleString()} of {entries!.length.toLocaleString()} selected
          </div>
        </div>
      )}
    </div>
  );
}

function SetCheck({ state, onToggle, label }: { state: 'on' | 'off' | 'mixed'; onToggle: () => void; label: string }) {
  return (
    <span className="hx-check-wrap">
      <input
        type="checkbox"
        className="hx-sr-check"
        aria-label={label}
        checked={state === 'on'}
        ref={(el) => {
          if (el) el.indeterminate = state === 'mixed';
        }}
        onChange={onToggle}
      />
      <span className="hx-checkbox" data-state={state} aria-hidden>
        <svg viewBox="0 0 12 12" width="10" height="10">
          {state === 'mixed' ? (
            <path d="M2.5 6h7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          ) : (
            <path d="M2.5 6.2 5 8.6l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          )}
        </svg>
      </span>
    </span>
  );
}
