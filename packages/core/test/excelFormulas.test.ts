import { expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { createGrid, exportExcel, toSheetFormula } from '../src';

const sheet = (bytes: Uint8Array) => strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml']);
const cells = (xml: string) => [...xml.matchAll(/<c[^>]*>(.*?)<\/c>/g)].map(m => m[0]);

function grid() {
  return createGrid({
    data: [{ qty: 2, price: 5, note: '=A1*10' }, { qty: 3, price: 4, note: '=SUM(A1:A2)' }, { qty: 1, price: 9, note: '=TAX(B3)' }],
    columns: [
      { field: 'qty', type: 'number' }, { field: 'price', type: 'number' },
      { id: 'total', formula: '=[qty]*[price]', type: 'number' },
      { field: 'note', formula: true, type: 'number' },
    ],
    formulaFunctions: { tax: (x) => x * 0.5 },
  });
}

it('evaluates custom formula functions case-insensitively', () => {
  const g = grid();
  expect(g.getColumn('note')!.getValue(g.state.data[2])).toBe(4.5);
});

it('writes live formulas with cached results, mapped to sheet cells', () => {
  const xml = sheet(exportExcel(grid()));
  // Header is row 1, so source row 1 is sheet row 2.
  expect(xml).toContain('<c><f>A2*B2</f><v>10</v></c>');
  expect(xml).toContain('<c><f>A3*B3</f><v>12</v></c>');
  expect(xml).toContain('<c><f>A2*10</f><v>20</v></c>');
  expect(xml).toContain('<c><f>SUM(A2:A3)</f><v>5</v></c>');
  // Custom functions are not in Excel: the value is written instead.
  expect(cells(xml)).toContain('<c><v>4.5</v></c>');
});

it('follows sorting and falls back to values when references leave the sheet', () => {
  const g = grid();
  g.setSort([{ colId: 'qty', dir: 'desc' }]);
  const xml = sheet(exportExcel(g));
  expect(xml).toContain('<c><f>A2*B2</f><v>12</v></c>'); // qty 3 now first
  expect(xml).toContain('<c><f>A3*10</f><v>20</v></c>'); // its source row moved to sheet row 3
  expect(xml).not.toContain('SUM('); // A1:A2 is now in reverse order, so the value is written
  expect(cells(xml)).toContain('<c><v>5</v></c>');
  const narrow = sheet(exportExcel(grid(), { columnIds: ['total'] }));
  expect(narrow).not.toContain('<f>');
  expect(sheet(exportExcel(grid(), { formulas: false }))).not.toContain('<f>');
});

it('rejects ranges that would no longer be contiguous', () => {
  const ids = new Map([['a', 0]]);
  const map = { col: (c: number) => c, row: (r: number) => [3, 2][r] };
  expect(toSheetFormula('=SUM(A1:A2)', 0, ids, map)).toBeNull();
  expect(toSheetFormula('=[a]+$A$2', 0, ids, map)).toBe('A3+$A$2');
  expect(toSheetFormula('=FOO(A1)', 0, ids, map)).toBeNull();
});

it('writes safe hyperlinks with link style', () => {
  const g = createGrid({
    data: [{ site: 'Helix', url: 'https://example.com/?a="b"' }, { site: 'Bad', url: 'javascript:alert(1)' }],
    columns: [{ field: 'site', excelHyperlink: (_v, row) => row.url }],
  });
  const xml = sheet(exportExcel(g));
  expect(xml).toContain('<c s="7" t="str"><f>HYPERLINK(&quot;https://example.com/?a=&quot;&quot;b&quot;&quot;&quot;,&quot;Helix&quot;)</f><v>Helix</v></c>');
  expect(xml).toContain('<t xml:space="preserve">Bad</t>');
});
