import { computeLayout, resolveColumns, setPath } from './columns';
import { RowModel, filterRows, groupRows, sortRows } from './rowModel';
import { Store, memo } from './store';
import type {
  CellPosition,
  CellRange,
  Column,
  ColumnDef,
  ColumnFilter,
  ColumnLayout,
  DisplayRow,
  GridOptions,
  GridState,
  PinSide,
  RowId,
  SortDirection,
  SortItem,
} from './types';

export interface GridSnapshot<T> extends GridState {
  data: readonly T[];
  columns: Column<T>[];
}

export interface CellValueChange<T> {
  row: T;
  rowId: RowId;
  sourceIndex: number;
  column: Column<T>;
  oldValue: unknown;
  newValue: unknown;
  /** The row with the change applied (immutable update). */
  newRow: T;
}

export interface GridCallbacks<T> {
  onCellValueChange?: (change: CellValueChange<T>) => void;
  onStateChange?: (state: GridState) => void;
}

export const initialGridState = (): GridState => ({
  sort: [],
  filters: {},
  quickFilter: '',
  groupBy: [],
  collapsedGroups: new Set(),
  selectedRows: new Set(),
  focusedCell: null,
  selection: null,
  columnOrder: [],
  columnWidths: {},
  columnPinned: {},
  columnHidden: {},
  editing: null,
});

const defaultGetId = (_row: unknown, index: number): RowId => index;

/**
 * Framework-agnostic grid engine. Holds state in a single store and derives
 * the row model and column layout lazily through memoized pipeline stages:
 * filter → sort → group. Each stage recomputes only when its inputs change.
 */
export class Grid<T = any> {
  readonly store: Store<GridSnapshot<T>>;
  rowHeight: number;
  headerHeight: number;
  callbacks: GridCallbacks<T> = {};
  private getRowId: (row: T, index: number) => RowId;
  private defaultColumn: Partial<ColumnDef<T>>;
  private columnDefs: ColumnDef<T>[];
  private quickTextCache = new WeakMap<object, string>();
  private quickTextColumns: Column<T>[] | null = null;

  constructor(options: GridOptions<T>) {
    this.rowHeight = options.rowHeight ?? 36;
    this.headerHeight = options.headerHeight ?? 40;
    this.getRowId = options.getRowId ?? defaultGetId;
    this.defaultColumn = options.defaultColumn ?? {};
    this.columnDefs = options.columns;
    this.store = new Store<GridSnapshot<T>>({
      ...initialGridState(),
      ...options.initialState,
      data: options.data,
      columns: resolveColumns(options.columns, this.defaultColumn),
    });
    this.store.subscribe(() => this.callbacks.onStateChange?.(this.getState()));
  }

  get state(): GridSnapshot<T> {
    return this.store.get();
  }

  getState(): GridState {
    const { data: _d, columns: _c, ...rest } = this.state;
    return rest;
  }

  /* ---------------- inputs ---------------- */

  setData(data: readonly T[]): void {
    if (data === this.state.data) return;
    this.store.set({ data });
  }

  setColumns(defs: ColumnDef<T>[]): void {
    if (defs === this.columnDefs) return;
    this.columnDefs = defs;
    this.store.set({ columns: resolveColumns(defs, this.defaultColumn) });
  }

  setGetRowId(fn: ((row: T, index: number) => RowId) | undefined): void {
    this.getRowId = fn ?? defaultGetId;
  }

  /* ---------------- derived ---------------- */

  private quickText = (row: T): string => {
    const cols = this.state.columns;
    if (cols !== this.quickTextColumns) {
      this.quickTextCache = new WeakMap();
      this.quickTextColumns = cols;
    }
    const key = row as unknown as object;
    const cacheable = typeof row === 'object' && row !== null;
    if (cacheable) {
      const hit = this.quickTextCache.get(key);
      if (hit !== undefined) return hit;
    }
    let s = '';
    for (const c of cols) if (!c.hidden) s += c.format(c.getValue(row), row).toLowerCase() + '\u0001';
    if (cacheable) this.quickTextCache.set(key, s);
    return s;
  };

