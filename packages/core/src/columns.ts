import { bindFormulas, type FormulaFunctions } from './formula';
import type { Column, ColumnDef, ColumnLayout, ColumnSlot, GridState, PinSide } from './types';

export const DEFAULT_COL_WIDTH = 160;
export const DEFAULT_MIN_WIDTH = 48;

export function getPath(obj: unknown, path: string): unknown {
  if (obj == null) return undefined;
  if (path.indexOf('.') === -1) return (obj as Record<string, unknown>)[path];
  let cur: unknown = obj;
  for (const part of path.split('.')) {
    if (cur == null) return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

export function setPath<T>(obj: T, path: string, value: unknown): T {
  const parts = path.split('.');
  const clone = (o: unknown) => (Array.isArray(o) ? [...o] : { ...(o as object) });
  const root = clone(obj) as Record<string, unknown>;
  let cur = root;
  for (let i = 0; i < parts.length - 1; i++) {
    const next = clone(cur[parts[i]] ?? {}) as Record<string, unknown>;
    cur[parts[i]] = next;
    cur = next;
  }
  cur[parts[parts.length - 1]] = value;
  return root as T;
}

const defaultFormat = (v: unknown): string => {
  if (v == null) return '';
  if (v instanceof Date) return v.toLocaleDateString();
  if (typeof v === 'number') return Number.isFinite(v) ? v.toLocaleString() : String(v);
  return String(v);
};

export function resolveColumns<T>(defs: ColumnDef<T>[], defaults: Partial<ColumnDef<T>> = {}, source?: () => readonly T[],
  functions?: () => FormulaFunctions | undefined): Column<T>[] {
  const seen = new Set<string>();
  const leaves: { raw:ColumnDef<T>; path:string[] }[] = [];
  function walk(items: ColumnDef<T>[], path:string[]) {
    for (const raw of items) {
      if (raw.children) walk(raw.children, [...path, raw.header ?? raw.groupId ?? raw.id ?? '']);
      else leaves.push({ raw, path:raw.headerGroup ? [...path,raw.headerGroup] : path });
    }
  }
  walk(defs, []);
  const resolved = leaves.map<Column<T>>(({raw,path}, index) => {
    const def = { ...defaults, ...raw } as ColumnDef<T>;
    const id = def.id ?? def.field ?? `col${index}`;
    if (seen.has(id)) throw new Error(`[helix] Duplicate column id "${id}"`);
    seen.add(id);
    const field = def.field;
    const getValue: (row: T) => unknown = def.valueGetter
      ? def.valueGetter
      : field
        ? field.indexOf('.') === -1
          ? (row) => (row as Record<string, unknown>)[field]
          : (row) => getPath(row, field)
        : () => undefined;
    const fmt = def.valueFormatter;
    const minWidth = def.minWidth ?? DEFAULT_MIN_WIDTH;
    const maxWidth = def.maxWidth ?? Infinity;
    return {
      id,
      index,
      headerPath: path,
      def,
      header: def.header ?? humanize(id),
      width: clamp(def.width ?? DEFAULT_COL_WIDTH, minWidth, maxWidth),
      minWidth,
      maxWidth,
      pinned: def.pinned ?? null,
      hidden: def.hidden ?? false,
      align: def.align ?? (def.type === 'number' ? 'right' : 'left'),
      sortable: def.sortable ?? true,
      resizable: def.resizable ?? true,
      filterable: def.filterable ?? true,
      getValue,
      format: fmt ? (v, row) => fmt(v, row) : (v) => defaultFormat(v),
    };
  });
  if (source && resolved.some(c => c.def.formula)) bindFormulas(resolved, source, functions);
  return resolved;
}

export function humanize(id: string): string {
  const s = id
    .replace(/[_.-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Applies user state (order, width, pin, hidden) and flex sizing, then
 * splits columns into left / center / right regions with offsets.
 */
export function computeLayout<T>(
  columns: Column<T>[],
  state: Pick<GridState, 'columnOrder' | 'columnWidths' | 'columnPinned' | 'columnHidden'>,
  viewportWidth: number,
): ColumnLayout<T> {
  const byId = new Map(columns.map((c) => [c.id, c]));
  const ordered: Column<T>[] = [];
  const used = new Set<string>();
  for (const id of state.columnOrder) {
    const c = byId.get(id);
    if (c && !used.has(id)) {
      ordered.push(c);
      used.add(id);
    }
  }
  for (const c of columns) if (!used.has(c.id)) ordered.push(c);

  const visible: Column<T>[] = [];
  for (const c of ordered) {
    const hidden = state.columnHidden[c.id] ?? c.hidden;
    if (hidden) continue;
    const pinned: PinSide | null = c.id in state.columnPinned ? state.columnPinned[c.id] : c.pinned;
    const userWidth = state.columnWidths[c.id];
    visible.push({ ...c, pinned, width: userWidth != null ? clamp(userWidth, c.minWidth, c.maxWidth) : c.width });
  }

  // Flex: columns without an explicit user width share leftover space.
  let fixed = 0;
  let flexTotal = 0;
  for (const c of visible) {
    const flex = state.columnWidths[c.id] == null ? (c.def.flex ?? 0) : 0;
    if (flex > 0) flexTotal += flex;
    else fixed += c.width;
  }
  if (flexTotal > 0) {
    let free = Math.max(0, viewportWidth - fixed);
    // Iteratively distribute, honoring min/max widths.
    const flexCols = visible.filter((c) => state.columnWidths[c.id] == null && (c.def.flex ?? 0) > 0);
    let remaining = flexCols;
    let remainingFlex = flexTotal;
    for (let pass = 0; pass < 4 && remaining.length; pass++) {
      const next: Column<T>[] = [];
      let consumed = 0;
      for (const c of remaining) {
        const share = (free * (c.def.flex ?? 0)) / remainingFlex;
        const w = clamp(Math.floor(share), c.minWidth, c.maxWidth);
        if (w !== Math.floor(share)) {
          c.width = w;
          consumed += w;
          remainingFlex -= c.def.flex ?? 0;
        } else next.push(c);
      }
      if (next.length === remaining.length) {
        for (const c of next) c.width = clamp(Math.floor((free * (c.def.flex ?? 0)) / remainingFlex), c.minWidth, c.maxWidth);
        break;
      }
      free -= consumed;
      remaining = next;
    }
  }

  const left: ColumnSlot<T>[] = [];
  const center: ColumnSlot<T>[] = [];
  const right: ColumnSlot<T>[] = [];
  let lw = 0;
  let cw = 0;
  let rw = 0;
  for (const c of visible) {
    if (c.pinned === 'left') {
      left.push({ column: c, left: lw, width: c.width });
      lw += c.width;
    } else if (c.pinned === 'right') {
      right.push({ column: c, left: rw, width: c.width });
      rw += c.width;
    } else {
      center.push({ column: c, left: cw, width: c.width });
      cw += c.width;
    }
  }
  return {
    left,
    center,
    right,
    leftWidth: lw,
    centerWidth: cw,
    rightWidth: rw,
    totalWidth: lw + cw + rw,
    ordered: [...left.map((s) => s.column), ...center.map((s) => s.column), ...right.map((s) => s.column)],
  };
}

/** Header bands follow the displayed order. A pin boundary splits a group. */
export function headerBands<T>(layout: ColumnLayout<T>) {
  const depth = layout.ordered.reduce((max,col)=>Math.max(max,col.headerPath?.length ?? 0),0);
  return Array.from({length:depth}, (_, level) =>
    (['left','center','right'] as const).map(side => {
      const slots = layout[side];
      const cells = [];
      for (let i=0; i<slots.length;) {
        const {column,left}=slots[i];
        const label=column.headerPath?.[level];
        let next=i+1;
        while (label && next<slots.length &&
          column.headerPath!.slice(0,level+1).every((name,k)=>slots[next].column.headerPath?.[k]===name)) next++;
        const last=slots[next-1];
        cells.push({label, left, width:last.left+last.width-left, span:next-i});
        i=next;
      }
      return {side, width:layout[`${side}Width`], cells};
    }));
}
