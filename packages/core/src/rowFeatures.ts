import type { GridCallbacks, GridSnapshot } from './grid';
import { HeightIndex } from './heights';
import { filterRows, groupRows, sortRows, type RowModel } from './rowModel';
import { memo, type Store } from './store';
import {
  TreeRowModel,
  arrangeTree,
  buildTree,
  expandTree,
  isExpanded,
  matchingFillers,
  reorderIds,
  treeMove,
  withTreeColumn,
  type DropPosition,
  type RowMove,
  type TreeArrangement,
  type TreeDataOptions,
  type TreeExpansion,
  type TreeIndex,
} from './tree';
import type { CellPosition, Column, ColumnDef, DataRow, DisplayRow, GridOptions, GridState, RowId, SortItem, ValueColumn } from './types';

type GetId<T> = (row: T, index: number) => RowId;

/** What a drop would do. */
export type RowMovePlan = { kind: 'tree'; move: RowMove } | { kind: 'flat'; ids: RowId[] };

/**
 * Row-structure features of the grid: tree data, master/detail, variable row
 * heights and managed row moves. `Grid` extends this class; it is kept apart
 * so the core engine stays small.
 */
export abstract class GridRowFeatures<T> {
  abstract readonly store: Store<GridSnapshot<T>>;
  abstract callbacks: GridCallbacks<T>;
  abstract rowHeight: number;
  abstract getRowModel(): RowModel<T>;
  abstract setFocusedCell(pos: CellPosition | null, extend?: boolean): void;
  protected abstract getRowId: GetId<T>;
  protected abstract quickText: (row: T) => string;
  /** Columns with `def.aggregate` taken from the value columns. */
  protected abstract aggColumns: (cols: Column<T>[], values: ValueColumn[]) => Column<T>[];
  /** Re-resolves the column definitions (the tree column depends on the tree options). */
  protected abstract refreshColumns(): Column<T>[];

  /** Per-row height. Memoize it: a new function rebuilds the height index. */
  getRowHeight: ((row: DisplayRow<T>) => number) | null;
  /** Master/detail: enables detail panels for rows passing `isRowMaster`. */
  masterDetail = false;
  isRowMaster: ((row: T) => boolean) | null = null;
  /** Detail panel height; undefined: auto (measured, see `setDetailHeight`). */
  detailHeight: number | ((row: T) => number) | undefined = undefined;
  /** Height of an auto-sized detail panel until it is measured. */
  detailHeightEstimate = 200;

  protected treeData: TreeDataOptions<T> | null;
  private autoGroupColumn: Partial<ColumnDef<T>> | undefined;

  constructor(options: GridOptions<T>) {
    this.groupSelection = options.groupSelection;
    this.getRowHeight = options.getRowHeight ?? null;
    this.treeData = options.treeData ?? null;
    this.autoGroupColumn = options.autoGroupColumn;
  }

  private readonly groupSelection: GridOptions<T>['groupSelection'];

  // Build an expanded index independently of visible rows. Each group is a
  // contiguous slice of the same leaf list, even when groups are nested.
  private groupMembers = memo((data: readonly T[], columns: Column<T>[], levels: string[],
    filters: GridState['filters'] | null, quick: string, getId: GetId<T>) => {
    const indices = filterRows(data, columns, filters ?? {}, quick, this.quickText);
    const keys = columns.filter(c => levels.includes(c.id)).map(c => ({
      ...c, def: { ...c.def, aggregate: undefined },
    }));
    const groups = new Map<string, {start:number; end:number}>();
    const ids: RowId[] = [];
    for (const entry of groupRows(data, indices, keys, levels, new Set())) {
      if (typeof entry === 'number') ids.push(getId(data[entry], entry));
      else groups.set(entry.id, { start: ids.length, end: ids.length + entry.count });
    }
    return { groups, ids };
  });

