# Helix for vanilla JavaScript

```sh
npm install @helixgrid/dom
```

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

Use the returned grid for sorting, filters, state and export. Double-click an editable cell and press Enter to save or Escape to cancel. With `formula: true`, editing shows the original expression. The `update(options)` method accepts the full configuration and retains the grid instance.

## Native tools

- Enable `sideBar` for the compact toolbar. Select a column for filtering, pinning or grouping. Advanced filter combines AND/OR groups. Pivot configures a row field, label field, measure and aggregate. Use the core API for multiple dimensions.
- Chart draws a linked bar chart for the selected numeric field using the first 50 displayed rows. CSV and Excel downloads cover the current model.
- Right-click a data cell or press Shift+F10 for copy, clear, fill, undo, redo and export. Clipboard access requires browser permission.
- Shift extends a selection and Ctrl/Cmd-click adds another range. Ctrl/Cmd+F searches formatted values. Enable `fillHandle` for drag fill and `statusBar` for counts, sum and average. Numeric summaries stop at 100,000 selected cells.
- Enable `rowDragging` to drag data rows. Use `pinnedTopRows` or `pinnedBottomRows` for read-only rows. Set `localeText` to override button labels by their English names.

## Templates

Pass `cell`, `headerCell`, `editor`, `detailRenderer`, `emptyState` and `toolPanel` callbacks to render DOM content. Return a cleanup function when the callback allocates resources. The same hooks support Vue slots and Angular templates in native builds.

```js
const editor = (host, { value, commit, cancel }) => {
  const input = document.createElement('input');
  input.value = String(value ?? '');
  input.onkeydown = event => {
    if (event.key === 'Enter') commit(input.value);
    if (event.key === 'Escape') cancel();
  };
  host.append(input);
  input.focus();
};
```

Native controls use a compact toolbar and a single custom panel. Nested headers split at pinned boundaries. Resizing takes effect on pointer release. Scrolling keeps the editor mounted. It docks at the top of the viewport when its cell moves offscreen. Enter commits the built-in editor and Escape cancels it. Replacing the source row or moving it to another display index cancels an active edit.
