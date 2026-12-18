import { expect, it, vi } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { Grid, createServerDataSource, createArrayDataSource, drillThroughRemote,
  exportRemoteCsv, exportRemoteExcel, type DataSource } from '../src';

const data = [{area:'A',cost:1},{area:'B',cost:2},{area:'A',cost:3}];
const columns = [{field:'area'},{field:'cost',aggregate:'sum' as const}];
const options = {maxRows:3,pageSize:1};

it('exports all filtered records without changing the active page and reports progress', async () => {
  const grid = new Grid({data:data.slice(0,1),columns});
  grid.setFilter('area',{kind:'set',values:['A']});
  grid.setSort([{colId:'cost',dir:'desc'}]);
  const source = createArrayDataSource(data, columns, r=>r.cost);
  const onProgress = vi.fn();
  const csv = await exportRemoteCsv(grid,source,{...options,onProgress,includeHeaders:false});
  expect(csv).toBe('"A","3"\r\n"A","1"');
  expect(onProgress.mock.calls).toEqual([[1,2],[2,2]]);
  expect(grid.state.data).toHaveLength(1);
  await expect(exportRemoteExcel(grid,source,{maxRows:1})).rejects.toThrow('maxRows');
});

it('drills a pivot cell and exports raw server rows across groups and pages', async () => {
  const grid = new Grid({data,columns,initialState:{pivotMode:true,pivotColumns:['area']}});
  const source = createServerDataSource(data, columns, {treeLevels:['area']});
  const id = String(grid.getRowModel().get(0)!.id);
  const col = grid.getLayout(0).ordered[1].id;
  expect(await drillThroughRemote(grid,source,id,col,options)).toEqual([data[0],data[2]]);
  const bytes = await exportRemoteExcel(grid,source,options);
  const sheet = strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml']);
  expect(sheet).toContain('<v>3</v>');
  expect(sheet).toContain('<v>2</v>');
});

it('cancels and rejects stale snapshots, query changes and source invalidation', async () => {
  const grid = new Grid({data,columns});
  const source: DataSource<typeof data[number]> = {
    getRows: ({start}) => ({rows:[data[start]],snapshot:String(start),total:3}),
  };
  await expect(exportRemoteCsv(grid,source,options)).rejects.toThrow('Snapshot');
  const controller = new AbortController();
  await expect(exportRemoteCsv(grid,source,{...options,signal:controller.signal,
    onProgress:()=>controller.abort()})).rejects.toMatchObject({name:'AbortError'});
  await expect(exportRemoteCsv(grid,source,{...options,
    onProgress:()=>grid.setQuickFilter('A')})).rejects.toThrow('changed');
  const local = createArrayDataSource(data, columns, r=>r.cost);
  await expect(exportRemoteCsv(grid,local,{...options,
    onProgress:()=>local.applyTransaction({remove:[2]})})).rejects.toThrow('changed');
});

it('stops waiting even when the request does not cooperate with cancellation', async () => {
  const grid = new Grid({data,columns});
  const controller = new AbortController();
  const result = exportRemoteCsv(grid,{getRows:()=>new Promise(()=>{})},{...options,signal:controller.signal});
  await Promise.resolve();
  controller.abort();
  await expect(result).rejects.toMatchObject({name:'AbortError'});
});

it('exports all filtered remote records as a PDF', async () => {
  const { exportRemotePdf } = await import('../src');
  const grid = new Grid({data:data.slice(0,1),columns});
  grid.setFilter('area',{kind:'set',values:['A']});
  const source = createArrayDataSource(data, columns, r=>r.cost);
  const bytes = await exportRemotePdf(grid,source,{...options,title:'Costs'});
  const text = Array.from(bytes, b => String.fromCharCode(b)).join('');
  expect(text.startsWith('%PDF-1.4')).toBe(true);
  expect(text).toContain('/Count 1');
  await expect(exportRemotePdf(grid,source,{maxRows:1})).rejects.toThrow('maxRows');
});
