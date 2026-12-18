# @helixgrid/react

Virtualized React grid with editing, selection, grouped columns and export. Requires React and React DOM 18 or later.

```sh
npm install @helixgrid/react
```

```tsx
import { HelixGrid } from '@helixgrid/react'
import '@helixgrid/react/styles.css'

export function Orders() {
  return <div style={{ height: 420 }}>
    <HelixGrid
      data={[{ product: 'Tea', qty: 4 }]}
      columns={[{ field: 'product' }, { field: 'qty', type: 'number' }]}
      statusBar
    />
  </div>
}
```

[Getting started](https://github.com/shafakyildiz/helix-grid/blob/main/docs/getting-started.md) · [API](https://github.com/shafakyildiz/helix-grid/blob/main/docs/api.md)
