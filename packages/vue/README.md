# @helixgrid/vue

```sh
npm install @helixgrid/vue
```

See [workspace setup and local tarballs](https://github.com/shafakyildiz/helix-grid/blob/main/docs/getting-started.md) to install `@helixgrid/vue` from source.

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { HelixGrid, type ColumnDef } from '@helixgrid/vue'
import '@helixgrid/vue/styles.css'

type Product = { id: number; name: string; price: number }
const rows = ref<Product[]>([{ id: 1, name: 'Tea', price: 12 }])
const columns: ColumnDef<Product>[] = [{ field: 'name' }, { field: 'price' }]
const query = ref('')
const getRowId = (product: Product) => product.id
</script>

<template>
  <input v-model="query" placeholder="Filter products" />
  <HelixGrid style="height: 360px" :data="rows" :columns="columns"
    :get-row-id="getRowId" :quick-filter="query" row-selection="multiple">
    <template #cell="{ column, formatted }">
      {{ column.id === 'price' ? '$' + formatted : formatted }}
    </template>
    <template #empty>No matching products</template>
  </HelixGrid>
</template>
```

Give the grid a height. Replace the data and column arrays when changing them so the core can refresh sorting, filtering and layout. Shift-click a header to sort multiple columns. Use `@row-click` for the source record and `@state-change` for core state. A component ref exposes the core instance as `grid`.

## Shared renderer and Vue content

The component mounts the same React renderer as `@helixgrid/react` on the client. React and React DOM are runtime dependencies installed with the package. Vue owns your slot content through keyed teleports. Slots can use reactive values and injected dependencies. Give the component a height and load one copy of the theme.

All grid options in the [API guide](https://github.com/shafakyildiz/helix-grid/blob/main/docs/api.md) apply with these Vue conventions.

- Use kebab-case attributes such as `row-dragging`, `row-numbers`, `checkbox-selection`, `side-bar`, and `row-group-panel="always"`. Bind objects with `:` for `tree-data`, `side-bar`, `auto-group-column` and `initial-state`.
- Listen to `@grid-ready` or read `grid` from the component ref in place of React's `gridRef`. Both `@row-click` and `@row-double-click` receive the source row.
- Use `#cell`, `#header`, `#editor`, `#detail`, `#group` and `#empty` to customize content. Per-column `cell`, `headerCell` and `editor` functions take precedence over the corresponding slots. These functions, custom side bar panels and detail renderers return Vue content, such as `h('strong', text)`.
- Use `@selection-change`, `@row-order-change` and `@row-move` to mirror selection, flat order and tree moves. See the [row features](https://github.com/shafakyildiz/helix-grid/blob/main/docs/rows.md) and [side bar guide](https://github.com/shafakyildiz/helix-grid/blob/main/docs/side-bar.md) for the underlying options.

## Editing and pasting

Set `editable: true` on a column. The grid uses built-in editors unless you provide a custom editor. Commit changes to your source array for inline edits, paste, clear, fill-down and undo/redo. For the example above, import `CellValueChange` from `@helixgrid/vue` and add this handler.

```ts
function apply(changes: CellValueChange<Product>[]) {
  const next = rows.value.slice()
  for (const change of changes) next[change.sourceIndex] = change.newRow
  rows.value = next
}
```

```vue
<HelixGrid style="height: 360px" :data="rows" :columns="columns"
  :get-row-id="getRowId" side-bar row-dragging row-group-panel="always"
  @cell-value-change="apply([$event])" @cell-values-change="apply">
  <template #detail="{ row }">Product {{ row.id }}</template>
</HelixGrid>
```
