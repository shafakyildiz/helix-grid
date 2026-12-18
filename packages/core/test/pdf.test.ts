import { describe, expect, it } from 'vitest';
import { strFromU8, unzlibSync, unzipSync } from 'fflate';
import { createGrid, exportExcel, exportPdf, exportTable } from '../src';

const latin1 = (bytes: Uint8Array) => Array.from(bytes, (b) => String.fromCharCode(b)).join('');

/** Splits a PDF into objects using its xref table, and inflates page streams. */
function parse(bytes: Uint8Array) {
  const text = latin1(bytes);
  const startxref = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)![1]);
  expect(text.slice(startxref, startxref + 4)).toBe('xref');
  const [, count] = /xref\n0 (\d+)\n/.exec(text.slice(startxref))!;
  const entries = text.slice(startxref).split('\n').slice(3, 2 + Number(count));
  const objects = entries.map((line, i) => {
    const offset = Number(line.slice(0, 10));
    expect(text.slice(offset).startsWith(`${i + 1} 0 obj`)).toBe(true);
    return text.slice(offset, text.indexOf('endobj', offset));
  });
  const streams = objects.filter((o) => o.includes('/FlateDecode')).map((o) => {
    const start = o.indexOf('stream\n') + 7;
    const length = Number(/\/Length (\d+)/.exec(o)![1]);
    return strFromU8(unzlibSync(Uint8Array.from(o.slice(start, start + length), (c) => c.charCodeAt(0))), true);
  });
  const shown = (s: string) => [...s.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map((m) => m[1].replace(/\\(.)/g, '$1'));
  return { text, objects, streams, pages: streams.map(shown) };
}

type Row = { id: number; name: string; city: string; amount: number };
const NAMES = ['Şule Yılmaz', 'İbrahim Güneş', 'Çağla Öztürk', 'Zoë Ångström'];
const data: Row[] = Array.from({ length: 120 }, (_, i) => ({ id: i + 1, name: NAMES[i % 4], city: i % 3 ? 'İzmir' : 'Ankara', amount: i * 10 }));
const columns = [
  { field: 'id', type: 'number' as const, width: 60 },
  { field: 'name', width: 200, headerGroup: 'Customer' },
  { field: 'city', headerGroup: 'Customer' },
  { field: 'amount', type: 'number' as const, aggregate: 'sum' as const, valueFormatter: (v: unknown) => '₺' + Number(v).toFixed(2) },
];

describe('PDF export', () => {
  it('writes a valid file with a repeated header and page numbers', () => {
    const grid = createGrid({ data, columns, getRowId: (r) => r.id });
    const pdf = parse(exportPdf(grid, { title: 'Müşteriler' }));
    expect(pdf.text.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.pages.length).toBeGreaterThan(1);
    expect(pdf.text).toMatch(new RegExp(`/Count ${pdf.pages.length}\\b`));
    for (const [i, page] of pdf.pages.entries()) {
      expect(page).toContain('Id');
      expect(page).toContain('Customer');
      expect(page).toContain(`Page ${i + 1} of ${pdf.pages.length}`);
    }
    expect(pdf.pages[0][0]).toBe('M\x80\x81teriler'); // ü and ş through the custom encoding
    const rows = pdf.pages.flat().filter((t) => /^\d+$/.test(t)).map(Number);
    expect(rows.filter((v) => v <= 120 && v >= 1).slice(0, 3)).toEqual([1, 2, 3]);
  });

  it('maps Turkish and other Latin letters to standard glyph names', () => {
    const grid = createGrid({ data: data.slice(0, 4), columns, getRowId: (r) => r.id });
    const { objects } = parse(exportPdf(grid));
    const encoding = objects.find((o) => o.includes('/Differences'))!;
    for (const name of ['Scedilla', 'dotlessi', 'Idotaccent', 'udieresis', 'gbreve', 'Ccedilla', 'Odieresis', 'edieresis', 'Aring'])
      expect(encoding).toContain('/' + name);
    // ₺ has no glyph in the standard fonts.
    const { pages } = parse(exportPdf(grid));
    expect(pages[0].some((t) => t.startsWith('?0.00'))).toBe(true);
  });

  it('prints group rows with counts and aggregates, and honors options', () => {
    const grid = createGrid({ data, columns, getRowId: (r) => r.id, initialState: { groupBy: ['city'] } });
    const flat = parse(exportPdf(grid, { orientation: 'portrait', paperSize: 'letter' }));
    expect(flat.text).toContain('/MediaBox [0 0 612 792]');
    const labels = flat.pages.flat();
    expect(labels).toContain('Ankara (40)');
    expect(labels).toContain('?23400.00');
    expect(labels.some((t) => t.startsWith('?i'))).toBe(false);
    const noGroups = parse(exportPdf(grid, { groupRows: false, includeHeaders: false, orientation: 'landscape' }));
    expect(noGroups.text).toContain('/MediaBox [0 0 841.89 595.28]');
    expect(noGroups.pages.flat().some((t) => t.includes('(40)'))).toBe(false);
    expect(noGroups.pages[0]).not.toContain('Name');
  });

  it('clips long text with an ellipsis and refuses oversized exports', () => {
    const grid = createGrid({ data: [{ id: 1, name: 'x'.repeat(400), city: 'a', amount: 1 }], columns });
    const { pages } = parse(exportPdf(grid));
    const clipped = pages[0].find((t) => t.startsWith('xxx'))!;
    expect(clipped.endsWith('\x80')).toBe(true); // the ellipsis glyph
    expect(clipped.length).toBeLessThan(400);
    expect(() => exportPdf(createGrid({ data, columns }), { maxRows: 10 })).toThrow(RangeError);
  });

  it('chooses landscape for wide grids', () => {
    const wide = Array.from({ length: 12 }, (_, i) => ({ id: 'c' + i, width: 120, valueGetter: () => i }));
    const { text } = parse(exportPdf(createGrid({ data: [{}], columns: wide })));
    expect(text).toContain('/MediaBox [0 0 841.89 595.28]');
  });
});

