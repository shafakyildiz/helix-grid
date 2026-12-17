import { expect, it } from 'vitest';
import { createServerDataSource, PageLoader, type DataRequest, type DataSource } from '../src';

const data = Array.from({length:7}, (_, id) => ({id, area:id<3?'A':'B', value:id+1}));
const query = {sort:[], filters:{}, quickFilter:''};
const request: DataRequest = { ...query, start:0, end:3, signal:new AbortController().signal,
  server:{groupBy:[], pivotMode:false, pivotColumns:[], valueColumns:[{colId:'value',aggFunc:'sum'}], totals:false, collapsed:[]} };
const source = createServerDataSource(data, [{field:'area'},{field:'value'}], {treeLevels:['area']});

it('pages expanded and collapsed tree entries with whole-branch aggregates', async () => {
  const first = await source.getRows(request);
  expect(first.total).toBe(9);
  const group = first.projection!.entries[0];
  expect(group).toMatchObject({value:'A', count:3, aggregates:{value:6}});
  if (typeof group === 'number') throw Error();
  const collapsed = await source.getRows({...request,server:{...request.server!,collapsed:[group.id]}});
  expect(collapsed.total).toBe(6);
  expect(collapsed.projection!.entries[1]).toMatchObject({value:'B', aggregates:{value:22}});
  expect(collapsed.rows).toEqual([data[3]]);
});

it('returns serializable generated pivot columns and global totals', async () => {
  const page = await source.getRows({...request,server:{...request.server!,pivotMode:true,pivotColumns:['area'],totals:true}});
  expect(page.total).toBe(1);
  const projection = JSON.parse(JSON.stringify(page.projection));
  const total = projection.pivotColumns.at(-1).id;
  expect(projection.entries[0].aggregates[total]).toBe(28);
});

it('bounds infinite data, restores evicted blocks and reuses recently accessed pages', async () => {
  const fetched: number[] = [];
  const feed: DataSource<typeof data[number]> = {maxBlocks:2,getRows({start,end}){
    fetched.push(start);
    return {rows:data.slice(start,end),total:data.length};
  }};
  const loader = new PageLoader(feed,query,2,'infinite',()=>{});
  await loader.reload();
  await loader.next();
  await loader.next();
  expect(loader.state.rows).toEqual(data.slice(2,6));
  await loader.previous();
  expect(loader.state.rows).toEqual(data.slice(0,4));
  const pager = new PageLoader(feed,query,2,'pages',()=>{});
  await pager.reload();
  await pager.next();
  await pager.previous();
  expect(fetched).toEqual([0,2,4,0,0,2]);
});

it('rejects invalid projected leaf offsets without replacing the last valid page', async () => {
  const loader = new PageLoader({
    getRows: ({start}) => ({rows:[data[0]], total:2, projection:{entries:[start],leafDepth:1}}),
  },query,1,'pages',()=>{});
  await loader.reload();
  await loader.next();
  expect(loader.state).toMatchObject({start:0,failed:true,projection:{entries:[0]}});
});
