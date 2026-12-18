import { shiftFormula, type FormulaFunctions } from './formula';
import { containsCell, subtractRange } from './ranges';
import { pivotRows } from './pivot';
import { computeLayout, resolveColumns, setPath } from './columns';
import { RowModel, filterRows, groupRows, sortRows } from './rowModel';
import { Store, memo } from './store';
import { GridRowFeatures } from './rowFeatures';
import type { RowMove } from './tree';
import { applyValueColumns, seedValueColumns } from './columnTools';
import { applyColumnState, getColumnState, getFilterState, getHelixState, setFilterState, setHelixState } from './state';
import type { ApplyColumnStateOptions, ColumnState, HelixState } from './state';
import type {
  CellPosition,
  CellRange,
  Column,
  ColumnDef,
  ColumnFilter,
  ColumnLayout,
  DataRow,
  DisplayRow,
  GridOptions,
  GridState,
  PinSide,
  RowId,
  SortDirection,
  SortItem,
  ValueColumn,
  FilterModel,
} from './types';

interface ViewportBinding {
  read(): NonNullable<HelixState['scroll']>;
  restore(position: NonNullable<HelixState['scroll']>): void;
}

export interface GridSnapshot<T> extends GridState {
  projection?: import('./server').Projection<T>;
  data: readonly T[];
  columns: Column<T>[];
  /** Measured heights of auto-sized detail panels. */
  detailHeights: ReadonlyMap<RowId, number>;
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
  /** A single cell edit. Also receives each change of a batch when `onCellValuesChange` is not set. */
  onCellValueChange?: (change: CellValueChange<T>) => void;
  /**
   * A batch of changes (paste, clear, fill, undo/redo). Changes to the same
   * row are chained: apply them in order, e.g. `data[c.sourceIndex] = c.newRow`.
   */
  onCellValuesChange?: (changes: CellValueChange<T>[]) => void;
  onStateChange?: (state: GridState) => void;
  /** Managed row dragging, flat data: the ids of all rows in their new order. */
  onRowOrderChange?: (ids: RowId[]) => void;
  /** Managed row dragging, tree data: a row moved to a new parent or position. */
  onRowMove?: (move: RowMove) => void;
}

export const initialGridState = (): GridState => ({
  sort: [],
  filters: {},
  quickFilter: '',
  groupBy: [],
  collapsedGroups: new Set(),
  selectedRows: new Set(),
  focusedCell: null,
  extraRanges: undefined, selection: null,
  columnOrder: [],
  columnWidths: {},
  columnPinned: {},
  columnHidden: {},
  editing: null,
  treeExpansion: { depth: 0, toggled: new Set() },
  expandedDetails: new Set(),
  pivotMode: false,
  pivotColumns: [],
  valueColumns: [],
});

const defaultGetId = (_row: unknown, index: number): RowId => index;

/**
 * Framework-agnostic grid engine. Holds state in a single store and derives
 * the row model and column layout lazily through memoized pipeline stages:
 * filter → sort → group. Each stage recomputes only when its inputs change.
 */
export class Grid<T = any> extends GridRowFeatures<T> {
  readonly store: Store<GridSnapshot<T>>;
  rowHeight: number;
  headerHeight: number;
  callbacks: GridCallbacks<T> = {};
  protected getRowId: (row: T, index: number) => RowId;
  clipboard?: GridOptions<T>['clipboard'];
  readonly groupDisplayType: NonNullable<GridOptions<T>['groupDisplayType']>;
  private readonly groupTotalRow?: 'top' | 'bottom';
  private readonly grandTotalRow?: 'top' | 'bottom';
  private readonly groupDefaultExpanded: number;
  private readonly isGroupOpenByDefault: GridOptions<T>['isGroupOpenByDefault'];
  private defaultColumn: Partial<ColumnDef<T>>;
  private columnDefs: ColumnDef<T>[];
  private quickTextCache = new WeakMap<object, string>();
  private quickTextColumns: Column<T>[] | null = null;

  constructor(options: GridOptions<T>) {
    super(options);
    this.groupDefaultExpanded = options.groupDefaultExpanded ?? -1;
    this.hideGroupedColumns = !!options.hideGroupedColumns;
    this.columnSelection = !!options.columnSelection;
    this.formulaFunctions = options.formulaFunctions;
    this.editType = options.editType ?? 'cell';
    this.clipboard = options.clipboard;
    this.groupDisplayType = options.groupDisplayType ?? 'groupRows';
    this.groupTotalRow = options.groupTotalRow;
    this.grandTotalRow = options.grandTotalRow;
    this.isGroupOpenByDefault = options.isGroupOpenByDefault;
    this.rowHeight = options.rowHeight ?? 36;
    this.headerHeight = options.headerHeight ?? 40;
    this.getRowId = options.getRowId ?? defaultGetId;
    this.defaultColumn = options.defaultColumn ?? {};
    this.columnDefs = options.columns;
    const columns = this.refreshColumns();
    this.valueColumnsTouched = options.initialState?.valueColumns != null;
    this.store = new Store<GridSnapshot<T>>({
      ...initialGridState(),
      treeExpansion: { depth: options.treeData?.defaultExpanded ?? 0, toggled: new Set() },
      ...options.initialState,
      valueColumns: options.initialState?.valueColumns ?? seedValueColumns(columns),
      data: options.data,
      columns,
      detailHeights: new Map(),
    });
    let previous = options.data;
    this.store.subscribe(() => {
      if (previous !== this.state.data) {
        previous = this.state.data;
        // External data replacement supersedes a draft, including a new remote page.
        if (this.batch && this.batch.draft !== previous) this.batch = undefined;
        if (this.state.columns.some(c => c.def.formula)) this.quickTextCache = new WeakMap();
      }
      this.callbacks.onStateChange?.(this.getGridState());
    });
  }

  /** True once value columns were set explicitly; until then they follow `ColumnDef.aggregate`. */
  /** @internal */
  valueColumnsTouched: boolean;

  get state(): GridSnapshot<T> {
    return this.store.get();
  }

  /** Live state without `data` and `columns` (contains Sets; not JSON-serializable). */
  getGridState(): GridState {
    const { data: _d, columns: _c, detailHeights: _h, projection: _p, ...rest } = this.state;
    return rest;
  }

  /* ---------------- persistence (see state.ts) ---------------- */

  private viewport?: ViewportBinding;

  /** Renderer bridge. Reading position on demand avoids store updates while scrolling. */
  bindViewport(viewport: ViewportBinding): () => void {
    this.viewport = viewport;
    return () => { if (this.viewport === viewport) this.viewport = undefined; };
  }

  /** JSON-serializable snapshot of the user-facing state. Round-trips through `setState`. */
  getState(): HelixState {
    const state = getHelixState(this);
    if (this.viewport) state.scroll = this.viewport.read();
    return state;
  }

