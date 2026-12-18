/**
 * State persistence: column state, filter state and a full JSON-serializable
 * grid state that round-trips through `grid.getState()` / `grid.setState()`.
 */
import { columnOrderOf, isInternalColumn } from './columnTools';
import type { Grid } from './grid';
import type { CellPosition, CellRange, FilterModel, GridState, PinSide, RowId, SortDirection, SortItem, ValueColumn } from './types';

/** Per-column state. `null` means "not set / default". */
export interface ColumnState {
  colId: string;
  /** User width in px; `null` keeps the definition width (or flex). */
  width: number | null;
  hide: boolean;
  pinned: PinSide | null;
  sort: SortDirection | null;
  /** Position in a multi-column sort. */
  sortIndex: number | null;
  /** Position in the row grouping. */
  rowGroupIndex: number | null;
  /** Position among pivot columns (column labels). */
  pivotIndex: number | null;
  /** Aggregation when the column is a value column. */
  aggFunc: string | null;
}

export interface ApplyColumnStateOptions {
  /** Reorder columns to match the array order. Default true. */
  applyOrder?: boolean;
}

export interface HelixState {
  /** Format version, for migrations. */
  version: 1;
  /** Column order (array order), widths, pinning, visibility, sort, grouping, pivot, values. */
  columns: ColumnState[];
  /** Filter model (custom predicate filters are omitted). */
  filters: FilterModel;
  quickFilter: string;
  pivotMode: boolean;
  pivotTotals?: boolean;
  focusedCell?: CellPosition | null;
  cellRanges?: CellRange[];
  scroll?: { top: number; left: number };
  /** Ids of collapsed group rows. */
  collapsedGroups: string[];
  expandedGroups?: string[];
  groupExpansionDepth?: number | null;
  selectedRows: RowId[];
  /** Tree data only. `depth: null` means every level is expanded. */
  treeExpansion?: { depth: number | null; toggled: RowId[] };
  /** Master/detail only: rows whose panel is open. */
  expandedDetails?: RowId[];
  /** Client-side pagination, when it is on. */
  pagination?: { page: number; pageSize: number };
}

export function getColumnState<T>(grid: Grid<T>): ColumnState[] {
  const s = grid.state;
  const byId = new Map(s.columns.map((c) => [c.id, c]));
  const values = new Map(s.valueColumns.map((v) => [v.colId, v.aggFunc]));
  const out: ColumnState[] = [];
  for (const id of columnOrderOf(s)) {
    if (isInternalColumn(id)) continue;
    const c = byId.get(id)!;
    const sortIndex = s.sort.findIndex((x) => x.colId === id);
    const g = s.groupBy.indexOf(id);
    const p = s.pivotColumns.indexOf(id);
    out.push({
      colId: id,
      width: s.columnWidths[id] ?? null,
      hide: s.columnHidden[id] ?? c.hidden,
      pinned: id in s.columnPinned ? s.columnPinned[id] : c.pinned,
      sort: sortIndex >= 0 ? s.sort[sortIndex].dir : null,
      sortIndex: sortIndex >= 0 ? sortIndex : null,
      rowGroupIndex: g >= 0 ? g : null,
      pivotIndex: p >= 0 ? p : null,
      aggFunc: values.get(id) ?? null,
    });
  }
  return out;
}

/** Rebuilds an ordered id list from `index` fields: `null` removes, `undefined` keeps. */
function reindex<X extends { colId: string }>(
  current: X[],
  items: Partial<ColumnState>[],
  pick: (item: Partial<ColumnState>) => number | null | undefined,
  make: (item: Partial<ColumnState>, prev: X | undefined) => X | null,
): X[] | null {
  let touched = false;
  const prevById = new Map(current.map((x) => [x.colId, x]));
  const placed: { x: X; at: number }[] = [];
  const mentioned = new Set<string>();
  for (const it of items) {
    const at = pick(it);
    if (at === undefined || !it.colId) continue;
    touched = true;
    mentioned.add(it.colId);
    if (at === null) continue;
    const x = make(it, prevById.get(it.colId));
    if (x) placed.push({ x, at });
  }
  if (!touched) return null;
  const kept = current.filter((x) => !mentioned.has(x.colId));
  placed.sort((a, b) => a.at - b.at);
  const out = [...kept];
  for (const { x, at } of placed) out.splice(Math.min(at, out.length), 0, x);
  return out;
}

