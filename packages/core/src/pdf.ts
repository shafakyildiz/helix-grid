import { zlibSync } from 'fflate';
import type { Grid } from './grid';
import { exportTable, type ExportOptions, type ExportRow } from './export';

export interface PdfExportOptions extends Omit<ExportOptions, 'delimiter' | 'sheetName' | 'autoFilter' | 'formatted'> {
  /** `'auto'` (default) turns the page sideways when the columns are wider than a portrait page. */
  orientation?: 'portrait' | 'landscape' | 'auto';
  /** Paper size: `'a4'` (default), `'letter'`, or `[width, height]` in points. */
  paperSize?: 'a4' | 'letter' | readonly [number, number];
  /** Body text size in points. Default 8. */
  fontSize?: number;
  /** Page margin in points. Default 36 (half an inch). */
  margin?: number;
  /** Alternate row shading. Default true. */
  striped?: boolean;
  /** Header fill color as `#rrggbb`. Default indigo. */
  accentColor?: string;
  /** Footer text on the left of every page. Defaults to the title. */
  footer?: string;
  /** Labels for translation: `{ page: 'Page', of: 'of' }`. */
  labels?: { page?: string; of?: string };
  /** Stops before writing more rows than this. Default 50,000. */
  maxRows?: number;
}

/** File name and per-format options for the built-in export actions. */
export interface GridExportSettings {
  /** File name without extension. Default `grid`. */
  fileName?: string;
  csv?: ExportOptions;
  excel?: ExportOptions;
  pdf?: PdfExportOptions;
}

/* ---------------- fonts ---------------- */

// Advance widths (1/1000 em) of the standard Helvetica fonts for ASCII 32–126.
const REGULAR = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];

// Glyph names (Adobe Glyph List) for characters outside ASCII that the standard fonts carry.
const GLYPHS: Record<string, string> = {
  ' ': 'space', '¡': 'exclamdown', '¢': 'cent', '£': 'sterling', '¤': 'currency', '¥': 'yen', '¦': 'brokenbar', '§': 'section',
  '¨': 'dieresis', '©': 'copyright', 'ª': 'ordfeminine', '«': 'guillemotleft', '¬': 'logicalnot', '®': 'registered', '¯': 'macron',
  '°': 'degree', '±': 'plusminus', '²': 'twosuperior', '³': 'threesuperior', '´': 'acute', 'µ': 'mu', '¶': 'paragraph',
  '·': 'periodcentered', '¸': 'cedilla', '¹': 'onesuperior', 'º': 'ordmasculine', '»': 'guillemotright', '¼': 'onequarter',
  '½': 'onehalf', '¾': 'threequarters', '¿': 'questiondown', 'Æ': 'AE', 'Ð': 'Eth', '×': 'multiply', 'Ø': 'Oslash', 'Þ': 'Thorn',
  'ß': 'germandbls', 'æ': 'ae', 'ð': 'eth', '÷': 'divide', 'ø': 'oslash', 'þ': 'thorn', 'ı': 'dotlessi', 'İ': 'Idotaccent',
  'Ł': 'Lslash', 'ł': 'lslash', 'Œ': 'OE', 'œ': 'oe', 'Đ': 'Dcroat', 'đ': 'dcroat', '–': 'endash', '—': 'emdash',
  '‘': 'quoteleft', '’': 'quoteright', '‚': 'quotesinglbase', '“': 'quotedblleft', '”': 'quotedblright', '„': 'quotedblbase',
  '†': 'dagger', '‡': 'daggerdbl', '•': 'bullet', '…': 'ellipsis', '‰': 'perthousand', '‹': 'guilsinglleft', '›': 'guilsinglright',
  '€': 'Euro', '™': 'trademark', '−': 'minus', 'ƒ': 'florin', 'ˆ': 'circumflex', '˜': 'tilde',
};
// Accented letters: base letter plus an accent suffix from the glyph list, e.g. ş → scedilla.
const ACCENTS: Record<string, string> = {
  '̀': 'grave', '́': 'acute', '̂': 'circumflex', '̃': 'tilde', '̄': 'macron', '̆': 'breve',
  '̇': 'dotaccent', '̈': 'dieresis', '̊': 'ring', '̋': 'hungarumlaut', '̌': 'caron',
  '̦': 'commaaccent', '̧': 'cedilla', '̨': 'ogonek',
};

