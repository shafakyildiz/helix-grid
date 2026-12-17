# Pagination and incremental loading

Use `dataSource` with the React, Vue and Angular grid components. Pass an empty array as `data`, keep the source stable between renders, and supply a unique `getRowId` across all pages. Index-based IDs repeat from zero on every page.

## Remote data

```tsx
import { HelixGrid, type DataSource, type HelixColumn } from '@helixgrid/react';
import '@helixgrid/react/styles.css';

type Order = { id: number; name: string };
const columns: HelixColumn<Order>[] = [{ field: 'id', type: 'number' }, { field: 'name' }];
const orders: DataSource<Order> = {
  async getRows({ signal, ...query }) {
    const response = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(query),
      signal,
    });
    if (!response.ok) throw new Error(response.statusText);
    return response.json();
  },
};

export function Orders() {
  return (
    <div style={{ height: 480 }}>
      <HelixGrid data={[]} columns={columns} getRowId={row => row.id}
        dataSource={orders} pageSize={50} loadingMode="pages" />
    </div>
  );
}
```

Vue bindings are `:data-source="orders" :page-size="50" loading-mode="pages"`. Angular bindings are `[dataSource]="orders" [pageSize]="50" loadingMode="pages"`.

The server receives `start` (zero-based, inclusive), `end` (exclusive), `sort`, `filters` and `quickFilter`. Apply filtering and a stable sort with an ID tie-breaker before slicing. Validate field names and limits on the server. Custom filter functions need a serializable representation agreed with your endpoint.

Return an object such as `{ "rows": [{ "id": 1, "name": "Tea" }], "total": 1 }`. The total counts all matching rows. Omit it when unknown and return a short or empty final block. Full pages are required until the final block.

- `pages` is the default. Previous and Next replace the loaded page. The default page size is 100.
- `infinite` appends when scrolling within 100 pixels of the bottom. Load more also works without scrolling. Memory grows with loaded rows. Use pages to bound memory.
- Query changes restart at offset zero and abort outstanding requests. The Retry button repeats a failed request. Implement `subscribe(refresh)` on the source to notify the grid of external writes and return an unsubscribe function.

This API loads flat records. Grouping, aggregates, selection and exports operate on loaded rows. Server-side tree expansion and pivoting require a separate model. Persist edits in the source using stable IDs since `sourceIndex` is relative to loaded data.

## Local transactions

```ts
import { createArrayDataSource } from '@helixgrid/core';

const orders = createArrayDataSource(
  [{ id: 1, name: 'Tea' }, { id: 2, name: 'Milk' }],
  [{ field: 'id', type: 'number' }, { field: 'name' }],
  row => row.id,
);

orders.applyTransaction({
  update: [{ id: 1, name: 'Black tea' }],
  add: [{ id: 3, name: 'Coffee' }],
  remove: [2],
});
```

The local source filters and sorts the full array before paging, then reuses the ordered indices across page requests. Transactions replace complete records, preserve the position of updated rows and append additions. Duplicate IDs, missing targets or conflicting changes reject the entire transaction. Subscribed grids refresh from the first page.

For controlled arrays without a data source, `applyTransaction(rows, getRowId, changes)` returns a new array. The core utilities are also available from each framework package.
