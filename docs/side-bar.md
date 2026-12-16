# Side bar and row group panel

```tsx
<HelixGrid data={rows} columns={columns} sideBar rowGroupPanel="always" />
```

## Side bar

`sideBar` adds a tab strip at the grid edge. Opening a panel shrinks the grid viewport; it never covers cells. Drag the panel's inner edge to resize it (200 to 600 px). The width is kept when the panel closes.

`true` shows the Columns and Filters panels, closed at first. Pass an object to configure them:

| Option | Default | Description |
|---|---|---|
| `toolPanels` | `['columns', 'filters']` | Panels in tab order. An entry can be a custom panel. |
| `defaultToolPanel` | closed | Id of the panel open at first. |
| `position` | `'right'` | `'left'` or `'right'`. |
| `width` | `272` | Initial panel width in px. |
| `onChange` | | Receives `{ openPanel, width }` when a panel opens, closes or is resized. |

`defaultToolPanel` and `width` are read once, when the side bar mounts.

```tsx
const sideBar: SideBarDef<Person> = {
  toolPanels: ['columns', 'filters', { id: 'stats', label: 'Stats', render: ({ grid }) => <Stats grid={grid} /> }],
  defaultToolPanel: 'columns',
};
```

Custom panels should read grid state with `useGridState(grid, selector)` so they stay up to date. Panels mount when first opened and stay mounted.

### Columns panel

- Show and hide columns with the checkboxes, all at once or per column group (column definitions with `children`).
- Drag a row, or focus its checkbox and press Alt+Up/Down, to reorder.
- Drag columns from the list or from grid headers into **Row groups**, **Values** or **Column labels**. Column labels appears in pivot mode.
- In a zone, drag chips to reorder them, or out of the zone to remove them. With the keyboard, Alt+Arrow moves a chip and Delete removes it.
- Click a value's function name to change its aggregation.

Every column can go in every zone by default. Restrict it per column:

| `ColumnDef` field | Effect |
|---|---|
| `enableRowGroup: false` | Not accepted by Row groups or the row group panel. |
| `enableValue: false` | Not accepted by Values. |
| `enablePivot: false` | Not accepted by Column labels. |
| `allowedAggFuncs` | Aggregations offered, for example `['sum', 'avg']`. |

Values starts with the columns that set `aggregate`. After the first change to it, the zone alone decides what is aggregated.

### Filters panel

Lists every filterable column with its filter editor inline. A dot marks active filters, and **Clear all** removes them.

## Row group panel

`rowGroupPanel` puts a bar above the header. Drag headers into it to group, drag its chips to change the nesting.

- `'always'`: always visible.
- `'onlyWhenGrouping'`: visible while rows are grouped, and during a column drag so that it can be dropped on.

If you control `groupBy`, the panel still changes the grid's own grouping. A new `groupBy` array overrides it.