function glyphName(ch: string): string | null {
  if (GLYPHS[ch]) return GLYPHS[ch];
  const parts = ch.normalize('NFD');
  if (parts.length === 2 && /[A-Za-z]/.test(parts[0]) && ACCENTS[parts[1]]) {
    // The glyph list writes S/s + comma below as Scommaaccent, and Turkish ş/Ş use cedilla.
    return parts[0] + ACCENTS[parts[1]];
  }
  return null;
}

/** Maps text to single-byte codes: ASCII as is, other glyphs through a custom encoding. */
class Encoder {
  readonly names: string[] = [];
  private codes = new Map<string, number>();
  private widthOf = new Map<number, string>();

  encode(text: string): string {
    let out = '';
    for (const ch of text) {
      const c = ch.codePointAt(0)!;
      if (c >= 32 && c < 127) { out += ch; continue; }
      if (c === 9 || c === 10 || c === 13) { out += ' '; continue; }
      let code = this.codes.get(ch);
      if (code == null) {
        const name = glyphName(ch);
        if (!name || this.names.length >= 128) code = 63; // '?'
        else {
          code = 128 + this.names.length;
          this.names.push(name);
          this.widthOf.set(code, ch);
        }
        this.codes.set(ch, code);
      }
      out += String.fromCharCode(code);
    }
    return out;
  }

  /** Width in points of encoded text. */
  width(encoded: string, size: number, bold: boolean): number {
    const table = bold ? BOLD : REGULAR;
    let w = 0;
    for (let i = 0; i < encoded.length; i++) {
      const c = encoded.charCodeAt(i);
      if (c < 127) w += table[c - 32] ?? 556;
      else {
        const ch = this.widthOf.get(c) ?? '?';
        const base = ch.normalize('NFD')[0];
        const b = base.charCodeAt(0);
        w += ch === 'ı' ? 278 : ch === '—' ? 1000 : ch === '…' ? 1000 : b >= 32 && b < 127 ? table[b - 32] : 556;
      }
    }
    return (w * size) / 1000;
  }
}

/* ---------------- drawing ---------------- */

const PAGE_SIZES = { a4: [595.28, 841.89], letter: [612, 792] } as const;
const n = (v: number) => (Math.round(v * 100) / 100).toString();
const escape = (s: string) => s.replace(/[\\()]/g, (m) => '\\' + m);

function rgb(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const v = m ? parseInt(m[1], 16) : 0x4338ca;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => n(c / 255)).join(' ');
}

/**
 * Renders the grid as a paged PDF table, with the header repeated on every
 * page and page numbers in the footer. Uses the standard Helvetica fonts, so
 * Latin scripts (including Turkish, German, French and Polish letters) print;
 * characters outside them print as "?".
 */
