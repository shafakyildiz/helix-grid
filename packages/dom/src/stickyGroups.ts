import { memo, stickyGroupIndex, type Grid } from '@helixgrid/core';

export function mountStickyGroups<T>(grid: Grid<T>, view: HTMLElement) {
  const index = memo(stickyGroupIndex<T>);
  const bar = view.ownerDocument.createElement('div');
  bar.className = 'hx-sticky-groups';
  view.append(bar);
  return (enabled: boolean | undefined, top:number, offset:number) => {
    bar.replaceChildren();
    bar.hidden = true;
    if (!enabled || !grid.state.groupBy.length || grid.state.pivotMode || grid.isTreeData()) return;
    const path = index(grid.getRowModel())(grid.getHeightIndex().indexAt(offset));
    if (!path.length) return;
    bar.hidden = false;
    bar.style.top = top+'px';
    for (const row of path) {
      const button = view.ownerDocument.createElement('button');
      button.type = 'button';
      button.textContent = String(row.value ?? '')+' ('+row.count+')';
      button.setAttribute('aria-expanded','true');
      button.onclick = () => grid.toggleGroup(row.id);
      bar.append(button);
    }
  };
}
