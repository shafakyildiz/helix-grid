# @helixgrid/core

A framework-independent data grid engine for sorting, filtering, grouping, pivot tables and spreadsheet calculations.

```sh
npm install @helixgrid/core
```

```ts
import { createGrid } from '@helixgrid/core'

const grid = createGrid({
  data: [{ qty: 4, price: 12 }],
  columns: [{ field: 'qty' }, { field: 'price' }, { id: 'total', formula: '=[qty]*[price]' }]
})
console.log(grid.getRowModel().count)
```

[Grid API](https://github.com/shafakyildiz/helix-grid/blob/main/docs/api.md) · [Framework adapters](https://github.com/shafakyildiz/helix-grid#framework-examples)
