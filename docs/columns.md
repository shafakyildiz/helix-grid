# Columns

Columns are plain objects. `ColumnDef<T>` (from `@helixgrid/core`) holds everything the engine needs. `HelixColumn<T>` (from `@helixgrid/react`) extends it with React renderers (`cell`, `headerCell`, `editor`).

```ts
import type { HelixColumn } from '@helixgrid/react';

const columns: HelixColumn<Order>[] = [
  { field: 'id', header: 'ID', type: 'number', width: 80, pinned: 'left' },
  { field: 'customer.name', header: 'Customer', flex: 1 },
  { field: 'total', type: 'number', valueFormatter: (v) => `$${(v as number).toFixed(2)}`, aggregate: 'sum' },
];
```

## Option reference

| Option | Type | Default | Description |
|---|---|---|---|
| `id` | `string` | `field`, else `col<index>` | Unique column id. Duplicate ids throw. Sort, filter, group and state APIs use it. |
| `field` | `string` | | Property to read. Dot paths such as `a.b.c` are supported. |
| `header` | `string` | humanized `id` | Header text. `firstName` becomes `First name`, `address.zip` becomes `Address zip`. |
| `valueGetter` | `(row) => unknown` | | Computes the value. Takes precedence over `field`. |
| `valueFormatter` | `(value, row) => string` | see below | Display text. Also used by the quick filter and copy. |
| `width` | `number` | `160` | Width in px, clamped to `minWidth`/`maxWidth`. |
| `minWidth` | `number` | `48` | Minimum width for resizing and flex. |
| `maxWidth` | `number` | `Infinity` | Maximum width for resizing and flex. |
| `flex` | `number` | | Share of the free horizontal space, like CSS `flex-grow`. |
| `pinned` | `'left' \| 'right'` | | Pins the column to the left or right edge. |
| `hidden` | `boolean` | `false` | Hides the column. |
| `align` | `'left' \| 'center' \| 'right'` | `'right'` for `type: 'number'`, else `'left'` | Cell and header alignment. |
| `sortable` | `boolean` | `true` | Header click sorts. |
| `resizable` | `boolean` | `true` | Shows the header resize handle. |
| `filterable` | `boolean` | `true` | Hint for filter UIs. The engine does not enforce it: `grid.setFilter` works on any column. |
| `editable` | `boolean \| (row) => boolean` | `false` | Enables inline editing. |
| `comparator` | `(a, b, rowA, rowB) => number` | | Custom sort comparator. Receives raw values. |
| `valueParser` | `(text, row) => unknown` | | Turns editor text into a value. |
| `valueSetter` | `(row, value) => T` | sets `field` | Returns the updated row. |
| `aggregate` | `'sum' \| 'avg' \| 'min' \| 'max' \| 'count' \| 'first' \| 'last' \| (values) => unknown` | | Aggregation shown on group rows. |
| `type` | `'text' \| 'number' \| 'date' \| 'boolean'` | | Value type hint. |
| `cellClass` | `string \| (value, row) => string \| undefined` | | Extra CSS classes on body cells. |
| `tooltip` | `boolean \| (value, row) => string \| null \| undefined` | | Cell tooltip on hover. `true` shows the formatted value; an empty result shows none. Also exposed to screen readers as `aria-description`. |
| `headerTooltip` | `string` | | Header tooltip text. |
| `excelFormat` | `string` | | Excel number format for exported numbers and dates, such as `'#,##0.00'` or `'dd.mm.yyyy'` ([Export](./export.md#excel-workbooks)). |
| `excelHyperlink` | `(value, row) => string \| null \| undefined` | | Excel export: link the cell to this http, https or mailto address ([Export](./export.md#formulas-and-links)). |
| `meta` | `Record<string, unknown>` | | Your own metadata. Helix ignores it. |
| `cell` | `(ctx: CellContext) => ReactNode` | | React only. Custom cell renderer. |
| `headerCell` | `(ctx: HeaderContext) => ReactNode` | | React only. Custom header content. |
| `editor` | `(ctx) => ReactNode` | | React only. Custom editor. |

Defaults for every column can be set with the `defaultColumn` prop:

```tsx
<HelixGrid data={rows} columns={columns} defaultColumn={{ width: 120, resizable: false }} />
```

`defaultColumn` is read once, when the grid is created.

## Reading values

### Field paths

```ts
{ field: 'name' }             // row.name
{ field: 'address.city' }     // row.address?.city (undefined if any part is missing)
```

### valueGetter

Use it for computed columns. The value is what sorting, filtering, grouping and aggregation see.

```ts
{ id: 'fullName', header: 'Name', valueGetter: (r) => `${r.first} ${r.last}` }
{ id: 'margin', type: 'number', valueGetter: (r) => r.revenue - r.cost }
```

A column with neither `field` nor `valueGetter` has the value `undefined`. That is fine for columns that only use a `cell` renderer.

### valueFormatter

`valueFormatter(value, row)` returns the display string. It is used for the cell text, the quick filter, clipboard copy and group-row aggregate cells. For aggregate cells `row` is `undefined`, so do not dereference it there.

Without a formatter, the default is:

- `null` / `undefined` → empty string
- `Date` → `toLocaleDateString()`
- finite `number` → `toLocaleString()` (so `1234` displays as `1,234`)
- anything else → `String(value)`

```ts
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
{ field: 'price', type: 'number', valueFormatter: (v) => (v == null ? '' : money.format(v as number)) }
```

## Rendering

### Cell renderers

`cell` receives a `CellContext` and returns any React node:

```ts
interface CellContext<T> {
  value: unknown;     // raw value
  formatted: string;  // valueFormatter output
  row: T;
  rowId: RowId;
  rowIndex: number;   // display index
  column: Column<T>;
  grid: Grid<T>;
}
```

```tsx
{
  field: 'status',
  cell: ({ value, formatted }) => <span className="pill" data-status={String(value)}>{formatted}</span>,
}
```

The renderer runs for every visible cell whenever its row re-renders, so keep it cheap. Group rows do not call `cell`.

### headerCell

Replaces the header content: label, sort indicator and filter dot. Clicking still sorts, and the resize handle is still added.

```tsx
{ field: 'score', headerCell: ({ column }) => <strong>{column.header} ★</strong> }
```

### cellClass

```ts
{ field: 'delta', type: 'number', cellClass: (v) => ((v as number) < 0 ? 'negative' : 'positive') }
{ field: 'email', cellClass: 'muted' }
```

`cellClass` is applied to data cells that are not being edited.

## Sizing

- `width` is a fixed width in px.
- `flex` columns share the horizontal space left after the fixed columns, in proportion to their `flex` value, within `minWidth`/`maxWidth`. A flex column that the user has resized keeps its resized width.
- Users resize by dragging the header's right edge. Double-clicking the handle auto-sizes the column to its content: the first 2,000 rows are measured with canvas. You can also call `autoSize(grid, column)` (exported from `@helixgrid/react`) yourself.

```ts
{ field: 'name', flex: 2, minWidth: 160 },
{ field: 'notes', flex: 1 },
{ field: 'id', width: 80 },
```

## Pinning

```ts
{ field: 'id', pinned: 'left' },
{ field: 'actions', pinned: 'right', width: 90 },
```

Pinned columns render in `.hx-region-left` / `.hx-region-right`, which stick to the edges while the center scrolls horizontally. A soft shadow appears once content scrolls underneath them. Pin or unpin at runtime with `grid.pinColumn(id, 'left' | 'right' | null)`.

## Type

`type` is a hint:

- `'number'` right-aligns the column by default. When editing without a `valueParser`, the text is parsed as a number (see [Editing](./features.md#editing)).
- Sorting always looks at the actual values: numbers and `Date`s sort numerically, strings sort case-insensitively, nulls go last.
- `'text'`, `'date'` and `'boolean'` are accepted for your own use and for tooling. They do not change behavior today.

## Aggregation

When rows are grouped, every column with `aggregate` shows an aggregate on each group row, computed over that group's filtered leaf rows:

| Built-in | Result |
|---|---|
| `sum` | Sum of numeric values (non-numbers count as 0) |
| `avg` | Mean of numeric, non-NaN values (`null` if none) |
| `min` / `max` | Smallest / largest non-null value |
| `count` | Number of rows |
| `first` / `last` | Value of the first / last row in the group |

A custom aggregate receives the raw values of the group's rows:

```ts
{ field: 'tags', aggregate: (values) => new Set(values.flat()).size }
```

The result is formatted with the column's `valueFormatter` (with `row` undefined).

## Editing options

```ts
{ field: 'name', editable: true }
{ field: 'price', type: 'number', editable: (row) => !row.locked }
{
  field: 'tags',
  editable: true,
  valueParser: (text) => text.split(',').map((s) => s.trim()).filter(Boolean),
  valueFormatter: (v) => (v as string[]).join(', '),
}
{
  id: 'fullName',
  valueGetter: (r) => `${r.first} ${r.last}`,
  editable: true,
  valueSetter: (row, value) => {
    const [first, ...rest] = String(value).split(' ');
    return { ...row, first, last: rest.join(' ') };
  },
}
```

- `valueParser(text, row)` turns editor text into the stored value. Without it, text is kept as a string, except for number columns (see below).
- `valueSetter(row, value)` must return a new row. Without it, Helix writes `value` to `field` immutably, copying each object along a dot path. A column with neither `valueSetter` nor `field` cannot write its value.

### Custom editors

```tsx
{
  field: 'status',
  editable: true,
  editor: ({ initial, commit, cancel }) => (
    <select autoFocus defaultValue={initial} onChange={(e) => commit(e.target.value)} onBlur={cancel}>
      <option>active</option>
      <option>paused</option>
    </select>
  ),
}
```

The editor context is `CellContext` plus `initial` (the starting text), `commit(text)` and `cancel()`. Text passed to `commit` goes through `valueParser` and `valueSetter` like the built-in editor's.