describe('Excel export options', () => {
  const sheet = (bytes: Uint8Array) => {
    const files = unzipSync(bytes);
    return { sheet: strFromU8(files['xl/worksheets/sheet1.xml']), styles: strFromU8(files['xl/styles.xml']), book: strFromU8(files['xl/workbook.xml']) };
  };

  it('writes column widths, merged group headers, a title, auto filter and pinned panes', () => {
    const grid = createGrid({ data: data.slice(0, 3), columns: columns.map((c, i) => (i === 0 ? { ...c, pinned: 'left' as const } : c)) });
    const { sheet: xml, book } = sheet(exportExcel(grid, { title: 'Report', sheetName: "Q1's" }));
    expect(xml).toContain('<col min="1" max="1" width="7.86" customWidth="1"/>');
    expect(xml).toContain('<mergeCell ref="A1:D1"/>');
    expect(xml).toContain('<mergeCell ref="B3:C3"/>');
    expect(xml).toContain('Customer</t>');
    expect(xml).toContain('<autoFilter ref="A4:D7"/>');
    expect(xml).toContain('xSplit="1" ySplit="4" topLeftCell="B5"');
    expect(book).toContain(`<definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'Q1''s'!$A$4:$D$7</definedName>`);
  });

  it('can skip the filter and column group rows', () => {
    const grid = createGrid({ data: data.slice(0, 3), columns });
    const { sheet: xml, book } = sheet(exportExcel(grid, { autoFilter: false, columnGroups: false }));
    expect(xml).not.toContain('autoFilter');
    expect(xml).not.toContain('mergeCell');
    expect(book).not.toContain('definedName');
  });

  it('applies excelFormat and outlines group rows', () => {
    const grid = createGrid({
      data: data.slice(0, 6),
      columns: [{ field: 'city' }, { field: 'amount', type: 'number' as const, aggregate: 'sum' as const, excelFormat: '#,##0.00 "TL"' }],
      initialState: { groupBy: ['city'] },
    });
    const { sheet: xml, styles } = sheet(exportExcel(grid, { groupRows: true }));
    expect(styles).toContain('<numFmt numFmtId="164" formatCode="#,##0.00 &quot;TL&quot;"/>');
    expect(xml).toContain('<outlinePr summaryBelow="0"/>');
    expect(xml).toContain('outlineLevel="1"');
    expect(xml).toContain('Ankara (2)</t>');
    expect(xml).toMatch(/<c s="8"><v>10<\/v><\/c>/); // data cell uses the custom format
    expect(xml).toMatch(/<c s="9"><v>30<\/v><\/c>/); // group aggregate: bold, same format
  });

  it('exposes the export table for custom writers', () => {
    const grid = createGrid({ data: data.slice(0, 2), columns, initialState: { groupBy: ['city'] } });
    const table = exportTable(grid, { groupRows: true, columnGroups: true });
    expect(table.bands).toEqual([[{ label: '', start: 0, span: 1 }, { label: 'Customer', start: 1, span: 2 }, { label: '', start: 3, span: 1 }]]);
    expect([...table.rows].map((r) => r.kind)).toEqual(['group', 'data', 'group', 'data']);
  });
});

it('keeps numbers in narrow first columns visible in nested groups', () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, a: i % 2 ? 'x' : 'y', b: 'z' }));
  const grid = createGrid({ data: rows, columns: [{ field: 'id', type: 'number' as const, width: 50 }, { field: 'a' }, { field: 'b' }, ...Array.from({ length: 8 }, (_, i) => ({ id: 'w' + i, width: 160, valueGetter: () => i }))], initialState: { groupBy: ['a', 'b'] } });
  const { pages } = parse(exportPdf(grid, { orientation: 'portrait' }));
  expect(pages.flat()).toContain('12');
});
