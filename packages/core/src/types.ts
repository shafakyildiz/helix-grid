import type { TreeDataOptions, TreeExpansion, TreeRowInfo } from './tree';

/** Unique, stable identifier of a row. */
export type RowId = string | number;

export type SortDirection = 'asc' | 'desc';
export type PinSide = 'left' | 'right';
export type Align = 'left' | 'center' | 'right';

export interface SortItem {
  colId: string;
  dir: SortDirection;
}

/** Built-in filter definitions. Custom predicates are supported via `kind: 'custom'`. */
export interface FilterRule {
  colId: string;
  op: 'contains' | 'equals' | 'startsWith' | 'gt' | 'lt' | 'gte' | 'lte' | 'empty' | 'notEmpty';
  value: string;
}
export interface FilterGroup {
  join: 'and' | 'or';
  rules: FilterRule[];
}
export interface AdvancedFilter {
  kind: 'advanced';
  join: 'and' | 'or';
  groups: FilterGroup[];
}
export type ColumnFilter =
  | AdvancedFilter
  | { kind: 'multi'; join: 'and' | 'or'; filters: ColumnFilter[] }
  | { kind: 'text'; op: 'contains' | 'notContains' | 'equals' | 'startsWith' | 'endsWith'; value: string }
  | { kind: 'number'; op: 'eq' | 'neq' | 'lt' | 'lte' | 'gt' | 'gte' | 'between'; value: number; value2?: number }
  | { kind: 'date'; op: 'on' | 'before' | 'after' | 'between'; value: string; value2?: string }
  | { kind: 'set'; values: ReadonlyArray<unknown> }
  | { kind: 'empty'; not?: boolean }
  | { kind: 'custom'; test: (value: unknown) => boolean };

export type FilterModel = Record<string, ColumnFilter>;

export interface ValueGetterParams<T> {
  row: T;
  rowIndex: number;
  column: ColumnDef<T>;
}

export interface ColumnDef<T = any> {
  colSpan?: number | ((row: T) => number);
  rowSpan?: number | ((row: T) => number);
  headerGroup?: string;
  children?: ColumnDef<T>[];
  groupId?: string;
  /** A calculated expression, or true to evaluate source cells that start with "=". */
  formula?: string | true;
  /**
   * Excel export: the cell links to this URL (http, https or mailto). The cell
   * keeps its text and is styled as a link.
   */
  excelHyperlink?: (value: unknown, row: T) => string | null | undefined;
  /** Unique id. Defaults to `field`. */
  id?: string;
  /** Property of the row object. Dot paths (`a.b.c`) are supported. */
  field?: string;
  header?: string;
  /** Computes the cell value. Takes precedence over `field`. */
  valueGetter?: (row: T) => unknown;
  /** Formats the raw value for display, quick filter and copy. */
  valueFormatter?: (value: unknown, row: T) => string;
  width?: number;
  minWidth?: number;
  maxWidth?: number;
  /** Share of free horizontal space, like CSS flex-grow. */
  flex?: number;
  pinned?: PinSide;
  hidden?: boolean;
  align?: Align;
  sortable?: boolean;
  resizable?: boolean;
  filterable?: boolean;
  /** Stable identity for object entries in set filters, including array elements. */
  setFilterKey?: (value: object) => string;
  editable?: boolean | ((row: T) => boolean);
  /** Custom comparator for sorting. Receives raw values. */
  comparator?: (a: unknown, b: unknown, rowA: T, rowB: T) => number;
  /** Parses edited text into the stored value. */
  valueParser?: (text: string, row: T) => unknown;
  /**
   * Return an error message to reject the parsed value. May return a promise:
   * the editor closes, the cell shows as pending, and the value is written
   * only if it resolves without a message. Paste and fill skip cells whose
   * validator returns a promise.
   */
  validate?: (value: unknown, row: T) => string | null | undefined | PromiseLike<string | null | undefined>;
  /** Revert on error (default) or keep the editor open for correction. */
  invalidEditMode?: 'revert' | 'block';
  /** Writes an edited value back into the row. Defaults to setting `field`. */
  valueSetter?: (row: T, value: unknown) => T;
  /** Aggregation used when rows are grouped. */
  aggregate?: AggregateFn | BuiltInAggregate;
  /** Arbitrary user metadata, e.g. renderer hints. */
  meta?: Record<string, unknown>;
  /** Value type hint used for default alignment, filtering and sorting. */
  type?: 'text' | 'number' | 'date' | 'boolean';
  /** CSS class(es) for cells in this column. */
  cellClass?: string | ((value: unknown, row: T) => string | undefined);
  /** Allow grouping by this column from the tool panel / group panel. Default true. */
  enableRowGroup?: boolean;
  /** Allow using this column as a pivot (column label). Default true. */
  enablePivot?: boolean;
  /** Allow aggregating this column as a value. Default true. */
  enableValue?: boolean;
  /** Aggregation functions offered for this column. Defaults to the built-ins. */
  allowedAggFuncs?: string[];
  /** Cell tooltip: `true` shows the formatted value, a function returns the text (empty hides it). */
  tooltip?: boolean | ((value: unknown, row: T) => string | null | undefined);
  /** Header tooltip text. */
  headerTooltip?: string;
  /** Excel number format for exported numbers and dates, such as `'#,##0.00'` or `'yyyy-mm-dd'`. */
  excelFormat?: string;
}