/**
 * Applies column state. Only fields that are present are applied, so a
 * partial item like `{ colId: 'age', hide: true }` changes visibility only.
 * Unknown column ids are ignored.
 */
export function applyColumnState<T>(grid: Grid<T>, items: Partial<ColumnState>[], options: ApplyColumnStateOptions = {}): void {
  const s = grid.state;
  const known = new Set(s.columns.map((c) => c.id));
  const list = items.filter((it) => it && known.has(it.colId as string));
  const patch: Partial<GridState> = {};

  if (options.applyOrder !== false && list.length) {
    const ids = list.map((it) => it.colId!);
    const listed = new Set(ids);
    // Unlisted columns keep their position relative to each other, after listed ones,
    // except internal columns, which stay first.
    const rest = columnOrderOf(s).filter((id) => !listed.has(id));
    const internal = rest.filter(isInternalColumn);
    patch.columnOrder = [...internal, ...ids, ...rest.filter((id) => !isInternalColumn(id))];
  }

  let widths: Record<string, number> | null = null;
  let hidden: Record<string, boolean> | null = null;
  let pinned: Record<string, PinSide | null> | null = null;
  for (const it of list) {
    const id = it.colId!;
    if (it.width !== undefined) {
      widths ??= { ...s.columnWidths };
      if (it.width == null) delete widths[id];
      else widths[id] = it.width;
    }
    if (it.hide !== undefined) (hidden ??= { ...s.columnHidden })[id] = !!it.hide;
    if (it.pinned !== undefined) (pinned ??= { ...s.columnPinned })[id] = it.pinned ?? null;
  }
  if (widths) patch.columnWidths = widths;
  if (hidden) patch.columnHidden = hidden;
  if (pinned) patch.columnPinned = pinned;

  // `sort: null` removes; a direction without `sortIndex` appends; `sortIndex` alone reorders.
  const sortItems = list
    .filter((it) => it.sort !== undefined || it.sortIndex !== undefined)
    .map((it) => ({ colId: it.colId, sort: it.sort, sortIndex: it.sort === null ? null : (it.sortIndex ?? Infinity) }));
  const sort = reindex<SortItem>(
    s.sort,
    sortItems,
    (it) => it.sortIndex,
    (it, prev) => {
      const dir = it.sort ?? prev?.dir;
      return dir ? { colId: it.colId!, dir } : null;
    },
  );
  if (sort) patch.sort = sort;

  const asIds = (ids: string[]) => ids.map((colId) => ({ colId }));
  const group = reindex(asIds(s.groupBy), list, (it) => it.rowGroupIndex, (it) => ({ colId: it.colId! }));
  if (group) {
    patch.groupBy = group.map((x) => x.colId);
    if (patch.groupBy.join('\u0001') !== s.groupBy.join('\u0001')) {
      patch.collapsedGroups = new Set();
      patch.expandedGroups = undefined;
      patch.groupExpansionDepth = null;
      patch.focusedCell = null;
      patch.selection = null;
    }
  }
  const pivot = reindex(asIds(s.pivotColumns), list, (it) => it.pivotIndex, (it) => ({ colId: it.colId! }));
  if (pivot) patch.pivotColumns = pivot.map((x) => x.colId);

  // Values keep their relative order; aggFunc null removes, a string adds or updates.
  let values: ValueColumn[] | null = null;
  for (const it of list) {
    if (it.aggFunc === undefined) continue;
    values ??= [...s.valueColumns];
    const at = values.findIndex((v) => v.colId === it.colId);
    if (it.aggFunc == null) {
      if (at >= 0) values.splice(at, 1);
    } else if (at >= 0) values[at] = { colId: it.colId!, aggFunc: it.aggFunc };
    else values.push({ colId: it.colId!, aggFunc: it.aggFunc });
  }
  if (values) {
    patch.valueColumns = values;
    grid.valueColumnsTouched = true;
  }

  grid.store.set(patch);
}