  private filtered = memo((data: readonly T[], cols: Column<T>[], filters: GridState['filters'], qf: string) =>
    filterRows(data, cols, filters, qf, this.quickText),
  );

  private sorted = memo((data: readonly T[], idx: Int32Array, cols: Column<T>[], sort: SortItem[]) =>
    sortRows(data, idx, cols, sort),
  );

  private model = memo(
    (
      data: readonly T[],
      idx: Int32Array,
      cols: Column<T>[],
      groupBy: string[],
      collapsed: ReadonlySet<string>,
      getId: (row: T, i: number) => RowId,
    ) => {
      if (groupBy.length) {
        const entries = groupRows(data, idx, cols, groupBy, collapsed);
        return new RowModel(data, getId, null, entries, groupBy.length);
      }
      return new RowModel(data, getId, idx, null, 0);
    },
  );

  getRowModel(): RowModel<T> {
    const s = this.state;
    const f = this.filtered(s.data, s.columns, s.filters, s.quickFilter);
    const sorted = this.sorted(s.data, f, s.columns, s.sort);
    return this.model(s.data, sorted, s.columns, s.groupBy, s.collapsedGroups, this.getRowId);
  }

  private layoutMemo = memo(
    (
      cols: Column<T>[],
      order: string[],
      widths: Record<string, number>,
      pinned: Record<string, PinSide | null>,
      hidden: Record<string, boolean>,
      viewportWidth: number,
    ) => computeLayout(cols, { columnOrder: order, columnWidths: widths, columnPinned: pinned, columnHidden: hidden }, viewportWidth),
  );

  getLayout(viewportWidth: number): ColumnLayout<T> {
    const s = this.state;
    return this.layoutMemo(s.columns, s.columnOrder, s.columnWidths, s.columnPinned, s.columnHidden, viewportWidth);
  }

  getColumn(id: string): Column<T> | undefined {
    return this.state.columns.find((c) => c.id === id);
  }

  getRowCount(): number {
    return this.getRowModel().count;
  }

  /* ---------------- sorting ---------------- */

  getSortDirection(colId: string): SortDirection | null {
    return this.state.sort.find((s) => s.colId === colId)?.dir ?? null;
  }

  /** Cycles asc → desc → none. With `multi`, adds to the existing sort. */
  toggleSort(colId: string, multi = false): void {
    const current = this.state.sort;
    const existing = current.find((s) => s.colId === colId);
    const nextDir: SortDirection | null = !existing ? 'asc' : existing.dir === 'asc' ? 'desc' : null;
    let sort: SortItem[];
    if (multi) {
      sort = current.filter((s) => s.colId !== colId);
      if (nextDir) {
        if (existing) sort = current.map((s) => (s.colId === colId ? { colId, dir: nextDir } : s));
        else sort.push({ colId, dir: nextDir });
      }
    } else {
      sort = nextDir ? [{ colId, dir: nextDir }] : [];
    }
    this.store.set({ sort });
  }

  setSort(sort: SortItem[]): void {
    this.store.set({ sort });
  }

  /* ---------------- filtering ---------------- */

  setFilter(colId: string, filter: ColumnFilter | null): void {
    const filters = { ...this.state.filters };
    if (filter) filters[colId] = filter;
    else delete filters[colId];
    this.store.set({ filters, focusedCell: null, selection: null });
  }

  setQuickFilter(text: string): void {
    this.store.set({ quickFilter: text, focusedCell: null, selection: null });
  }

  /** Distinct values of a column, for set filters. Capped for safety. */
  getDistinctValues(colId: string, limit = 1000): unknown[] {
    const col = this.getColumn(colId);
    if (!col) return [];
    const seen = new Set<unknown>();
    for (const row of this.state.data) {
      seen.add(col.getValue(row));
      if (seen.size >= limit) break;
    }
    return [...seen];
  }

  /* ---------------- grouping ---------------- */

  setGroupBy(groupBy: string[]): void {
    this.store.set({ groupBy, collapsedGroups: new Set(), focusedCell: null, selection: null });
  }

  toggleGroup(groupId: string): void {
    const next = new Set(this.state.collapsedGroups);
    if (next.has(groupId)) next.delete(groupId);
    else next.add(groupId);
    this.store.set({ collapsedGroups: next });
  }

