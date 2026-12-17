import { expect, it, vi } from 'vitest';
import { createArrayDataSource, PageLoader, type DataPage } from '../src/dataSource';

const query = { sort: [], quickFilter: '', filters: {} };
const rows = [{ id: 1 }, { id: 3 }, { id: 2 }];
const source = () => createArrayDataSource(rows, [{ field: 'id', type: 'number' }], r => r.id);

it('sorts before slicing and applies transactions atomically', async () => {
  const data = source();
  const refresh = vi.fn();
  data.subscribe(refresh);
  const loader = new PageLoader(data, { ...query, sort: [{ colId: 'id', dir: 'desc' }] }, 2, 'pages', vi.fn());
  await loader.reload();
  expect(loader.state.rows).toEqual([rows[1], rows[2]]);
  await loader.next();
  expect(loader.state.rows).toEqual([rows[0]]);
  await loader.previous();
  expect(loader.state.start).toBe(0);
  expect(() => data.applyTransaction({ remove: [3], add: [rows[2]] })).toThrow();
  expect(refresh).not.toHaveBeenCalled();
  data.applyTransaction({ add: [{ id: 4 }], remove: [3] });
  expect(refresh).toHaveBeenCalledOnce();
  await loader.reload();
  expect(loader.state.rows).toEqual([{ id: 4 }, { id: 2 }]);
});

it('aborts stale responses, retries failed blocks and stops at an unknown total', async () => {
  let resolve!: (page: DataPage<number>) => void;
  const delayed = new Promise<DataPage<number>>(done => { resolve = done; });
  const getRows = vi.fn().mockReturnValueOnce(delayed)
    .mockReturnValueOnce({ rows: [1, 2] }).mockRejectedValueOnce(new Error())
    .mockReturnValueOnce({ rows: [3, 4] }).mockReturnValueOnce({ rows: [] });
  const loader = new PageLoader<number>({ getRows }, query, 2, 'infinite', vi.fn());
  const first = loader.reload();
  await loader.reload();
  resolve({ rows: [0] });
  await first;
  expect(getRows.mock.calls[0][0].signal.aborted).toBe(true);
  await loader.next();
  expect(loader.state.failed).toBe(true);
  await loader.retry();
  await loader.next();
  await loader.next();
  expect(loader.state).toMatchObject({ rows: [1, 2, 3, 4], total: 4, more: false });
  expect(getRows.mock.calls.map(([q]) => q.start)).toEqual([0, 0, 2, 2, 4]);
});