  private selectionMembers(id:string, mode: GridOptions<T>['groupSelection']) {
    const s = this.store.get();
    if (!mode || !s.groupBy.length || s.projection || this.treeData || s.pivotMode) return;
    const filtered = mode === 'filteredDescendants';
    const { groups, ids } = this.groupMembers(s.data, s.columns, s.groupBy,
      filtered ? s.filters : null, filtered ? s.quickFilter : '', this.getRowId);
    const range = groups.get(id);
    return range && { ...range, ids };
  }

  getGroupSelectionState(id:string, mode = this.groupSelection): 'all' | 'some' | 'none' | undefined {
    const members = this.selectionMembers(id,mode);
    if (!members) return;
    const selected = this.store.get().selectedRows;
    if (!selected.size) return 'none';
    const {start,end,ids} = members;
    const first = selected.has(ids[start]);
    for (let i=start+1; i<end; i++) if (selected.has(ids[i]) !== first) return 'some';
    return first ? 'all' : 'none';
  }

  selectGroup(id:string, selected:boolean, mode = this.groupSelection): void {
    const members = this.selectionMembers(id,mode);
    if (!members) return;
    const next = new Set(this.store.get().selectedRows);
    for (let i=members.start; i<members.end; i++) {
      if (selected) next.add(members.ids[i]);
      else next.delete(members.ids[i]);
    }
    this.store.set({selectedRows:next});
  }

  /* ---------------- tree data ---------------- */

  isTreeData(): boolean {
    return !!this.treeData;
  }

  protected featureColumns(defs: ColumnDef<T>[]): ColumnDef<T>[] {
    return withTreeColumn(defs, this.treeData, this.autoGroupColumn);
  }

  /** Rows that `sourceIndex` refers to: `data`, or all nested rows with `getChildren`. */
  protected sourceRows(): readonly T[] {
    return this.getTreeRowModel()?.tree.rows ?? this.store.get().data;
  }

  /** Turns tree data on or off, or changes its options and auto group column. */
  setTreeData(options: TreeDataOptions<T> | null | undefined, autoGroupColumn?: Partial<ColumnDef<T>>): void {
    const next = options ?? null;
    const prev = this.treeData;
    const same =
      prev?.getDataPath === next?.getDataPath &&
      prev?.getChildren === next?.getChildren &&
      prev?.includeChildrenOfMatches === next?.includeChildrenOfMatches &&
      !prev === !next;
    if (same && autoGroupColumn === this.autoGroupColumn) return;
    this.treeData = next;
    this.autoGroupColumn = autoGroupColumn;
    this.store.set({
      columns: this.refreshColumns(),
      // Switching the mode changes every row; keep the expansion otherwise.
      ...(!prev !== !next
        ? { focusedCell: null, selection: null, editing: null, treeExpansion: { depth: next?.defaultExpanded ?? 0, toggled: new Set<RowId>() } }
        : null),
    });
  }

  private treeIndex = memo(
    // Not keyed on `getRowId`: an inline one must not rebuild the tree on every render.
    (data: readonly T[], getDataPath: TreeDataOptions<T>['getDataPath'], getChildren: TreeDataOptions<T>['getChildren']) =>
      buildTree(data, (row, i) => this.getRowId(row, i), { getDataPath, getChildren }),
  );
  private treePassing = memo((tree: TreeIndex<T>, cols: Column<T>[], filters: GridState['filters'], quick: string, include: boolean) => {
    if (!Object.keys(filters).length && !quick.trim()) return null;
    const rows = filterRows(tree.rows, cols, filters, quick, this.quickText);
    // Fillers only have a name. A match matters only when it brings its subtree along.
    const fillers = include ? matchingFillers(tree, filters, quick) : [];
    return fillers.length ? Int32Array.from([...rows, ...fillers]) : rows;
  });
  private treeArranged = memo((tree: TreeIndex<T>, passing: Int32Array | null, cols: Column<T>[], aggCols: Column<T>[], sort: SortItem[], include: boolean) =>
    arrangeTree(
      tree,
      passing,
      (idx) => sortRows(tree.rows, idx, cols, sort),
      include,
      aggCols.filter((c) => c.def.aggregate),
    ),
  );
  private treeModel = memo((tree: TreeIndex<T>, arranged: TreeArrangement, expansion: TreeExpansion) => new TreeRowModel(tree, expandTree(tree, arranged, expansion)));

