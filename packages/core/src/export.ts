import { strToU8, Zip, ZipDeflate } from 'fflate';
import type { Grid } from './grid';
import type { Column } from './types';
import { isInternalColumn } from './columnTools';
import { toSheetFormula } from './formula';

export interface ExportOptions {
  selectedOnly?: boolean;
  /** Restrict visible columns, preserving display order. */
  columnIds?: readonly string[];
  includeHeaders?: boolean;
  formatted?: boolean;
  /**
   * Write group and total rows: the group label and count in the first column
   * and aggregates in their columns. Default false for CSV and Excel, true for PDF.
   */
  groupRows?: boolean;
  /** Write column group headers above the column headers. Default true for Excel and PDF. */
  columnGroups?: boolean;
  /** CSV only. */
  delimiter?: ',' | ';' | '\t';
  /** Excel only. */
  sheetName?: string;
  /** Excel and PDF: a title written above the table. */
  title?: string;
  /** Excel only: header filter buttons. Default true when headers are written. */
  autoFilter?: boolean;
  /**
   * Excel only: write calculated columns as live formulas, with the grid's
   * result cached. A cell falls back to its value when a referenced cell is not
   * in the sheet or it uses a custom function. Default true.
   */
  formulas?: boolean;
}

/** One output row of an export. */
export interface ExportRow {
  kind: 'data' | 'group' | 'total';
  /** Nesting level: 0 for top-level groups and ungrouped rows. */
  depth: number;
  values: unknown[];
  /** Display strings for the same cells. */
  texts: string[];
  /** Data rows: index in the grid's source data, and the row object. */
  sourceIndex?: number;
  data?: unknown;
}

/** A merged header cell spanning `span` exported columns from `start`. */
export interface ExportBand {
  label: string;
  start: number;
  span: number;
}

export interface ExportTable<T = any> {
  columns: Column<T>[];
  /** Column group header rows, outermost first. Empty when there are none or they are turned off. */
  bands: ExportBand[][];
  rows: Iterable<ExportRow>;
  /** Leading columns pinned to the left in the grid. */
  pinnedLeft: number;
}

/** Group header rows over the exported columns, merging neighbours that share a group path. */
function exportBands<T>(columns: Column<T>[]): ExportBand[][] {
  const depth = columns.reduce((max, c) => Math.max(max, c.headerPath?.length ?? 0), 0);
  return Array.from({ length: depth }, (_, level) => {
    const out: ExportBand[] = [];
    for (let i = 0; i < columns.length;) {
      const path = columns[i].headerPath;
      const label = path?.[level];
      let next = i + 1;
      while (label != null && next < columns.length &&
        path!.slice(0, level + 1).every((name, k) => columns[next].headerPath?.[k] === name)) next++;
      out.push({ label: label ?? '', start: i, span: next - i });
      i = next;
    }
    return out;
  });
}

/**
 * The rows and columns an export writes, in display order. Shared by the
 * CSV, Excel and PDF writers; useful for custom formats too.
 */
export function exportTable<T>(grid: Grid<T>, options: ExportOptions = {}, defaults: { groupRows?: boolean; columnGroups?: boolean } = {}): ExportTable<T> {
  const model = grid.getFullRowModel();
  const pivot = grid.getPivotResult()?.overflow === false;
  const layout = grid.getLayout(0);
  const columns = layout.ordered.filter(c =>
    (pivot || !isInternalColumn(c.id)) && (!options.columnIds || options.columnIds.includes(c.id)));
  if (!columns.length) throw new RangeError('Select at least one visible data column');
  const left = new Set(layout.left.map(s => s.column.id));
  let pinnedLeft = 0;
  while (pinnedLeft < columns.length && left.has(columns[pinnedLeft].id)) pinnedLeft++;
  const groupRows = options.groupRows ?? defaults.groupRows ?? false;
  const bands = options.columnGroups ?? defaults.columnGroups ?? false ? exportBands(columns) : [];
  function* rows(): Generator<ExportRow> {
    for (let i = 0; i < model.count; i++) {
      const row = model.get(i);
      if (!row || (options.selectedOnly && !grid.isRowSelected(row.id))) continue;
      if (row.kind !== 'data') {
        if (pivot) {
          const values = columns.map(c => row.aggregates[c.id] ?? null);
          yield { kind: 'data', depth: 0, values, texts: values.map((v, j) => columns[j].format(v, undefined as T)) };
        } else if (groupRows && !row.tree) {
          const label = row.total ? String(row.value ?? 'Total')
            : (row.value == null || row.value === '' ? '(Blanks)' : String(row.value)) + ' (' + row.count + ')';
          const values = columns.map((c, j) => {
            const agg = c.id in row.aggregates ? row.aggregates[c.id] : null;
            return j === 0 ? (agg == null ? label : label + ' · ' + c.format(agg, undefined as T)) : agg;
          });
          const texts = values.map((v, j) => j === 0 ? String(v) : v == null ? '' : columns[j].format(v, undefined as T));
          yield { kind: row.total ? 'total' : 'group', depth: Math.max(0, row.depth), values, texts };
        }
        continue;
      }
      const raw = columns.map(c => c.getValue(row.data));
      const texts = raw.map((v, j) => columns[j].format(v, row.data));
      yield { kind: 'data', depth: row.depth, values: options.formatted ? texts : raw, texts, sourceIndex: row.sourceIndex, data: row.data };
    }
  }
  return { columns, bands, rows: { [Symbol.iterator]: rows }, pinnedLeft };
}

