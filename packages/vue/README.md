# @helixgrid/vue

Install with `pnpm add @helixgrid/vue vue@^3.5` in a Vue 3 app.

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

Supports virtual rows and columns, pinning, grouping through `initialState.groupBy`, selection, cell slots and light, dark or auto themes. Editing, drag-and-drop and tool panels are outside this adapter's current scope.
