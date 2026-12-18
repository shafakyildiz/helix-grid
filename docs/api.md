# API reference

The table uses React prop names. For event bindings, instance access and custom content, see the [Vue](../packages/vue/README.md) and [Angular](../packages/angular/README.md) examples.

## `<HelixGrid>` props

`HelixGridProps<T>`:

| Prop | Type | Default | Description |
|---|---|---|---|
| `data` | `readonly T[]` | required | Rows. Compared by identity: pass a new array to update. |
| `dataSource` | `DataSource<T>` | | Load flat rows from a [remote or local source](./data-source.md). Pass an empty array as `data`. |
| `pageSize` | `number` | 100 | Maximum rows per request. |
| `loadingMode` | `'pages' \| 'infinite'` | `'pages'` | Page controls or append on scroll. |
| `pagination` | `boolean` | `false` | [Client-side pages](./features.md#pagination) for local `data`, with a footer. Ignored with `dataSource`. |
| `paginationPageSize` | `number` | `100` | Rows per page with `pagination`. |
| `paginationPageSizeSelector` | `readonly number[] \| false` | `[20, 50, 100]` | Page sizes offered in the footer. `false` hides the selector. |
| `exportOptions` | `GridExportSettings` | | File name and CSV, Excel and PDF options for the context menu's [export actions](./export.md#export-settings-for-the-menu). |
| `floatingFilters` | `boolean` | `false` | A [row under the header](./features.md#floating-filters) that shows and edits each column's filter. |
| `hideGroupedColumns` | `boolean` | `false` | Hides a column while rows are grouped by it. |
| `columns` | `HelixColumn<T>[]` | required | Column definitions ([Columns](./columns.md)). Keep the array stable. |
| `getRowId` | `(row, index) => string \| number` | index | Stable row id, used for selection. |
| `rowHeight` | `number` | from `density` | Row height in px. Overrides `density`. |
| `headerHeight` | `number` | `max(rowHeight + 4, 36)` | Header height in px. |
| `density` | `'compact' \| 'normal' \| 'comfortable'` | `'normal'` | 30 / 36 / 44 px rows plus matching padding. |
| `theme` | `'light' \| 'dark' \| 'auto'` | `'light'` | `'auto'` follows `prefers-color-scheme`. |
| `checkboxSelection` | `boolean` | `false` | Adds a pinned checkbox column with a select-all header. |
| `rowSelection` | `'single' \| 'multiple' \| false` | `'multiple'` with `checkboxSelection`, else `false` | Click and Space selection. |
| `defaultColumn` | `Partial<HelixColumn<T>>` | | Defaults merged into every column. Read once, when the grid is created. |
| `initialState` | `Partial<GridState>` | | Initial sort, filters, grouping, column widths and so on. Read once, when the grid is created. |
| `quickFilter` | `string` | | Controlled quick-filter text. |
| `groupBy` | `string[]` | | Controlled group-by column ids. `[]` removes grouping. |
| `onCellValueChange` | `(change: CellValueChange<T>) => void` | | Called when an edit is committed. When set, the grid does not change its data itself. |
| `onCellValuesChange` | `(changes: CellValueChange<T>[]) => void` | | Batched changes for paste, fill, clear and history. Apply the new rows in order by source index. |
| `onSelectionChange` | `(ids: RowId[]) => void` | | Selected row ids after every selection change. |
| `onStateChange` | `(state: GridState) => void` | | Called after every state change. |
| `onRowClick` | `(row, event) => void` | | Click on a data row. |
| `onRowDoubleClick` | `(row, event) => void` | | Double-click on a data row. |
| `gridRef` | `Ref<Grid<T>>` | | Receives the `Grid` instance. |
| `emptyState` | `ReactNode` | icon + "No rows to show" | Shown when there are no rows, including when filters hide every row. |
| `editType` | `'cell' \| 'fullRow'` | `'cell'` | Edit one cell, or every editable cell of a row together ([Full-row editing](./spreadsheet.md#full-row-editing)). |
| `columnSelection` | `boolean` | `false` | Header clicks select whole columns instead of sorting ([Spreadsheet](./spreadsheet.md)). |
| `formulaFunctions` | `Record<string, (...args: number[]) => number>` | | Custom [formula functions](./expressions.md#custom-functions). |
| `loading` | `boolean` | while a `dataSource` loads | Shows a [loading animation](./features.md#loading-animations) over the rows. |
| `loadingAnimation` | `'skeleton' \| 'shimmer' \| 'spinner' \| 'dots' \| 'bar'` | `'skeleton'` | Which animation to show. |
| `loadingOverlay` | `ReactNode` | | Custom content shown in place of the animation. |
| `loadingText` | `string` | `'Loading…'` | Screen reader text, also shown by `spinner` and `dots`. |
| `loadingDelay` | `number` | `0` | Milliseconds to wait before showing the animation. |
| `rowClassName` | `(row, index) => string \| undefined` | | Extra classes for data rows. |
| `className` | `string` | | Extra class on `.hx-root`. |
| `style` | `CSSProperties` | | Inline style on `.hx-root`. |
| `aria-label` | `string` | | Accessible name of the grid. |
| `overscan` | `number` | `8` | Rows rendered beyond the viewport on each side. |
| `striped` | `boolean` | `false` | Alternate row backgrounds. |
| `sideBar` | `boolean \| SideBarDef<T>` | `false` | Tool panels at the grid edge ([Side bar](./side-bar.md)). |
| `rowGroupPanel` | `'always' \| 'onlyWhenGrouping'` | | Bar above the header to group by dragging columns. |
| `groupRowRenderer` | `(row: GroupRow) => ReactNode` | | Custom group row label. |
| `treeData`, `autoGroupColumn` | `TreeDataOptions<T>`, `Partial<HelixColumn<T>>` | | [Tree data](./rows.md#tree-data). |
| `detailRenderer`, `detailHeight`, `isRowMaster`, `masterDetailToggleColumn` | | | [Master/detail](./rows.md#master--detail). |
| `getRowHeight` | `(row: DisplayRow<T>) => number` | | [Height per row](./rows.md#row-heights). |
| `rowNumbers` | `boolean` | `false` | [Row number column](./rows.md#row-numbers). |
| `rowDragging`, `onRowOrderChange`, `onRowMove` | | | [Row dragging](./rows.md#row-dragging). |

## Grid instance

`gridRef` gives you the engine instance (`Grid<T>` from `@helixgrid/core`). The ref is set after the component mounts. Changes made through the instance re-render the grid.

```tsx
import { HelixGrid, type Grid } from '@helixgrid/react';

const gridRef = useRef<Grid<Person>>(null);
// …
<HelixGrid gridRef={gridRef} data={rows} columns={columns} />;
// …
gridRef.current?.setSort([{ colId: 'age', dir: 'desc' }]);
```

Methods that take an optional `viewportWidth` use it to resolve `flex` column widths. Column order does not depend on it, so the default of `0` is fine for imperative calls.

### State

| Member | Description |
|---|---|
| `state` | Current `GridSnapshot<T>`: `GridState` plus `data` and resolved `columns`. |
| `getGridState(): GridState` | Live state without `data` and `columns`. Contains `Set`s. |
| `getState(): HelixState`, `setState(state)` | JSON-serializable state to save and restore ([State persistence](./state.md)). |
| `getColumnState()`, `applyColumnState(items, options?)` | Order, width, pinning, visibility, sort, grouping, pivot and aggregation per column. |
| `getFilterState()`, `setFilterState(model)` | Column filters, without `custom` predicates. `setFilterState` replaces all filters. |
| `store` | The underlying `Store`. `store.subscribe(listener)` returns an unsubscribe function. `store.get()` returns the snapshot. |
| `rowHeight`, `headerHeight` | Current sizes in px. |

`GridState`:

```ts
interface GridState {
  sort: SortItem[];                         // { colId, dir: 'asc' | 'desc' }[]
  filters: Record<string, ColumnFilter>;
  quickFilter: string;
  groupBy: string[];
  collapsedGroups: ReadonlySet<string>;     // group ids
  selectedRows: ReadonlySet<RowId>;
  focusedCell: CellPosition | null;         // { row, col } in display coordinates
  selection: CellRange | null;              // { start, end }
  columnOrder: string[];
  columnWidths: Record<string, number>;
  columnPinned: Record<string, 'left' | 'right' | null>;
  columnHidden: Record<string, boolean>;
  editing: CellPosition | null;
  pivotMode: boolean;
  pivotColumns: string[];
  valueColumns: ValueColumn[];              // { colId, aggFunc }[]
}
```

### Data and columns

| Method | Description |
|---|---|
| `setData(data)` | Replace the rows (the component calls this for the `data` prop). |
| `setColumns(defs)` | Replace the column definitions. |
| `getColumn(id)` | Resolved `Column<T>`, or `undefined`. |
| `getLayout(viewportWidth)` | `ColumnLayout`: `left` / `center` / `right` slots with offsets and widths, `ordered` visible columns. |
| `getRowModel()` | The current `RowModel`: `count`, `get(i)`, `sourceIndex(i)`, `indexOfId(id)`, `dataIds()`. |
| `getRowCount()` | Number of display rows (data and group rows). |

### Sorting

| Method | Description |
|---|---|
| `toggleSort(colId, multi = false)` | Cycle asc → desc → none. With `multi`, add to or update the existing sort. |
| `setSort(sort)` | Replace the sort model. |
| `getSortDirection(colId)` | `'asc' \| 'desc' \| null`. |

### Filtering

| Method | Description |
|---|---|
| `setFilter(colId, filter \| null)` | Set or remove a column filter. Clears the focused cell and range. |
| `setQuickFilter(text)` | Set the quick filter. Clears the focused cell and range. |
| `getDistinctValues(colId, limit = 1000)` | Distinct raw values of a column. |

### Pagination

| Method | Description |
|---|---|
| `setPageSize(n)` | Rows per page. `0` turns client-side pagination off. Keeps the first row of the current page in view. |
| `getPageSize()` | Rows per page, or `0` when off. Always `0` with a remote data source. |
| `setPage(index)` / `getPage()` | Zero-based page, clamped to the last page. |
| `getPageCount()` | Number of pages, at least `1`. |
| `getRowModel()` / `getFullRowModel()` | Rows on the current page / all rows after filter, sort and grouping. |

### Grouping

| Method | Description |
|---|---|
| `setGroupBy(colIds)` | Group by columns. Resets the collapsed state. |
| `toggleGroup(groupId)` | Collapse or expand a group. |
| `setValueColumns(values)` | Set the aggregated columns, `{ colId, aggFunc }[]`. Replaces what `ColumnDef.aggregate` implies. |
| `setPivotMode(on)`, `setPivotColumns(colIds)` | Set the pivot state. |

### Columns

| Method | Description |
|---|---|
| `setColumnWidth(colId, width)` | Set a width (clamped to min/max, rounded). |
| `pinColumn(colId, 'left' \| 'right' \| null)` | Pin or unpin. |
| `setColumnHidden(colId, hidden)` | Hide or show. |
| `moveColumn(colId, beforeId \| null)` | Move a column before another, or to the end. |

### Row selection

| Method | Description |
|---|---|
| `selectRow(id, mode = 'toggle')` | `'toggle'`, `'single'` (replace the selection), or `'range'` (from the last toggled or single-selected row). |
| `selectAll()` | Select every row that passes the filters. |
| `clearRowSelection()` | Clear the selection. |
| `isRowSelected(id)` | `boolean`. |
| `getSelectAllState()` | `'all' \| 'some' \| 'none'`. |
| `getSelectedRows()` | Selected row objects, in `data` order. |

### Focus, ranges and clipboard

| Method | Description |
|---|---|
| `setFocusedCell(pos \| null, extend = false)` | Focus a cell (clamped to the grid). With `extend`, extend the range instead. |
| `moveFocus(dRow, dCol, extend = false, viewportWidth = 0)` | Move focus, or the range end, by an offset. |
| `getSelectionText(viewportWidth = 0)` | The range as TSV, as used by Cmd/Ctrl+C. |
| `Grid.normalizeRange(range)` | Static. Orders `start`/`end` so that start is top-left. |

### Editing

| Method | Description |
|---|---|
| `isEditable(displayRow, column)` | Whether a cell can be edited. |
| `startEditing(pos, viewportWidth = 0)` | Start editing. Returns `false` if the cell is not editable. |
| `stopEditing()` | Leave edit mode without committing. |
| `commitEdit(pos, text, viewportWidth = 0)` | Parse and apply `text` to a cell (see [Editing](./features.md#editing)). |

### Callbacks

`grid.callbacks` holds `onCellValueChange` and `onStateChange`. The React component sets them from props on every render, so use the props instead.

## Other exports

From `@helixgrid/react`:

| Export | Description |
|---|---|
| `HelixGrid` | The component. |
| `SELECT_COL_ID` | `'__hx_select'`, the id of the checkbox column. |
| `autoSize(grid, column, root?)` | Fit a column to its content (header and the first 2,000 rows, measured with canvas). |
| `useGridState(grid, selector)` | Subscribe to a slice of grid state. Re-renders only when the selected value changes (`Object.is`). |
| `useElementSize(ref)` | `{ width, height }` of an element, via `ResizeObserver`. |
| Types | `HelixColumn`, `HelixGridProps`, `CellContext`, `HeaderContext`, `Density`. |
| Everything from `@helixgrid/core` | Re-exported. |

`useGridState` is handy for toolbars outside the grid:

```tsx
function SortBadge({ grid }: { grid: Grid<Person> }) {
  const sort = useGridState(grid, (s) => s.sort);
  return <span>{sort.length ? `Sorted by ${sort.map((s) => s.colId).join(', ')}` : 'Unsorted'}</span>;
}
```

From `@helixgrid/core` (headless use):

| Export | Description |
|---|---|
| `Grid`, `createGrid(options)` | The engine. `GridOptions`: `data`, `columns`, `getRowId`, `rowHeight` (36), `headerHeight` (40), `initialState`, `defaultColumn`. |
| `initialGridState()` | A fresh default `GridState`. |
| `Store`, `memo` | The external store and the last-call memoizer used by the pipeline. |
| `resolveColumns`, `computeLayout` | Column resolution and layout. |
| `filterRows`, `sortRows`, `groupRows`, `compileFilter`, `AGGREGATES`, `RowModel` | Pipeline stages. |
| `rowRange`, `columnRange`, `sameRange`, `scrollScale`, `MAX_SCROLL_HEIGHT` | Virtualization math. |
| `getPath`, `setPath`, `humanize`, `clamp` | Utilities. |

```ts
import { createGrid } from '@helixgrid/core';

const grid = createGrid({ data, columns: [{ field: 'name' }, { field: 'age', type: 'number' }] });
grid.setFilter('age', { kind: 'number', op: 'gte', value: 18 });
grid.toggleSort('name');
const model = grid.getRowModel();
for (let i = 0; i < model.count; i++) console.log(model.get(i));
```

## Spreadsheet and native rendering

The [native adapters](./native.md) share the DOM renderer and the same core column and selection models as React. See [spreadsheet controls](./spreadsheet.md) for range APIs, pinned rows and grouped headers, and [expressions](./expressions.md) for computed values and filters.
