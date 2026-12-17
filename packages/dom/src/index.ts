import { Grid, MAX_SCROLL_HEIGHT, columnRange, scrollScale, TREE_COL_ID,
  type GridOptions, type DisplayRow, type Column, type GridCallbacks, type RowId, type DataSource, type LoadingMode, PageLoader, exportCsv, exportExcel } from '@helixgrid/core';

export * from '@helixgrid/core';

export interface NativeContext<T> {
  grid: Grid<T>;
  row?: T;
  rowIndex: number;
  column?: Column<T>;
  value?: unknown;
  formatted: string;
  commit?: (text: string) => void;
  cancel?: () => void;
}
export type NativeRenderer<T> = (host: HTMLElement, context: NativeContext<T>) => void | (() => void);

export interface DomOptions<T> extends GridOptions<T>, GridCallbacks<T> {
  onRowClick?: (row: T) => void;
  onRowDoubleClick?: (row: T) => void;
  onSelectionChange?: (ids: RowId[]) => void;
  quickFilter?: string;
  groupBy?: string[];
  striped?: boolean;
  rowNumbers?: boolean;
  rowDragging?: boolean;
  checkboxSelection?: boolean;
  sideBar?: boolean;
  statusBar?: boolean;
  pinnedTopRows?: readonly T[];
  pinnedBottomRows?: readonly T[];
  fillHandle?: boolean;
  enableCellFlash?: boolean;
  localeText?: Record<string,string>;
  overscan?: number;
  dataSource?: DataSource<T>;
  pageSize?: number;
  loadingMode?: LoadingMode;
  cell?: NativeRenderer<T>;
  editor?: NativeRenderer<T>;
  headerCell?: NativeRenderer<T>;
  emptyState?: NativeRenderer<T>;
  detailRenderer?: NativeRenderer<T>;
  detailHeight?: number | ((row: T) => number);
  isRowMaster?: (row: T) => boolean;
  theme?: 'light' | 'dark' | 'auto';
  ariaLabel?: string;
  rowSelection?: 'single' | 'multiple' | false;
}