/** A column aggregated as a value (group aggregates, pivot values). */
export interface ValueColumn {
  colId: string;
  /** A built-in aggregate name, or 'custom' for a function `aggregate`. */
  aggFunc: string;
}

export type BuiltInAggregate = 'sum' | 'avg' | 'min' | 'max' | 'count' | 'first' | 'last';
export type AggregateFn = (values: unknown[]) => unknown;

/** A column after defaults have been applied. */
export interface Column<T = any> {
  id: string;
  index: number;
  def: ColumnDef<T>;
  headerPath?: string[];
  header: string;
  width: number;
  minWidth: number;
  maxWidth: number;
  pinned: PinSide | null;
  hidden: boolean;
  align: Align;
  sortable: boolean;
  resizable: boolean;
  filterable: boolean;
  getValue: (row: T) => unknown;
  getRawValue?: (row: T) => unknown;
  format: (value: unknown, row: T) => string;
}

/** Positioned column inside a layout region. */
export interface ColumnSlot<T = any> {
  column: Column<T>;
  /** Left offset within its region. */
  left: number;
  width: number;
}

export interface ColumnLayout<T = any> {
  left: ColumnSlot<T>[];
  center: ColumnSlot<T>[];
  right: ColumnSlot<T>[];
  leftWidth: number;
  centerWidth: number;
  rightWidth: number;
  totalWidth: number;
  /** All visible columns in display order: left, center, right. */
  ordered: Column<T>[];
}

export interface DataRow<T> {
  kind: 'data';
  id: RowId;
  /** Index into the source data array. */
  sourceIndex: number;
  data: T;
  depth: number;
  /** Tree data mode only. */
  tree?: TreeRowInfo;
}

export interface GroupRow {
  /** Non-expandable summary of an open group or the entire filtered result. */
  total?: 'group' | 'grand';
  kind: 'group';
  id: string;
  colId: string;
  value: unknown;
  depth: number;
  /** Number of leaf rows under this group (after filtering). */
  count: number;
  expanded: boolean;
  aggregates: Record<string, unknown>;
  /** Tree data mode only: a filler node for a missing path level (`colId` is the tree column). */
  tree?: TreeRowInfo;
}

export type DisplayRow<T> = DataRow<T> | GroupRow;

export interface CellPosition {
  /** Index into display rows. */
  row: number;
  /** Index into ordered visible columns. */
  col: number;
}

export interface CellRange {
  start: CellPosition;
  end: CellPosition;
}

