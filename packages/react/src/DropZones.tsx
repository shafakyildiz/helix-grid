import { useText } from './locale';
import { Fragment, memo, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  aggFuncsFor,
  canDropInZone,
  dropInZone,
  removeFromZone,
  setValueAggFunc,
  type ColumnZone,
  type Grid,
  type GridSnapshot,
} from '@helixgrid/core';
import { useGridState } from './hooks';
import { beginColumnDrag, insertIndex, registerDropTarget } from './dnd';
import { PanelIcons } from './panelIcons';

const selectZone =
  (zone: ColumnZone) =>
  <T,>(s: GridSnapshot<T>) =>
    zone === 'values' ? s.valueColumns : zone === 'rowGroup' ? s.groupBy : s.pivotColumns;

const AGG_LABELS: Record<string, string> = {
  sum: 'Sum',
  avg: 'Average',
  min: 'Min',
  max: 'Max',
  count: 'Count',
  first: 'First',
  last: 'Last',
  custom: 'Custom',
};
export const aggLabel = (f: string) => AGG_LABELS[f] ?? f;

export interface ColumnDropZoneProps<T> {
  grid: Grid<T>;
  zone: ColumnZone;
  /** `bar`: horizontal chips (row group panel); `stack`: vertical list (tool panel). */
  variant: 'bar' | 'stack';
  title?: string;
  icon?: ReactNode;
  placeholder: string;
  className?: string;
  /** Extra attributes on the root. */
  collapsed?: boolean;
}

/**
 * A drop zone for row groups, values or pivot columns. Accepts columns
 * dragged from headers, the columns list or other zones; chips reorder by
 * drag, are removed with × or by dragging them out, and support keyboard:
 * Delete removes, Alt+Arrow moves.
 */