  /** The tree row model in tree data mode, else null. Toggling rows does not re-filter or re-sort. */
  getTreeRowModel(): TreeRowModel<T> | null {
    const t = this.treeData;
    if (!t) return null;
    const s = this.store.get();
    const tree = this.treeIndex(s.data, t.getDataPath, t.getChildren);
    const include = !!t.includeChildrenOfMatches;
    const passing = this.treePassing(tree, s.columns, s.filters, s.quickFilter, include);
    return this.treeModel(tree, this.treeArranged(tree, passing, s.columns, this.aggColumns(s.columns, s.valueColumns), s.sort, include), s.treeExpansion);
  }

  isTreeRowExpanded(id: RowId): boolean {
    const m = this.getTreeRowModel();
    const x = m ? m.nodeOf(id) : -1;
    return x >= 0 && isExpanded(m!.tree, x, this.store.get().treeExpansion);
  }

  toggleTreeRow(id: RowId): void {
    const e = this.store.get().treeExpansion;
    const toggled = new Set(e.toggled);
    if (!toggled.delete(id)) toggled.add(id);
    this.store.set({ treeExpansion: { depth: e.depth, toggled } });
  }

  setTreeRowExpanded(id: RowId, expanded: boolean): void {
    if (this.isTreeRowExpanded(id) !== expanded) this.toggleTreeRow(id);
  }

  /** Expand N levels of local groups or tree data. Use 0 for none and -1 for all. */
  expandToDepth(depth: number): void {
    const levels = depth < 0 || depth === Infinity ? -1 : Math.max(0, Math.floor(depth) || 0);
    if (this.treeData) this.store.set({ treeExpansion: { depth: levels < 0 ? Infinity : levels, toggled: new Set() } });
    else this.store.set({ groupExpansionDepth: levels, expandedGroups: undefined, collapsedGroups: new Set() });
  }

  /** Expands every tree row, or every group when rows are grouped. */
  expandAll(): void {
    this.expandToDepth(-1);
  }

  /** Collapses every tree row, or every group when rows are grouped. */
  collapseAll(): void {
    if (this.treeData || !this.store.get().projection) return this.expandToDepth(0);
    if (!this.store.get().groupBy.length) return;
    // Collapsed groups hide their subgroups: open everything to see all ids.
    this.expandAll();
    const m = this.getRowModel();
    const ids = new Set<string>();
    for (let i = 0; i < m.count; i++) {
      const r = m.sourceIndex(i) < 0 ? m.get(i) : undefined;
      if (r?.kind === 'group') ids.add(r.id);
    }
    this.store.set({ collapsedGroups: ids });
  }

  /**
   * Tree keyboard: 'right' expands a collapsed parent; 'left' collapses an
   * expanded one, else focuses the parent row. Returns false when there is
   * nothing to do, so the caller can move the focus instead.
   */
  treeArrow(rowIndex: number, dir: 'left' | 'right'): boolean {
    const m = this.getTreeRowModel();
    const row = m?.get(rowIndex);
    const info = row?.tree;
    if (!m || !row || !info) return false;
    if (info.hasChildren && info.expanded === (dir === 'left')) {
      this.toggleTreeRow(row.id);
      return true;
    }
    if (dir === 'right' || info.parentId == null) return false;
    this.setFocusedCell({ row: m.indexOfId(info.parentId), col: this.store.get().focusedCell?.col ?? 0 });
    return true;
  }

  /* ---------------- master / detail ---------------- */

  /** True when the row can show a detail panel. */
  isMasterRow(row: DisplayRow<T> | undefined): boolean {
    return this.masterDetail && row?.kind === 'data' && (!this.isRowMaster || this.isRowMaster(row.data));
  }

  isDetailExpanded(id: RowId): boolean {
    return this.store.get().expandedDetails.has(id);
  }

