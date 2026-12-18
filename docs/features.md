# Features

Most examples use `gridRef` to get the [`Grid` instance](./api.md#grid-instance):

```tsx
const gridRef = useRef<Grid<Person>>(null);
<HelixGrid data={rows} columns={columns} gridRef={gridRef} />;
```

## Sorting

- Clicking a header cycles **ascending → descending → none**.
- **Shift**-click (or Cmd/Ctrl-click) adds the column as another sort key. Clicking it again with the modifier flips its direction in place, and a third time removes it. Sorted headers show their sort position (1, 2, …) when more than one column is sorted.
- Columns with `sortable: false` ignore header clicks.

How sorting works:

- Numbers and `Date`s compare numerically. Strings compare case-insensitively. A custom `comparator(a, b, rowA, rowB)` receives raw values.
- `null`, `undefined` and `NaN` always sort last, in either direction.
- The sort is stable: rows with equal keys keep their original order.

Programmatic control:

```ts
grid.toggleSort('age');            // like a click
grid.toggleSort('name', true);     // like a shift-click
grid.setSort([{ colId: 'city', dir: 'asc' }, { colId: 'age', dir: 'desc' }]);
grid.getSortDirection('age');      // 'asc' | 'desc' | null
```

An initial sort can be passed with `initialState={{ sort: [...] }}`.

## Filtering

### Column filters

Column filters are set by column id and combined with AND. They test the column's **raw** value (from `field`/`valueGetter`), not the formatted text.

```ts
grid.setFilter('name', { kind: 'text', op: 'contains', value: 'ada' });
grid.setFilter('age', { kind: 'number', op: 'between', value: 18, value2: 65 });
grid.setFilter('city', { kind: 'set', values: ['Paris', 'Rome'] });
grid.setFilter('email', { kind: 'empty', not: true });
grid.setFilter('score', { kind: 'custom', test: (v) => (v as number) % 2 === 0 });
grid.setFilter('age', null); // remove
```

| `kind` | Fields | Behavior |
|---|---|---|
| `text` | `op`: `contains`, `notContains`, `equals`, `startsWith`, `endsWith`; `value: string` | Case-insensitive on `String(value)`. `null` counts as `''`. An empty `value` matches everything. |
| `number` | `op`: `eq`, `neq`, `lt`, `lte`, `gt`, `gte`, `between`; `value: number`; `value2?: number` | Non-numbers are converted with `Number()`. `null` and `''` become `NaN` and fail every comparison except `neq`. `between` is inclusive; a missing `value2` means no upper bound. |
| `set` | `values: unknown[]` | Keeps rows whose value is in `values` (`Set` membership, so the comparison is by identity for objects). |
| `empty` | `not?: boolean` | Matches `null`, `undefined`, `''` and `NaN`. With `not: true`, matches everything else. |
| `custom` | `test: (value) => boolean` | Your own predicate. |

Filtered columns show a dot in the header. `grid.getDistinctValues(colId, limit = 1000)` returns the distinct raw values of a column, which is useful for building set-filter UIs. Setting a filter clears the focused cell and range.

Initial filters: `initialState={{ filters: { city: { kind: 'set', values: ['Paris'] } } }}`.

### Quick filter

The `quickFilter` prop filters across all columns:

```tsx
const [q, setQ] = useState('');
<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" />
<HelixGrid data={rows} columns={columns} quickFilter={q} />
```

- The text is split on whitespace, and every term must appear in the row (AND), case-insensitively.
- It matches each column's **formatted** text (the `valueFormatter` output), so users can search for what they see. Columns with `hidden: true` in their definition are skipped.
- Each row's search text is cached per row object, so typing stays fast on large data sets. For very large data, consider passing a deferred value (`useDeferredValue`).

`grid.setQuickFilter(text)` does the same thing imperatively.

## Grouping and aggregation

```tsx
<HelixGrid data={rows} columns={columns} groupBy={['country', 'city']} />
```

- `groupBy` is a list of column ids, outermost first. Group rows show the value (or `(empty)`), a count of leaf rows, and a chevron.
- Groups start expanded. Click the group row's toggle, or focus it and press **Enter**, to collapse or expand it. `grid.toggleGroup(groupId)` does the same.
- Group order follows the current sort: groups appear in the order their first row appears. Sort by the grouped column to get sorted groups.
- Values are bucketed by identity. `Date`s are bucketed by timestamp.
- Columns with an [`aggregate`](./columns.md#aggregation) show aggregates on group rows, computed over the filtered rows in each group.
- Changing the `groupBy` prop (or calling `grid.setGroupBy`) resets the collapsed state. Pass `[]` to remove grouping.
- `groupRowRenderer={(group) => ReactNode}` replaces the label (value and count) of each group row. `group` is a `GroupRow`: `{ id, colId, value, depth, count, expanded, aggregates }`.

- `hideGroupedColumns` hides a column while rows are grouped by it, and shows it again when the grouping is removed. Saved column visibility is not changed.

## Pagination

```tsx
<HelixGrid data={rows} columns={columns} pagination paginationPageSize={50} />
```

- Splits the filtered, sorted and grouped rows into pages and adds a footer with the row range, a page size selector, first, previous, next and last buttons, and an editable page number.
- Filtering, the quick filter and grouping return to the first page. If rows are removed, the page is clamped to the last one. Changing the page size keeps the first row of the current page in view.
- Keyboard navigation, ranges, copy and paste work within the current page. Select all, the select-all checkbox, and CSV and Excel export cover every page.
- Group rows count as rows, so a group can start on one page and continue on the next.
- The page and page size are part of [saved state](./state.md) as `pagination`.
- With a `dataSource`, use `pageSize` and `loadingMode` instead; the source pages itself ([Pagination and incremental loading](./data-source.md)).
- Labels can be translated through `localeText`: `Rows per page`, `of`, `Page`, `First page`, `Previous page`, `Next page`, `Last page`, `Pagination`.

## Floating filters

```tsx
<HelixGrid data={rows} columns={columns} floatingFilters />
```

A row under the header shows each column's filter and lets users change it without opening the filter panel. Typing applies after a 300 ms pause, or at once on **Enter**; **Escape** restores the current filter.

| Column type | Input | Examples |
|---|---|---|
| text | Contains, or the operator already chosen in the panel | `ada` |
| `number` | Optional `=`, `!=`, `<`, `<=`, `>`, `>=`, or a range `a..b` | `>= 30`, `10..50` |
| `date` | ISO date, optionally with `<` (before) or `>` (after), or a range | `2024-03-01`, `<2024-01-01` |
| `boolean` | none | |

Input that cannot be parsed yet is marked invalid and leaves the filter unchanged. Filters the input cannot show, such as set, blank and combined filters, appear as a short summary with a clear button. The parsing rules are exported from `@helixgrid/core` as `parseFloating` and `floatingText`.

## Tooltips

Set `tooltip` on a column to show a tooltip after hovering a cell for about half a second, and `headerTooltip` for its header ([Columns](./columns.md#option-reference)). The React, Vue and Angular components draw one shared, themed tooltip; the native packages use the browser's `title` tooltip. Tooltips close on scroll, wheel, pointer down and key press.

## Loading animations

Set `loading` to cover the rows with a loading animation, and choose one with `loadingAnimation`:

| Animation | Looks like | Rows |
| --- | --- | --- |
| `'skeleton'` (default) | Pulsing gray bars laid out in the grid's columns and rows | Hidden |
| `'shimmer'` | The same bars with a light sweeping across them | Hidden |
| `'spinner'` | A spinner and "Loading…" in a card | Dimmed |
| `'dots'` | Three bouncing dots and "Loading…" in a card | Dimmed |
| `'bar'` | A thin moving line under the header | Still usable |

```tsx
<HelixGrid data={rows} columns={columns} loading={isFetching} loadingAnimation="shimmer" />
```

- With a `dataSource`, the animation shows on its own while a page loads. Set `loading={false}` to turn that off.
- `loadingText` sets the text read by screen readers, and shown by `spinner` and `dots`. The default is "Loading…", or the `'Loading…'` key of `localeText`.
- `loadingOverlay` replaces the animation with your own content in a centered card. In Vue use the `loading` slot; in Angular pass a string or template.
- `loadingDelay` (ms, React, Vue and Angular) waits before showing the animation, so loads that finish quickly don't flash.
- The header stays visible. The grid is marked `aria-busy`, and the "No rows" message is hidden while loading.
- The animations follow the theme colors, and slow down or stop when the user prefers reduced motion. Override `--hx-skeleton`, `--hx-skeleton-shine` and `--hx-loading-backdrop` to restyle them.

## Row selection

### Checkbox selection

```tsx
<HelixGrid
  data={rows}
  columns={columns}
  getRowId={(r) => r.id}
  checkboxSelection
  onSelectionChange={(ids) => setSelected(ids)}
/>
```

- `checkboxSelection` adds a 44px checkbox column pinned to the left (id `SELECT_COL_ID`, `'__hx_select'`).
- Click a checkbox to toggle a row. **Shift**-click selects the range from the last toggled row.
- The header checkbox selects every row that passes the current filters, or clears the selection if all are selected. It shows a mixed state when some rows are selected.
- `checkboxSelection` implies `rowSelection="multiple"`.

### Click selection

Without checkboxes, set `rowSelection`:

- `rowSelection="single"`: clicking a row selects only that row.
- `rowSelection="multiple"`: a click selects one row, **Cmd/Ctrl**-click toggles a row, and **Shift**-click extends from the last toggled row.
- **Space** toggles the focused row (in `single` mode, selects it).

`onSelectionChange(ids)` receives the selected row ids after every change. Selection is stored by row id, so use `getRowId` when rows can move.

```ts
grid.selectRow(id, 'toggle' | 'single' | 'range');
grid.selectAll();
grid.clearRowSelection();
grid.isRowSelected(id);
grid.getSelectedRows(); // row objects, in data order
```

## Keyboard

The grid is a single focusable element (`role="grid"`). Focusing it focuses the first cell.

| Keys | Action |
|---|---|
| Arrow keys | Move focus one cell |
| Cmd/Ctrl + Arrow | Jump to the first/last row or column |
| Shift + Arrow | Extend the cell range |
| Page Down / Page Up | Move focus by one page of rows |
| Home / End | First / last column |
| Cmd/Ctrl + Home / End | First cell / last cell |
| Tab / Shift + Tab | Next / previous cell, wrapping across rows. At the last (or first) cell, focus leaves the grid. |
| Escape | Collapse the range to the focused cell |
| Cmd/Ctrl + A | Select all cells |
| Cmd/Ctrl + C | Copy the range as TSV |
| Space | Toggle row selection (when `rowSelection` is set) |
| Enter or F2 | Edit the focused cell. On a group row, expand or collapse it. |
| Any printable character | Start editing, replacing the content with that character |
| Backspace / Delete | Start editing with an empty value |

In the editor:

| Keys | Action |
|---|---|
| Enter / Tab | Commit |
| Escape | Cancel |
| Clicking elsewhere (blur) | Commit |

The focused cell is always scrolled into view.

### Mouse

- Click focuses a cell. Shift-click extends a range from the focused cell.
- Dragging across cells selects a range.
- Double-click starts editing (if the cell is editable) and calls `onRowDoubleClick`.
- `onRowClick(row, event)` fires for clicks on data rows.

## Clipboard

**Cmd/Ctrl + C** copies the selected range (or the focused cell) as tab-separated values that paste cleanly into Excel, Google Sheets and Numbers:

- Cells use their formatted text (`valueFormatter`).
- Columns are in display order: left-pinned, then center, then right-pinned.
- Cells that contain a tab, newline or `"` are quoted, with inner quotes doubled.
- For group rows, the group value is written in the first column of the range.

The range briefly flashes to confirm the copy. `grid.getSelectionText()` returns the same string if you want to build your own copy action. Copying uses `navigator.clipboard.writeText`, which needs a secure context (HTTPS or localhost).

## Editing

Make a column editable with `editable: true` or `editable: (row) => boolean`. Group rows are never editable.

Start editing with **Enter**, **F2**, double-click, by typing a character, or with **Backspace**/**Delete**. The built-in editor is a text input that starts with the raw value as text (`Date`s as `YYYY-MM-DD`).

When an edit is committed:

1. The text becomes a value:
   - with `valueParser(text, row)`, its result is used;
   - otherwise, if the column is `type: 'number'` or the old value is a number, commas and whitespace are stripped and the text is parsed as a number. Empty text becomes `null`, and text that is not a number keeps the old value;
   - otherwise the text is kept as a string.
2. If the new value is identical to the old one (`Object.is`), nothing happens.
3. A new row is built with `valueSetter(row, value)`, or by writing to `field` immutably.
4. Then:
   - **With `onCellValueChange`** (recommended), the grid does not change your data. You receive a `CellValueChange` and update your state:

     ```tsx
     const [rows, setRows] = useState(initialRows);
     <HelixGrid
       data={rows}
       columns={columns}
       onCellValueChange={({ sourceIndex, newRow }) =>
         setRows((prev) => prev.map((r, i) => (i === sourceIndex ? newRow : r)))
       }
     />;
     ```

     `CellValueChange` is `{ row, rowId, sourceIndex, column, oldValue, newValue, newRow }`. `sourceIndex` is the row's index in `data`.
   - **Without a handler**, the grid replaces the row in its own copy of the data. Your array is not mutated, and a new `data` prop replaces the grid's copy.

See [Columns → Editing options](./columns.md#editing-options) for `valueParser`, `valueSetter` and custom editors.

## Virtualization and large data

Only the rows and columns in view are in the DOM:

- **Rows**: the visible rows plus `overscan` rows on each side (default `8`). All rows have the same height (`rowHeight` or `density`).
- **Columns**: center columns are virtualized horizontally with 2 columns of overscan. Pinned columns are always rendered.
- Scrolling only re-renders when the visible window changes, and rows whose props did not change are skipped.

### One million rows

```tsx
const rows = useMemo(() => generateRows(1_000_000), []);
<HelixGrid data={rows} columns={columns} getRowId={getRowId} />;
```

What makes this work:

- Filtering and sorting work on `Int32Array`s of row indices. Sort keys are extracted once per row into flat arrays (`Float64Array` for numeric columns), so the comparator never calls getters.
- Row objects for display are created only for visible rows.
- Browsers cap element height (around 33.5M px in Chrome, less elsewhere). Past `MAX_SCROLL_HEIGHT` (15,000,000 px), Helix scales the scroll range and maps the scroll position back to the true row offset, so every row stays reachable.

Tips:

- Keep `columns`, `getRowId` and `data` referentially stable (see [Getting started](./getting-started.md#stable-props)).
- Keep `cell` renderers cheap.
- Pass the quick filter through `useDeferredValue` so typing stays responsive while filtering a million rows.

## Column menu

Every header has an options button (shown on hover or focus). The menu offers
sort ascending / descending / clear, pin left / right / unpin, group by the
column, autosize, hide, and **Filter…**. It is keyboard navigable (arrows,
Home/End, first-letter jump, Enter, Escape). Headers can be dragged to reorder
columns within their region (left pinned, center, right pinned).

## Filter panel

The panel picks its controls from the column `type`:

| Type | Operators |
|---|---|
| `number` | =, ≠, >, ≥, <, ≤, between, empty, not empty |
| `date` | on, before, after, between, empty |
| text (default) | contains, does not contain, equals, starts with, ends with, empty, not empty |

Open **Values** on text, date or numeric columns for a virtualized checklist (a `set` filter).
Text columns with more than 200 distinct values start on **Condition** to defer
scanning and sorting until you request the checklist. Search matches all loaded
values, including those outside the viewport. **Select all results** affects only
matches. **Only** keeps one value. The list respects other column filters and quick search.
Null, undefined, empty strings, NaN and empty arrays share a blank entry.
Arrays match any selected item, counting each row once per item. Dates match by
instant. For object items supply a stable column key such as
`setFilterKey: item => String((item as Product).id)` and a value formatter for
the label. Without a key, object matching uses reference equality. Condition text input applies after 150 ms.

## Paste, clear, fill-down, undo

| Shortcut | Action |
|---|---|
| ⌘/Ctrl+V | Paste TSV from Excel / Sheets at the focused cell. A single value or a block that divides the selection evenly is repeated to fill it. |
| ⌘/Ctrl+X | Cut the selection |
| Delete / Backspace | Clear editable cells in the selection |
| ⌘/Ctrl+D | Fill the top row of the selection down |
| ⌘/Ctrl+Z | Undo |
| ⌘/Ctrl+Shift+Z, Ctrl+Y | Redo |

Batched changes (paste, clear, fill-down, undo/redo) arrive through
`onCellValuesChange(changes)`; apply them in order:

```tsx
onCellValuesChange={(changes) =>
  setData((prev) => {
    const next = prev.slice();
    for (const c of changes) next[c.sourceIndex] = c.newRow;
    return next;
  })
}
```

Without `onCellValuesChange`, each change goes to `onCellValueChange`.

## Built-in editors

Chosen per column unless you pass `editor`:

- `meta: { options: string[] }` → a select list with type-ahead
- `type: 'number'` → numeric input; ↑/↓ steps by 1, Shift by 10
- `type: 'date'` → date input
- `type: 'boolean'` → a checkbox toggled with Space / Enter / click
- otherwise → text input

## Keyboard access to headers

From the first data row, press Up to focus the column header. Left and Right move between rendered headers. Enter sorts, and Shift+Enter adds a sort key. Shift+Left or Shift+Right moves a column within its pinned region. Alt+Left or Alt+Right adjusts its width by 10 pixels. Down or Escape returns to the first row. Press Space on the selection header to select or deselect all rows. The shared React renderer also opens a filterable header's filter with Ctrl+Enter or Cmd+Enter.
