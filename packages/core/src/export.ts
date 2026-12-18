import { strToU8, Zip, ZipDeflate } from 'fflate';
import type { Grid } from './grid';
import { isInternalColumn } from './columnTools';

export interface ExportOptions {
  selectedOnly?: boolean;
  /** Restrict visible columns, preserving display order. */
  columnIds?: readonly string[];
  includeHeaders?: boolean;
  formatted?: boolean;
  /** CSV only. */
  delimiter?: ',' | ';' | '\t';
  /** Excel only. */
  sheetName?: string;
}

function* rows<T>(grid: Grid<T>, options: ExportOptions) {
  const model = grid.getFullRowModel();
  const pivot = grid.getPivotResult()?.overflow === false;
  const columns = grid.getLayout(0).ordered.filter(c =>
    (pivot || !isInternalColumn(c.id)) && (!options.columnIds || options.columnIds.includes(c.id)));
  if (!columns.length) throw new RangeError('Select at least one visible data column');
  if (options.includeHeaders !== false) yield columns.map(c => c.header);
  for (let i = 0; i < model.count; i++) {
    const row = model.get(i);
    if (!row || (options.selectedOnly && !grid.isRowSelected(row.id))) continue;
    if (row.kind !== 'data') {
      if (pivot) yield columns.map(c => row.aggregates[c.id] ?? null);
      continue;
    }
    yield columns.map(c => {
      const value = c.getValue(row.data);
      return options.formatted ? c.format(value, row.data) : value;
    });
  }
}

function text(value: unknown) {
  if (value instanceof Date) return Number.isFinite(+value) ? value.toISOString() : '';
  return String(value ?? '');
}

function csvCell(value: unknown) {
  let s = text(value);
  // Quoting alone does not stop spreadsheet applications evaluating formulas.
  if (typeof value !== 'number' && /^[\s\x00-\x1f]*[=+@\-]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

export function exportCsv<T>(grid: Grid<T>, options: ExportOptions = {}): string {
  const lines: string[] = [];
  for (const row of rows(grid, options)) lines.push(row.map(csvCell).join(options.delimiter ?? ','));
  return lines.join('\r\n');
}

const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
function xml(s: string) {
  return s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function cell(value: unknown, header: boolean): string {
  if (typeof value === 'number' && Number.isFinite(value)) return `<c><v>${value}</v></c>`;
  if (typeof value === 'boolean') return `<c t="b"><v>${Number(value)}</v></c>`;
  if (value instanceof Date && Number.isFinite(+value)) {
    // Excel includes a fictitious leap day in 1900.
    const serial = +value / 86400000 + 25569;
    return `<c s="2"><v>${serial < 61 ? serial - 1 : serial}</v></c>`;
  }
  const s = text(value);
  if (s.length > 32767) throw new RangeError('Excel cell text exceeds 32767 characters');
  const escaped = xml(s.replace(/_x[0-9a-f]{4}_/gi, m => '_x005F_' + m.slice(1)));
  return `<c s="${header ? 1 : 0}" t="inlineStr"><is><t xml:space="preserve">${escaped}</t></is></c>`;
}

const styles = `<styleSheet xmlns="${main}">
  <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/></font></fonts>
  <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF4338CA"/></patternFill></fill></fills>
  <borders count="1"><border/></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="3"><xf xfId="0"/><xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1"/>
    <xf xfId="0" numFmtId="22" applyNumberFormat="1"/></cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function relationships(entries: [string, string][]) {
  return strToU8(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    entries.map(([type, target], i) => `<Relationship Id="rId${i+1}" Type="${rel}/${type}" Target="${target}"/>`).join('') +
    '</Relationships>');
}

/** One OOXML workbook. Strings are always inline text, never formulas. */
export function exportExcel<T>(grid: Grid<T>, options: ExportOptions = {}): Uint8Array {
  return exportWorkbook([{grid, ...options}]);
}

export type WorkbookSheet = ExportOptions & { grid: Grid<any> };

/** Stream worksheet XML to one ZIP archive, keeping independent per-sheet options. */
export function exportWorkbook(sheets: readonly WorkbookSheet[]): Uint8Array {
  if (!sheets.length) throw new RangeError('A workbook needs at least one sheet');
  const used = new Set<string>();
  const names = sheets.map(options => {
    const name = (options.sheetName ?? 'Grid').replace(/[\x00-\x1f\\/:?*\[\]]/g, '_')
      .slice(0, 31).replace(/^'+|'+$/g, '').trim() || 'Grid';
    let candidate = name;
    for (let i = 2; used.has(candidate.toLowerCase()); i++) {
      const suffix = ' (' + i + ')';
      candidate = name.slice(0, 31 - suffix.length) + suffix;
    }
    used.add(candidate.toLowerCase());
    return candidate;
  });
  const chunks: Uint8Array[] = [];
  const zip = new Zip((err, bytes) => {
    if (err) throw err;
    chunks.push(bytes);
  });
  const files = {
    '[Content_Types].xml': strToU8(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
      ${names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}
      <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
    </Types>`),
    '_rels/.rels': relationships([['officeDocument', 'xl/workbook.xml']]),
    'xl/workbook.xml': strToU8(`<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${names.map((name,i) => `<sheet name="${xml(name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': relationships([...names.map((_,i): [string,string] => ['worksheet', `worksheets/sheet${i+1}.xml`]), ['styles', 'styles.xml']]),
    'xl/styles.xml': strToU8(styles),
  };
  for (const [path, bytes] of Object.entries(files)) {
    const entry = new ZipDeflate(path);
    zip.add(entry);
    entry.push(bytes, true);
  }
  sheets.forEach(({grid, ...options}, index) => {
    const header = options.includeHeaders !== false;
    const freeze = header ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '';
    const parts = [`<worksheet xmlns="${main}">${freeze}<sheetFormatPr defaultColWidth="18" defaultRowHeight="15"/><sheetData>`];
    // Bound the uncompressed working set even for large virtualized grids.
    const sheet = new ZipDeflate(`xl/worksheets/sheet${index+1}.xml`, { level: 3 });
    zip.add(sheet);
    let count = 0;
    for (const row of rows(grid, options)) {
      if (++count > 1048576 || row.length > 16384) throw new RangeError('Excel sheet dimensions exceeded');
      parts.push(`<row r="${count}">${row.map(v => cell(v, header && count === 1)).join('')}</row>`);
      if (count % 256 === 0) {
        sheet.push(strToU8(parts.join('')));
        parts.length = 0;
      }
    }
    parts.push('</sheetData></worksheet>');
    sheet.push(strToU8(parts.join('')), true);
  });
  zip.end();
  const output = new Uint8Array(chunks.reduce((n, chunk) => n + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return output;
}