  toggleDetail(id: RowId): void {
    const next = new Set(this.store.get().expandedDetails);
    if (!next.delete(id)) next.add(id);
    this.store.set({ expandedDetails: next });
  }

  setDetailExpanded(id: RowId, open: boolean): void {
    if (this.isDetailExpanded(id) !== open) this.toggleDetail(id);
  }

  /** Records the measured height of an auto-sized detail panel. */
  setDetailHeight(id: RowId, height: number): void {
    const h = Math.max(0, Math.ceil(height));
    const heights = this.store.get().detailHeights;
    if (heights.get(id) !== h) this.store.set({ detailHeights: new Map(heights).set(id, h) });
  }

  /** Height of the detail panel of a master row (when open). */
  getDetailHeight(row: DataRow<T>): number {
    const d = this.detailHeight;
    if (d === undefined) return this.store.get().detailHeights.get(row.id) ?? this.detailHeightEstimate;
    return typeof d === 'number' ? d : d(row.data);
  }

  /* ---------------- row heights ---------------- */

  // The trailing parameters only invalidate the cache; the values are read through the methods above.
  private heightMemo = memo(
    (
      model: RowModel<T>,
      rowHeight: number,
      getRowHeight: ((row: DisplayRow<T>) => number) | null,
      details: ReadonlySet<RowId>,
      _measured: unknown,
      _detailHeight: unknown,
      master: boolean,
      _isRowMaster: unknown,
    ) => {
      const extras = new Map<number, number>();
      if (master) {
        for (const id of details) {
          const i = model.indexOfId(id);
          const row = model.get(i);
          if (row?.kind === 'data' && this.isMasterRow(row)) extras.set(i, this.getDetailHeight(row));
        }
      }
      return new HeightIndex(model.count, rowHeight, getRowHeight && ((i) => getRowHeight(model.get(i)!)), extras);
    },
  );

  /**
   * Vertical layout of the display rows: offsets, heights and visible range.
   * Uniform (no memory) unless `getRowHeight` is set or detail panels are open.
   */
  getHeightIndex(): HeightIndex {
    const s = this.store.get();
    return this.heightMemo(this.getRowModel(), this.rowHeight, this.getRowHeight, s.expandedDetails, s.detailHeights, this.detailHeight, this.masterDetail, this.isRowMaster);
  }

  /* ---------------- moving rows ---------------- */

  /** Whether rows can be reordered now: tree data, or flat rows without sort or groups. */
  canReorderRows(): boolean {
    const s = this.store.get();
    return !!this.treeData || (!s.sort.length && !s.groupBy.length);
  }

  /** What `moveRow` would do, or null when the move is not allowed or changes nothing. */
  planRowMove(id: RowId, targetId: RowId, pos: DropPosition): RowMovePlan | null {
    const tree = this.getTreeRowModel();
    if (tree) {
      const move = treeMove(tree, id, targetId, pos);
      return move && { kind: 'tree', move };
    }
    if (pos === 'inside' || !this.canReorderRows()) return null;
    const ids = reorderIds(this.store.get().data.map((row, i) => this.getRowId(row, i)), id, targetId, pos);
    return ids && { kind: 'flat', ids };
  }

  /**
   * Moves a row next to (or, in tree data, into) a target row. Tree data
   * emits `onRowMove`: the hierarchy comes from your data, so apply it there.
   * Flat data emits `onRowOrderChange` with the ids of all rows in their new
   * order, or reorders the grid's own copy when there is no handler.
   */
  moveRow(id: RowId, targetId: RowId, pos: DropPosition): boolean {
    const plan = this.planRowMove(id, targetId, pos);
    if (!plan) return false;
    if (plan.kind === 'tree') this.callbacks.onRowMove?.(plan.move);
    else if (this.callbacks.onRowOrderChange) this.callbacks.onRowOrderChange(plan.ids);
    else {
      const byId = new Map(this.store.get().data.map((row, i) => [this.getRowId(row, i), row]));
      this.store.set({ data: plan.ids.map((x) => byId.get(x)!) });
    }
    return true;
  }
}
