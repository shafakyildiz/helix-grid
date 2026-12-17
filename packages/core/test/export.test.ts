import { describe, it, expect } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { createGrid } from '../src/grid';
import { exportCsv, exportExcel, exportWorkbook } from '../src/export';

function sample() {
  return createGrid({
    data: [
      { id: 1, name: ' =1+1', amount: -4, paid: true, date: new Date('2024-01-01') },
      { id: 2, name: 'a,"b"\nc', amount: 3, paid: false, date: null },
    ],
    getRowId: r => r.id,
    columns: [
      { field: 'id', hidden: true }, { field: 'name' },
      { field: 'amount', valueFormatter: v => '$' + v }, { field: 'paid' }, { field: 'date' },
    ],
  });
}

describe('grid export', () => {
  it('quotes multiline text, guards formulas and preserves sort and column order', () => {
    const grid = sample();
    grid.setSort([{ colId: 'amount', dir: 'desc' }]);
    expect(exportCsv(grid, { columnIds: ['amount', 'name', 'id'] })).toBe(
      '"Name","Amount"\r\n"a,""b""\nc","3"\r\n"\' =1+1","-4"');
  });
  it('exports selected filtered rows with formatting', () => {
    const grid = sample();
    grid.selectRow(1);
    const opts = { selectedOnly: true, formatted: true, columnIds: ['amount'], includeHeaders: false };
    expect(exportCsv(grid, opts)).toBe('"$-4"');
    grid.setQuickFilter('b');
    expect(exportCsv(grid, opts)).toBe('');
  });
  it('stores typed cells, frozen headers and sanitized sheet names in OOXML', () => {
    const files = unzipSync(exportExcel(sample(), { sheetName: 'A&B/1' }));
    expect(strFromU8(files['xl/workbook.xml'])).toContain('name="A&amp;B_1"');
    const sheet = strFromU8(files['xl/worksheets/sheet1.xml']);
    expect(sheet).toContain('state="frozen"');
    expect(sheet).toContain(' =1+1</t>');
    expect(sheet).not.toContain('<f>');
    expect(sheet).toContain('<v>-4</v>');
    expect(sheet).toContain('<c t="b"><v>1</v>');
    expect(sheet).toContain('<c s="2"><v>45292</v>');
  });
});

it('exports generated pivot labels and aggregate values', () => {
  const grid = createGrid({
    columns: [{ field: 'area' }, { field: 'year' }, { field: 'qty', aggregate: 'sum' }],
    data: [{ area: 'East', year: 2026, qty: 1 }, { area: 'East', year: 2026, qty: 4 }],
    initialState: { pivotMode: true, groupBy: ['area'], pivotColumns: ['year'] },
  });
  expect(exportCsv(grid, { includeHeaders: false })).toBe('"East","5"');
});

it('retains rows across compressed sheet chunks', () => {
  const grid = createGrid({ columns: [{ field: 'i' }], data: Array.from({ length: 1000 }, (_, i) => ({ i })) });
  const sheet = strFromU8(unzipSync(exportExcel(grid))['xl/worksheets/sheet1.xml']);
  expect(sheet.match(/<row /g)).toHaveLength(1001);
  expect(sheet).toContain('<v>999</v>');
});

it('creates one independent worksheet per input and resolves name collisions', () => {
  const bytes = exportWorkbook([
    {grid:sample(), sheetName:'Sales'},
    {grid:sample(), sheetName:'sales', includeHeaders:false},
  ]);
  const files = unzipSync(bytes);
  expect(strFromU8(files['xl/workbook.xml'])).toContain('sales (2)');
  expect(strFromU8(files['xl/worksheets/sheet1.xml'])).toContain('frozen');
  expect(strFromU8(files['xl/worksheets/sheet2.xml'])).not.toContain('frozen');
  expect(strFromU8(files['xl/_rels/workbook.xml.rels'])).toContain('worksheets/sheet2.xml');
});