export function exportPdf<T>(grid: Grid<T>, options: PdfExportOptions = {}): Uint8Array {
  const table = exportTable(grid, options, { groupRows: true, columnGroups: true });
  const { columns, bands } = table;
  const enc = new Encoder();
  const size = options.fontSize ?? 8;
  const margin = options.margin ?? 36;
  const header = options.includeHeaders !== false;
  const striped = options.striped ?? true;
  const accent = rgb(options.accentColor ?? '#4338ca');
  const maxRows = options.maxRows ?? 50_000;

  // Natural widths in points (grid px × 0.75), then fit to the printable width.
  const natural = columns.map((c) => Math.max(24, c.width * 0.75));
  const total = natural.reduce((a, b) => a + b, 0);
  const base = Array.isArray(options.paperSize) ? options.paperSize : PAGE_SIZES[(options.paperSize as 'a4' | 'letter') ?? 'a4'] ?? PAGE_SIZES.a4;
  const [short, long] = [Math.min(base[0], base[1]), Math.max(base[0], base[1])];
  const orientation = options.orientation ?? 'auto';
  const landscape = orientation === 'landscape' || (orientation === 'auto' && total > short - 2 * margin);
  const [pageW, pageH] = Array.isArray(options.paperSize) && orientation !== 'landscape' && orientation !== 'portrait'
    ? [base[0], base[1]] : landscape ? [long, short] : [short, long];
  const usable = pageW - 2 * margin;
  // Shrink or stretch to the printable width, but keep narrow columns readable.
  const floor = natural.map((w) => Math.min(w, 32));
  const fixed = new Set<number>();
  let widths = natural;
  for (let pass = 0; pass <= natural.length; pass++) {
    const room = usable - [...fixed].reduce((a, i) => a + floor[i], 0);
    const flexible = natural.reduce((a, w, i) => (fixed.has(i) ? a : a + w), 0);
    const scale = flexible > 0 ? Math.max(0, room) / flexible : 1;
    widths = natural.map((w, i) => (fixed.has(i) ? floor[i] : w * scale));
    const under = widths.findIndex((w, i) => !fixed.has(i) && w < floor[i]);
    if (under < 0) break;
    widths.forEach((w, i) => { if (w < floor[i]) fixed.add(i); });
  }
  const lefts: number[] = [];
  widths.reduce((x, w, i) => ((lefts[i] = margin + x), x + w), 0);

  const rowH = Math.round(size * 2.1 * 10) / 10;
  const padX = Math.min(6, size * 0.6);
  const title = options.title?.trim();
  const footerText = (options.footer ?? title ?? '').trim();
  const footerH = size + 14;
  const titleH = title ? size * 1.75 + 14 : 0;

  /** Encoded text clipped to a width with an ellipsis. */
  const fit = (text: string, max: number, bold: boolean, fontSize = size) => {
    let e = enc.encode(text);
    if (enc.width(e, fontSize, bold) <= max) return e;
    const dots = enc.encode('…');
    const room = max - enc.width(dots, fontSize, bold);
    let lo = 0, hi = e.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (enc.width(e.slice(0, mid), fontSize, bold) <= room) lo = mid;
      else hi = mid - 1;
    }
    e = e.slice(0, lo).replace(/ +$/, '');
    return lo > 0 ? e + dots : '';
  };
  const textOp = (x: number, y: number, encoded: string, bold: boolean, fontSize = size) =>
    `BT /${bold ? 'F2' : 'F1'} ${n(fontSize)} Tf ${n(x)} ${n(y)} Td (${escape(encoded)}) Tj ET\n`;
  const rect = (x: number, y: number, w: number, h: number, color: string) => `${color} rg ${n(x)} ${n(y)} ${n(w)} ${n(h)} re f\n`;

  const pages: string[] = [];
  let ops = '';
  let y = 0;
  let zebra = 0;
  const baseline = (top: number) => top - rowH / 2 - size * 0.35;

  const cellText = (text: string, j: number, top: number, bold: boolean, indent = 0, align = columns[j].align, span = widths[j]) => {
    // Nesting indents left-aligned text only, and never takes most of the cell.
    indent = align === 'left' || align == null ? Math.min(indent, span * 0.4) : 0;
    const max = span - 2 * padX - indent;
    if (max <= 0) return '';
    const e = fit(text, max, bold);
    if (!e) return '';
    const w = enc.width(e, size, bold);
    const x = align === 'right' ? lefts[j] + widths[j] - padX - w
      : align === 'center' ? lefts[j] + (widths[j] - w) / 2 : lefts[j] + padX + indent;
    return textOp(x, baseline(top), e, bold);
  };

  const drawHeader = () => {
    if (!header) return;
    for (const band of bands) {
      ops += rect(margin, y - rowH, usable, rowH, '0.39 0.4 0.95');
      for (const b of band) {
        if (!b.label) continue;
        const x = lefts[b.start];
        const w = widths.slice(b.start, b.start + b.span).reduce((a, c) => a + c, 0);
        const e = fit(b.label, w - 2 * padX, true);
        const tw = enc.width(e, size, true);
        ops += '1 1 1 rg ' + textOp(x + (w - tw) / 2, baseline(y), e, true).replace(/^/, '');
        ops += `1 1 1 RG 0.5 w ${n(x + w)} ${n(y - rowH + 3)} m ${n(x + w)} ${n(y - 3)} l S\n`;
      }
      y -= rowH;
    }
    ops += rect(margin, y - rowH, usable, rowH, accent);
    ops += '1 1 1 rg ';
    columns.forEach((c, j) => { ops += cellText(c.header, j, y, true); });
    y -= rowH;
  };

  const startPage = () => {
    ops = '';
    y = pageH - margin;
    if (title && pages.length === 0) {
      const e = fit(title, usable, true, size * 1.75);
      ops += '0.09 0.09 0.11 rg ' + textOp(margin, y - size * 1.75, e, true, size * 1.75);
      y -= titleH;
    }
    zebra = 0;
    drawHeader();
  };
  const endPage = () => pages.push(ops);

  const drawRow = (row: ExportRow) => {
    const group = row.kind !== 'data';
    if (group) ops += rect(margin, y - rowH, usable, rowH, row.kind === 'total' ? '0.89 0.9 0.96' : '0.94 0.94 0.97');
    else if (striped && zebra++ % 2 === 1) ops += rect(margin, y - rowH, usable, rowH, '0.975 0.975 0.985');
    ops += `0.89 0.89 0.91 RG 0.4 w ${n(margin)} ${n(y - rowH)} m ${n(margin + usable)} ${n(y - rowH)} l S\n`;
    ops += group ? '0.09 0.09 0.11 rg ' : '0.2 0.2 0.24 rg ';
    // A group label runs across the empty cells that follow it, like a full-width group row.
    let labelSpan = widths[0];
    if (group) for (let k = 1; k < columns.length && !row.texts[k]; k++) labelSpan += widths[k];
    row.texts.forEach((text, j) => {
      if (!text) return;
      const indent = j === 0 ? Math.min(row.depth, 6) * size * 1.2 : 0;
      ops += j === 0 && group ? cellText(text, 0, y, true, indent, 'left', labelSpan)
        : cellText(text, j, y, group, indent, columns[j].align);
    });
    y -= rowH;
  };

  startPage();
  let count = 0;
  for (const row of table.rows) {
    if (++count > maxRows) throw new RangeError(`PDF export is limited to ${maxRows} rows; pass a larger maxRows`);
    if (y - rowH < margin + footerH) {
      endPage();
      startPage();
    }
    drawRow(row);
  }
  endPage();

  // Footers need the page count.
  const pageLabel = options.labels?.page ?? 'Page';
  const ofLabel = options.labels?.of ?? 'of';
  const contents = pages.map((body, i) => {
    let foot = `0.89 0.89 0.91 RG 0.5 w ${n(margin)} ${n(margin + footerH - 6)} m ${n(margin + usable)} ${n(margin + footerH - 6)} l S\n`;
    const small = Math.max(6, size - 1);
    const right = enc.encode(`${pageLabel} ${i + 1} ${ofLabel} ${pages.length}`);
    foot += '0.42 0.42 0.47 rg ' + textOp(margin + usable - enc.width(right, small, false), margin, right, false, small);
    if (footerText) foot += textOp(margin, margin, fit(footerText, usable * 0.7, false, small), false, small);
    return body + foot;
  });

  /* ---------------- file structure ---------------- */

  const objects: (string | Uint8Array)[] = [];
  const add = (body: string | Uint8Array) => objects.push(body) - 1 + 1; // object number
  const catalog = add('');
  const pagesObj = add('');
  const encoding = add(`<< /Type /Encoding /BaseEncoding /WinAnsiEncoding${enc.names.length ? ` /Differences [128 ${enc.names.map((x) => '/' + x).join(' ')}]` : ''} >>`);
  const font = (name: string) => add(`<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding ${encoding} 0 R >>`);
  const regular = font('Helvetica');
  const bold = font('Helvetica-Bold');
  const pdfString = (s: string) => {
    // Document info as UTF-16BE so any script survives in the viewer's title bar.
    let hex = 'FEFF';
    for (let i = 0; i < s.length; i++) hex += s.charCodeAt(i).toString(16).padStart(4, '0');
    return `<${hex}>`;
  };
  const info = add(`<< /Producer (Helix Grid)${title ? ` /Title ${pdfString(title)}` : ''} >>`);
  const kids: number[] = [];
  for (const content of contents) {
    const data = zlibSync(latin1(content), { level: 6 });
    const stream = add(concat([latin1(`<< /Length ${data.length} /Filter /FlateDecode >>\nstream\n`), data, latin1('\nendstream')]));
    kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${n(pageW)} ${n(pageH)}] ` +
      `/Resources << /Font << /F1 ${regular} 0 R /F2 ${bold} 0 R >> >> /Contents ${stream} 0 R >>`));
  }
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R${title ? ' /ViewerPreferences << /DisplayDocTitle true >>' : ''} >>`;
  objects[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;

  const parts: Uint8Array[] = [latin1('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')];
  let offset = parts[0].length;
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(offset);
    const bytes = concat([latin1(`${i + 1} 0 obj\n`), typeof body === 'string' ? latin1(body) : body, latin1('\nendobj\n')]);
    parts.push(bytes);
    offset += bytes.length;
  });
  const xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
    offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') +
    `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${offset}\n%%EOF\n`;
  parts.push(latin1(xref));
  return concat(parts);
}

function latin1(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 255;
  return out;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
