import type { CSSProperties, ReactNode } from 'react';
import type { CellValueChange, Column, ColumnDef, DataRow, Grid, GridState, GroupRow, RowId } from '@helixgrid/core';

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
  /** Custom cell renderer. Keep it cheap: it runs for every visible cell. */
  cell?: (ctx: CellContext<T>) => ReactNode;
  /** Custom header content. */
  headerCell?: (ctx: HeaderContext<T>) => ReactNode;
  /** Custom editor. Call `commit(text)` or `cancel()`. */
  editor?: (ctx: CellContext<T> & { initial: string; commit: (text: string) => void; cancel: () => void }) => ReactNode;
}

export type Density = 'compact' | 'normal' | 'comfortable';

export interface HelixGridProps<T> {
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
  /** Controlled group-by column ids. */
  groupBy?: string[];
  onCellValueChange?: (change: CellValueChange<T>) => void;
  onSelectionChange?: (ids: RowId[]) => void;
  onStateChange?: (state: GridState) => void;
  onRowClick?: (row: T, event: React.MouseEvent) => void;
  onRowDoubleClick?: (row: T, event: React.MouseEvent) => void;
  /** Receives the grid instance for imperative control. */
  gridRef?: React.Ref<Grid<T>>;
  /** Shown when there are no rows. */
  emptyState?: ReactNode;
  rowClassName?: (row: T, index: number) => string | undefined;
  className?: string;
  style?: CSSProperties;
  'aria-label'?: string;
  /** Rows rendered beyond the viewport on each side. */
  overscan?: number;
  /** Row striping. */
  striped?: boolean;
  /** Renders the group row label. */
  groupRowRenderer?: (row: GroupRow) => ReactNode;
}

export type { DataRow, GroupRow };
