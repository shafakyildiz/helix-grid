import { mountGrid } from '@helixgrid/dom';

const grids = new WeakMap();

export function render(host, dotnet, config, reload) {
  const state = grids.get(host) ?? {};
  const { remote, rowIdField, clicks, edits, pageSize, ...options } = config;
  const columns = JSON.stringify(config.columns);
  if (columns !== state.schema) {
    state.schema = columns;
    state.columns = config.columns;
  }
  options.data ??= [];
  options.columns = state.columns;
  options.pageSize = options.paginationPageSize = pageSize;
  if (rowIdField) options.getRowId = row => row[rowIdField];
  if (clicks) options.onRowClick = row => dotnet.invokeMethodAsync('Click', row);
  if (edits) options.onCellValuesChange = changes => dotnet.invokeMethodAsync('Edit',
    changes.map(({ sourceIndex, column, newRow }) => ({ sourceIndex, field: column.def.field, newRow })));

  // Keep the loader and its current page across unrelated Blazor renders.
  if (!remote || reload) state.source = undefined;
  if (remote) {
    options.dataSource = state.source ??= {
      getRows: ({ start, end, sort, filters, quickFilter }) =>
        dotnet.invokeMethodAsync('GetRows', { start, end, sort, filters, quickFilter })
    };
  }
  if (state.instance) state.instance.update(options);
  else {
    state.instance = mountGrid(host, options);
    grids.set(host, state);
  }
}

export function destroy(host) {
  grids.get(host)?.instance.destroy();
  grids.delete(host);
}