  setState(state: Partial<HelixState>): void {
    if (!state) return;
    setHelixState(this, state);
    const valid = (p: CellPosition) => p && Number.isSafeInteger(p.row) && Number.isSafeInteger(p.col);
    if (Array.isArray(state.cellRanges)) {
      const ranges = state.cellRanges.filter(r => r && valid(r.start) && valid(r.end));
      this.setCellRanges(ranges);
      // Preserve the anchor and direction of the active range for Shift+Arrow.
      const last = ranges.at(-1);
      if (last && this.state.selection) {
        this.store.set({selection:{start:this.clampCell(last.start),end:this.clampCell(last.end)}});
      }
    }
    if (state.focusedCell === null) this.store.set({focusedCell:null});
    else if (state.focusedCell && valid(state.focusedCell) && this.getRowCount() && this.getLayout(0).ordered.length) {
      this.store.set({focusedCell:this.clampCell(state.focusedCell)});
    }
    const scroll = state.scroll;
    if (scroll && Number.isFinite(scroll.top) && Number.isFinite(scroll.left)) {
      this.viewport?.restore({top:Math.max(0,scroll.top),left:Math.max(0,scroll.left)});
    }
  }

  getColumnState(): ColumnState[] {
    return getColumnState(this);
  }

  applyColumnState(state: Partial<ColumnState>[], options?: ApplyColumnStateOptions): void {
    applyColumnState(this, state, options);
  }

  /** Filter model without non-serializable `custom` predicates. */
  getFilterState(): FilterModel {
    return getFilterState(this);
  }

  /** Replaces all column filters. */
  setFilterState(model: FilterModel): void {
    setFilterState(this, model);
  }

  /* ---------------- inputs ---------------- */

  setData(data: readonly T[]): void {
    if (data === this.state.data) return;
    this.store.set({ data });
  }

  setColumns(defs: ColumnDef<T>[]): void {
    if (defs === this.columnDefs) return;
    this.columnDefs = defs;
    const columns = this.refreshColumns();
    this.store.set(this.valueColumnsTouched ? { columns } : { columns, valueColumns: seedValueColumns(columns) });
  }

  /** The column definitions as passed in (may contain column groups). */
  getColumnDefs(): ColumnDef<T>[] {
    return this.columnDefs;
  }

  protected refreshColumns(): Column<T>[] {
    return resolveColumns(this.featureColumns(this.columnDefs), this.defaultColumn, () => this.state.data, () => this.formulaFunctions);
  }

  setGetRowId(fn: ((row: T, index: number) => RowId) | undefined): void {
    this.getRowId = fn ?? defaultGetId;
  }

  /* ---------------- derived ---------------- */

