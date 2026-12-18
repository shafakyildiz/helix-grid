import { mountStickyGroups } from './stickyGroups';
import { mountTools } from './tools';
import { headerBands, containsCell, subtractRange, createSpanIndex, memo, Grid, MAX_SCROLL_HEIGHT, columnRange, scrollScale, TREE_COL_ID,
  type GridOptions, type DisplayRow, type Column, type GridCallbacks, type RowId, type DataSource, type LoadingMode, type ColumnLayout, PageLoader, exportCsv, exportExcel, exportPdf, type GridExportSettings,
  floatingFilterKind, floatingText, parseFloating } from '@helixgrid/core';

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
  toolPanel?: NativeRenderer<T>;
  statusBar?: boolean;
  stickyGroupRows?: boolean;
  pinnedTopRows?: readonly T[];
  pinnedBottomRows?: readonly T[];
  fillHandle?: boolean;
  /** Header clicks select whole columns instead of sorting; Shift extends, Ctrl/Cmd adds. */
  columnSelection?: boolean;
  /** `'fullRow'` edits every editable cell of a row together; Enter saves the row, Escape discards it. */
  editType?: 'cell' | 'fullRow';
  /** Custom formula functions, e.g. `{ TAX: (x) => x * 0.2 }`. */
  formulaFunctions?: import('@helixgrid/core').FormulaFunctions;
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
  /** Shows a loading animation over the rows. A `dataSource` shows it while a page loads, unless this is `false`. */
  loading?: boolean;
  /** `'skeleton'` (default), `'shimmer'`, `'spinner'`, `'dots'` or `'bar'`. */
  loadingAnimation?: 'skeleton' | 'shimmer' | 'spinner' | 'dots' | 'bar';
  /** Replaces the animation with custom content in a centered card. */
  loadingOverlay?: NativeRenderer<T>;
  /** Screen reader text, also shown by spinner and dots. Default "Loading…". */
  loadingText?: string;
  detailRenderer?: NativeRenderer<T>;
  detailHeight?: number | ((row: T) => number);
  isRowMaster?: (row: T) => boolean;
  theme?: 'light' | 'dark' | 'auto';
  ariaLabel?: string;
  rowSelection?: 'single' | 'multiple' | false;
  /** Client-side pagination of local data. */
  pagination?: boolean;
  /** Rows per page with `pagination`. Default 100. */
  paginationPageSize?: number;
  /** Page sizes offered in the footer; `false` hides the selector. Default [20, 50, 100]. */
  paginationPageSizeSelector?: readonly number[] | false;
  /** A row under the header that shows and edits each column's filter. */
  floatingFilters?: boolean;
  /** File name and CSV, Excel and PDF options for the export actions. */
  exportOptions?: GridExportSettings;
}