function* rows<T>(grid: Grid<T>, options: ExportOptions) {
  const table = exportTable(grid, options);
  if (options.includeHeaders !== false) {
    for (const band of table.bands) {
      const labels = Array<string>(table.columns.length).fill('');
      for (const cell of band) labels[cell.start] = cell.label;
      yield labels;
    }
    yield table.columns.map(c => c.header);
  }
  for (const row of table.rows) yield row.values;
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
  return s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f￾￿]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Spreadsheet column letters: 0 → A, 26 → AA. */
function colName(index: number) {
  let s = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
const ref = (row: number, col: number) => colName(col) + row;

/** Fixed cell styles; per-column number formats are appended after these. */
const STYLE = { text: 0, header: 1, date: 2, band: 3, group: 4, groupNumber: 5, title: 6, link: 7 } as const;
const FIXED_XFS = [
  '<xf xfId="0"/>',
  '<xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1"/>',
  '<xf xfId="0" numFmtId="22" applyNumberFormat="1"/>',
  '<xf xfId="0" fontId="1" fillId="3" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center"/></xf>',
  '<xf xfId="0" fontId="2" fillId="4" applyFont="1" applyFill="1"/>',
  '<xf xfId="0" fontId="2" fillId="4" applyFont="1" applyFill="1"/>',
  '<xf xfId="0" fontId="3" applyFont="1"/>',
  '<xf xfId="0" fontId="4" applyFont="1"/>',
];

function stylesheet(formats: string[], groupFormats: number[]) {
  const numFmts = formats.length
    ? `<numFmts count="${formats.length}">${formats.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${xml(f)}"/>`).join('')}</numFmts>` : '';
  const xfs = [...FIXED_XFS,
    ...formats.map((_, i) => `<xf xfId="0" numFmtId="${164 + i}" applyNumberFormat="1"/>`),
    ...groupFormats.map(i => `<xf xfId="0" numFmtId="${164 + i}" fontId="2" fillId="4" applyNumberFormat="1" applyFont="1" applyFill="1"/>`)];
  return `<styleSheet xmlns="${main}">${numFmts}
  <fonts count="5"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font>
    <font><u/><sz val="11"/><color rgb="FF0563C1"/><name val="Calibri"/></font></fonts>
  <fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF4338CA"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF6366F1"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEEF0F6"/></patternFill></fill></fills>
  <borders count="1"><border/></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
}

/** Excel serial day number; Excel includes a fictitious leap day in 1900. */
function serial(date: Date) {
  const n = +date / 86400000 + 25569;
  return n < 61 ? n - 1 : n;
}

function cell(value: unknown, style: number, numberStyle: number, dateStyle: number): string {
  if (typeof value === 'number' && Number.isFinite(value))
    return numberStyle ? `<c s="${numberStyle}"><v>${value}</v></c>` : `<c><v>${value}</v></c>`;
  if (typeof value === 'boolean') return `<c t="b"><v>${Number(value)}</v></c>`;
  if (value instanceof Date && Number.isFinite(+value)) return `<c s="${dateStyle}"><v>${serial(value)}</v></c>`;
  const s = text(value);
  if (s.length > 32767) throw new RangeError('Excel cell text exceeds 32767 characters');
  const escaped = xml(s.replace(/_x[0-9a-f]{4}_/gi, m => '_x005F_' + m.slice(1)));
  return `<c s="${style}" t="inlineStr"><is><t xml:space="preserve">${escaped}</t></is></c>`;
}

/** A formula cell with the grid's result cached, so the file shows values before Excel recalculates. */
function formulaCell(formula: string, value: unknown, style: number) {
  const f = `<f>${xml(formula)}</f>`;
  const s = style ? ` s="${style}"` : '';
  if (typeof value === 'number' && Number.isFinite(value)) return `<c${s}>${f}<v>${value}</v></c>`;
  return `<c${s} t="str">${f}<v>${xml(text(value))}</v></c>`;
}

