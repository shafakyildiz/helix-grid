# Helix for vanilla JavaScript

Give the host a height and load the stylesheet once. This entry uses browser DOM APIs and the Helix core without a framework runtime.

```js
import { mountGrid } from '@helixgrid/dom';
import '@helixgrid/dom/styles.css';

const host = document.querySelector('#orders');
host.style.height = '420px';
const { grid, destroy } = mountGrid(host, {
  columns: [{field:'product'}, {field:'price', type:'number', editable:true}],
  data: [{product:'Tea', price:12}, {product:'Coffee', price:18}],
  rowSelection: 'multiple',
});
grid.setQuickFilter('tea');
// Call destroy() when the host is removed.
```

Use the returned grid for sorting, filters, state and export. Double-click an editable cell and press Enter to save or Escape to cancel. The lightweight renderer supports virtual scrolling, pinned columns, grouping and row selection. The full toolbar, chart panel, range clipboard and custom editors use the shared renderer.