  /* ---------------- columns ---------------- */

  setColumnWidth(colId: string, width: number): void {
    const col = this.getColumn(colId);
    if (!col) return;
    const w = Math.round(Math.min(col.maxWidth, Math.max(col.minWidth, width)));
    if (this.state.columnWidths[colId] === w) return;
    this.store.set({ columnWidths: { ...this.state.columnWidths, [colId]: w } });
  }

  pinColumn(colId: string, side: PinSide | null): void {
    this.store.set({ columnPinned: { ...this.state.columnPinned, [colId]: side } });
  }

  setColumnHidden(colId: string, hidden: boolean): void {
    this.store.set({ columnHidden: { ...this.state.columnHidden, [colId]: hidden } });
  }

  /** Moves a column before `beforeId` (or to the end when null). */
  moveColumn(colId: string, beforeId: string | null): void {
    const ids = this.currentOrder().filter((id) => id !== colId);
    const at = beforeId == null ? ids.length : ids.indexOf(beforeId);
    ids.splice(at < 0 ? ids.length : at, 0, colId);
    this.store.set({ columnOrder: ids });
  }

  private currentOrder(): string[] {
    const s = this.state;
    const known = new Set(s.columns.map((c) => c.id));
    const order = s.columnOrder.filter((id) => known.has(id));
    for (const c of s.columns) if (!order.includes(c.id)) order.push(c.id);
    return order;
  }

  /* ---------------- row selection ---------------- */

  isRowSelected(id: RowId): boolean {
    return this.state.selectedRows.has(id);
  }

  /** `toggle` flips one row, `single` replaces the selection, `range` extends from the anchor. */
  selectRow(id: RowId, mode: 'toggle' | 'single' | 'range' = 'toggle'): void {
    const prev = this.state.selectedRows;
    let next: Set<RowId>;
    if (mode === 'single') next = new Set([id]);
    else if (mode === 'range' && this.selectionAnchor != null) {
      const model = this.getRowModel();
      const a = model.indexOfId(this.selectionAnchor);
      const b = model.indexOfId(id);
      next = new Set(prev);
      if (a >= 0 && b >= 0) {
        for (let i = Math.min(a, b); i <= Math.max(a, b); i++) {
          const r = model.get(i)!;
          if (r.kind === 'data') next.add(r.id);
        }
      }
      this.store.set({ selectedRows: next });
      return;
    } else {
      next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
    }
    this.selectionAnchor = id;
    this.store.set({ selectedRows: next });
  }

  private selectionAnchor: RowId | null = null;

  selectAll(): void {
    this.store.set({ selectedRows: new Set(this.getRowModel().dataIds()) });
  }

  clearRowSelection(): void {
    if (this.state.selectedRows.size) this.store.set({ selectedRows: new Set() });
  }

  /** 'all' | 'some' | 'none' for the header checkbox. */
  getSelectAllState(): 'all' | 'some' | 'none' {
    const sel = this.state.selectedRows;
    if (!sel.size) return 'none';
    const count = this.getRowModel().dataIds().length;
    return sel.size >= count ? 'all' : 'some';
  }

  getSelectedRows(): T[] {
    const sel = this.state.selectedRows;
    const out: T[] = [];
    this.state.data.forEach((row, i) => {
      if (sel.has(this.getRowId(row, i))) out.push(row);
    });
    return out;
  }

  /* ---------------- cell focus & range ---------------- */

  setFocusedCell(pos: CellPosition | null, extend = false): void {
    if (!pos) {
      this.store.set({ focusedCell: null, selection: null });
      return;
    }
    const clamped = this.clampCell(pos);
    if (extend && this.state.selection) {
      this.store.set({ focusedCell: clamped, selection: { start: this.state.selection.start, end: clamped } });
    } else {
      this.store.set({ focusedCell: clamped, selection: { start: clamped, end: clamped } });
    }
  }

