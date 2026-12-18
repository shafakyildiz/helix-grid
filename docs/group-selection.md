# Selecting groups

For local grouped rows, enable a checkbox next to each group label. A mixed checkbox means some eligible leaf rows are selected. Clicking it selects the remaining leaves. Clearing the checkbox removes only eligible leaves from the selection. Collapsing a group keeps its selection.

```tsx
<HelixGrid
  data={orders}
  columns={columns}
  getRowId={order => order.id}
  groupBy={['country', 'city']}
  groupSelection="filteredDescendants"
  checkboxSelection
/>
```

- `descendants` targets every leaf in the group, including rows hidden by filters.
- `filteredDescendants` targets only leaves matching the current quick and column filters. Clearing a filter can reveal a mixed checkbox.

The group checkbox is opt-in. Use `checkboxSelection` to add separate row checkboxes. Only leaf IDs enter the selection. Use stable unique IDs across updates.

For programmatic selection, take a group ID from the display model.

```ts
const row = grid.getRowModel().get(0);
if (row?.kind === 'group') {
  grid.selectGroup(row.id, true, 'descendants');
  const state = grid.getGroupSelectionState(row.id, 'descendants');
}
```

The final argument defaults to the mode passed to the grid constructor. The state is `all`, `some`, `none` or `undefined` when the group is unavailable. Group selection builds an additional leaf index on demand. Tree nodes, pivot results and server projections do not expose group selection.