/** Mount a framework-free, virtualized grid. The caller owns the container. */
let nextGridId = 0;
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
  const find = doc.createElement('input');
  find.type = 'search';
  find.hidden = true;

  const view = block(root, 'hx-viewport', 'grid');
  const gridId = ++nextGridId;
  const label = (key:string, fallback:string) => options.localeText?.[key] ?? options.localeText?.[fallback] ?? fallback;
  find.onkeydown = e => {
    if (e.key === 'Escape') { find.hidden = true; view.focus(); }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const pos = grid.findCell(find.value,e.shiftKey,view.clientWidth);
    if (pos) {
      const heights = grid.getHeightIndex();
      const scale = scrollScale(heights.total,bodyHeight());
      view.scrollTop = heights.offset(pos.row)/scale;
      const layout = grid.getLayout(view.clientWidth);
      const slot = layout.center[pos.col-layout.left.length];
      if (slot) view.scrollLeft = slot.left;
      refresh();
    }
  };
  view.tabIndex = 0;
  view.setAttribute('aria-label', options.ariaLabel ?? 'Data grid');
  const grouped = block(view, 'hx-pin');
  grouped.style.top='0';
  const header = block(view, 'hx-header', 'row');
  const floatingRow = block(view, 'hx-header hx-floating-filters', 'row');
  const floatingHeight = () => options.floatingFilters ? Math.max(grid.rowHeight, 32) : 0;
  let floatingKey: unknown[] = [];
  const floatingTimers = new Map<string, ReturnType<typeof setTimeout>>();
  /** Builds the floating filter cells when the columns change, and syncs their values in place otherwise. */
  function renderFloating(layout: ColumnLayout<T>, start: number, end: number, top: number, rowIndex: number) {
    floatingRow.hidden = !options.floatingFilters;
    if (!options.floatingFilters) { floatingKey = []; return; }
    const height = floatingHeight();
    Object.assign(floatingRow.style, { top: top + 'px', height: height + 'px', width: layout.totalWidth + 'px' });
    floatingRow.setAttribute('aria-rowindex', String(rowIndex));
    const key = [layout, start, end, options.localeText];
    if (key.some((k, i) => k !== floatingKey[i])) {
      floatingKey = key;
      floatingRow.replaceChildren();
      const regions = [['left', layout.leftWidth, layout.left], ['center', layout.centerWidth, layout.center.slice(start, end)],
        ['right', layout.rightWidth, layout.right]] as const;
      for (const [name, size, slots] of regions) {
        const region = block(floatingRow, 'hx-region hx-region-' + name);
        region.style.width = size + 'px';
        for (const { column, left, width } of slots) {
          const cell = block(region, 'hx-header-cell hx-floating-cell', 'columnheader');
          Object.assign(cell.style, { left: left + 'px', width: width + 'px' });
          if (column.filterable && !column.id.startsWith('__hx') && floatingFilterKind(column)) cell.dataset.filterCol = column.id;
        }
      }
    }
    for (const cell of floatingRow.querySelectorAll<HTMLElement>('[data-filter-col]')) {
      const column = grid.getColumn(cell.dataset.filterCol!);
      const kind = column && floatingFilterKind(column);
      if (!column || !kind) continue;
      const filter = grid.state.filters[column.id];
      const text = floatingText(filter, kind);
      const input = cell.querySelector<HTMLInputElement>('input');
      if (text == null && filter) {
        if (input || !cell.childElementCount) {
          cell.replaceChildren();
          const note = block(cell, 'hx-floating-summary');
          note.textContent = filter.kind === 'set' ? filter.values.length + ' ' + label('selected', 'selected') : label('Custom filter', 'Custom filter');
          const clear = button(cell, '×', () => grid.setFilter(column.id, null));
          clear.className = 'hx-floating-clear';
          clear.setAttribute('aria-label', label('Clear filter', 'Clear filter') + ' ' + column.header);
        }
        continue;
      }
      if (!input) {
        cell.replaceChildren();
        const field = doc.createElement('input');
        field.className = 'hx-floating-input';
        field.setAttribute('aria-label', label('Filter', 'Filter') + ' ' + column.header);
        field.placeholder = kind === 'number' ? '>, <, a..b' : kind === 'date' ? 'YYYY-MM-DD' : label('Filter', 'Filter') + '…';
        const apply = () => {
          clearTimeout(floatingTimers.get(column.id));
          const current = grid.state.filters[column.id];
          const next = parseFloating(field.value, kind, current);
          field.toggleAttribute('aria-invalid', next === undefined);
          if (next === undefined) return;
          if (next === null ? current : JSON.stringify(next) !== JSON.stringify(current)) grid.setFilter(column.id, next);
        };
        field.oninput = () => {
          clearTimeout(floatingTimers.get(column.id));
          floatingTimers.set(column.id, setTimeout(apply, 300));
        };
        field.onblur = apply;
        field.onkeydown = e => {
          e.stopPropagation();
          if (e.key === 'Enter') apply();
          if (e.key === 'Escape') { clearTimeout(floatingTimers.get(column.id)); field.value = floatingText(grid.state.filters[column.id], kind) ?? ''; field.removeAttribute('aria-invalid'); }
        };
        field.onpointerdown = e => e.stopPropagation();
        field.value = text ?? '';
        cell.append(field);
      } else if (doc.activeElement !== input) {
        input.value = text ?? '';
        input.removeAttribute('aria-invalid');
      }
    }
  }
  const bodyHeight = () => Math.max(0,view.clientHeight-grid.headerHeight-floatingHeight()-grouped.childElementCount*28-
    ((options.pinnedTopRows?.length ?? 0)+(options.pinnedBottomRows?.length ?? 0))*grid.rowHeight);
  const pinnedTop = block(view, 'hx-native-pinned');
  const renderSticky = mountStickyGroups(grid,view);
  const body = block(view, 'hx-body');
  const pinnedBottom = block(view, 'hx-native-pinned');
  pinnedBottom.style.bottom = '0';
  const empty = block(view, 'hx-empty', 'status');
  root.append(find);
  const loadingLayer = block(root, 'hx-loading');
  loadingLayer.setAttribute('role', 'status');
  loadingLayer.setAttribute('aria-live', 'polite');
  let sourceLoading = false;
  let loadingKey = '';
  /** Pseudo-random but stable bar widths, so skeleton rows don't flicker. */
  const barWidth = (r: number, c: number) => { const h = Math.sin(r * 12.9898 + c * 78.233) * 43758.5453; return 38 + Math.floor((h - Math.floor(h)) * 50); };
  function renderLoading(layout: ReturnType<typeof grid.getLayout>, top: number, bottom: number) {
    const on = options.loading ?? (!!options.dataSource && sourceLoading);
    if (on) view.setAttribute('aria-busy', 'true'); else view.removeAttribute('aria-busy');
    loadingLayer.style.display = on ? '' : 'none';
    if (!on) { loadingKey = ''; return; }
    const kind = options.loadingAnimation ?? 'skeleton';
    const text = options.loadingText ?? label('Loading…', 'Loading…');
    const height = Math.max(0, view.clientHeight - top - bottom);
    Object.assign(loadingLayer.style, { top: view.offsetTop + top + 'px', left: view.offsetLeft + 'px', width: view.clientWidth + 'px',
      height: (kind === 'bar' && !options.loadingOverlay ? 3 : height) + 'px' });
    const key = [kind, text, height, view.clientWidth, view.scrollLeft, layout.totalWidth, grid.rowHeight, !!options.loadingOverlay].join();
    if (key === loadingKey) return;
    loadingKey = key;
    loadingLayer.replaceChildren();
    const status = (visible: boolean) => { const el = doc.createElement('span'); el.className = visible ? 'hx-loading-label' : 'hx-announce'; el.textContent = text; return el; };
    const card = () => { loadingLayer.className = 'hx-loading hx-loading-overlay'; return block(loadingLayer, 'hx-loading-card'); };
    if (options.loadingOverlay) { attach(card(), options.loadingOverlay, {grid, rowIndex:-1, formatted:text}); return; }
    if (kind === 'spinner' || kind === 'dots') {
      const c = card();
      const icon = block(c, kind === 'spinner' ? 'hx-spinner' : 'hx-dots');
      icon.setAttribute('aria-hidden', 'true');
      if (kind === 'dots') icon.append(doc.createElement('i'), doc.createElement('i'), doc.createElement('i'));
      c.append(status(true));
      return;
    }
    if (kind === 'bar') {
      loadingLayer.className = 'hx-loading hx-loading-bar';
      block(loadingLayer, 'hx-loading-bar-track').setAttribute('aria-hidden', 'true');
      loadingLayer.append(status(false));
      return;
    }
    loadingLayer.className = 'hx-loading hx-loading-skeleton' + (kind === 'shimmer' ? ' hx-shimmer' : '');
    const width = view.clientWidth;
    const cells: {left:number; width:number; align?:string}[] = [];
    for (const slot of layout.left) cells.push({left:slot.left, width:slot.width, align:slot.column.align});
    const rightStart = Math.min(width, layout.totalWidth) - layout.rightWidth;
    for (const slot of layout.center) {
      // Clip scrolled columns to the space between the pinned regions.
      const start = layout.leftWidth + slot.left - view.scrollLeft;
      const left = Math.max(start, layout.leftWidth);
      const w = Math.min(start + slot.width, rightStart) - left;
      if (w > 0) cells.push({left, width:w, align:slot.column.align});
    }
    for (const slot of layout.right) cells.push({left:rightStart + slot.left, width:slot.width, align:slot.column.align});
    for (let r = 0, n = Math.max(1, Math.ceil(height / grid.rowHeight)); r < n; r++) {
      const row = block(loadingLayer, 'hx-skeleton-row');
      row.setAttribute('aria-hidden', 'true');
      Object.assign(row.style, {top: r * grid.rowHeight + 'px', height: grid.rowHeight + 'px'});
      cells.forEach((c, j) => {
        const cell = block(row, 'hx-skeleton-cell');
        if (c.align) cell.dataset.align = c.align;
        Object.assign(cell.style, {left: c.left + 'px', width: c.width + 'px'});
        const bar = doc.createElement('i');
        bar.style.width = barWidth(r, j) + '%';
        cell.append(bar);
      });
    }
    loadingLayer.append(status(false));
  }
  const footer = block(root, 'hx-native-footer', 'status');
  const editError = block(root, 'hx-edit-error', 'alert');
  const pager = block(root, 'hx-pager');
  const pages = block(root, 'hx-pager hx-pagination');
  pages.setAttribute('role', 'navigation');
  function renderPages() {
    const size = grid.getPageSize();
    pages.style.display = size ? '' : 'none';
    if (!size) return;
    pages.setAttribute('aria-label', label('Pagination', 'Pagination'));
    const current = grid.getPage(), count = grid.getPageCount(), total = grid.getFullRowModel().count;
    const go = (to: number) => { grid.setPage(to); view.scrollTop = 0; };
    pages.replaceChildren();
    const sizes = options.paginationPageSizeSelector === false ? [] : options.paginationPageSizeSelector ?? [20, 50, 100];
    if (sizes.length) {
      const wrap = doc.createElement('label');
      wrap.className = 'hx-page-size';
      wrap.append(label('Rows per page', 'Rows per page'));
      const select = doc.createElement('select');
      for (const n of sizes.includes(size) ? sizes : [...sizes, size].sort((a, b) => a - b)) select.add(new Option(String(n), String(n), false, n === size));
      select.onchange = () => grid.setPageSize(Number(select.value));
      wrap.append(select);
      pages.append(wrap);
    }
    const range = doc.createElement('span');
    range.className = 'hx-page-range';
    range.setAttribute('role', 'status');
    range.textContent = (total ? current * size + 1 : 0) + '–' + Math.min(total, (current + 1) * size) + ' ' + label('of', 'of') + ' ' + total;
    pages.append(range);
    const buttons = doc.createElement('span');
    buttons.className = 'hx-page-buttons';
    const nav = (name: string, glyph: string, disabled: boolean, to: number) => {
      const b = button(buttons, glyph, () => go(to));
      b.className = 'hx-page-btn';
      b.textContent = glyph;
      b.setAttribute('aria-label', label(name, name));
      b.title = label(name, name);
      b.disabled = disabled;
    };
    nav('First page', '«', current === 0, 0);
    nav('Previous page', '‹', current === 0, current - 1);
    const at = doc.createElement('span');
    at.className = 'hx-page-number';
    at.textContent = label('Page', 'Page') + ' ' + (current + 1) + ' ' + label('of', 'of') + ' ' + count;
    buttons.append(at);
    nav('Next page', '›', current >= count - 1, current + 1);
    nav('Last page', '»', current >= count - 1, count - 1);
    pages.append(buttons);
  }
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
    const {sort, filters, quickFilter, groupBy, collapsedGroups, pivotColumns, pivotMode, valueColumns} = grid.state;
    const server = source.serverModel ? {
      groupBy, collapsed:[...collapsedGroups], pivotColumns, pivotMode, valueColumns, totals:grid.getPivotTotals()
    } : undefined;
    const loader = new PageLoader(source, {sort, filters, quickFilter, server}, options.pageSize ?? 100, options.loadingMode ?? 'pages', state => {
      pager.replaceChildren();
      const { start, rows, total, more, loading, failed } = state;
      if (sourceLoading !== loading) { sourceLoading = loading; queueMicrotask(() => { if (root.isConnected) render(); }); }
      if (failed) button(pager, 'Retry', () => loader.retry());
      else if (loading) pager.textContent = 'Loading…';
      else {
        pager.textContent = loader.length ? (start+1)+'–'+(start+loader.length)+' / '+(total ?? '?') : '0';
        if (start) button(pager, 'Previous', () => loader.previous());
        if (more) button(pager, 'Next', () => loader.next());
        if (options.loadingMode !== 'infinite' || rows.length <= grid.state.data.length) view.scrollTop = 0;
        grid.store.set({data:rows, projection:state.projection, focusedCell:null, selection:null, editing:null});
      }
    });
    page = loader;
    unsubscribe = source.subscribe?.(() => { void loader.reload(); });
    void loader.reload();
  }

  function button(parent: HTMLElement, label: string, action: () => void) {
    const el = doc.createElement('button');
    el.type = 'button';
    el.textContent = options.localeText?.[label] ?? label;
    el.onclick = e => {e.stopPropagation(); action();};
    parent.append(el);
    return el;
  }

  let openChart = false;
  let chartColumn = '';
  let redrawChart = () => {};
  let openPanel = false;
  let disposePanel: void | (() => void);
  const panel = block(root, 'hx-native-panel');
  function renderPanel() {
    disposePanel?.();
    disposePanel = undefined;
    panel.replaceChildren();
    panel.hidden = !openPanel || !options.toolPanel;
    if (!panel.hidden) {
      button(panel,'Close', () => {openPanel=false;renderPanel();});
      const content = block(panel,'hx-native-content');
      disposePanel = options.toolPanel?.(content,{grid,rowIndex:-1,formatted:''});
    }
  }
  function download(kind:string) {
    const settings = options.exportOptions ?? {};
    const link = doc.createElement('a');
    const blob = kind === 'csv' ? new Blob(['\ufeff' + exportCsv(grid, settings.csv)], {type:'text/csv;charset=utf-8'})
      : kind === 'pdf' ? new Blob([new Uint8Array(exportPdf(grid, settings.pdf))], {type:'application/pdf'})
      : new Blob([new Uint8Array(exportExcel(grid, settings.excel))], {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    link.href = URL.createObjectURL(blob);
    link.download = (settings.fileName || 'grid')+'.'+kind;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href),1000);
  }
  const menu = block(root,'hx-native-menu','menu');
  menu.hidden = true;
  function showMenu(cell: HTMLElement) {
    const col = Number(cell.dataset.col);
    const row = Number(cell.closest<HTMLElement>('[data-row]')?.dataset.row);
    if (!Number.isInteger(row) || !Number.isInteger(col)) return;
    const rect = cell.getBoundingClientRect();
    const rootRect = root.getBoundingClientRect();
    if (!grid.getCellRanges().some(r=>r.start.row<=row && r.end.row>=row && r.start.col<=col && r.end.col>=col)) {
      grid.setFocusedCell({row,col});
    }
    menu.replaceChildren();
    menu.hidden = false;
    const action = (name:string,fn:()=>void|Promise<void>) => {
      const item=button(menu,name,async () => {
        menu.hidden=true;
        view.focus({preventScroll:true});
        try { await fn(); }
        catch (err) {
          menu.hidden=false;
          const error = block(menu,'hx-native-error','alert');
          error.textContent=String(err);
        }
      });
      item.setAttribute('role','menuitem');
      return item;
    };
    const copy = action('Copy',()=>navigator.clipboard.writeText(grid.getSelectionText(view.clientWidth)));
    action('Clear',()=>{ grid.clearSelectedCells(view.clientWidth); });
    action('Fill down',()=>{ grid.fillDown(view.clientWidth); });
    action('Undo',()=>{ grid.undo(view.clientWidth); }).disabled=!grid.canUndo();
    action('Redo',()=>{ grid.redo(view.clientWidth); }).disabled=!grid.canRedo();
    action('Export CSV',()=>download('csv'));
    action('Export Excel',()=>download('xlsx'));
    action('Export PDF',()=>download('pdf'));
    menu.style.left = Math.max(0,Math.min(rect.left-rootRect.left,root.clientWidth-menu.offsetWidth))+'px';
    menu.style.top = Math.max(0,Math.min(rect.bottom-rootRect.top,root.clientHeight-menu.offsetHeight))+'px';
    copy.focus({preventScroll:true});
  }
  menu.onkeydown = e => {
    if (e.key==='Escape') { menu.hidden=true;view.focus({preventScroll:true}); }
    if (e.key==='ArrowUp'||e.key==='ArrowDown') {
      e.preventDefault();
      const items=Array.from(menu.querySelectorAll<HTMLButtonElement>('button:enabled'));
      items[(items.indexOf(doc.activeElement as HTMLButtonElement)+(e.key==='ArrowDown'?1:items.length-1))%items.length]?.focus();
    }
  };
  menu.addEventListener('focusout', e => { if (!menu.contains(e.relatedTarget as Node|null)) menu.hidden=true; });
  view.oncontextmenu = e => {
    const target=e.target as HTMLElement;
    const cell=target.closest<HTMLElement>('.hx-cell[data-col]');
    if (!cell || target.closest('input,textarea,[contenteditable]')) return;
    e.preventDefault();
    showMenu(cell);
  };

  function tools() {
    redrawChart = () => {};
    renderPanel();
    controls.replaceChildren();
    controls.hidden = !options.sideBar && !options.toolPanel;
    if (options.toolPanel) button(controls,'Panel',() => { openPanel=!openPanel;renderPanel(); });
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
    if (grid.getColumn(chartColumn)) pick.value = chartColumn;
    pick.onchange = () => { search.value = '';chartColumn=pick.value;redrawChart(); };
    controls.append(search);
    mountTools(controls,grid,button,label);
    button(controls,'Hide / show', () => grid.setColumnHidden(pick.value, !grid.state.columnHidden[pick.value]));
    button(controls,'Pin', () => grid.pinColumn(pick.value, grid.state.columnPinned[pick.value] ? null : 'left'));
    button(controls,'Group', () => grid.setGroupBy(grid.state.groupBy.includes(pick.value) ? [] : [pick.value]));
    button(controls,'Chart', () => { openChart=true;chartColumn=pick.value;redrawChart(); });
    redrawChart = () => {
      if (!openChart) return;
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
      button(chart,'Close', () => { openChart=false;chart.replaceChildren(); });
    };
    for (const kind of ['csv','xlsx','pdf']) button(controls,kind.toUpperCase(), () => download(kind));
    const chart = block(controls,'hx-native-chart');
  }
  function decorate() {
    const {focusedCell: focus, selection: range} = grid.state;
    const bounds = range && Grid.normalizeRange(range);
    const ranges = grid.getCellRanges();
    view.querySelector('.hx-native-fill')?.remove();
    view.removeAttribute('aria-activedescendant');
    for (const cell of view.querySelectorAll<HTMLElement>('.hx-cell[data-col]')) {
      const row = Number(cell.parentElement!.parentElement!.dataset.row);
      const col = Number(cell.dataset.col);
      const focused = focus?.row === row && focus.col === col;
      cell.classList.toggle('hx-focused', focused);
      if (focused) {
        cell.id = `hx-${gridId}-cell-${row}-${col}`;
        view.setAttribute('aria-activedescendant', cell.id);
      } else if (cell.id) cell.removeAttribute('id');
      cell.classList.toggle('hx-in-range',ranges.some(r => row>=r.start.row && row<=r.end.row && col>=r.start.col && col<=r.end.col));
      const item = grid.state.pendingEdits && grid.getRowModel().get(row);
      const colId = item && grid.getLayout(view.clientWidth).ordered[col]?.id;
      const pending = !!item && colId != null && grid.isCellPending(item.id, colId);
      cell.classList.toggle('hx-pending', pending);
      if (pending) cell.setAttribute('aria-busy', 'true'); else cell.removeAttribute('aria-busy');
      if (options.fillHandle && bounds?.end.row===row && bounds.end.col===col) {
        const grip = block(cell,'hx-native-fill');
        grip.title = label('fill','Fill');
        grip.draggable = true;
        grip.ondragstart = e => { e.stopPropagation(); e.dataTransfer?.setData('application/x-helix-fill','1'); };
      }
    }
    renderPages();
    footer.hidden = !options.statusBar;
    if (options.statusBar) {
      const count = ranges.reduce((sum,r)=>sum+(r.end.row-r.start.row+1)*(r.end.col-r.start.col+1),0);
      footer.textContent = (grid.getRowModel().filteredLeafCount ?? grid.getRowCount())+' '+label('rows','rows')+' · '+count+' '+label('selected','cells selected');
      if (count && count<=100000) {
        let sum=0, n=0;
        const model = grid.getRowModel();
        const cols = grid.getLayout(view.clientWidth).ordered;
        for (const {start,end} of ranges) for(let i=start.row;i<=end.row;i++) {
          const row = model.get(i);
          if (row?.kind !== 'data') continue;
          for (let j=start.col;j<=end.col;j++) {
            const value = cols[j]?.getValue(row.data);
            if(typeof value==='number' && Number.isFinite(value)) { sum+=value; n++; }
          }
        }
        if(n) footer.textContent += ' · '+label('sum','Sum')+' '+sum+' · '+label('average','Average')+' '+sum/n;
      }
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
    if (key === 'arrowup' && !cmd && !e.shiftKey && !e.altKey && grid.state.focusedCell?.row === 0) {
      header.querySelector<HTMLElement>(`[aria-colindex="${grid.state.focusedCell.col+1}"]`)?.focus();
    } else if (key==='contextmenu' || (key==='f10' && e.shiftKey)) {
      const cell = view.querySelector<HTMLElement>('.hx-focused');
      if (cell) showMenu(cell);
    } else if (cmd && key==='f') {
      find.hidden = false;
      find.placeholder = label('find','Find');
      find.setAttribute('aria-label',find.placeholder);
      find.focus();
    } else if (moves[key]) {
      const [y,x] = moves[key];
      grid.moveFocus(y,x,e.shiftKey,width);
      const pos = grid.state.selection?.end;
      if (pos) {
        const heights = grid.getHeightIndex();
        const h = bodyHeight();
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
  const announce = block(root,'hx-announce');
  announce.setAttribute('aria-live','polite');
  view.onpaste = e => {
    if (e.target!==view || !e.clipboardData) return;
    const changes = grid.pasteText(e.clipboardData.getData('text/plain'),view.clientWidth);
    announce.textContent = changes.length + ' ' + label('cells pasted','cells pasted');
    e.preventDefault();
  };
  // Keep the live editor outside recycled rows so focus, composition and
  // framework-owned component state survive virtual window changes.
  let activeEditor: { position(): void; close(): void } | undefined;

  /** Full-row editing: one input per visible editable cell, laid over the row. */
  function openRowEditor(index: number, data: T, focusCol: number) {
    activeEditor?.close();
    editError.textContent = '';
    if (!grid.startEditing({row:index,col:focusCol}, view.clientWidth)) return;
    const layer = block(root, 'hx-native-editor hx-native-row-editor');
    layer.setAttribute('role', 'group');
    layer.setAttribute('aria-label', 'Edit row ' + (index + 1));
    layer.style.cssText = 'position:absolute;z-index:8';
    const fields = new Map<string, HTMLInputElement>();
    const close = () => {
      if (activeEditor !== editor) return;
      activeEditor = undefined;
      layer.remove();
      grid.stopEditing();
    };
    const commit = () => {
      if (activeEditor !== editor) return;
      const texts: Record<string, string> = {};
      for (const [id, input] of fields) if (input.value !== input.defaultValue) texts[id] = input.value;
      const result = grid.finishRowEdit(index, texts, view.clientWidth);
      const message = (errors: Record<string, string>) => Object.entries(errors)
        .map(([id, e]) => (id ? (grid.getColumn(id)?.header ?? id) + ': ' : '') + e).join(' · ');
      for (const [id, input] of fields) {
        if (result.errors[id]) { input.setAttribute('aria-invalid', 'true'); input.title = result.errors[id]; }
        else { input.removeAttribute('aria-invalid'); input.title = ''; }
      }
      editError.textContent = message(result.errors);
      result.pending?.then(errors => { if (errors) editError.textContent = message(errors); });
      if (Object.keys(result.errors).length) {
        fields.get(Object.keys(result.errors)[0])?.focus({preventScroll:true});
        return;
      }
      close();
      view.focus({preventScroll:true});
    };
    const editor = {
      close,
      position() {
        const current = grid.getRowModel().get(index);
        const line = body.querySelector<HTMLElement>(`[data-row="${index}"]`);
        if (current?.kind !== 'data' || current.data !== data || !line) { close(); return; }
        const origin = root.getBoundingClientRect();
        const cols = grid.getLayout(view.clientWidth).ordered;
        for (const cell of line.querySelectorAll<HTMLElement>('.hx-cell[data-col]')) {
          const column = cols[Number(cell.dataset.col)];
          if (!column || !grid.isEditable(current, column)) continue;
          let input = fields.get(column.id);
          if (!input) {
            input = doc.createElement('input');
            input.className = 'hx-row-field';
            input.setAttribute('aria-label', column.header);
            input.defaultValue = String((column.getRawValue ?? column.getValue)(data) ?? '');
            input.style.cssText = 'position:absolute;box-sizing:border-box;min-width:0;color:inherit;background:var(--hx-bg);font:inherit;border:none;padding:0 8px;outline:1px solid var(--hx-border-strong)';
            input.style.textAlign = column.align;
            fields.set(column.id, input);
            layer.append(input);
          }
          const box = cell.getBoundingClientRect();
          Object.assign(input.style, { top: box.top - origin.top - root.clientTop + 'px', left: box.left - origin.left - root.clientLeft + 'px',
            width: box.width + 'px', height: box.height + 'px' });
        }
      },
    };
    activeEditor = editor;
    editor.position();
    if (activeEditor !== editor) return;
    layer.onkeydown = e => {
      if (e.isComposing) return;
      if (e.key === 'Enter') { e.preventDefault(); commit(); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); editError.textContent = ''; view.focus({preventScroll:true}); }
      e.stopPropagation();
    };
    layer.addEventListener('focusout', e => {
      if (!layer.contains(e.relatedTarget as Node | null)) commit();
    });
    const first = fields.get(grid.getLayout(view.clientWidth).ordered[grid.state.editing?.col ?? focusCol]?.id) ?? fields.values().next().value;
    first?.focus({preventScroll:true});
    first?.select();
  }
  const spanIndex = memo(createSpanIndex<T>);
  function render() {
    cleanup();
    redrawChart();
    const hierarchical = !!options.treeData || (grid.state.groupBy.length > 0 && !grid.state.pivotMode);
    view.setAttribute('role', hierarchical ? 'treegrid' : 'grid');
    const width = view.clientWidth;
    const layout = grid.getLayout(width);
    const model = grid.getRowModel();
    const heights = grid.getHeightIndex();
    const bands=headerBands(layout);
    grouped.replaceChildren();
    grouped.style.width=layout.totalWidth+'px';
    for (const [level,band] of bands.entries()) {
      const line=block(grouped,'hx-band','row');
      line.style.height='28px';
      line.setAttribute('aria-rowindex',String(level+1));
      for (const {side,width,cells} of band) {
        const region=block(line,'hx-region hx-region-'+side);
        region.style.width=width+'px';
        for(const {label,left,width,span} of cells) {
          const cell=block(region,'hx-cell','columnheader');
          cell.style.left=left+'px';
          cell.style.width=width+'px';
          cell.textContent=label ?? '';
          cell.setAttribute('aria-colspan',String(span));
        }
      }
    }
    const height=bodyHeight();
    const topCount=options.pinnedTopRows?.length ?? 0;
    const bottomCount=options.pinnedBottomRows?.length ?? 0;
    const topHeight=grid.headerHeight+floatingHeight()+bands.length*28;
    header.style.top=bands.length*28+'px';
    header.setAttribute('aria-rowindex',String(bands.length+1));
    const scale = scrollScale(heights.total, height);
    const h = Math.min(MAX_SCROLL_HEIGHT, heights.total);
    const y = Math.max(0, Math.min(view.scrollTop, h - height));
    renderSticky(options.stickyGroupRows,topHeight + topCount * grid.rowHeight,y * scale);
    const rows = heights.range(y * scale, height, options.overscan ?? 6);
    const center = columnRange(layout.center, view.scrollLeft, width - layout.leftWidth - layout.rightWidth);
    const spans = spanIndex(model, layout, heights)?.(rows.start,rows.end,center.start,center.end);
    if (spans) center.start = spans.from;
    renderFloating(layout, center.start, center.end, bands.length*28 + grid.headerHeight, bands.length+2);
    const regions = [
      ['left', layout.leftWidth, layout.left, 0],
      ['center', layout.centerWidth, layout.center.slice(center.start, center.end), layout.left.length + center.start],
      ['right', layout.rightWidth, layout.right, layout.left.length + layout.center.length],
    ] as const;
    view.setAttribute('aria-rowcount', String(model.count + 1 + topCount + bottomCount + bands.length + (options.floatingFilters ? 1 : 0)));
    view.setAttribute('aria-colcount', String(layout.ordered.length));
    empty.replaceChildren();
    if (!model.count && options.emptyState) attach(empty,options.emptyState,{grid,rowIndex:-1,formatted:''});
    else empty.textContent = label('empty','No rows');
    const loadingOn = options.loading ?? (!!options.dataSource && sourceLoading);
    empty.style.display = model.count || loadingOn ? 'none' : 'flex';
    renderLoading(layout, topHeight + topCount*grid.rowHeight, bottomCount*grid.rowHeight);
    header.style.height = grid.headerHeight + 'px';
    empty.style.top=(topHeight + topCount*grid.rowHeight)+'px';
    empty.style.bottom=bottomCount*grid.rowHeight+'px';
    header.style.width = body.style.width = layout.totalWidth + 'px';
    body.style.height = (bottomCount ? Math.max(height,h) : h) + 'px';

    function renderCells(parent: HTMLElement, index: number, row?: DisplayRow<T>) {
      for (const [name, size, slots, offset] of regions) {
        const region = block(parent, 'hx-region hx-region-' + name);
        region.style.width = size + 'px';
        slots.forEach(({ column, width, left }, j) => {
          const col = offset + j;
          const span = spans?.rows.get(index)?.get(col);
          if (span===null) return;
          const cell = row ? block(region, 'hx-cell', 'gridcell') : block(region, 'hx-header-cell', 'columnheader');
          cell.style.width = width + 'px';
          cell.style.left = left + 'px';
          cell.setAttribute('aria-colindex', String(col + 1));
          if (column.align === 'right') cell.classList.add('hx-right');
          if (column.align === 'center') cell.classList.add('hx-centered');
          if (!row) {
            const dir = grid.getSortDirection(column.id);
            cell.textContent = column.header + (dir ? dir === 'asc' ? ' ↑' : ' ↓' : '');
            if (column.def.headerTooltip) cell.title = column.def.headerTooltip;
            if (options.headerCell) {
              cell.replaceChildren();
              attach(cell,options.headerCell,{grid,column,rowIndex:-1,formatted:column.header});
            }
            if (column.resizable) {
              const handle = block(cell,'hx-native-resize');
              handle.onpointerdown = e => {
                e.stopPropagation();
                e.preventDefault();
                const x = e.clientX;
                const release = (event:PointerEvent) => {
                  remove();
                  grid.setColumnWidth(column.id,width+event.clientX-x);
                };
                function remove() {
                  doc.removeEventListener('pointerup',release);
                  doc.removeEventListener('pointercancel',remove);
                  disposers.delete(remove);
                }
                doc.addEventListener('pointerup',release);
                doc.addEventListener('pointercancel',remove);
                disposers.add(remove);
              };
              handle.onclick = e => e.stopPropagation();
            }
            if (col===0 && options.checkboxSelection) {
              const all = doc.createElement('input');
              all.type = 'checkbox';
              all.setAttribute('aria-label',label('selectAll','Select all rows'));
              const state = grid.getSelectAllState();
              all.checked = state === 'all';
              all.indeterminate = state === 'some';
              all.onclick = e => {
                e.stopPropagation();
                if (all.checked) grid.selectAll();
                else grid.clearRowSelection();
              };
              cell.prepend(all);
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
            if (options.columnSelection && !column.id.startsWith('__hx')) {
              cell.onclick = e => grid.selectColumn(col, e.shiftKey ? 'extend' : e.metaKey || e.ctrlKey ? 'add' : 'replace');
              if (column.sortable) cell.classList.add('hx-sortable');
            } else if (column.sortable) {
              cell.classList.add('hx-sortable');
              cell.onclick = e => grid.toggleSort(column.id, e.shiftKey);
            }
            cell.tabIndex = column.sortable ? 0 : -1;
            cell.onkeydown = e => {
              if (e.target !== cell) return;
              const dir = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
              let target = col;
              if (e.key === 'ArrowDown' || e.key === 'Escape') {
                e.preventDefault();
                if (grid.getRowCount()) grid.setFocusedCell({row:0,col});
                view.focus({preventScroll:true});
                return;
              }
              if (e.key === ' ' && col === 0 && options.checkboxSelection) {
                if (grid.getSelectAllState() === 'all') grid.clearRowSelection();
                else grid.selectAll();
              } else if ((e.key === 'Enter' || e.key === ' ') && column.sortable) {
                grid.toggleSort(column.id,e.shiftKey);
              } else if (dir && e.altKey && column.resizable) {
                grid.setColumnWidth(column.id,width + dir * 10);
              } else if (dir && e.shiftKey) {
                const adjacent = layout.ordered[col + dir];
                if (adjacent && adjacent.pinned === column.pinned) {
                  const next = layout.ordered[col+2];
                  grid.moveColumn(column.id, dir < 0 ? adjacent.id : next?.pinned === column.pinned ? next.id : null);
                  target += dir;
                }
              } else if (dir) target += dir;
              else return;
              e.preventDefault();
              header.querySelector<HTMLElement>(`[aria-colindex="${target+1}"]`)?.focus();
            };
            return;
          }
          if (span) {
            cell.setAttribute('aria-colspan',String(span.cols));
            cell.setAttribute('aria-rowspan',String(span.rows));
            cell.style.width = span.width+'px';
            cell.style.height = span.height+'px';
            cell.style.zIndex = '1';
          }
          cell.dataset.col = String(col);
          cell.onclick = e => {
            if ((e.target as HTMLElement).closest('input,button,select,textarea')) return;
            if (e.ctrlKey || e.metaKey) {
              const pos = {row:index,col};
              const original=grid.getCellRanges();
              const point={start:pos,end:pos};
              grid.setCellRanges(original.some(r=>containsCell(r,pos)) ?
                original.flatMap(r=>subtractRange(r,point)) : [...original,point]);
            } else grid.setFocusedCell({row:index,col},e.shiftKey);
            view.focus({preventScroll:true});
          };
          cell.ondragover = e => { if (e.dataTransfer?.types.includes('application/x-helix-fill')) e.preventDefault(); };
          cell.ondrop = e => {
            if (!e.dataTransfer?.types.includes('application/x-helix-fill') || !grid.state.selection) return;
            e.preventDefault();e.stopPropagation();
            grid.fillRange(grid.state.selection,{row:index,col},view.clientWidth);
          };
          cell.onpointerenter = e => {
            if (e.buttons===1 && !dragging && !movingColumn) grid.setFocusedCell({row:index,col},true);
          };
          const groupLabel = row.kind === 'group' && grid.groupLabelColumn(row.depth);
          const labelCell = groupLabel ? column.id === groupLabel : col === 0;
          if (row.kind === 'group' && row.total && labelCell) {
            cell.textContent = [row.value, row.aggregates[column.id]].filter(v => v != null).join(' · ');
          } else if ((row.tree && column.id === TREE_COL_ID) || (row.kind === 'group' && !row.tree && labelCell && !grid.getPivotResult())) {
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
            const tip = column.def.tooltip;
            if (tip) {
              const text = tip === true ? formatted : tip(value, row.data);
              if (text) cell.title = text;
            }
            if (options.editType === 'fullRow') {
              cell.ondblclick = () => openRowEditor(index, row.data, col);
            } else if (grid.isEditable(row, column)) {
              cell.ondblclick = () => {
                activeEditor?.close();
                editError.textContent = '';
                const layer = block(root, 'hx-native-editor');
                root.prepend(layer);
                layer.style.cssText = 'position:absolute;z-index:8;background:var(--hx-bg);outline:2px solid var(--hx-accent);display:flex';
                let dispose: void | (() => void);
                const close = () => {
                  if (activeEditor !== editor) return;
                  activeEditor = undefined;
                  dispose?.();
                  layer.remove();
                };
                const editor = {
                  close,
                  position() {
                    const current = grid.getRowModel().get(index);
                    const leaf = grid.getLayout(view.clientWidth).ordered[col];
                    if (current?.kind !== 'data' || current.data !== row.data ||
                        leaf?.id !== column.id || !grid.isEditable(current,leaf)) {
                      close();
                      return;
                    }
                    const target = body.querySelector(`[data-row="${index}"] [data-col="${col}"]`);
                    const box = target?.getBoundingClientRect();
                    const origin = root.getBoundingClientRect();
                    const viewport = view.getBoundingClientRect();
                    const top = viewport.top + grouped.offsetHeight + header.offsetHeight + pinnedTop.offsetHeight;
                    const dock = !box || box.top < top || box.bottom > viewport.top + view.clientHeight - pinnedBottom.offsetHeight ||
                      box.left < viewport.left || box.right > viewport.left + view.clientWidth;
                    layer.style.top = ((dock ? top : box.top) - origin.top - root.clientTop) + 'px';
                    layer.style.left = ((dock ? viewport.left : box.left) - origin.left - root.clientLeft) + 'px';
                    layer.style.width = (dock ? Math.min(view.clientWidth, 240) : box.width) + 'px';
                    layer.style.height = (dock ? grid.rowHeight : box.height) + 'px';
                    layer.title = dock ? column.header + ' · ' + (index + 1) : '';
                  },
                };
                activeEditor = editor;
                editor.position();
                if (activeEditor !== editor) return;
                const finish = (text?: string, fill = false) => {
                  if (activeEditor !== editor) return;
                  const result = text === undefined ? null : grid.finishEdit({row:index,col},text,view.clientWidth,fill);
                  editError.textContent = result?.error ?? '';
                  result?.pending?.then(error => { if (error) editError.textContent = error; });
                  if (result?.blocked) {
                    const field = layer.querySelector<HTMLElement>('input,textarea,select');
                    field?.setAttribute('aria-invalid','true');
                    field?.focus({preventScroll:true});
                    return;
                  }
                  close();
                  view.focus({preventScroll:true});
                };
                if (options.editor) {
                  dispose = options.editor(layer,{...context,commit:finish,cancel:() => finish()});
                  if (activeEditor !== editor) dispose?.();
                  return;
                }
                const input = doc.createElement('input');
                input.style.cssText = 'width:100%;min-width:0;color:inherit;background:inherit;font:inherit;border:none;padding:0 8px';
                input.value = String((column.getRawValue ? column.getRawValue(row.data) : value) ?? '');
                input.setAttribute('aria-label', column.header);
                input.onkeydown = e => {
                  if (e.isComposing) return;
                  if (e.key === 'Enter') finish(input.value,e.ctrlKey || e.metaKey);
                  else if (e.key === 'Escape') finish();
                };
                input.onblur = close;
                layer.append(input);
                input.focus({preventScroll:true});
                input.select();
              };
            }
          }
        });
      }
    }
    header.replaceChildren();
    renderCells(header, -1);
    pinnedTop.style.top = topHeight+'px';
    for (const [container,data] of [[pinnedTop,options.pinnedTopRows],[pinnedBottom,options.pinnedBottomRows]] as const) {
      container.replaceChildren();
      container.style.width = body.style.width;
      for (const item of data ?? []) {
        const line = block(container,'hx-row','row');
        line.style.position = 'relative';
        line.style.height = grid.rowHeight+'px';
        for (const [name,size,slots] of regions) {
          const region = block(line,'hx-region hx-region-'+name);
          region.style.width = size+'px';
          for (const {column,left,width} of slots) {
            const cell = block(region,'hx-cell','gridcell');
            cell.style.left = left+'px';
            cell.style.width = width+'px';
            cell.textContent = column.format(column.getValue(item),item);
          }
        }
      }
    }
    body.replaceChildren();
    const anchors=spans ? [...spans.rows.keys()].filter(i=>i<rows.start) : [];
    for(let n=-anchors.length;n<rows.end-rows.start;n++) {
      const i=n<0 ? anchors[anchors.length+n] : rows.start+n;
      const row = model.get(i)!;
      const el = block(body, 'hx-row', 'row');
      el.dataset.row = String(i);
      if (hierarchical) {
        el.setAttribute('aria-level', String(row.depth + 1));
        if (row.tree?.hasChildren || (row.kind === 'group' && !row.total))
          el.setAttribute('aria-expanded', String(row.tree?.expanded ?? (row.kind === 'group' && row.expanded)));
      }
      if (spans?.rows.has(i)) el.classList.add('hx-span-row');
      if (options.striped && i%2) el.classList.add('hx-odd');
      el.style.width = body.style.width;
      el.style.height = heights.baseHeight(i) + 'px';
      el.style.top = heights.offset(i) + y * (1 - scale) + 'px';
      el.setAttribute('aria-rowindex', String(i + 2 + bands.length + topCount + (options.floatingFilters ? 1 : 0)));
      if (grid.isRowSelected(row.id)) el.classList.add('hx-selected');
      if (row.kind === 'data') {
        el.ondblclick = () => options.onRowDoubleClick?.(row.data);
        el.onclick = e => {
          if (options.rowSelection && e.detail < 2) grid.selectRow(row.id, options.rowSelection === 'single' ? 'single' : e.shiftKey ? 'range' : 'toggle');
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
      const groupId = row.kind === 'group' ? grid.groupLabelColumn(row.depth) : null;
      const labelIndex = groupId ? layout.ordered.findIndex(c => c.id === groupId) : 0;
      const first = el.querySelector<HTMLElement>(`.hx-cell[data-col="${labelIndex}"]`);
      if (row.kind !== 'data') {
        if (row.total) { el.classList.add('hx-total-row'); continue; }
        if (first && options.groupSelection && !grid.remoteData) {
          const state = grid.getGroupSelectionState(row.id,options.groupSelection);
          if (state) {
            const check = doc.createElement('input');
            check.type = 'checkbox';
            check.checked = state === 'all';
            check.indeterminate = state === 'some';
            check.setAttribute('aria-label', 'Select group ' + String(row.value));
            check.onclick = e => { e.stopPropagation(); grid.selectGroup(row.id,check.checked,options.groupSelection); };
            first.prepend(check);
          }
        }
        continue;
      }
      if (options.detailRenderer && grid.isMasterRow(row)) {
        const expanded = grid.isDetailExpanded(row.id);
        if (first) {
          const toggle = button(first, expanded ? '−' : '+', () => grid.toggleDetail(row.id));
          toggle.setAttribute('aria-expanded',String(expanded));
          first.prepend(toggle);
        }
        if (expanded) {
          const detail = block(body,'hx-detail-row','row');
          detail.style.top = heights.offset(i)+heights.baseHeight(i)+y*(1-scale)+'px';
          detail.style.height = grid.getDetailHeight(row)+'px';
          detail.style.width = body.style.width;
          attach(detail,options.detailRenderer,{grid,row:row.data,rowIndex:i,formatted:''});
        }
      }
      if (!first) continue;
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
    activeEditor?.position();
  }
  function update(next: DomOptions<T>) {
    grid.clipboard = next.clipboard;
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
      grid.hideGroupedColumns = !!next.hideGroupedColumns;
      grid.columnSelection = !!next.columnSelection;
      grid.formulaFunctions = next.formulaFunctions;
      grid.editType = next.editType ?? 'cell';
      grid.setPageSize(next.pagination && !next.dataSource ? next.paginationPageSize ?? 100 : 0);
      if (next.theme === 'auto') delete root.dataset.theme;
      else root.dataset.theme = next.theme ?? 'light';
      view.setAttribute('aria-label',next.ariaLabel ?? 'Data grid');
      if (!next.dataSource && (next.data!==previous.data || previous.dataSource)) {
        grid.store.set({projection:undefined});
        grid.setData(next.data);
      }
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
    const before = new Map<string,string>();
    const cells = () => body.querySelectorAll<HTMLElement>('.hx-cell[data-col]');
    const key = (el:HTMLElement) => el.closest<HTMLElement>('[data-row]')?.dataset.row+':'+el.dataset.col;
    if(options.enableCellFlash && old.data!==grid.state.data) for(const el of cells()) before.set(key(el),el.textContent ?? '');
    last = grid.state;
    if (updating) return;
    if (selection !== last.selectedRows) {
      selection = last.selectedRows;
      options.onSelectionChange?.([...selection]);
    }
    if (options.dataSource && (old.filters!==last.filters || old.sort!==last.sort || old.quickFilter!==last.quickFilter ||
      (options.dataSource.serverModel && (old.groupBy!==last.groupBy || old.collapsedGroups!==last.collapsedGroups ||
       old.pivotMode!==last.pivotMode || old.pivotColumns!==last.pivotColumns || old.valueColumns!==last.valueColumns)))) load();
    if (Object.keys(last).some(k => !['focusedCell','selection'].includes(k) && Reflect.get(old,k)!==Reflect.get(last,k))) render();
    decorate();
    if(before.size) for (const el of cells()) {
      if(before.has(key(el)) && before.get(key(el))!==el.textContent) el.classList.add('hx-native-flash');
    }
  });
  function refresh() {
    render(); decorate();
    if (options.loadingMode==='infinite' && view.scrollTop+view.clientHeight >= view.scrollHeight-100) void page?.next();
  }
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(refresh);
  observer?.observe(view);
  const unbindViewport = grid.bindViewport({
    read: () => ({top:view.scrollTop,left:view.scrollLeft}),
    restore: ({top,left}) => {
      view.scrollTop = top;
      view.scrollLeft = left;
      refresh();
    },
  });
  view.addEventListener('scroll', refresh);
  return { grid, update, destroy() {
    for (const timer of floatingTimers.values()) clearTimeout(timer);
    activeEditor?.close();
    off?.();
    page?.cancel();
    unsubscribe?.();
    grid.callbacks = {};
    disposePanel?.();
    cleanup();
    observer?.disconnect();
    unbindViewport();
    view.removeEventListener('scroll', refresh);
    root.remove();
  } };
}
