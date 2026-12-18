import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { floatingFilterKind as kindOf, floatingText, parseFloating, type ColumnFilter, type ColumnLayout, type ColumnSlot, type FilterModel, type Grid } from '@helixgrid/core';

export { floatingText, parseFloating };
import { useText } from './locale';

function summary(filter: ColumnFilter, tr: (s: string) => string): string {
  switch (filter.kind) {
    case 'set': return filter.values.length + ' ' + tr('selected');
    case 'empty': return filter.not ? tr('Not blank') : tr('Blank');
    case 'text': return tr(filter.op) + ' ' + filter.value;
    case 'multi':
    case 'advanced': return tr('Custom filter');
    default: return tr('Filtered');
  }
}

interface FloatingFiltersProps<T> {
  grid: Grid<T>;
  layout: ColumnLayout<T>;
  filters: FilterModel;
  colStart: number;
  colEnd: number;
  top: number;
  height: number;
  rowIndex: number;
}

/** A row under the header that shows and edits each column's filter. */
function FloatingFiltersImpl<T>(p: FloatingFiltersProps<T>) {
  const { layout } = p;
  const leftCount = layout.left.length;
  const centerCount = layout.center.length;
  const cell = (slot: ColumnSlot<T>, index: number) => (
    <FloatingCell key={slot.column.id} grid={p.grid} slot={slot} index={index} filter={p.filters[slot.column.id]} />
  );
  const center: ReactNode[] = [];
  for (let j = p.colStart; j < Math.min(p.colEnd, centerCount); j++) center.push(cell(layout.center[j], leftCount + j));
  return (
    <div className="hx-header hx-floating-filters" role="row" aria-rowindex={p.rowIndex} style={{ top: p.top, height: p.height, width: layout.totalWidth }}>
      {leftCount > 0 && <div className="hx-region hx-region-left" style={{ width: layout.leftWidth }}>{layout.left.map((s, i) => cell(s, i))}</div>}
      <div className="hx-region hx-region-center" style={{ width: layout.centerWidth }}>{center}</div>
      {layout.right.length > 0 && (
        <div className="hx-region hx-region-right" style={{ width: layout.rightWidth }}>
          {layout.right.map((s, i) => cell(s, leftCount + centerCount + i))}
        </div>
      )}
    </div>
  );
}
export const FloatingFilters = memo(FloatingFiltersImpl) as typeof FloatingFiltersImpl;

function FloatingCell<T>({ grid, slot, index, filter }: { grid: Grid<T>; slot: ColumnSlot<T>; index: number; filter: ColumnFilter | undefined }) {
  const tr = useText();
  const { column, left, width } = slot;
  const kind = column.filterable && !column.id.startsWith('__hx') ? kindOf(column) : null;
  const shown = kind ? floatingText(filter, kind) : null;
  const [text, setText] = useState(shown ?? '');
  const [invalid, setInvalid] = useState(false);
  const focused = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Follow filter changes made elsewhere (menu, tool panel, state restore).
  useEffect(() => {
    if (!focused.current && shown != null) { setText(shown); setInvalid(false); }
  }, [shown]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const style = { left, width };
  if (!kind) return <div className="hx-header-cell hx-floating-cell" role="columnheader" style={style} />;
  const label = tr('Filter') + ' ' + column.header;

  if (shown == null && filter) {
    // A filter the inline input cannot represent: show it and allow clearing.
    return (
      <div className="hx-header-cell hx-floating-cell" role="columnheader" style={style}>
        <span className="hx-floating-summary" title={summary(filter, tr)}>{summary(filter, tr)}</span>
        <button type="button" className="hx-floating-clear" aria-label={tr('Clear filter') + ' ' + column.header}
          onClick={() => grid.setFilter(column.id, null)}>×</button>
      </div>
    );
  }

  const apply = (value: string) => {
    clearTimeout(timer.current);
    const next = parseFloating(value, kind, filter);
    setInvalid(next === undefined);
    if (next === undefined) return;
    if (next === null ? filter : JSON.stringify(next) !== JSON.stringify(filter)) grid.setFilter(column.id, next);
  };
  const placeholder = kind === 'number' ? '>, <, a..b' : kind === 'date' ? 'YYYY-MM-DD' : tr('Filter') + '…';
  return (
    <div className="hx-header-cell hx-floating-cell" role="columnheader" style={style}>
      <input
        className="hx-floating-input"
        aria-label={label}
        aria-invalid={invalid || undefined}
        placeholder={placeholder}
        inputMode={kind === 'number' ? 'decimal' : undefined}
        value={text}
        onFocus={() => { focused.current = true; }}
        onBlur={() => {
          focused.current = false;
          apply(text);
        }}
        onChange={(e) => {
          const value = e.target.value;
          setText(value);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => apply(value), 300);
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') apply(text);
          else if (e.key === 'Escape') {
            clearTimeout(timer.current);
            setText(shown ?? '');
            setInvalid(false);
          }
        }}
        onPointerDown={(e) => e.stopPropagation()}
      />
    </div>
  );
}
