import {
  ChangeDetectionStrategy, Component, ElementRef, EventEmitter, Input, Output,
  ViewChild, computed, signal,
  type AfterViewInit, type OnChanges, type OnDestroy, type SimpleChanges,
} from '@angular/core';
import {
  Grid, MAX_SCROLL_HEIGHT, columnRange, rowRange, scrollScale,
  type ColumnDef, type DisplayRow, type GridOptions, type GridState,
} from '@helixgrid/core';

export type { ColumnDef, Grid, GridState } from '@helixgrid/core';

@Component({
  selector: 'helix-grid',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'hx-root', '[attr.data-theme]': "theme === 'auto' ? null : theme" },
  template: `
    @let v = view();
    <div #viewport class="hx-viewport" role="grid" [attr.aria-label]="ariaLabel" tabindex="0"
         [attr.aria-rowcount]="v.count + 1" [attr.aria-colcount]="v.layout.ordered.length"
         (scroll)="measure()">
      <div class="hx-header" role="row" aria-rowindex="1"
           [style.height.px]="grid.headerHeight" [style.width.px]="v.layout.totalWidth">
        @for (region of v.regions; track region.name) {
          <div [class]="'hx-region hx-region-' + region.name" [style.width.px]="region.width">
            @for (slot of region.slots; track slot.column.id) {
              @let col = slot.column;
              @let dir = grid.getSortDirection(col.id);
              <div class="hx-header-cell" role="columnheader" [class.hx-sortable]="col.sortable"
                   [style.left.px]="slot.left" [style.width.px]="slot.width"
                   [attr.aria-colindex]="region.start + $index + 1"
                   [attr.aria-sort]="dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : null"
                   [attr.tabindex]="col.sortable ? 0 : null"
                   (click)="col.sortable && grid.toggleSort(col.id, $event.shiftKey)"
                   (keydown)="sortKey($event, col.id, col.sortable)">
                <span class="hx-header-label">{{ col.header }}</span>
                @if (dir) { <span aria-hidden="true">{{ dir === 'asc' ? '↑' : '↓' }}</span> }
              </div>
            }
          </div>
        }
      </div>
      <div class="hx-body" [style.height.px]="v.height" [style.width.px]="v.layout.totalWidth">
        @for (entry of v.rows; track entry.row.id) {
          @let row = entry.row;
          <div class="hx-row" role="row" (click)="clickRow(row, $event)"
               [class.hx-selected]="grid.state.selectedRows.has(row.id)"
               [attr.aria-selected]="rowSelection ? grid.state.selectedRows.has(row.id) : null" [attr.aria-rowindex]="entry.index + 2"
               [style.top.px]="entry.top" [style.height.px]="grid.rowHeight"
               [style.width.px]="v.layout.totalWidth">
            @if (row.kind === 'data') {
              @for (region of v.regions; track region.name) {
                <div [class]="'hx-region hx-region-' + region.name" [style.width.px]="region.width">
                  @for (slot of region.slots; track slot.column.id) {
                    @let col = slot.column;
                    <div class="hx-cell" role="gridcell" [attr.aria-colindex]="region.start + $index + 1"
                         [class.hx-right]="col.align === 'right'" [class.hx-centered]="col.align === 'center'"
                         [style.left.px]="slot.left" [style.width.px]="slot.width">
                      {{ col.format(col.getValue(row.data), row.data) }}
                    </div>
                  }
                </div>
              }
            } @else if (row.kind === 'group') {
              <button type="button" class="hx-group-toggle" [attr.aria-expanded]="row.expanded"
                      (click)="grid.toggleGroup(row.id)">{{ row.value }} ({{ row.count }})</button>
            }
          </div>
        }
      </div>
      @if (!v.count) { <div class="hx-empty" role="status" [style.top.px]="grid.headerHeight">No rows</div> }
    </div>
  `,
})
export class HelixGridComponent<T> implements OnChanges, AfterViewInit, OnDestroy {
  @Input({ required: true }) data!: readonly T[];
  @Input({ required: true }) columns!: ColumnDef<T>[];
  @Input() getRowId?: GridOptions<T>['getRowId'];
  @Input() quickFilter = '';
  @Input() theme: 'dark' | 'light' | 'auto' = 'light';
  @Input() initialState?: Partial<GridState>;
  @Input() rowSelection: false | 'single' | 'multiple' = false;
  @Input() ariaLabel = 'Data grid';
  @Output() readonly rowClick = new EventEmitter<T>();
  @Output() readonly gridReady = new EventEmitter<Grid<T>>();
  @Output() readonly stateChange = new EventEmitter<GridState>();
  @ViewChild('viewport') private viewport!: ElementRef<HTMLDivElement>;