export interface GridState {
  sort: SortItem[];
  filters: FilterModel;
  quickFilter: string;
  groupBy: string[];
  /** Explicit group expansion overrides. A null depth uses the grid defaults. */
  groupExpansionDepth?: number | null;
  expandedGroups?: ReadonlySet<string>;
  collapsedGroups: ReadonlySet<string>;
  selectedRows: ReadonlySet<RowId>;
  focusedCell: CellPosition | null;
  selection: CellRange | null;
  extraRanges?: CellRange[];
  columnOrder: string[];
  columnWidths: Record<string, number>;
  columnPinned: Record<string, PinSide | null>;
  columnHidden: Record<string, boolean>;
  editing: CellPosition | null;
  /** Cells waiting for an asynchronous `validate`, by row id: column ids. */
  pendingEdits?: ReadonlyMap<RowId, readonly string[]>;
  /** Tree data: which rows are expanded. */
  treeExpansion: TreeExpansion;
  /** Master/detail: rows whose detail panel is open. */
  expandedDetails: ReadonlySet<RowId>;
  pivotMode: boolean;
  /** Column ids used as pivot column labels. */
  pivotColumns: string[];
  /** Aggregated value columns. Seeded from `ColumnDef.aggregate`. */
  valueColumns: ValueColumn[];
  /** Client-side pagination: zero-based page index. */
  page?: number;
  /** Client-side pagination: rows per page. 0 or unset turns pagination off. */
  pageSize?: number;
}

export interface ClipboardOptions<T> {
  includeHeaders?: boolean;
  copyCell?: (text:string, column:Column<T>, row:DisplayRow<T>) => string;
  pasteCell?: (text:string, column:Column<T>, row:DataRow<T>) => string | null;
  /** Return a replacement matrix, or null to cancel before any cells change. */
  beforePaste?: (matrix:string[][], start:CellPosition) => string[][] | null;
}

export interface GridOptions<T = any> {
  clipboard?: ClipboardOptions<T>;
  data: readonly T[];
  columns: ColumnDef<T>[];
  getRowId?: (row: T, index: number) => RowId;
  rowHeight?: number;
  headerHeight?: number;
  initialState?: Partial<GridState>;
  groupSelection?: 'descendants' | 'filteredDescendants';
  /** Local groups initially open through N levels. -1 opens all levels (default). */
  groupDefaultExpanded?: number;
  groupDisplayType?: 'groupRows' | 'singleColumn' | 'multipleColumns';
  groupTotalRow?: 'top' | 'bottom';
  grandTotalRow?: 'top' | 'bottom';
  /** A pure predicate overriding groupDefaultExpanded for local groups. */
  isGroupOpenByDefault?: (group: Omit<GroupRow, 'expanded'>) => boolean;
  defaultColumn?: Partial<ColumnDef<T>>;
  /** Per-row height. Return the same value for the same row; memoize the function. */
  getRowHeight?: (row: DisplayRow<T>) => number;
  /** Shows `data` as a tree. */
  treeData?: TreeDataOptions<T> | null;
  /** Overrides for the tree's auto group column (header 'Group' by default). */
  autoGroupColumn?: Partial<ColumnDef<T>>;
  /** Hide a column while rows are grouped by it; it reappears when ungrouped. */
  hideGroupedColumns?: boolean;
  /**
   * Clicking a column header selects every cell in the column instead of
   * sorting. Shift extends to a range of columns, Ctrl/Cmd adds a column.
   * Sort with Enter, the column menu or `setSort`.
   */
  columnSelection?: boolean;
  /**
   * `'fullRow'` edits every editable cell of a row together: Enter or leaving
   * the row saves all of them as one undo step, Escape discards them.
   */
  editType?: 'cell' | 'fullRow';
  /** Custom formula functions, e.g. `{ TAX: (x) => x * 0.2 }`. Built-in names take precedence. */
  formulaFunctions?: import('./formula').FormulaFunctions;
}
