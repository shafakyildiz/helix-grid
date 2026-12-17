import { Grid, MAX_SCROLL_HEIGHT, columnRange, scrollScale, TREE_COL_ID,
  type GridOptions, type DisplayRow } from '@helixgrid/core';

export * from '@helixgrid/core';

export interface DomOptions<T> extends GridOptions<T> {
  theme?: 'light' | 'dark' | 'auto';
  ariaLabel?: string;
  rowSelection?: 'single' | 'multiple';
}

/** Mount a framework-free, virtualized grid. The caller owns the container. */
export function mountGrid<T>(host: HTMLElement, options: DomOptions<T>) {
  const grid = new Grid(options);
  const doc = host.ownerDocument;
  function block(parent: HTMLElement, cls: string, role?: string) {
    const el = doc.createElement('div');
    el.className = cls;
    if (role) el.setAttribute('role', role);
    parent.append(el);
    return el;
  }
  const root = block(host, 'hx-root');
  if (options.theme !== 'auto') root.dataset.theme = options.theme ?? 'light';
  const view = block(root, 'hx-viewport', 'grid');
  view.tabIndex = 0;
  view.setAttribute('aria-label', options.ariaLabel ?? 'Data grid');
  const header = block(view, 'hx-header', 'row');
  const body = block(view, 'hx-body');
  const empty = block(view, 'hx-empty', 'status');
  empty.textContent = 'No rows';
  function render() {
    const width = view.clientWidth;
    const layout = grid.getLayout(width);
    const model = grid.getRowModel();
    const heights = grid.getHeightIndex();
    const height = Math.max(0, view.clientHeight - grid.headerHeight);
    const scale = scrollScale(heights.total, height);
    const h = Math.min(MAX_SCROLL_HEIGHT, heights.total);
    const y = Math.max(0, Math.min(view.scrollTop, h - height));
    const rows = heights.range(y * scale, height, 6);
    const center = columnRange(layout.center, view.scrollLeft, width - layout.leftWidth - layout.rightWidth);
    const regions = [
      ['left', layout.leftWidth, layout.left, 0],
      ['center', layout.centerWidth, layout.center.slice(center.start, center.end), layout.left.length + center.start],
      ['right', layout.rightWidth, layout.right, layout.left.length + layout.center.length],
    ] as const;
    view.setAttribute('aria-rowcount', String(model.count + 1));
    view.setAttribute('aria-colcount', String(layout.ordered.length));
    empty.style.display = model.count ? 'none' : 'flex';
    header.style.height = empty.style.top = grid.headerHeight + 'px';
    header.style.width = body.style.width = layout.totalWidth + 'px';
    body.style.height = h + 'px';
    function renderCells(parent: HTMLElement, index: number, row?: DisplayRow<T>) {
      for (const [name, size, slots, offset] of regions) {
        const region = block(parent, 'hx-region hx-region-' + name);
        region.style.width = size + 'px';
        slots.forEach(({ column, width, left }, j) => {
          const col = offset + j;
          const cell = row ? block(region, 'hx-cell', 'gridcell') : block(region, 'hx-header-cell', 'columnheader');
          cell.style.width = width + 'px';
          cell.style.left = left + 'px';
          cell.setAttribute('aria-colindex', String(col + 1));
          if (column.align === 'right') cell.classList.add('hx-right');
          if (column.align === 'center') cell.classList.add('hx-centered');
          if (!row) {
            const dir = grid.getSortDirection(column.id);
            cell.textContent = column.header + (dir ? dir === 'asc' ? ' ↑' : ' ↓' : '');
            if (dir) cell.setAttribute('aria-sort', dir === 'asc' ? 'ascending' : 'descending');
            if (column.sortable) {
              cell.classList.add('hx-sortable');
              cell.tabIndex = 0;
              cell.onclick = e => grid.toggleSort(column.id, e.shiftKey);
              cell.onkeydown = e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  grid.toggleSort(column.id, e.shiftKey);
                  header.querySelector<HTMLElement>('[aria-colindex="' + (col + 1) + '"]')?.focus();
                }
              };
            }
            return;
          }
          if ((row.tree && column.id === TREE_COL_ID) || (row.kind === 'group' && !row.tree && col === 0 && !grid.getPivotResult())) {
            const toggle = doc.createElement('button');
            toggle.textContent = String(row.tree?.key ?? (row.kind === 'group' ? row.value : ''));
            toggle.style.marginLeft = row.depth * 12 + 'px';
            if (row.tree?.hasChildren !== false) {
              toggle.setAttribute('aria-expanded', String(row.tree?.expanded ?? (row.kind === 'group' && row.expanded)));
              toggle.onclick = e => {
                e.stopPropagation();
                if (row.tree) grid.toggleTreeRow(row.id);
                else if (row.kind === 'group') grid.toggleGroup(row.id);
              };
            } else toggle.disabled = true;
            cell.append(toggle);
          } else if (row.kind === 'group') {
            cell.textContent = String(row.aggregates[column.id] ?? '');
          } else {
            const value = column.getValue(row.data);
            cell.textContent = column.format(value, row.data);
            if (grid.isEditable(row, column)) {
              cell.ondblclick = () => {
                const input = doc.createElement('input');
                input.value = String(value ?? '');
                input.setAttribute('aria-label', column.header);
                input.onclick = e => e.stopPropagation();
                input.onkeydown = e => {
                  if (e.key === 'Enter') grid.commitEdit({ row: index, col }, input.value, width);
                  else if (e.key !== 'Escape') return;
                  render();
                  view.focus();
                };
                input.onblur = () => { if (cell.isConnected) cell.textContent = column.format(value, row.data); };
                cell.replaceChildren(input);
                input.select();
              };
            }
          }
        });
      }
    }
    header.replaceChildren();
    renderCells(header, -1);
    body.replaceChildren();
    for (let i = rows.start; i < rows.end; i++) {
      const row = model.get(i)!;
      const el = block(body, 'hx-row', 'row');
      el.style.width = body.style.width;
      el.style.height = heights.baseHeight(i) + 'px';
      el.style.top = heights.offset(i) + y * (1 - scale) + 'px';
      el.setAttribute('aria-rowindex', String(i + 2));
      if (grid.isRowSelected(row.id)) el.classList.add('hx-selected');
      if (options.rowSelection && row.kind === 'data') {
        el.setAttribute('aria-selected', String(grid.isRowSelected(row.id)));
        el.onclick = e => grid.selectRow(row.id, options.rowSelection === 'single' ? 'single' : e.shiftKey ? 'range' : 'toggle');
      }
      renderCells(el, i, row);
    }
  }
  const off = grid.store.subscribe(render);
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(render);
  observer?.observe(view);
  view.addEventListener('scroll', render);
  render();
  return { grid, destroy() {
    off();
    observer?.disconnect();
    view.removeEventListener('scroll', render);
    root.remove();
  } };
}