  grid!: Grid<T>;
  private observer?: ResizeObserver;
  private unsubscribe?: () => void;
  private readonly revision = signal(0);
  private readonly bounds = signal({ width: 800, height: 400, top: 0, left: 0 });

  ngOnChanges(changes: SimpleChanges): void {
    const { data, columns, getRowId, quickFilter } = this;
    if (!this.grid) {
      this.grid = new Grid({ data, columns, getRowId, initialState: this.initialState });
      if (changes['quickFilter']) this.grid.setQuickFilter(quickFilter);
      this.unsubscribe = this.grid.store.subscribe(() => {
        this.revision.update(n => n + 1);
        if (this.stateChange.observed) this.stateChange.emit(this.grid.getGridState());
      });
      this.gridReady.emit(this.grid);
      return;
    }
    if (changes['getRowId']) {
      this.grid.setGetRowId(getRowId);
      this.revision.update(n => n + 1);
    }
    if (changes['columns']) this.grid.setColumns(columns);
    if (changes['data']) this.grid.setData(data);
    if (changes['quickFilter']) this.grid.setQuickFilter(quickFilter);
  }

  ngAfterViewInit(): void {
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => this.measure());
      this.observer.observe(this.viewport.nativeElement);
    }
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
    this.unsubscribe?.();
  }

  protected measure(): void {
    const el = this.viewport.nativeElement;
    this.bounds.set({ width: el.clientWidth, height: el.clientHeight, top: el.scrollTop, left: el.scrollLeft });
  }

  protected clickRow(row: DisplayRow<T>, event: MouseEvent): void {
    if (row.kind !== 'data') return;
    if (this.rowSelection) {
      this.grid.selectRow(row.id, this.rowSelection === 'single' ? 'single' : event.shiftKey ? 'range' : 'toggle');
    }
    this.rowClick.emit(row.data);
  }

  protected sortKey(event: KeyboardEvent, id: string, sortable: boolean): void {
    if (sortable && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      this.grid.toggleSort(id, event.shiftKey);
    }
  }

  protected readonly view = computed(() => {
    this.revision();
    const { width, height, top, left } = this.bounds();
    const layout = this.grid.getLayout(width);
    const range = columnRange(layout.center, left, width - layout.leftWidth - layout.rightWidth);
    const regions = [
      { name: 'left', width: layout.leftWidth, slots: layout.left, start: 0 },
      { name: 'center', width: layout.centerWidth, slots: layout.center.slice(range.start, range.end),
        start: layout.left.length + range.start },
      { name: 'right', width: layout.rightWidth, slots: layout.right, start: layout.left.length + layout.center.length },
    ].filter(region => region.slots.length);
    const model = this.grid.getRowModel();
    const body = Math.max(0, height - this.grid.headerHeight);
    const total = model.count * this.grid.rowHeight;
    const logical = Math.min(top * scrollScale(total, body), Math.max(0, total - body));
    const { start, end } = rowRange(logical, body, this.grid.rowHeight, model.count);
    const rows = [];
    for (let index = start; index < end; index++) {
      rows.push({ index, row: model.get(index)!, top: index * this.grid.rowHeight - (logical - top) });
    }
    return { layout, regions, rows, count: model.count, height: Math.min(total, MAX_SCROLL_HEIGHT) };
  });
}
