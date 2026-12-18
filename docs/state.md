# State persistence

`grid.getState()` returns a plain object that survives `JSON.stringify`. `grid.setState()` restores it.

```tsx
const KEY = 'people-grid';

function People({ rows }: { rows: Person[] }) {
  const gridRef = useRef<Grid<Person>>(null);

  useEffect(() => {
    const grid = gridRef.current!;
    const saved = localStorage.getItem(KEY);
    if (saved) grid.setState(JSON.parse(saved));

    let timer: ReturnType<typeof setTimeout> | undefined;
    const save = () => localStorage.setItem(KEY, JSON.stringify(grid.getState()));
    const unsubscribe = grid.store.subscribe(() => {
      clearTimeout(timer);
      timer = setTimeout(save, 300);
    });
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, []);

  return <HelixGrid gridRef={gridRef} data={rows} columns={columns} getRowId={(r) => r.id} />;
}
```

The state holds columns, filters, quick filter, pivot mode, collapsed groups and selected rows, plus expanded tree rows, open detail panels and the client-side page (`pagination: { page, pageSize }`) when those features are on. `setState` accepts a partial object and leaves missing keys unchanged. Saved ids of columns that no longer exist are ignored. Set `getRowId` if you restore the selection, because the default id is the row index.

The snapshot also records pivot totals, the focused cell and cell ranges, preserving the active selection direction. Coordinates refer to displayed rows and visible columns. Restore after loading the same dataset. A smaller dataset clamps positions to the available cells.

A mounted renderer includes `scroll: { top, left }` in CSS pixels. Pure scroll events do not notify the core store. Capture the snapshot explicitly when saving a view or leaving the page. The side bar exposes its own `onChange` callback.

## Column state

`grid.getColumnState()` returns one item per column, in display order:

```ts
{ colId: 'age', width: 120, hide: false, pinned: null, sort: 'desc', sortIndex: 0,
  rowGroupIndex: null, pivotIndex: null, aggFunc: 'sum' }
```

`width: null` means the column keeps its defined width or `flex`.

`grid.applyColumnState(items, { applyOrder = true })` applies only the fields that are present:

```ts
grid.applyColumnState([{ colId: 'age', hide: true }], { applyOrder: false });
```

With `applyOrder`, the listed columns come first in the given order, followed by the rest.

## Filter state

`grid.getFilterState()` and `grid.setFilterState(model)` read and replace the column filters.

`custom` filters hold a function, so they are left out. Built-in **date** conditions store calendar dates as YYYY-MM-DD strings and survive JSON serialization. The upper day in a range is inclusive. Date-only strings use the local calendar, including daylight-saving transitions. `Date` values in a `set` filter match their ISO strings after JSON serialization. Supply a stable `setFilterKey` on the column for object values that must survive serialization.