export function ColumnDropZone<T>({ grid, zone, variant, title, icon, placeholder, className, collapsed }: ColumnDropZoneProps<T>) {
  const tr = useText();
  const raw = useGridState(grid, selectZone(zone));
  const columns = useGridState(grid, (s) => s.columns);
  const items =
    zone === 'values'
      ? (raw as GridSnapshot<T>['valueColumns'])
      : (raw as string[]).map((colId) => ({ colId, aggFunc: null as string | null }));
  const ref = useRef<HTMLDivElement>(null);
  const [insert, setInsert] = useState<number | null>(null);
  const axis = variant === 'bar' ? 'x' : 'y';

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const chips = () => [...el.querySelectorAll<HTMLElement>('.hx-chip')];
    return registerDropTarget({
      grid,
      el,
      over(item, x, y) {
        const ok = item.colIds.some((id) => canDropInZone(grid.getColumn(id), zone));
        setInsert(ok ? insertIndex(chips(), x, y, axis) : null);
        return ok;
      },
      leave() {
        setInsert(null);
      },
      drop(item, x, y) {
        let at = insertIndex(chips(), x, y, axis);
        for (const id of item.colIds) {
          const before = zoneIndex(grid, zone, id);
          if (!dropInZone(grid, zone, id, at)) continue;
          // Inserting a new id shifts later inserts; moving one forward does not.
          if (before < 0 || before >= at) at++;
        }
      },
    });
  }, [grid, zone, axis]);

  const byId = new Map(columns.map((c) => [c.id, c]));
  let cls = `hx-zone hx-zone-${variant}`;
  if (className) cls += ' ' + className;

  const onChipKey = (e: React.KeyboardEvent, colId: string, i: number) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      removeFromZone(grid, zone, colId);
      return;
    }
    const back = axis === 'x' ? 'ArrowLeft' : 'ArrowUp';
    const fwd = axis === 'x' ? 'ArrowRight' : 'ArrowDown';
    if (!e.altKey || (e.key !== back && e.key !== fwd)) return;
    e.preventDefault();
    const target = e.key === back ? Math.max(0, i - 1) : Math.min(items.length, i + 2);
    dropInZone(grid, zone, colId, target);
    const el = ref.current;
    requestAnimationFrame(() => [...(el?.querySelectorAll<HTMLElement>('.hx-chip') ?? [])].find((c) => c.dataset.colId === colId)?.focus());
  };

  return (
    <div
      ref={ref}
      className={cls}
      data-zone={zone}
      data-drop={insert != null || undefined}
      data-insert-end={(insert != null && insert === items.length && items.length > 0) || undefined}
      data-empty={items.length === 0 || undefined}
      data-collapsed={collapsed || undefined}
      role="group"
      aria-label={tr(title ?? placeholder)}
    >
      {title && (
        <div className="hx-zone-title">
          {icon}
          <span>{tr(title)}</span>
        </div>
      )}
      {variant === 'bar' && icon && !title && <span className="hx-zone-icon">{icon}</span>}
      <div className="hx-zone-items">
        {items.length === 0 && <span className="hx-zone-placeholder">{tr(placeholder)}</span>}
        {items.map((it, i) => {
          const col = byId.get(it.colId);
          const label = col?.header ?? it.colId;
          const funcs = zone === 'values' && col ? aggFuncsFor(col) : null;
          return (
            <Fragment key={it.colId}>
              {variant === 'bar' && i > 0 && <span className="hx-zone-sep">{PanelIcons.chevron()}</span>}
              <div
                className="hx-chip"
                data-col-id={it.colId}
                data-insert={insert === i || undefined}
                tabIndex={0}
                aria-label={zone === 'values' ? `${label}, ${aggLabel(it.aggFunc!)}` : label}
                onKeyDown={(e) => onChipKey(e, it.colId, i)}
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement).closest('button, select')) return;
                  beginColumnDrag(
                    e,
                    { grid, colIds: [it.colId], label, source: zone },
                    { onDropOutside: () => removeFromZone(grid, zone, it.colId), outsideHint: 'Remove' },
                  );
                }}
              >
                {variant === 'stack' && <span className="hx-chip-grip">{PanelIcons.grip()}</span>}
                {funcs && (
                  <span className="hx-chip-agg">
                    <select
                      aria-label={`Aggregation for ${label}`}
                      value={it.aggFunc!}
                      onChange={(e) => setValueAggFunc(grid, it.colId, e.target.value)}
                    >
                      {(funcs.includes(it.aggFunc!) ? funcs : [it.aggFunc!, ...funcs]).map((f) => (
                        <option key={f} value={f}>
                          {aggLabel(f)}
                        </option>
                      ))}
                    </select>
                    <span aria-hidden>{aggLabel(it.aggFunc!)}</span>
                  </span>
                )}
                <span className="hx-chip-label" title={label}>
                  {label}
                </span>
                <button type="button" className="hx-chip-remove" aria-label={`Remove ${label}`} tabIndex={-1} onClick={() => removeFromZone(grid, zone, it.colId)}>
                  {PanelIcons.close()}
                </button>
              </div>
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}

function zoneIndex<T>(grid: Grid<T>, zone: ColumnZone, id: string): number {
  const s = grid.state;
  if (zone === 'values') return s.valueColumns.findIndex((v) => v.colId === id);
  return (zone === 'rowGroup' ? s.groupBy : s.pivotColumns).indexOf(id);
}

/** The bar above the header where columns are dragged to group rows. */
function RowGroupPanelImpl<T>({ grid, mode }: { grid: Grid<T>; mode: 'always' | 'onlyWhenGrouping' }) {
  const grouped = useGridState(grid, (s) => s.groupBy.length > 0);
  return (
    <ColumnDropZone
      grid={grid}
      zone="rowGroup"
      variant="bar"
      className="hx-group-panel"
      icon={PanelIcons.rowGroups()}
      placeholder="Drag columns here to group"
      collapsed={mode === 'onlyWhenGrouping' && !grouped}
    />
  );
}

export const RowGroupPanel = memo(RowGroupPanelImpl) as typeof RowGroupPanelImpl;
