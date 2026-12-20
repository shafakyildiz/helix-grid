import React from 'react';
import { createRoot } from 'react-dom/client';
import { ModuleRegistry } from 'ag-grid-community';
import { AllEnterpriseModule } from 'ag-grid-enterprise';
import { AgGridReact } from 'ag-grid-react';
import { HelixGrid, scrollScale } from '@helixgrid/react';
import '@helixgrid/react/styles.css';

ModuleRegistry.registerModules([AllEnterpriseModule]);
const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
const host = document.getElementById('app');
const root = createRoot(host);
let extra, api, helix, data, columns, matches, max;
const count = () => extra ? api.count : helix ? api.getRowModel().count : api.getDisplayedRowCount();
const first = () => extra ? api.first : helix ? api.getRowModel().get(0).data : api.getDisplayedRowAtIndex(0).data;
async function painted(check) {
  const start = performance.now();
  do {
    await frame();
    if (check()) { await frame(); return; }
  } while (performance.now() - start < 15000);
  throw Error('Grid failed to display expected result');
}
window.steps = {
  async prepare({size, engine, comparison}) {
    const adapters = comparison && await import('./adapters.jsx');
    helix = engine === 'Helix';
    matches = max = 0;
    let seed = 42;
    data = Array.from({length:size}, (_, id) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const score = seed % 100000;
      if (score >= 90000) matches++;
      max = Math.max(max, score);
      return { id, score, qty: id % 37, year: 2000 + id % 25, cost: id % 877, region: id % 10 };
    });
    if (engine === 'TanStack' || engine === 'React Data Grid') {
      extra = adapters.adapter(engine, data);
      api = extra.api;
      return;
    }
    columns = Object.keys(data[0]).map(field => helix
      ? {field, type:'number', width:180}
      : {field, cellDataType:'number', filter:'agNumberColumnFilter', width:180});
  },
  async mount() {
    const common = {rowHeight:36, headerHeight:40};
    root.render(extra ? extra.element : helix
      ? <HelixGrid {...common} data={data} columns={columns} gridRef={g => api=g} overscan={8} />
      : <AgGridReact {...common} rowData={data} columnDefs={columns} rowBuffer={8}
          animateRows={false} onGridReady={e => api=e.api} />);
    await painted(() => api && count() === data.length && host.querySelector(extra ? extra.cell : helix ? '.hx-cell' : '.ag-cell'));
  },
  async sort() {
    if (extra) api.sort();
    else if (helix) api.setSort([{colId:'score', dir:'desc'}]);
    else api.applyColumnState({state:[{colId:'score',sort:'desc'}]});
    await painted(() => first().score === max &&
      host.querySelector(extra ? extra.cell : helix ? '[data-row="0"] [data-col="1"]' : '[row-index="0"] [col-id="score"]')?.textContent.replace(/\D/g,'') === String(max));
  },
  async filter() {
    if (extra) api.filter();
    else if (helix) api.setFilter('score',{kind:'number',op:'gte',value:90000});
    else api.setFilterModel({score:{filterType:'number',type:'greaterThanOrEqual',filter:90000}});
    await painted(() => count() === matches);
    return matches;
  },
  async scroll() {
    const viewport = host.querySelector(helix ? '.hx-viewport' : '.ag-grid-viewport');
    // Match logical row displacement when the browser scroll range is compressed.
    const scale = helix ? scrollScale(matches * 36, viewport.clientHeight - 40) : 1;
    const start = await frame();
    let end;
    for (let i=1; i<=90; i++) {
      viewport.scrollTop = i * 72 / scale;
      end = await frame();
    }
    await painted(() => host.querySelector(helix ? '[data-row="180"]' : '[row-index="180"]'));
    return 90000/(end-start);
  },
};