export function getFilterState<T>(grid: Grid<T>): FilterModel {
  const out: FilterModel = {};
  const persistable = (f: FilterModel[string]): boolean =>
    f.kind !== 'custom' && (f.kind !== 'multi' || f.filters.every(persistable));
  for (const [id, f] of Object.entries(grid.state.filters)) if (persistable(f)) out[id] = f;
  return out;
}

export function setFilterState<T>(grid: Grid<T>, model: FilterModel): void {
  const known = new Set(grid.state.columns.map((c) => c.id));
  const filters: FilterModel = {};
  for (const [id, f] of Object.entries(model ?? {})) if (f && (known.has(id) || (id === '__hx_advanced' && f.kind === 'advanced'))) filters[id] = f;
  grid.store.set({ filters, focusedCell: null, selection: null });
}

export function getHelixState<T>(grid: Grid<T>): HelixState {
  const s = grid.state;
  return {
    version: 1,
    columns: getColumnState(grid),
    filters: getFilterState(grid),
    quickFilter: s.quickFilter,
    pivotMode: s.pivotMode,
    pivotTotals: grid.getPivotTotals(),
    focusedCell: s.focusedCell && { ...s.focusedCell },
    cellRanges: s.selection ? [...(s.extraRanges ?? []),s.selection].map(({start,end}) =>
      ({start:{...start},end:{...end}})) : [],
    collapsedGroups: [...s.collapsedGroups],
    expandedGroups: [...(s.expandedGroups ?? [])],
    groupExpansionDepth: s.groupExpansionDepth ?? null,
    selectedRows: [...s.selectedRows],
    ...(grid.isTreeData()
      ? { treeExpansion: { depth: Number.isFinite(s.treeExpansion.depth) ? s.treeExpansion.depth : null, toggled: [...s.treeExpansion.toggled] } }
      : null),
    ...(grid.masterDetail ? { expandedDetails: [...s.expandedDetails] } : null),
    ...(grid.getPageSize() ? { pagination: { page: grid.getPage(), pageSize: grid.getPageSize() } } : null),
  };
}

/** Applies a (possibly partial) state from `getState()`. Missing keys are left unchanged. */
export function setHelixState<T>(grid: Grid<T>, state: Partial<HelixState>): void {
  if (!state) return;
  if (typeof state.pivotTotals === 'boolean') grid.setPivotTotals(state.pivotTotals);
  if (state.columns) applyColumnState(grid, state.columns);
  if (state.filters) setFilterState(grid, state.filters);
  const patch: Partial<GridState> = {};
  if (state.quickFilter != null) patch.quickFilter = state.quickFilter;
  if (state.pivotMode != null) patch.pivotMode = state.pivotMode;
  if (state.collapsedGroups) patch.collapsedGroups = new Set(state.collapsedGroups);
  if (state.expandedGroups) patch.expandedGroups = new Set(state.expandedGroups);
  if (state.groupExpansionDepth !== undefined) patch.groupExpansionDepth = state.groupExpansionDepth;
  if (state.selectedRows) patch.selectedRows = new Set(state.selectedRows);
  if (state.treeExpansion) patch.treeExpansion = { depth: state.treeExpansion.depth ?? Infinity, toggled: new Set(state.treeExpansion.toggled) };
  if (state.expandedDetails) patch.expandedDetails = new Set(state.expandedDetails);
  if (state.pagination) {
    patch.pageSize = Math.max(0, Math.floor(state.pagination.pageSize) || 0);
    patch.page = Math.max(0, Math.floor(state.pagination.page) || 0);
  }
  grid.store.set(patch);
}