  protected quickText = (row: T): string => {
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
      opened: ReadonlySet<string> | undefined,
      depth: number | null | undefined,
      getId: (row: T, i: number) => RowId,
    ) => {
      if (groupBy.length) {
        const entries = groupRows(data, idx, cols, groupBy, collapsed, opened,
          depth ?? this.groupDefaultExpanded, depth == null ? this.isGroupOpenByDefault : undefined,
          this.groupTotalRow, this.grandTotalRow);
        return new RowModel(data, getId, null, entries, groupBy.length, idx.length);
      }
      return new RowModel(data, getId, idx, null, 0);
    },
  );

  remoteData = false;
  private remoteIndices = memo((data: readonly T[]) => Int32Array.from(data, (_, i) => i));
  private pivot = memo(pivotRows<T>);
  private pivotTotals = false;
  getPivotTotals() { return this.pivotTotals; }

  private project = memo((data: readonly T[], projection: import('./server').Projection<T>, getId: (row:T, index:number) => RowId) => {
    const model = new RowModel(data, getId, null, projection.entries, projection.leafDepth);
    return { model, pivot: projection.pivotColumns ? {
      model, columns: resolveColumns(projection.pivotColumns), overflow: false as const,
      drillDown: (_rowId: string, _colId: string): T[] => {
        throw new Error('Remote drill-through requires source records on the server');
      },
    } : null };
  });

  setPivotTotals(enabled: boolean): void {
    if (this.pivotTotals === enabled) return;
    this.pivotTotals = enabled;
    this.store.set({ pivotColumns: [...this.state.pivotColumns] });
  }


  getPivotResult() {
    const s = this.state;
    if (this.remoteData && s.projection) return this.project(s.data, s.projection, this.getRowId).pivot;
    if (this.remoteData || this.treeData || !s.pivotMode || !s.pivotColumns.length || !s.valueColumns.length) return null;
    return this.pivot(s.data, this.filtered(s.data, s.columns, s.filters, s.quickFilter),
      this.aggColumns(s.columns, s.valueColumns), s.groupBy, s.pivotColumns, s.sort, this.pivotTotals);
  }

  /** Rows shown on screen: the current page when client-side pagination is on. */
  getRowModel(): RowModel<T> {
    const full = this.getFullRowModel();
    const size = this.getPageSize();
    if (!size) return full;
    return this.pageMemo(full, size, this.getPage());
  }

  private pageMemo = memo((full: RowModel<T>, size: number, page: number) => {
    const p = Math.min(page, Math.max(0, Math.ceil(full.count / size) - 1));
    return full.slice(p * size, (p + 1) * size);
  });

  /* ---------------- pagination ---------------- */

  /** Rows per page, or 0 when pagination is off. Remote data sources page themselves. */
  getPageSize(): number {
    const size = this.state.pageSize ?? 0;
    return this.remoteData || !(size > 0) ? 0 : Math.floor(size);
  }

  setPageSize(pageSize: number): void {
    const size = pageSize > 0 ? Math.floor(pageSize) : 0;
    if (size === (this.state.pageSize ?? 0)) return;
    // Keep the first row of the current page visible.
    const first = this.getPage() * this.getPageSize();
    this.store.set({ pageSize: size, page: size ? Math.floor(first / size) : 0, focusedCell: null, extraRanges: undefined, selection: null, editing: null });
  }

  /** Number of pages; 1 when pagination is off or there are no rows. */
  getPageCount(): number {
    const size = this.getPageSize();
    return size ? Math.max(1, Math.ceil(this.getFullRowModel().count / size)) : 1;
  }

  /** Current zero-based page, clamped to the last page. */
  getPage(): number {
    const page = Math.max(0, Math.floor(this.state.page ?? 0));
    return this.getPageSize() ? Math.min(page, this.getPageCount() - 1) : 0;
  }

  setPage(page: number): void {
    const next = Math.max(0, Math.min(Math.floor(page), this.getPageCount() - 1));
    if (next === this.getPage() && next === (this.state.page ?? 0)) return;
    this.store.set({ page: next, focusedCell: null, extraRanges: undefined, selection: null, editing: null });
  }

  /** Display index of the first row on the current page, within the full model. */
  getPageOffset(): number {
    return this.getPage() * this.getPageSize();
  }

  /** All rows after filter, sort and grouping, ignoring pagination. */
  getFullRowModel(): RowModel<T> {
    if (this.remoteData && this.state.projection)
      return this.project(this.state.data, this.state.projection, this.getRowId).model;
    if (this.treeData) return this.getTreeRowModel()!;
    const s = this.state;
    const pivot = this.getPivotResult();
    if (pivot && !pivot.overflow) return pivot.model;
    const sorted = this.remoteData ? this.remoteIndices(s.data)
      : this.sorted(s.data, this.filtered(s.data, s.columns, s.filters, s.quickFilter), s.columns, s.sort);
    return this.model(s.data, sorted, this.aggColumns(s.columns, s.valueColumns), s.groupBy, s.collapsedGroups, s.expandedGroups, s.groupExpansionDepth, this.getRowId);
  }

  /** Columns with `def.aggregate` taken from the value columns. */
  protected aggColumns = memo((cols: Column<T>[], values: ValueColumn[]) => applyValueColumns(cols, values));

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

  private groupLayout = memo((columns:Column<T>[], groups:string[], order:string[]) => {
    const headers = this.groupDisplayType === 'singleColumn' ? ['Group']
      : groups.map(id => columns.find(c => c.id === id)?.header ?? id);
    const labels = resolveColumns<T>(headers.map((header,depth) => ({
      id: '__hx_group_' + depth, header, width: 190, sortable:false, filterable:false, resizable:false,
    })));
    return {columns:[...labels,...columns],order:[...labels.map(c => c.id),...order]};
  });

  groupLabelColumn(depth:number): string | null {
    if (this.groupDisplayType === 'groupRows' || this.isTreeData() || this.getPivotResult()) return null;
    return '__hx_group_' + (this.groupDisplayType === 'singleColumn' ? 0 : depth);
  }

  getLayout(viewportWidth: number): ColumnLayout<T> {
    const s = this.state;
    const pivot = this.getPivotResult();
    const hidden = this.hideGroupedColumns && !pivot ? this.groupedHidden(s.columnHidden, s.groupBy) : s.columnHidden;
    if (s.groupBy.length && this.groupLabelColumn(0)) {
      const group = this.groupLayout(s.columns,s.groupBy,s.columnOrder);
      return this.layoutMemo(group.columns,group.order,s.columnWidths,s.columnPinned,hidden,viewportWidth);
    }
    return this.layoutMemo(pivot && !pivot.overflow ? pivot.columns : s.columns, s.columnOrder, s.columnWidths, s.columnPinned, hidden, viewportWidth);
  }

  /** Hide columns while rows are grouped by them. */
  hideGroupedColumns: boolean;
  /** `'fullRow'` edits all editable cells of a row together. */
  editType: 'cell' | 'fullRow';
  /** Custom functions for formulas, looked up by case-insensitive name when a formula runs. */
  formulaFunctions?: FormulaFunctions;
  /** Header clicks select whole columns instead of sorting. */
  columnSelection: boolean;
  private columnAnchor = 0;

  /**
   * Selects every row of the column at display index `col`. `'extend'` selects
   * the columns from the last selected column to this one, `'add'` keeps the
   * existing ranges.
   */
  selectColumn(col: number, mode: 'replace' | 'extend' | 'add' = 'replace'): void {
    const last = this.getRowCount() - 1;
    if (last < 0) return;
    const from = mode === 'extend' ? this.columnAnchor : col;
    if (mode !== 'extend') this.columnAnchor = col;
    const range: CellRange = { start: { row: 0, col: from }, end: { row: last, col } };
    const keep = mode === 'add' ? this.getCellRanges() : mode === 'extend' ? this.getCellRanges().slice(0, -1) : [];
    this.setCellRanges([...keep, range]);
    this.store.set({ focusedCell: { row: this.state.focusedCell?.row ?? 0, col } });
  }

  /** User visibility plus grouped columns; user choices are not changed. */
  private groupedHidden = memo((hidden: Record<string, boolean>, groupBy: string[]) => {
    if (!groupBy.length || this.isTreeData()) return hidden;
    const next = { ...hidden };
    for (const id of groupBy) next[id] = true;
    return next;
  });

  getColumn(id: string): Column<T> | undefined {
    return this.state.columns.find((c) => c.id === id) ?? this.getPivotResult()?.columns?.find(c => c.id === id);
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
    this.store.set({ filters, page: 0, focusedCell: null, extraRanges: undefined, selection: null });
  }

  setQuickFilter(text: string): void {
    if (this.state.quickFilter === text) return;
    this.store.set({ quickFilter: text, page: 0, focusedCell: null, extraRanges: undefined, selection: null });
  }

  /** Distinct values of a column, for set filters. Capped for safety. */
  getDistinctValues(colId: string, limit = 1000): unknown[] {
    const col = this.getColumn(colId);
    if (!col) return [];
    const seen = new Set<unknown>();
    for (const row of this.sourceRows()) {
      seen.add(col.getValue(row));
      if (seen.size >= limit) break;
    }
    return [...seen];
  }

  /* ---------------- grouping ---------------- */

  setGroupBy(groupBy: string[]): void {
    if (groupBy.length === this.state.groupBy.length && groupBy.every((id,i) => this.state.groupBy[i] === id)) return;
    this.store.set({ groupBy, page: 0, collapsedGroups: new Set(), expandedGroups: undefined, groupExpansionDepth: null, focusedCell: null, extraRanges: undefined, selection: null });
  }

  /* ---------------- pivot & values ---------------- */

  setPivotMode(pivotMode: boolean): void {
    this.store.set({ pivotMode });
  }

  setPivotColumns(pivotColumns: string[]): void {
    this.store.set({ pivotColumns });
  }

  setValueColumns(valueColumns: ValueColumn[]): void {
    this.valueColumnsTouched = true;
    this.store.set({ valueColumns });
  }

  toggleGroup(groupId: string): void {
    if (this.treeData) return this.toggleTreeRow(groupId);
    if (groupId.startsWith('__hx_total:')) return;
    const next = new Set(this.state.collapsedGroups);
    const depth = this.state.groupExpansionDepth;
    if (!this.state.projection && ((depth ?? this.groupDefaultExpanded) >= 0 ||
        (depth == null && this.isGroupOpenByDefault) || this.state.expandedGroups?.size)) {
      const opened = new Set(this.state.expandedGroups);
      const model = this.getRowModel();
      for (let i = 0; i < model.count; i++) {
        if (model.sourceIndex(i) >= 0) continue;
        const group = model.get(i);
        if (group?.kind !== 'group' || group.id !== groupId) continue;
        if (group.expanded) { next.add(groupId); opened.delete(groupId); }
        else { next.delete(groupId); opened.add(groupId); }
        this.store.set({ collapsedGroups: next, expandedGroups: opened });
        return;
      }
      return;
    }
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
    this.store.set({ selectedRows: new Set(this.getFullRowModel().dataIds()) });
  }

  clearRowSelection(): void {
    if (this.state.selectedRows.size) this.store.set({ selectedRows: new Set() });
  }

  /** 'all' | 'some' | 'none' for the header checkbox. */
  getSelectAllState(): 'all' | 'some' | 'none' {
    const sel = this.state.selectedRows;
    if (!sel.size) return 'none';
    const ids = this.getFullRowModel().dataIds();
    let hit = 0;
    for (const id of ids) if (sel.has(id)) hit++;
    return hit === 0 ? 'none' : hit === ids.length ? 'all' : 'some';
  }

  getSelectedRows(): T[] {
    const sel = this.state.selectedRows;
    const out: T[] = [];
    this.sourceRows().forEach((row, i) => {
      if (sel.has(this.getRowId(row, i))) out.push(row);
    });
    return out;
  }

  /* ---------------- cell focus & range ---------------- */

  setFocusedCell(pos: CellPosition | null, extend = false): void {
    if (!pos) {
      this.store.set({ focusedCell: null, extraRanges: undefined, selection: null });
      return;
    }
    const clamped = this.clampCell(pos);
    if (extend && this.state.selection) {
      this.store.set({ focusedCell: clamped, selection: { start: this.state.selection.start, end: clamped } });
    } else {
      this.store.set({ focusedCell: clamped, extraRanges: undefined, selection: { start: clamped, end: clamped } });
    }
  }

  moveFocus(dRow: number, dCol: number, extend = false, viewportWidth = 0): void {
    const cur = this.state.focusedCell ?? { row: 0, col: 0 };
    const base = extend && this.state.selection ? this.state.selection.end : cur;
    const next = this.clampCell({ row: base.row + dRow, col: base.col + dCol }, viewportWidth);
    if (extend && this.state.selection) {
      this.store.set({ selection: { start: this.state.selection.start, end: next } });
    } else {
      this.store.set({ focusedCell: next, extraRanges: undefined, selection: { start: next, end: next } });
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

  /** Normalized, non-overlapping ranges in selection order. The active range is last. */
  getCellRanges(): CellRange[] {
    const {selection, extraRanges} = this.state;
    if (!selection) return [];
    const active = Grid.normalizeRange(selection);
    return [...(extraRanges ?? []).flatMap(range => subtractRange(range, active)), active];
  }

  setCellRanges(ranges: readonly CellRange[]): void {
    let selected: CellRange[] = [];
    if (this.getRowCount() && this.getLayout(0).ordered.length) {
      for (const range of ranges) {
        const next = Grid.normalizeRange({ start:this.clampCell(range.start), end:this.clampCell(range.end) });
        selected = selected.flatMap(r => subtractRange(r, next));
        selected.push(next);
      }
    }
    const selection = selected.pop() ?? null;
    this.store.set({ selection, extraRanges:selected, focusedCell:selection?.start ?? null });
  }

  /** Wrap once in display order, comparing formatted text without indexing the dataset. */
  findCell(query: string, backwards = false, width = 0): CellPosition | null {
    const search = query.toLocaleLowerCase();
    if (!search) return null;
    const model = this.getRowModel();
    const cols = this.getLayout(width).ordered;
    const total = model.count * cols.length;
    const focus = this.state.focusedCell;
    const start = focus ? focus.row * cols.length + focus.col : backwards ? 0 : -1;
    for (let step = 1; step <= total; step++) {
      const index = (start + (backwards ? -step : step) + total) % total;
      const row = Math.floor(index / cols.length), col = index % cols.length;
      const column = cols[col], item = model.get(row);
      if (!item) continue;
      const text = item.kind === 'data' ? column.format(column.getValue(item.data), item.data)
        : String(item.aggregates[column.id] ?? (col === 0 ? item.value : ''));
      if (text.toLocaleLowerCase().includes(search)) {
        this.setFocusedCell({row,col});
        return {row,col};
      }
    }
    return null;
  }

  /** Extend a pattern along the dominant drag axis as one undoable change. */
  fillRange(range: CellRange, target: CellPosition, width = 0): CellValueChange<T>[] {
    if (this.state.editing) return [];
    const {start, end} = Grid.normalizeRange(range);
    const to = this.clampCell(target, width);
    const dr = Math.max(0, start.row-to.row, to.row-end.row);
    const dc = Math.max(0, start.col-to.col, to.col-end.col);
    if (!dr && !dc) return [];
    const vertical = dr >= dc;
    const sourceCols = this.state.columns.filter(c => !c.id.startsWith('__hx_')).map(c => c.id);
    const from = vertical ? start.row : start.col, last = vertical ? end.row : end.col;
    const length = last - from + 1;
    const dest = vertical ? to.row : to.col;
    const model = this.getRowModel(), cols = this.getLayout(width).ordered;
    const targets: ChangeTarget<T>[] = [];
    for (let lane = vertical ? start.col : start.row; lane <= (vertical ? end.col : end.row); lane++) {
      const values: unknown[] = [];
      for (let i=from; i<=last; i++) {
        const row = model.get(vertical ? i : lane), col = cols[vertical ? lane : i];
        if (!row || row.kind !== 'data' || !col) break;
        values.push((col.getRawValue ?? col.getValue)(row.data));
      }
      if (values.length !== length) continue;
      const step = Number(values[1]) - Number(values[0]);
      const series = length > 1 && values.every((v,i) => typeof v === 'number' && Math.abs(v - Number(values[0]) - step*i) < 1e-9);
      for (let i = dest < from ? dest : last+1; i <= (dest < from ? from-1 : dest); i++) {
        const row = model.get(vertical ? i : lane), col = cols[vertical ? lane : i];
        if (!row || row.kind !== 'data' || !col || !this.isEditable(row, col)) continue;
        const offset = ((i-from)%length+length)%length;
        let raw = series ? Number(values[0]) + (i-from)*step : values[offset];
        if (col.def.formula === true && typeof raw === 'string' && raw.startsWith('=')) {
          const origin = model.get(vertical ? from + offset : lane);
          if (origin?.kind !== 'data') continue;
          const delta = vertical ? 0 : sourceCols.indexOf(col.id) - sourceCols.indexOf(cols[from + offset].id);
          raw = shiftFormula(raw, row.sourceIndex - origin.sourceIndex, delta);
        }
        const value = vertical ? raw : parseCellText(col, String(raw ?? ''), row.data, col.getValue(row.data));
        if (value !== INVALID_VALUE) targets.push({row,col,value});
      }
    }
    const changes = this.buildChanges(targets);
    this.applyChanges(changes, true);
    this.setCellRanges([{
      start: {row:vertical ? Math.min(to.row,start.row) : start.row, col:vertical ? start.col : Math.min(to.col,start.col)},
      end: {row:vertical ? Math.max(to.row,end.row) : end.row, col:vertical ? end.col : Math.max(to.col,end.col)},
    }]);
    return changes;
  }

  /** Copies the selected range as TSV (Excel/Sheets compatible). */
  getSelectionText(viewportWidth = 0): string {
    return this.getCellRanges().map(range => this.rangeText(range, viewportWidth)).join('\n');
  }

  private rangeText({ start, end }: CellRange, viewportWidth: number): string {
    const model = this.getRowModel();
    const cols = this.getLayout(viewportWidth).ordered;
    const lines: string[] = [];
    const encode = (cells:string[]) => cells.map(s => /[\t\r\n"]/.test(s) ? '"' + s.replace(/"/g,'""') + '"' : s).join('\t');
    if (this.clipboard?.includeHeaders) lines.push(encode(cols.slice(start.col,end.col+1).map(col => col.header)));
    for (let r = start.row; r <= end.row; r++) {
      const row = model.get(r);
      if (!row) continue;
      const cells: string[] = [];
      for (let c = start.col; c <= end.col; c++) {
        const col = cols[c];
        if (!col) continue;
        let text: string;
        if (row.kind === 'data') {
          const agg = row.tree?.aggregates;
          text = col.format(agg && col.id in agg ? agg[col.id] : col.getValue(row.data),row.data);
        } else if (col.id in row.aggregates) {
          text = col.format(row.aggregates[col.id],undefined as T);
        } else {
          const label = this.groupLabelColumn(row.depth);
          text = (label ? label === col.id : c === start.col) ? String(row.value ?? '') : '';
        }
        cells.push(this.clipboard?.copyCell?.(text,col,row) ?? text);
      }
      lines.push(encode(cells));
    }
    return lines.join('\n');
  }

  /* ---------------- editing ---------------- */

  isEditable(row: DisplayRow<T>, col: Column<T>): boolean {
    if (row.kind !== 'data') return false;
    if (typeof col.def.formula === 'string') return false;
    const e = col.def.editable;
    return typeof e === 'function' ? e(row.data) : !!e;
  }

  startEditing(pos: CellPosition, viewportWidth = 0): boolean {
    const row = this.getRowModel().get(pos.row);
    const cols = this.getLayout(viewportWidth).ordered;
    let col = cols[pos.col];
    if (row && col && this.editType === 'fullRow' && !this.isEditable(row, col)) {
      // Start a row edit from any cell: focus its first editable cell.
      const first = cols.findIndex(c => this.isEditable(row, c));
      if (first >= 0) { pos = { row: pos.row, col: first }; col = cols[first]; }
    }
    if (!row || !col || !this.isEditable(row, col)) return false;
    if (this.getCellRanges().some(range => containsCell(range,pos))) this.store.set({editing:pos, focusedCell:pos});
    else this.store.set({ editing: pos, focusedCell: pos, extraRanges: undefined, selection: { start: pos, end: pos } });
    return true;
  }

  stopEditing(): void {
    if (this.state.editing) this.store.set({ editing: null });
  }

  /**
   * Applies edited text to a cell. The grid does not own the data: it
   * emits `onCellValueChange` with an immutably updated row. When no
   * handler is registered, it replaces the row in its own data array.
   * Text is parsed with the column's `valueParser`, or by value type.
   */
  commitEdit(pos: CellPosition, text: string, viewportWidth = 0): CellValueChange<T> | null {
    return this.finishEdit(pos,text,viewportWidth).changes[0] ?? null;
  }

  /** Commit one input or fill all selected editable cells in one undo step. */
  finishEdit(pos: CellPosition, text: string, width = 0, fill = false) {
    const model = this.getRowModel();
    const cols = this.getLayout(width).ordered;
    const row = model.get(pos.row), col = cols[pos.col];
    const targets: ChangeTarget<T>[] = [];
    if (!row || row.kind !== 'data' || !col || !this.isEditable(row,col)) {
      this.stopEditing();
      return {changes:[] as CellValueChange<T>[], error:null, blocked:false};
    }
    const value = parseCellText(col,text,row.data,col.getValue(row.data));
    const error = value === INVALID_VALUE ? 'Invalid value' : col.def.validate?.(value,row.data);
    if (error && typeof error === 'object' && typeof error.then === 'function') {
      targets.push({row,col,value});
      if (fill) this.fillTargets(targets, pos, text, model, cols);
      this.stopEditing();
      return {changes:[] as CellValueChange<T>[], error:null, blocked:false, pending:this.validateLater(error, targets)};
    }
    if (typeof error === 'string' && error) {
      const blocked = col.def.invalidEditMode === 'block';
      if (!blocked) this.stopEditing();
      return {changes:[] as CellValueChange<T>[], error, blocked};
    }
    targets.push({row,col,value});
    if (fill) this.fillTargets(targets, pos, text, model, cols);
    const changes = this.buildChanges(targets, false, true);
    this.stopEditing();
    this.applyChanges(changes,true);
    return {changes,error:null,blocked:false} as {changes: CellValueChange<T>[]; error: string | null; blocked: boolean; pending?: Promise<string | null>};
  }

  private fillTargets(targets: ChangeTarget<T>[], pos: CellPosition, text: string, model: RowModel<T>, cols: Column<T>[]) {
    for (const {start,end} of this.getCellRanges()) {
      for (let i=start.row; i<=Math.min(end.row,model.count-1); i++) {
        const item = model.get(i);
        if (item?.kind !== 'data') continue;
        for (let j=start.col; j<=Math.min(end.col,cols.length-1); j++) {
          if ((i === pos.row && j === pos.col) || !this.isEditable(item,cols[j])) continue;
          const next = parseCellText(cols[j],text,item.data,cols[j].getValue(item.data));
          if (next !== INVALID_VALUE) targets.push({row:item,col:cols[j],value:next});
        }
      }
    }
  }

  /**
   * Full-row editing: parses and validates the edited text of each column
   * (by column id) and writes them as one undo step. With any error nothing is
   * written and editing continues; `errors` holds a message per column.
   * Asynchronous validators make the result `pending`, which resolves to the
   * errors, or null once the row is written.
   */
  finishRowEdit(rowIndex: number, texts: Readonly<Record<string, string>>, width = 0): {
    changes: CellValueChange<T>[]; errors: Record<string, string>; pending?: Promise<Record<string, string> | null>;
  } {
    const row = this.getRowModel().get(rowIndex);
    const none = { changes: [] as CellValueChange<T>[], errors: {} as Record<string, string> };
    if (!row || row.kind !== 'data') { this.stopEditing(); return none; }
    const targets: ChangeTarget<T>[] = [];
    const errors: Record<string, string> = {};
    const checks: [Column<T>, PromiseLike<string | null | undefined>][] = [];
    for (const col of this.getLayout(width).ordered) {
      if (!(col.id in texts) || !this.isEditable(row, col)) continue;
      const old = (col.getRawValue ?? col.getValue)(row.data);
      const value = parseCellText(col, texts[col.id], row.data, col.getValue(row.data));
      if (value !== INVALID_VALUE && sameValue(old, value)) continue;
      const error = value === INVALID_VALUE ? 'Invalid value' : col.def.validate?.(value, row.data);
      if (error && typeof error === 'object' && typeof error.then === 'function') checks.push([col, error]);
      else if (typeof error === 'string' && error) errors[col.id] = error;
      targets.push({ row, col, value });
    }
    if (Object.keys(errors).length) return { ...none, errors };
    this.stopEditing();
    if (checks.length) {
      checks.forEach(([col]) => this.markPending(row.id, col.id, true));
      const pending = Promise.all(checks.map(([col, check]) => Promise.resolve(check).then(
        e => [col.id, (typeof e === 'string' && e) || ''] as const,
        e => [col.id, (e instanceof Error && e.message) || 'Validation failed'] as const,
      ))).then(results => {
        checks.forEach(([col]) => this.markPending(row.id, col.id, false));
        const failed = Object.fromEntries(results.filter(([, e]) => e));
        if (Object.keys(failed).length) return failed;
        if (this.state.data[row.sourceIndex] !== row.data) return { '': 'The row changed while it was being checked' };
        // Every target was validated above.
        this.applyChanges(this.buildChanges(targets, true), true);
        return null;
      });
      return { ...none, pending };
    }
    const changes = this.buildChanges(targets, true);
    this.applyChanges(changes, true);
    return { changes, errors };
  }

  /** Cells currently waiting for an asynchronous validator. */
  isCellPending(rowId: RowId, colId: string): boolean {
    return !!this.state.pendingEdits?.get(rowId)?.includes(colId);
  }

  private markPending(row: RowId, col: string, on: boolean) {
    const next = new Map(this.state.pendingEdits);
    const cols = (next.get(row) ?? []).filter(c => c !== col);
    if (on) cols.push(col);
    if (cols.length) next.set(row, cols); else next.delete(row);
    this.store.set({ pendingEdits: next.size ? next : undefined });
  }

  /** Writes the edit once the validator resolves without a message; resolves to the error, if any. */
  private validateLater(check: PromiseLike<string | null | undefined>, targets: ChangeTarget<T>[]): Promise<string | null> {
    const [first] = targets;
    this.markPending(first.row.id, first.col.id, true);
    return Promise.resolve(check).then(
      e => (typeof e === 'string' && e) || null,
      e => (e instanceof Error && e.message) || 'Validation failed',
    ).then(error => {
      this.markPending(first.row.id, first.col.id, false);
      if (error) return error;
      // Never write over a row that changed while the validator ran.
      if (targets.some(t => this.state.data[t.row.sourceIndex] !== t.row.data)) return 'The row changed while it was being checked';
      this.applyChanges(this.buildChanges(targets, false, true), true);
      return null;
    });
  }

  /** Sets a raw (already parsed) value on an editable cell, as one undoable step. */
  setCellValue(pos: CellPosition, value: unknown, viewportWidth = 0): CellValueChange<T> | null {
    const row = this.getRowModel().get(pos.row);
    const col = this.getLayout(viewportWidth).ordered[pos.col];
    if (!row || row.kind !== 'data' || !col || !this.isEditable(row, col)) return null;
    const changes = this.buildChanges([{ row, col, value }]);
    this.applyChanges(changes, true);
    return changes[0] ?? null;
  }

  /**
   * Pastes TSV text (as copied from Excel, Sheets or this grid) at the top-left
   * of the selection. A block whose size divides the selected range (e.g. a
   * single value) is tiled to fill it. Only editable cells of data rows change;
   * unparseable values are skipped. All changes form one undoable batch.
   */
  pasteText(text: string, viewportWidth = 0): CellValueChange<T>[] {
    const s = this.state;
    if (s.editing) return [];
    const range = s.selection ?? (s.focusedCell ? { start: s.focusedCell, end: s.focusedCell } : null);
    if (!range) return [];
    const { start, end } = Grid.normalizeRange(range);
    const parsed = parseDelimited(text);
    const matrix = this.clipboard?.beforePaste ? this.clipboard.beforePaste(parsed,{...start}) : parsed;
    if (!matrix?.length) return [];
    const h = matrix.length;
    let w = 0;
    for (const r of matrix) if (r.length > w) w = r.length;
    if (!w) return [];
    const selH = end.row - start.row + 1;
    const selW = end.col - start.col + 1;
    const tile = (selH > 1 || selW > 1) && selH % h === 0 && selW % w === 0;
    const outH = tile ? selH : h;
    const outW = tile ? selW : w;
    const model = this.getRowModel();
    const cols = this.getLayout(viewportWidth).ordered;
    const rowEnd = Math.min(start.row + outH, model.count);
    const colEnd = Math.min(start.col + outW, cols.length);
    const targets: ChangeTarget<T>[] = [];
    for (let r = start.row; r < rowEnd; r++) {
      const row = model.get(r);
      if (!row || row.kind !== 'data') continue;
      const line = matrix[(r - start.row) % h];
      for (let c = start.col; c < colEnd; c++) {
        const col = cols[c];
        const cell = line[(c - start.col) % w];
        if (cell === undefined || !this.isEditable(row, col)) continue;
        const input = this.clipboard?.pasteCell ? this.clipboard.pasteCell(cell,col,row) : cell;
        if (input === null) continue;
        const value = parseCellText(col, input, row.data, col.getValue(row.data));
        if (value !== INVALID_VALUE) targets.push({ row, col, value });
      }
    }
    const changes = this.buildChanges(targets);
    this.applyChanges(changes, true);
    if (rowEnd > start.row && colEnd > start.col) {
      this.store.set({ focusedCell: start, extraRanges: undefined, selection: { start, end: { row: rowEnd - 1, col: colEnd - 1 } } });
    }
    return changes;
  }

  /** Clears every editable cell in the selected range (one undoable batch). */
  clearSelectedCells(viewportWidth = 0): CellValueChange<T>[] {
    const sel = this.state.selection;
    if (!sel || this.state.editing) return [];
    const model = this.getRowModel();
    const cols = this.getLayout(viewportWidth).ordered;
    const targets: ChangeTarget<T>[] = [];
    for (const {start, end} of this.getCellRanges()) {
      for (let r = start.row; r <= end.row; r++) {
        const row = model.get(r);
        if (!row || row.kind !== 'data') continue;
        for (let c = start.col; c <= end.col; c++) {
          const col = cols[c];
          if (!col || !this.isEditable(row, col)) continue;
          const value = parseCellText(col, '', row.data, col.getValue(row.data));
          if (value !== INVALID_VALUE) targets.push({ row, col, value });
        }
      }
    }
    const changes = this.buildChanges(targets);
    this.applyChanges(changes, true);
    return changes;
  }

  /**
   * Copies the top row of the selected range down through the range. With a
   * single selected row, copies the row above into it (like Excel's Ctrl+D).
   */
  fillDown(viewportWidth = 0): CellValueChange<T>[] {
    const sel = this.state.selection;
    if (!sel || this.state.editing) return [];
    const { start, end } = Grid.normalizeRange(sel);
    let src = start.row;
    let from = start.row + 1;
    if (start.row === end.row) {
      src = start.row - 1;
      from = start.row;
    }
    const model = this.getRowModel();
    const source = src >= 0 ? model.get(src) : undefined;
    if (!source || source.kind !== 'data') return [];
    const cols = this.getLayout(viewportWidth).ordered;
    const targets: ChangeTarget<T>[] = [];
    for (let r = from; r <= end.row; r++) {
      const row = model.get(r);
      if (!row || row.kind !== 'data') continue;
      for (let c = start.col; c <= end.col; c++) {
        const col = cols[c];
        if (col && this.isEditable(row, col)) {
          const raw = (col.getRawValue ?? col.getValue)(source.data);
          const value = col.def.formula === true ? shiftFormula(raw, row.sourceIndex - source.sourceIndex, 0) : raw;
          targets.push({ row, col, value });
        }
      }
    }
    const changes = this.buildChanges(targets);
    this.applyChanges(changes, true);
    return changes;
  }

  /* ---------------- local batch editing ---------------- */

  private batch?: {original:readonly T[]; draft:readonly T[]; changes:CellValueChange<T>[]};

  /** Keep edits visible locally and defer edit callbacks until commit. */
  startBatchEdit(): void {
    if (this.remoteData || this.treeData?.getChildren) throw new Error('Batch editing requires local flat records');
    if (!this.batch) this.batch = {original:this.state.data,draft:this.state.data,changes:[]};
  }

  isBatchEditing(): boolean { return !!this.batch; }

  getPendingChanges(): readonly CellValueChange<T>[] {
    return this.batch?.changes.slice() ?? [];
  }

  cancelBatchEdit(): void {
    const batch = this.batch;
    if (!batch) return;
    this.batch = undefined;
    this.store.set({data:batch.original,editing:null});
  }

  commitBatchEdit(): CellValueChange<T>[] {
    const batch = this.batch;
    if (!batch) return [];
    this.batch = undefined;
    this.stopEditing();
    this.applyChanges(batch.changes,true);
    return batch.changes;
  }

  /* ---------------- undo / redo ---------------- */

  /** Maximum number of undoable batches kept. */
  historyLimit = 100;
  private undoStack: HistoryCell[][] = [];
  private redoStack: HistoryCell[][] = [];

  canUndo(): boolean {
    return !this.batch && this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return !this.batch && this.redoStack.length > 0;
  }

  clearHistory(): void {
    this.undoStack = [];
    this.redoStack = [];
  }

  /**
   * Reverts the last batch of edits by re-applying the old values through the
   * normal change path (so controlled data stays in sync), and selects the
   * affected cells. Returns the emitted changes.
   */
  undo(viewportWidth = 0): CellValueChange<T>[] {
    return this.travel(this.undoStack, this.redoStack, 'oldValue', viewportWidth);
  }

  redo(viewportWidth = 0): CellValueChange<T>[] {
    return this.travel(this.redoStack, this.undoStack, 'newValue', viewportWidth);
  }

  private travel(from: HistoryCell[][], to: HistoryCell[][], key: 'oldValue' | 'newValue', viewportWidth: number): CellValueChange<T>[] {
    if (this.state.editing) this.stopEditing();
    if (this.batch) return [];
    const entry = from.pop();
    if (!entry) return [];
    to.push(entry);
    const data = this.sourceRows();
    let byId: Map<RowId, number> | null = null;
    const targets: ChangeTarget<T>[] = [];
    const cells = key === 'oldValue' ? entry.slice().reverse() : entry;
    for (const h of cells) {
      let index = h.sourceIndex;
      if (index >= data.length || this.getRowId(data[index], index) !== h.rowId) {
        if (!byId) {
          byId = new Map();
          for (let i = 0; i < data.length; i++) byId.set(this.getRowId(data[i], i), i);
        }
        index = byId.get(h.rowId) ?? -1;
      }
      const col = this.getColumn(h.colId);
      if (index < 0 || !col) continue;
      targets.push({ row: { id: h.rowId, sourceIndex: index, data: data[index] }, col, value: h[key] });
    }
    const changes = this.buildChanges(targets,true);
    this.selectChangedCells(changes, viewportWidth);
    this.emitChanges(changes);
    return changes;
  }

  /** Focuses and selects the bounding range of changed cells that are visible. */
  private selectChangedCells(changes: CellValueChange<T>[], viewportWidth: number): void {
    if (!changes.length) return;
    const model = this.getRowModel();
    const cols = this.getLayout(viewportWidth).ordered;
    let r0 = Infinity, r1 = -1, c0 = Infinity, c1 = -1;
    for (const ch of changes) {
      const r = model.indexOfId(ch.rowId);
      const c = cols.findIndex((x) => x.id === ch.column.id);
      if (r < 0 || c < 0) continue;
      if (r < r0) r0 = r;
      if (r > r1) r1 = r;
      if (c < c0) c0 = c;
      if (c > c1) c1 = c;
    }
    if (r1 < 0) return;
    const start = { row: r0, col: c0 };
    this.store.set({ focusedCell: start, extraRanges: undefined, selection: { start, end: { row: r1, col: c1 } } });
  }

  /* ---------------- change plumbing ---------------- */

  /**
   * Turns target values into changes. Several changes to the same row are
   * chained, so each `newRow` includes the earlier changes of the batch and
   * applying the changes in order (or only the last per row) is correct.
   */
  private buildChanges(targets: ChangeTarget<T>[], replay = false, firstValidated = false): CellValueChange<T>[] {
    const working = new Map<number, T>();
    const out: CellValueChange<T>[] = [];
    for (const { row, col, value } of targets) {
      const base = working.has(row.sourceIndex) ? working.get(row.sourceIndex)! : row.data;
      const oldValue = (col.getRawValue ?? col.getValue)(base);
      if (sameValue(oldValue, value)) continue;
      const def = col.def;
      if (!replay && !(firstValidated && targets[0].row === row && targets[0].col === col) && def.validate?.(value,base)) continue;
      const newRow = def.valueSetter ? def.valueSetter(base, value) : def.field ? setPath(base, def.field, value) : base;
      working.set(row.sourceIndex, newRow);
      out.push({ row: base, rowId: row.id, sourceIndex: row.sourceIndex, column: col, oldValue, newValue: value, newRow });
    }
    return out;
  }

  private applyChanges(changes: CellValueChange<T>[], record: boolean): void {
    if (!changes.length) return;
    if (this.batch) {
      const draft = this.state.data.slice();
      for (const change of changes) {
        draft[change.sourceIndex] = change.newRow;
        this.batch.changes.push(change);
      }
      this.batch.draft = draft;
      this.store.set({data:draft});
      return;
    }
    if (record) {
      this.undoStack.push(
        changes.map((c) => ({ rowId: c.rowId, sourceIndex: c.sourceIndex, colId: c.column.id, oldValue: c.oldValue, newValue: c.newValue })),
      );
      if (this.undoStack.length > this.historyLimit) this.undoStack.splice(0, this.undoStack.length - this.historyLimit);
      this.redoStack = [];
    }
    this.emitChanges(changes);
  }

  /**
   * A single change goes to `onCellValueChange` when set; batches go to
   * `onCellValuesChange`, falling back to one `onCellValueChange` per change.
   * Without handlers the grid updates its own copy of the data.
   */
  private emitChanges(changes: CellValueChange<T>[]): void {
    if (!changes.length) return;
    const cb = this.callbacks;
    if (changes.length === 1 && cb.onCellValueChange) cb.onCellValueChange(changes[0]);
    else if (cb.onCellValuesChange) cb.onCellValuesChange(changes);
    else if (cb.onCellValueChange) for (const c of changes) cb.onCellValueChange(c);
    else if (!this.treeData?.getChildren) {
      // (Nested rows cannot be written back without a handler.)
      const data = this.state.data.slice();
      for (const c of changes) data[c.sourceIndex] = c.newRow;
      this.store.set({ data });
    }
  }
}

interface ChangeTarget<T> {
  row: Pick<DataRow<T>, 'id' | 'sourceIndex' | 'data'>;
  col: Column<T>;
  value: unknown;
}

interface HistoryCell {
  rowId: RowId;
  sourceIndex: number;
  colId: string;
  oldValue: unknown;
  newValue: unknown;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
}

export function createGrid<T>(options: GridOptions<T>): Grid<T> {
  return new Grid(options);
}

/* ---------------- parsing ---------------- */

/** Returned by `parseCellText` when text cannot be parsed for the column. */
export const INVALID_VALUE: unique symbol = Symbol('helix.invalid');

export type CellValueKind = 'text' | 'number' | 'date' | 'boolean';

/** The value kind of a column: its `type`, or inferred from a sample value. */
export function cellValueKind(def: ColumnDef<any>, sample?: unknown): CellValueKind {
  if (def.type) return def.type;
  if (typeof sample === 'number') return 'number';
  if (typeof sample === 'boolean') return 'boolean';
  if (sample instanceof Date) return 'date';
  return 'text';
}

const TRUE_WORDS = new Set(['true', 'yes', 'y', '1', 'x', 'on', '✓', '✔']);
const FALSE_WORDS = new Set(['false', 'no', 'n', '0', 'off']);

/**
 * Parses user text into a cell value: the column's `valueParser` if any,
 * else by kind. Numbers accept thousands separators, currency and percent
 * signs and accounting negatives; empty text clears to null (false for
 * booleans). Returns `INVALID_VALUE` for text that does not parse.
 */
export function parseCellText<T>(col: Column<T>, text: string, row: T, oldValue: unknown): unknown {
  const def = col.def;
  if (def.formula === true && text.trim().startsWith('=')) return text.trim();
  if (def.valueParser) return def.valueParser(text, row);
  const t = text.trim();
  switch (cellValueKind(def, oldValue)) {
    case 'number': {
      if (t === '') return null;
      let s = t.replace(/[\s,_$€£¥%]/g, '');
      const neg = s.length > 2 && s[0] === '(' && s[s.length - 1] === ')';
      if (neg) s = s.slice(1, -1);
      const n = s === '' ? NaN : Number(s);
      return Number.isNaN(n) ? INVALID_VALUE : neg ? -n : n;
    }
    case 'boolean': {
      const l = t.toLowerCase();
      if (l === '' || FALSE_WORDS.has(l)) return false;
      return TRUE_WORDS.has(l) ? true : INVALID_VALUE;
    }
    case 'date': {
      if (t === '') return null;
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
      if (m) {
        // ISO dates (from the date editor) are UTC days; keep the old time of day.
        const old = oldValue instanceof Date && !Number.isNaN(oldValue.getTime()) ? oldValue : null;
        return new Date(
          Date.UTC(+m[1], +m[2] - 1, +m[3], old?.getUTCHours() ?? 0, old?.getUTCMinutes() ?? 0, old?.getUTCSeconds() ?? 0, old?.getUTCMilliseconds() ?? 0),
        );
      }
      const ms = Date.parse(t);
      return Number.isNaN(ms) ? INVALID_VALUE : new Date(ms);
    }
    default:
      return text;
  }
}

/**
 * Parses tab-separated text as produced by Excel, Google Sheets and
 * `getSelectionText`: CRLF or LF rows, fields optionally quoted, with `""`
 * escaping a quote and quoted fields allowed to contain tabs and newlines.
 * A single trailing newline does not produce an extra row.
 */
export function parseDelimited(text: string, delimiter = '\t'): string[][] {
  const rows: string[][] = [];
  const n = text.length;
  if (!n) return rows;
  const d = delimiter.charCodeAt(0);
  let row: string[] = [];
  let i = 0;
  for (;;) {
    let field = '';
    if (text.charCodeAt(i) === 34) {
      const q = readQuoted(text, i);
      if (q) {
        field = q[0];
        i = q[1];
      }
    }
    let j = i;
    while (j < n) {
      const c = text.charCodeAt(j);
      if (c === d || c === 10 || c === 13) break;
      j++;
    }
    field += text.slice(i, j);
    row.push(field);
    if (j >= n) {
      rows.push(row);
      break;
    }
    if (text.charCodeAt(j) === d) {
      i = j + 1;
      if (i >= n) {
        row.push('');
        rows.push(row);
        break;
      }
      continue;
    }
    rows.push(row);
    row = [];
    i = j + (text.charCodeAt(j) === 13 && text.charCodeAt(j + 1) === 10 ? 2 : 1);
    if (i >= n) break;
  }
  return rows;
}

/** Reads a quoted field starting at `start`; null when unterminated. */
function readQuoted(text: string, start: number): [string, number] | null {
  let out = '';
  let i = start + 1;
  for (;;) {
    const k = text.indexOf('"', i);
    if (k < 0) return null;
    out += text.slice(i, k);
    if (text.charCodeAt(k + 1) === 34) {
      out += '"';
      i = k + 2;
      continue;
    }
    return [out, k + 1];
  }
}