/** Mount a framework-free, virtualized grid. The caller owns the container. */
export function mountGrid<T>(host: HTMLElement, options: DomOptions<T>) {
  const grid = new Grid(options);
  const disposers = new Set<() => void>();
  const attach = (target: HTMLElement, renderer: NativeRenderer<T>, ctx: NativeContext<T>) => {
    const dispose = renderer(target, ctx);
    if (dispose) disposers.add(dispose);
  };
  function cleanup() {
    for (const dispose of disposers) dispose();
    disposers.clear();
  }
  let dragging: RowId | undefined;
  let movingColumn: string | undefined;
  let updating = false;
  let selection = grid.state.selectedRows;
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
  const controls = block(root, 'hx-native-controls');
  const view = block(root, 'hx-viewport', 'grid');
  view.tabIndex = 0;
  view.setAttribute('aria-label', options.ariaLabel ?? 'Data grid');
  const header = block(view, 'hx-header', 'row');
  const body = block(view, 'hx-body');
  const empty = block(view, 'hx-empty', 'status');
  const footer = block(root, 'hx-native-footer');
  const pager = block(root, 'hx-pager');
  let page: PageLoader<T> | undefined;
  let unsubscribe: (() => void) | undefined;
  function load() {
    page?.cancel();
    page = undefined;
    unsubscribe?.();
    unsubscribe = undefined;
    pager.style.display = options.dataSource ? '' : 'none';
    if (!options.dataSource) return;
    const source = options.dataSource;
    const {sort, filters, quickFilter} = grid.state;
    const loader = new PageLoader(source, {sort, filters, quickFilter}, options.pageSize ?? 100, options.loadingMode ?? 'pages', state => {
      pager.replaceChildren();
      const { start, rows, total, more, loading, failed } = state;
      if (failed) button(pager, 'Retry', () => loader.retry());
      else if (loading) pager.textContent = 'Loading…';
      else {
        pager.textContent = rows.length ? (start+1)+'–'+(start+rows.length)+' / '+(total ?? '?') : '0';
        if (start) button(pager, 'Previous', () => loader.previous());
        if (more) button(pager, 'Next', () => loader.next());
        if (options.loadingMode !== 'infinite' || rows.length <= grid.state.data.length) view.scrollTop = 0;
        grid.setData(rows);
      }
    });
    page = loader;
    unsubscribe = source.subscribe?.(() => { void loader.reload(); });
    void loader.reload();
  }

  function button(parent: HTMLElement, label: string, action: () => void) {
    const el = doc.createElement('button');
    el.type = 'button';
    el.textContent = label;
    el.onclick = e => {e.stopPropagation(); action();};
    parent.append(el);
    return el;
  }

  function tools() {
    controls.replaceChildren();
    controls.hidden = !options.sideBar;
    if (!options.sideBar) return;
    const pick = doc.createElement('select');
    pick.setAttribute('aria-label','Column');
    for (const c of grid.state.columns) {
      const item = doc.createElement('option');
      item.textContent = c.header;
      item.value = c.id;
      pick.append(item);
    }
    controls.append(pick);
    const search = doc.createElement('input');
    search.type = 'search';
    search.placeholder = 'Filter column';
    search.oninput = () => grid.setFilter(pick.value, search.value ? { kind:'text',op:'contains',value:search.value } : null);
    pick.onchange = () => { search.value = ''; };
    controls.append(search);
    button(controls,'Hide / show', () => grid.setColumnHidden(pick.value, !grid.state.columnHidden[pick.value]));
    button(controls,'Pin', () => grid.pinColumn(pick.value, grid.state.columnPinned[pick.value] ? null : 'left'));
    button(controls,'Group', () => grid.setGroupBy(grid.state.groupBy.includes(pick.value) ? [] : [pick.value]));
    button(controls,'Chart', () => {
      const column = grid.getColumn(pick.value);
      const model = grid.getRowModel();
      const values: number[] = [];
      if (column) for(let i=0;i<Math.min(model.count,50);i++) {
        const row = model.get(i)!;
        values.push(Number(row.kind === 'data' ? column.getValue(row.data) : row.aggregates[column.id]));
      }
      chart.replaceChildren();
      const limit = Math.max(1,...values.filter(Number.isFinite).map(Math.abs));
      values.forEach((v,i) => {
        if (!Number.isFinite(v)) return;
        const bar = button(chart,String(v), () => grid.setFocusedCell({row:i,col:grid.getLayout(view.clientWidth).ordered.findIndex(c=>c.id===pick.value)}));
        bar.style.height = Math.max(3,Math.abs(v)*90/limit)+'px';
        bar.title = String(v);
      });
      if (!chart.childElementCount) chart.textContent = 'No numeric values';
      button(chart,'Close', () => chart.replaceChildren());
    });
    for (const kind of ['csv','xlsx']) button(controls,kind.toUpperCase(), () => {
      const link = doc.createElement('a');
      const blob = new Blob([kind === 'csv' ? exportCsv(grid) : new Uint8Array(exportExcel(grid))]);
      link.href = URL.createObjectURL(blob);
      link.download = 'grid.'+kind;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href),1000);
    });
    const chart = block(controls,'hx-native-chart');
  }
  function decorate() {
    const {focusedCell: focus, selection: range} = grid.state;
    const bounds = range && Grid.normalizeRange(range);
    for (const cell of view.querySelectorAll<HTMLElement>('.hx-cell[data-col]')) {
      const row = Number(cell.parentElement!.parentElement!.dataset.row);
      const col = Number(cell.dataset.col);
      cell.classList.toggle('hx-focused',focus?.row === row && focus.col === col);
      cell.classList.toggle('hx-in-range',!!bounds && row>=bounds.start.row && row<=bounds.end.row && col>=bounds.start.col && col<=bounds.end.col);
    }
    footer.hidden = !options.statusBar;
    if (options.statusBar) {
      const count = bounds ? (bounds.end.row-bounds.start.row+1)*(bounds.end.col-bounds.start.col+1) : 0;
      footer.textContent = grid.getRowCount()+' rows · '+count+' cells selected';
    }
  }
  view.onkeydown = e => {
    if (e.target !== view || !grid.getRowCount()) return;
    const width = view.clientWidth;
    const cmd = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    const moves: Record<string,[number,number]> = {arrowdown:[1,0],arrowup:[-1,0],arrowleft:[0,-1],arrowright:[0,1],
      home:[0,-Infinity],end:[0,Infinity],pagedown:[Math.max(1,Math.floor(view.clientHeight/grid.rowHeight)),0],
      pageup:[-Math.max(1,Math.floor(view.clientHeight/grid.rowHeight)),0]};
    if (moves[key]) {
      const [y,x] = moves[key];
      grid.moveFocus(y,x,e.shiftKey,width);
      const pos = grid.state.selection?.end;
      if (pos) {
        const heights = grid.getHeightIndex();
        const h = Math.max(0,view.clientHeight-grid.headerHeight);
        const scale = scrollScale(heights.total,h);
        const top = heights.offset(pos.row);
        const bottom = top + heights.baseHeight(pos.row);
        if (top < view.scrollTop*scale) view.scrollTop = top/scale;
        else if (bottom > view.scrollTop*scale+h) view.scrollTop = (bottom-h)/scale;
        const layout = grid.getLayout(width);
        const slot = layout.center[pos.col-layout.left.length];
        if (slot) view.scrollLeft = Math.max(0,Math.min(slot.left,Math.max(view.scrollLeft,slot.left+slot.width-width+layout.leftWidth+layout.rightWidth)));
      }
    } else if (cmd && key==='d') grid.fillDown(width);
    else if (cmd && (key==='y' || (key==='z' && e.shiftKey))) grid.redo(width);
    else if (cmd && key==='z') grid.undo(width);
    else if (cmd && key==='a') {
      grid.setFocusedCell({row:0,col:0});
      grid.setFocusedCell({row:grid.getRowCount()-1,col:grid.getLayout(width).ordered.length-1},true);
    } else if (key==='delete' || key==='backspace') grid.clearSelectedCells(width);
    else if (key==='enter' || key==='f2') view.querySelector('.hx-focused')?.dispatchEvent(new MouseEvent('dblclick'));
    else return;
    e.preventDefault();
  };
  view.onfocus = () => {
    if (!grid.state.focusedCell && grid.getRowCount()) grid.setFocusedCell({row:0,col:0});
  };
  view.oncopy = e => {
    if (e.target!==view || !e.clipboardData) return;
    e.clipboardData.setData('text/plain',grid.getSelectionText(view.clientWidth));
    e.preventDefault();
  };
  view.onpaste = e => {
    if (e.target!==view || !e.clipboardData) return;
    grid.pasteText(e.clipboardData.getData('text/plain'),view.clientWidth);
    e.preventDefault();
  };
  function render() {
    cleanup();
    const width = view.clientWidth;
    const layout = grid.getLayout(width);
    const model = grid.getRowModel();
    const heights = grid.getHeightIndex();
    const height = Math.max(0, view.clientHeight - grid.headerHeight);
    const scale = scrollScale(heights.total, height);
    const h = Math.min(MAX_SCROLL_HEIGHT, heights.total);
    const y = Math.max(0, Math.min(view.scrollTop, h - height));
    const rows = heights.range(y * scale, height, options.overscan ?? 6);
    const center = columnRange(layout.center, view.scrollLeft, width - layout.leftWidth - layout.rightWidth);
    const regions = [
      ['left', layout.leftWidth, layout.left, 0],
      ['center', layout.centerWidth, layout.center.slice(center.start, center.end), layout.left.length + center.start],
      ['right', layout.rightWidth, layout.right, layout.left.length + layout.center.length],
    ] as const;
    view.setAttribute('aria-rowcount', String(model.count + 1));
    view.setAttribute('aria-colcount', String(layout.ordered.length));
    empty.replaceChildren();
    if (!model.count && options.emptyState) attach(empty,options.emptyState,{grid,rowIndex:-1,formatted:''});
    else empty.textContent = 'No rows';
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
            if (options.headerCell) {
              cell.replaceChildren();
              attach(cell,options.headerCell,{grid,column,rowIndex:-1,formatted:column.header});
            }
            cell.draggable = true;
            cell.ondragstart = () => { movingColumn = column.id; };
            cell.ondragend = () => { movingColumn = undefined; };
            cell.ondragover = e => e.preventDefault();
            cell.ondrop = e => {
              e.preventDefault();
              if (movingColumn) grid.moveColumn(movingColumn,column.id);
              movingColumn = undefined;
            };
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
          cell.dataset.col = String(col);
          cell.onclick = e => {
            if ((e.target as HTMLElement).closest('input,button,select,textarea')) return;
            grid.setFocusedCell({row:index,col},e.shiftKey);
            view.focus({preventScroll:true});
          };
          cell.onpointerenter = e => {
            if (e.buttons===1 && !dragging && !movingColumn) grid.setFocusedCell({row:index,col},true);
          };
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
            const formatted = column.format(value,row.data);
            const context = { grid,column,row:row.data,value,formatted,rowIndex:index };
            if (options.cell) attach(cell, options.cell, context);
            else cell.textContent = formatted;
            if (grid.isEditable(row, column)) {
              cell.ondblclick = () => {
                if (options.editor) {
                  cell.replaceChildren();
                  attach(cell,options.editor,{...context,
                    commit:text => {grid.commitEdit({row:index,col},text,width);render();view.focus();},
                    cancel:() => {render();view.focus();}});
                  return;
                }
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
      el.dataset.row = String(i);
      if (options.striped && i%2) el.classList.add('hx-odd');
      el.style.width = body.style.width;
      el.style.height = heights.baseHeight(i) + 'px';
      el.style.top = heights.offset(i) + y * (1 - scale) + 'px';
      el.setAttribute('aria-rowindex', String(i + 2));
      if (grid.isRowSelected(row.id)) el.classList.add('hx-selected');
      if (row.kind === 'data') {
        el.ondblclick = () => options.onRowDoubleClick?.(row.data);
        el.onclick = e => {
          if (options.rowSelection) grid.selectRow(row.id, options.rowSelection === 'single' ? 'single' : e.shiftKey ? 'range' : 'toggle');
          options.onRowClick?.(row.data);
        };
        if (options.rowSelection || options.checkboxSelection)
        el.setAttribute('aria-selected', String(grid.isRowSelected(row.id)));
        if (options.rowDragging) {
          el.draggable = grid.canReorderRows();
          el.ondragstart = () => { dragging = row.id; };
          el.ondragend = () => { dragging = undefined; };
          el.ondragover = e => e.preventDefault();
          el.ondrop = e => {
            e.preventDefault();
            const id = dragging;
            dragging = undefined;
            if (id!=null) grid.moveRow(id,row.id,e.clientY-el.getBoundingClientRect().top>el.offsetHeight/2?'after':'before');
          };
        }
      }
      renderCells(el, i, row);
      const first = el.querySelector<HTMLElement>('.hx-cell');
      if (!first || row.kind !== 'data') continue;
      if (options.detailRenderer && grid.isMasterRow(row)) {
        const expanded = grid.isDetailExpanded(row.id);
        const toggle = button(first, expanded ? '−' : '+', () => grid.toggleDetail(row.id));
        toggle.setAttribute('aria-expanded',String(expanded));
        first.prepend(toggle);
        if (expanded) {
          const detail = block(body,'hx-detail-row','row');
          detail.style.top = heights.offset(i)+heights.baseHeight(i)+y*(1-scale)+'px';
          detail.style.height = grid.getDetailHeight(row)+'px';
          detail.style.width = body.style.width;
          attach(detail,options.detailRenderer,{grid,row:row.data,rowIndex:i,formatted:''});
        }
      }
      if (options.rowNumbers) first.prepend(String(i+1)+' · ');
      if (options.checkboxSelection) {
        const check = doc.createElement('input');
        check.type = 'checkbox';
        check.checked = grid.isRowSelected(row.id);
        check.setAttribute('aria-label','Select row');
        check.onclick = e => {e.stopPropagation();grid.selectRow(row.id,'toggle');};
        first.prepend(check);
      }
    }
  }
  function update(next: DomOptions<T>) {
    const previous = options;
    const initial = !off;
    options = next;
    updating = true;
    try {
      grid.callbacks = {onCellValueChange:next.onCellValueChange,onCellValuesChange:next.onCellValuesChange,
        onStateChange:next.onStateChange,onRowOrderChange:next.onRowOrderChange,onRowMove:next.onRowMove};
      grid.remoteData = !!next.dataSource;
      grid.setGetRowId(next.getRowId);
      grid.rowHeight = next.rowHeight ?? 36;
      grid.headerHeight = next.headerHeight ?? 40;
      grid.getRowHeight = next.getRowHeight ?? null;
      grid.masterDetail = !!next.detailRenderer;
      grid.isRowMaster = next.isRowMaster ?? null;
      grid.detailHeight = next.detailHeight;
      if (next.theme === 'auto') delete root.dataset.theme;
      else root.dataset.theme = next.theme ?? 'light';
      view.setAttribute('aria-label',next.ariaLabel ?? 'Data grid');
      if (!next.dataSource && (next.data!==previous.data || previous.dataSource)) grid.setData(next.data);
      if (next.columns!==previous.columns) grid.setColumns(next.columns);
      if (next.treeData!==previous.treeData) grid.setTreeData(next.treeData,next.autoGroupColumn);
      if (next.quickFilter!==previous.quickFilter || (initial && next.quickFilter!=null)) grid.setQuickFilter(next.quickFilter ?? '');
      if (next.groupBy!==previous.groupBy || (initial && next.groupBy)) grid.setGroupBy(next.groupBy ?? []);
      tools();
    } finally {updating = false;}
    if (initial || previous.dataSource!==next.dataSource || previous.pageSize!==next.pageSize ||
      previous.loadingMode!==next.loadingMode || previous.quickFilter!==next.quickFilter) load();
    render();
    decorate();
  }
  let off: (() => void) | undefined;
  update(options);
  let last = grid.state;
  off = grid.store.subscribe(() => {
    const old = last;
    last = grid.state;
    if (updating) return;
    if (selection !== last.selectedRows) {
      selection = last.selectedRows;
      options.onSelectionChange?.([...selection]);
    }
    if (options.dataSource && (old.filters!==last.filters || old.sort!==last.sort || old.quickFilter!==last.quickFilter)) load();
    if (Object.keys(last).some(k => !['focusedCell','selection'].includes(k) && Reflect.get(old,k)!==Reflect.get(last,k))) render();
    decorate();
  });
  function refresh() {
    render(); decorate();
    if (options.loadingMode==='infinite' && view.scrollTop+view.clientHeight >= view.scrollHeight-100) void page?.next();
  }
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(refresh);
  observer?.observe(view);
  view.addEventListener('scroll', refresh);
  return { grid, update, destroy() {
    off?.();
    page?.cancel();
    unsubscribe?.();
    grid.callbacks = {};
    cleanup();
    observer?.disconnect();
    view.removeEventListener('scroll', refresh);
    root.remove();
  } };
}