  moveFocus(dRow: number, dCol: number, extend = false, viewportWidth = 0): void {
    const cur = this.state.focusedCell ?? { row: 0, col: 0 };
    const base = extend && this.state.selection ? this.state.selection.end : cur;
    const next = this.clampCell({ row: base.row + dRow, col: base.col + dCol }, viewportWidth);
    if (extend && this.state.selection) {
      this.store.set({ selection: { start: this.state.selection.start, end: next } });
    } else {
      this.store.set({ focusedCell: next, selection: { start: next, end: next } });
    }
  }

  private clampCell(pos: CellPosition, viewportWidth = 0): CellPosition {
    const rows = this.getRowCount();
    const cols = this.getLayout(viewportWidth).ordered.length;
    return {
      row: Math.max(0, Math.min(rows - 1, pos.row)),
      col: Math.max(0, Math.min(cols - 1, pos.col)),
    };
  }

  static normalizeRange(r: CellRange): CellRange {
    return {
      start: { row: Math.min(r.start.row, r.end.row), col: Math.min(r.start.col, r.end.col) },
      end: { row: Math.max(r.start.row, r.end.row), col: Math.max(r.start.col, r.end.col) },
    };
  }

  /** Copies the selected range as TSV (Excel/Sheets compatible). */
  getSelectionText(viewportWidth = 0): string {
    const sel = this.state.selection;
    if (!sel) return '';
    const { start, end } = Grid.normalizeRange(sel);
    const model = this.getRowModel();
    const cols = this.getLayout(viewportWidth).ordered;
    const lines: string[] = [];
    for (let r = start.row; r <= end.row; r++) {
      const row = model.get(r);
      if (!row) continue;
      const cells: string[] = [];
      for (let c = start.col; c <= end.col; c++) {
        const col = cols[c];
        if (!col) continue;
        cells.push(row.kind === 'data' ? col.format(col.getValue(row.data), row.data) : c === start.col ? String(row.value) : '');
      }
      lines.push(cells.map((s) => (/[\t\n"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)).join('\t'));
    }
    return lines.join('\n');
  }

  /* ---------------- editing ---------------- */

  isEditable(row: DisplayRow<T>, col: Column<T>): boolean {
    if (row.kind !== 'data') return false;
    const e = col.def.editable;
    return typeof e === 'function' ? e(row.data) : !!e;
  }

  startEditing(pos: CellPosition, viewportWidth = 0): boolean {
    const row = this.getRowModel().get(pos.row);
    const col = this.getLayout(viewportWidth).ordered[pos.col];
    if (!row || !col || !this.isEditable(row, col)) return false;
    this.store.set({ editing: pos, focusedCell: pos, selection: { start: pos, end: pos } });
    return true;
  }

  stopEditing(): void {
    if (this.state.editing) this.store.set({ editing: null });
  }

  /**
   * Applies a parsed value to a cell. The grid does not own the data: it
   * emits `onCellValueChange` with an immutably updated row. When no
   * handler is registered, it replaces the row in its own data array.
   */
  commitEdit(pos: CellPosition, text: string, viewportWidth = 0): void {
    const model = this.getRowModel();
    const row = model.get(pos.row);
    const col = this.getLayout(viewportWidth).ordered[pos.col];
    this.stopEditing();
    if (!row || row.kind !== 'data' || !col) return;
    const def = col.def;
    const oldValue = col.getValue(row.data);
    let newValue: unknown = def.valueParser ? def.valueParser(text, row.data) : text;
    if (!def.valueParser && (def.type === 'number' || typeof oldValue === 'number')) {
      const n = Number(text.replace(/[,\s]/g, ''));
      newValue = text.trim() === '' ? null : Number.isNaN(n) ? oldValue : n;
    }
    if (Object.is(newValue, oldValue)) return;
    const newRow = def.valueSetter
      ? def.valueSetter(row.data, newValue)
      : def.field
        ? setPath(row.data, def.field, newValue)
        : row.data;
    const change: CellValueChange<T> = { row: row.data, rowId: row.id, sourceIndex: row.sourceIndex, column: col, oldValue, newValue, newRow };
    if (this.callbacks.onCellValueChange) this.callbacks.onCellValueChange(change);
    else {
      const data = this.state.data.slice();
      data[row.sourceIndex] = newRow;
      this.store.set({ data });
    }
  }
}

export function createGrid<T>(options: GridOptions<T>): Grid<T> {
  return new Grid(options);
}
