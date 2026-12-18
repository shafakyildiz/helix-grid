import type { CSSProperties, ReactNode } from 'react';
import type { CellValueChange, Column, ColumnDef, DataRow, DisplayRow, Grid, GridState, GridOptions, GroupRow, RowId, RowMove, TreeDataOptions } from '@helixgrid/core';
import type { DetailContext } from './rowFeatures';
import type { SideBarDef } from './SideBar';

export interface CellContext<T> {
  value: unknown;
  formatted: string;
  row: T;
  rowId: RowId;
  rowIndex: number;
  column: Column<T>;
  grid: Grid<T>;
}

export interface HeaderContext<T> {
  column: Column<T>;
  grid: Grid<T>;
}

export interface HelixColumn<T = any> extends ColumnDef<T> {
  children?: HelixColumn<T>[];
  /** Custom cell renderer. Keep it cheap: it runs for every visible cell. */
  cell?: (ctx: CellContext<T>) => ReactNode;
  /** Custom header content. */
  headerCell?: (ctx: HeaderContext<T>) => ReactNode;
  /**
   * Custom editor. Call `commit(text, nav?)` or `cancel()`. The text is parsed
   * like typed input (`valueParser`, or by value type). Without a custom
   * editor, a built-in one is chosen: select when `meta.options` is a string
   * array, otherwise by `type` (number, date, boolean toggle) or text.
   */
  editor?: (ctx: CellContext<T> & { initial: string; commit: (text: string, nav?: EditNav) => void; cancel: () => void }) => ReactNode;
}

/** Where focus moves after an editor commits: Enter/Shift+Enter, Tab/Shift+Tab. */
export type EditNav = 'down' | 'up' | 'next' | 'prev' | 'fill';

export type Density = 'compact' | 'normal' | 'comfortable';