/** Only web and mail links; Excel limits HYPERLINK arguments to 255 characters. */
function hyperlink(url: string | null | undefined, label: string) {
  if (!url || url.length > 255 || label.length > 255 || !/^(https?:\/\/|mailto:)/i.test(url)) return null;
  const q = (s: string) => '"' + s.replace(/"/g, '""') + '"';
  return formulaCell(`HYPERLINK(${q(url)},${q(label)})`, label, STYLE.link);
}

function relationships(entries: [string, string][]) {
  return strToU8(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    entries.map(([type, target], i) => `<Relationship Id="rId${i+1}" Type="${rel}/${type}" Target="${target}"/>`).join('') +
    '</Relationships>');
}

/**
 * Returns a writer for formula cells of data rows, or undefined when the sheet
 * has none. Rows are counted first so references can point at any sheet row.
 */
function formulaWriter<T>(grid: Grid<T>, table: ExportTable<T>, options: ExportOptions, headerRow: number, styleOf: (col: number) => number) {
  if (options.formulas === false || options.formatted || !table.columns.some(c => c.def.formula)) return undefined;
  // The same columns, in the same order, as A1 references use (see bindFormulas).
  const source = grid.state.columns.filter(c => !c.id.startsWith('__hx_'));
  const ids = new Map(source.map((c, i) => [c.id, i]));
  const sheetCol = new Map<number, number>();
  table.columns.forEach((c, j) => { const i = ids.get(c.id); if (i != null) sheetCol.set(i, j); });
  const sheetRow = new Map<number, number>();
  let n = headerRow;
  for (const r of table.rows) { n++; if (r.sourceIndex != null) sheetRow.set(r.sourceIndex, n); }
  const map = { col: (c: number) => sheetCol.get(c), row: (r: number) => sheetRow.get(r) };
  return (r: ExportRow, j: number): string | null => {
    const def = table.columns[j].def;
    if (!def.formula || r.sourceIndex == null) return null;
    const raw = def.formula === true ? table.columns[j].getRawValue?.(r.data as T) : def.formula;
    if (typeof raw !== 'string' || !raw.startsWith('=')) return null;
    const value = r.values[j];
    if (typeof value === 'string' && value.startsWith('#')) return null;
    const formula = toSheetFormula(raw, r.sourceIndex, ids, map);
    return formula == null ? null : formulaCell(formula, value, styleOf(j));
  };
}

/** One OOXML workbook. Text cells are inline strings; only calculated columns and links become formulas. */
export function exportExcel<T>(grid: Grid<T>, options: ExportOptions = {}): Uint8Array {
  return exportWorkbook([{grid, ...options}]);
}

export type WorkbookSheet = ExportOptions & { grid: Grid<any> };

/** Column width in Excel character units from grid pixels (Calibri 11: 7px per digit plus padding). */
const charWidth = (px: number) => Math.min(255, Math.max(4, Math.round((px - 5) / 7 * 100) / 100));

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
  const add = (path: string, bytes: Uint8Array) => {
    const entry = new ZipDeflate(path);
    zip.add(entry);
    entry.push(bytes, true);
  };
  // Number formats are shared by all sheets; their styles follow the fixed ones.
  const formats: string[] = [];
  const formatIndex = (code: string) => {
    let i = formats.indexOf(code);
    if (i < 0) i = formats.push(code) - 1;
    return i;
  };
  const tables = sheets.map(({grid, ...options}) => {
    const table = exportTable(grid, options, { columnGroups: true });
    const fmt = table.columns.map(c => c.def.excelFormat ? formatIndex(c.def.excelFormat) : -1);
    return { options, table, fmt, grid };
  });
  const base = FIXED_XFS.length;
  const groupFormats = formats.map((_, i) => i);
  const numberStyle = (i: number) => i < 0 ? 0 : base + i;
  const groupNumberStyle = (i: number) => i < 0 ? STYLE.groupNumber : base + formats.length + i;

  const filters: string[] = [];
  tables.forEach(({ options, table, fmt, grid }, index) => {
    const { columns, bands } = table;
    const header = options.includeHeaders !== false;
    const width = columns.length;
    if (width > 16384) throw new RangeError('Excel sheet dimensions exceeded');
    const sheet = new ZipDeflate(`xl/worksheets/sheet${index+1}.xml`, { level: 3 });
    zip.add(sheet);
    let count = 0;
    const merges: string[] = [];
    const parts: string[] = [];
    const flush = (final = false) => {
      sheet.push(strToU8(parts.join('')), final);
      parts.length = 0;
    };
    const row = (cells: string, extra = '') => {
      if (++count > 1048576) throw new RangeError('Excel sheet dimensions exceeded');
      parts.push(`<row r="${count}"${extra}>${cells}</row>`);
      if (count % 256 === 0) flush();
    };
    const title = options.title?.trim();
    const top = (title ? 2 : 0) + (header ? bands.length + 1 : 0);
    const xSplit = header && table.pinnedLeft < width ? table.pinnedLeft : 0;
    const pane = top || xSplit
      ? `<pane${xSplit ? ` xSplit="${xSplit}"` : ''}${top ? ` ySplit="${top}"` : ''} topLeftCell="${ref(top + 1, xSplit)}" activePane="${top && xSplit ? 'bottomRight' : top ? 'bottomLeft' : 'topRight'}" state="frozen"/>` : '';
    const grouped = table.rows;
    const groupOn = options.groupRows ?? false;
    parts.push(`<worksheet xmlns="${main}">` +
      (groupOn ? '<sheetPr><outlinePr summaryBelow="0"/></sheetPr>' : '') +
      (pane ? `<sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews>` : '') +
      '<sheetFormatPr defaultColWidth="18" defaultRowHeight="15"/>' +
      `<cols>${columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${charWidth(c.width)}" customWidth="1"/>`).join('')}</cols>` +
      '<sheetData>');
    if (title) {
      row(cell(title, STYLE.title, 0, STYLE.date), ' ht="22" customHeight="1"');
      if (width > 1) merges.push(`${ref(count, 0)}:${ref(count, width - 1)}`);
      row('');
    }
    if (header) {
      for (const band of bands) {
        const cells: string[] = [];
        for (const b of band) {
          cells.push(cell(b.label, STYLE.band, 0, STYLE.date));
          for (let k = 1; k < b.span; k++) cells.push(`<c s="${STYLE.band}"/>`);
          if (b.span > 1) merges.push(`${ref(count + 1, b.start)}:${ref(count + 1, b.start + b.span - 1)}`);
        }
        row(cells.join(''));
      }
      row(columns.map(c => cell(c.header, STYLE.header, 0, STYLE.date)).join(''));
    }
    const headerRow = count;
    const live = formulaWriter(grid, table, options, count, j => numberStyle(fmt[j]));
    for (const r of grouped) {
      const group = r.kind !== 'data';
      const level = groupOn ? Math.min(7, r.depth) : 0;
      const cells = r.values.map((v, j) => {
        if (group) return cell(v, STYLE.group, groupNumberStyle(fmt[j]), STYLE.group);
        const special = live?.(r, j) ?? (columns[j].def.excelHyperlink ? hyperlink(columns[j].def.excelHyperlink!(v, r.data), r.texts[j]) : null);
        return special ?? cell(v, 0, numberStyle(fmt[j]), fmt[j] >= 0 ? numberStyle(fmt[j]) : STYLE.date);
      }).join('');
      row(cells, level ? ` outlineLevel="${level}"` : '');
    }
    const filter = (options.autoFilter ?? true) && header
      ? `${ref(headerRow, 0)}:${ref(Math.max(count, headerRow), width - 1)}` : '';
    if (filter) filters[index] = filter;
    parts.push('</sheetData>' + (filter ? `<autoFilter ref="${filter}"/>` : '') +
      (merges.length ? `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '') +
      '</worksheet>');
    flush(true);
  });

  const quote = (name: string) => "'" + name.replace(/'/g, "''") + "'";
  const defined = filters.map((range, i) => range &&
    `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${xml(quote(names[i]))}!${range.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2')}</definedName>`).filter(Boolean);
  add('[Content_Types].xml', strToU8(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
      ${names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}
      <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
    </Types>`));
  add('_rels/.rels', relationships([['officeDocument', 'xl/workbook.xml']]));
  add('xl/workbook.xml', strToU8(`<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${names.map((name,i) => `<sheet name="${xml(name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets>` +
    (defined.length ? `<definedNames>${defined.join('')}</definedNames>` : '') + '</workbook>'));
  add('xl/_rels/workbook.xml.rels', relationships([...names.map((_,i): [string,string] => ['worksheet', `worksheets/sheet${i+1}.xml`]), ['styles', 'styles.xml']]));
  add('xl/styles.xml', strToU8(stylesheet(formats, groupFormats)));
  zip.end();
  const output = new Uint8Array(chunks.reduce((n, chunk) => n + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return output;
}
