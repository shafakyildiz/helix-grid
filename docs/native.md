# Native components

Install the standalone adapter for your framework to keep React and React DOM out of the dependency tree. For local tarballs, see [Getting started](./getting-started.md).

```vue
<script setup>
import { HelixGrid } from '@helixgrid/vue-native'
import '@helixgrid/vue-native/styles.css'
const columns = [{ field: 'qty', editable: true, type: 'number' }, { id: 'total', formula: '=[qty]*2' }]
</script>
<template>
  <div style="height:360px">
    <HelixGrid :data="[{ qty: 3 }]" :columns="columns" />
  </div>
</template>
```

In Angular, load `@helixgrid/angular-native/styles.css` globally.

```ts
import { Component } from '@angular/core';
import { HelixGridComponent } from '@helixgrid/angular-native';

@Component({
  standalone: true,
  imports: [HelixGridComponent],
  template: '<helix-grid style="display:block;height:360px" [data]="rows" [columns]="columns"></helix-grid>'
})
export class Orders {
  rows = [{ qty: 3 }];
  columns = [{ field: 'qty' as const, editable: true }, { id: 'total', formula: '=[qty]*2' }];
}
```

The two adapters share the [DOM renderer](../packages/dom/README.md). They support editing, clipboard, selection, grouped headers, filtering, floating filters, client-side pagination, tooltips, pivot controls and charts. Use Vue slots or Angular templates for custom cells. The compact toolbar provides a single custom panel. Scrolling preserves the live editor, including custom editor components. It docks at the top of the viewport while its cell is out of view. Replacing or reordering the edited row cancels the edit to avoid writing to a different record.

The original Vue and Angular packages still use the React renderer by default. Their `/native` entries re-export these standalone components for existing applications. Installing either original package also installs React.