export interface HelixGridProps<T> {
  statusBar?: boolean;
  fillHandle?: boolean;
  /** Header clicks select whole columns instead of sorting; Shift extends, Ctrl/Cmd adds. */
  columnSelection?: boolean;
  /** `'fullRow'` edits every editable cell of a row together; Enter saves the row, Escape discards it. */
  editType?: 'cell' | 'fullRow';
  /** Custom formula functions, e.g. `{ TAX: (x) => x * 0.2 }`. */
  formulaFunctions?: import('@helixgrid/core').FormulaFunctions;
  enableCellFlash?: boolean;
  pinnedTopRows?: readonly T[];
  pinnedBottomRows?: readonly T[];
  localeText?: Record<string,string>;
  data: readonly T[];
  columns: HelixColumn<T>[];
  getRowId?: (row: T, index: number) => RowId;
  /** Row height in px. Overrides density. */
  rowHeight?: number;
  headerHeight?: number;
  density?: Density;
  theme?: 'light' | 'dark' | 'auto';
  /** Adds a pinned checkbox column. */
  checkboxSelection?: boolean;
  rowSelection?: 'single' | 'multiple' | false;
  defaultColumn?: Partial<HelixColumn<T>>;
  initialState?: Partial<GridState>;
  /** Controlled quick filter text. */
  quickFilter?: string;
  dataSource?: import('@helixgrid/core').DataSource<T>;
  pageSize?: number;
  loadingMode?: import('@helixgrid/core').LoadingMode;
  /** Controlled group-by column ids. */
  groupBy?: string[];
  clipboard?: GridOptions<T>['clipboard'];
  groupDisplayType?: GridOptions<T>['groupDisplayType'];
  groupTotalRow?: 'top' | 'bottom';
  grandTotalRow?: 'top' | 'bottom';
  stickyGroupRows?: boolean;
  groupSelection?: 'descendants' | 'filteredDescendants';
  groupDefaultExpanded?: number;
  isGroupOpenByDefault?: GridOptions<T>['isGroupOpenByDefault'];
  /** A single cell edit (and each change of a batch when `onCellValuesChange` is not set). */
  onCellValueChange?: (change: CellValueChange<T>) => void;
  /**
   * Batched changes from paste, clear, fill-down and undo/redo. Changes to the
   * same row are chained: apply in order with `next[c.sourceIndex] = c.newRow`.
   */
  onCellValuesChange?: (changes: CellValueChange<T>[]) => void;
  onSelectionChange?: (ids: RowId[]) => void;
  onStateChange?: (state: GridState) => void;
  onRowClick?: (row: T, event: React.MouseEvent) => void;
  onRowDoubleClick?: (row: T, event: React.MouseEvent) => void;
  /** Receives the grid instance for imperative control. */
  gridRef?: React.Ref<Grid<T>>;
  /** Shown when there are no rows. */
  emptyState?: ReactNode;
  /**
   * Shows a loading animation over the rows. A `dataSource` shows it on its own
   * while a page loads, unless this is `false`.
   */
  loading?: boolean;
  /** `'skeleton'` (default), `'shimmer'`, `'spinner'`, `'dots'` or `'bar'`. */
  loadingAnimation?: import('./Loading').LoadingAnimation;
  /** Replaces the animation with custom content in a centered card. */
  loadingOverlay?: ReactNode;
  /** Text announced to screen readers, and shown by spinner and dots. Default "Loading…". */
  loadingText?: string;
  /** Waits this many ms before showing the animation, so quick loads don't flash. Default 0. */
  loadingDelay?: number;
  rowClassName?: (row: T, index: number) => string | undefined;
  className?: string;
  style?: CSSProperties;
  'aria-label'?: string;
  /** Rows rendered beyond the viewport on each side. */
  overscan?: number;
  /** Row striping. */
  striped?: boolean;
  /**
   * Side bar with tool panels. `true` shows the Columns and Filters panels;
   * pass an object to choose panels, the side, or add custom ones.
   */
  sideBar?: boolean | SideBarDef<T>;
  /** Bar above the header where columns are dragged to group rows. */
  rowGroupPanel?: 'always' | 'onlyWhenGrouping';
  /** Renders the group row label. */
  groupRowRenderer?: (row: GroupRow) => ReactNode;
  /** Height per row, in px. Memoize it: a new function re-measures every row. */
  getRowHeight?: (row: DisplayRow<T>) => number;
  /** Shows the data as a tree, from a path per row or nested children. Memoize its functions. */
  treeData?: TreeDataOptions<T>;
  /** Overrides for the tree's group column (header, width, field, cell, …). */
  autoGroupColumn?: Partial<HelixColumn<T>>;
  /** Master/detail: renders the panel below an expanded row. */
  detailRenderer?: (ctx: DetailContext<T>) => ReactNode;
  /** Detail panel height. Omit to fit the content. */
  detailHeight?: number | ((row: T) => number);
  /** Which rows have a detail panel. Default: all. */
  isRowMaster?: (row: T) => boolean;
  /** Column that holds the detail chevron. Default: the first column. */
  masterDetailToggleColumn?: string;
  /** Adds a pinned row number column. */
  rowNumbers?: boolean;
  /** Adds a drag handle column to move rows. */
  rowDragging?: boolean;
  /** Flat data: ids of all rows after a drag. Without it the grid reorders its own copy. */
  onRowOrderChange?: (ids: RowId[]) => void;
  /** Client-side pagination of local data. Use `pageSize` for remote `dataSource` pages. */
  pagination?: boolean;
  /** Rows per page with `pagination`. Default 100. */
  paginationPageSize?: number;
  /** Page sizes offered in the footer; `false` hides the selector. Default [20, 50, 100]. */
  paginationPageSizeSelector?: readonly number[] | false;
  /** File name and CSV, Excel and PDF options for the context menu export actions. */
  exportOptions?: import('@helixgrid/core').GridExportSettings;
  /** A row under the header that shows and edits each column's filter. */
  floatingFilters?: boolean;
  /** Hide a column while rows are grouped by it. */
  hideGroupedColumns?: boolean;
  /** Tree data: a row was dropped under a new parent or at a new position. */
  onRowMove?: (move: RowMove) => void;
}

export type { DataRow, GroupRow };
