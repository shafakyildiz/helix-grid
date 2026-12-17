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

By default the API loads flat records. Grouping, aggregates, selection and exports operate on loaded rows. For hierarchical or pivoted responses use the server model below. Persist edits in the source using stable IDs since `sourceIndex` is relative to loaded data.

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

## Server projections

Set `serverModel: true` on a source to send grouping and pivot configuration with range requests. The additional `server` object contains `groupBy`, `collapsed` (group IDs), `pivotColumns`, `pivotMode`, `valueColumns` and `totals`. A change to any of these or to sorting or filtering cancels the old request, clears cached blocks and starts at the first page. Responses to aborted requests are ignored.

A server response can include `projection: { entries, leafDepth, pivotColumns? }`. The `rows` array contains just this block's leaf records. Each entry is a zero-based index into that array or a serializable `GroupRow` with a stable ID, label, expansion state, depth, count and aggregates. Generated pivot column definitions go in `projection.pivotColumns`. The range and total count refer to displayed entries, including summaries. Export uses only the loaded window, even though aggregates can cover the entire filtered dataset.

A reference evaluator is available for TypeScript backends. Keep its records, formatters and aggregation functions on the server.

```ts
import { createServerDataSource, type DataSource } from '@helixgrid/core';

// Server example, after authorizing the request and validating its fields and bounds.
const service = createServerDataSource(records, columns);
const page = await service.getRows({ ...validatedRequest, signal });

// Client example, with a stable source object and globally unique getRowId.
const source: DataSource<Order> = {
  serverModel: true,
  maxBlocks: 4,
  async getRows({signal, ...query}) {
    const response = await fetch('/api/orders', {
      method: 'POST', signal, headers: {'Content-Type':'application/json'},
      body: JSON.stringify(query),
    });
    if (!response.ok) throw new Error('Request failed');
    return response.json();
  },
};
```

Pass `{ treeLevels: ['region', 'city'] }` as the evaluator's third argument for fixed-depth hierarchies. Groups initially expand. Toggling a group requests a new flattened display list. This protocol uses dimension paths, not nested child objects. For a database backend implement the same protocol with permission checks, stable ordering, allowed column IDs and aggregate functions. The reference evaluator computes over the full in-memory dataset on each request. Custom predicate functions cannot be transferred as JSON.

## Bounded loading

Set `maxBlocks` on the source to a positive integer. Page mode retains the most recently used blocks. Infinite mode keeps a contiguous window of blocks and drops the opposite end when moving forward or back. Use **Previous** to recover evicted rows. Without a limit, page mode caches one block and infinite mode retains all requested rows. Source invalidation clears caches. Use stable row IDs and a consistent server snapshot when paging over changing data.
