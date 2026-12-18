import type { Column } from './types';

type Value = number | number[];
/** Extra formula functions: receive the arguments as numbers (ranges are flattened) and return a number. */
export type FormulaFunctions = Record<string, (...args: number[]) => number>;
type Functions = () => FormulaFunctions | undefined;
type Evaluate = (row: number, read: (col: number, row: number) => number) => Value;
const fail = (message: string): never => { throw new Error(message); };
const scalar = (v: Value) => typeof v === 'number' ? v : fail('#VALUE!');

const tokenPattern = /\[[^\]]+\]|\d*\.?\d+(?:[Ee][+-]?\d+)?|\$?[A-Za-z]+\$?\d+|[A-Za-z]+|<>|<=|>=|\S/g;
const reference = /^(\$?)([A-Z]+)(\$?)(\d+)$/i;
function columnIndex(name: string) {
  return [...name.toUpperCase()].reduce((n,c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
}

/** Translate only A1 tokens, preserving bracketed IDs and scientific notation. */
export function shiftFormula(value: unknown, dr: number, dc: number) {
  if (typeof value !== 'string' || !value.startsWith('=') || value.length > 4096) return value;
  return value.replace(tokenPattern, token => {
    const match = reference.exec(token);
    if (!match) return token;
    const [, fixedCol, letters, fixedRow, digits] = match;
    let col = columnIndex(letters) + (fixedCol ? 0 : dc);
    const row = Number(digits) + (fixedRow ? 0 : dr);
    if (!Number.isSafeInteger(col) || !Number.isSafeInteger(row) || col < 0 || row < 1) return '#REF!';
    let name = '';
    while (col >= 0) {
      name = String.fromCharCode(65 + col % 26) + name;
      col = Math.floor(col / 26) - 1;
    }
    return fixedCol + name + fixedRow + row;
  });
}

/** Parse a restricted expression once. No JavaScript or property traversal. */
function parse(source: string, ids: Map<string, number>, functions: Functions = () => undefined): Evaluate {
  if (source.length > 4096) fail('#LIMIT!');
  const tokens = source.replace(/^\s*=/, '').match(tokenPattern) ?? [];
  let i = 0;
  const take = (s: string) => tokens[i] === s && ++i;
  const require = (s: string) => take(s) || fail('#ERROR!');
  const binary = (next: () => Evaluate, ops: string[]) => {
    let lhs = next();
    while (ops.includes(tokens[i])) {
      const op = tokens[i++], right = next(), left = lhs;
      lhs = (row, read) => {
        const a = scalar(left(row, read)), b = scalar(right(row, read));
        switch (op) {
          case '+': return a + b;
          case '-': return a - b;
          case '*': return a * b;
          case '/': return b === 0 ? fail('#DIV/0!') : a / b;
          case '^': return a ** b;
          case '=': return +(a === b);
          case '<>': return +(a !== b);
          case '<': return +(a < b);
          case '>': return +(a > b);
          case '<=': return +(a <= b);
          default: return +(a >= b);
        }
      };
    }
    return lhs;
  };
  function expression(): Evaluate {
    return binary(() => binary(() => binary(power, ['*', '/']), ['+', '-']), ['=', '<>', '<', '>', '<=', '>=']);
  }
  function power(): Evaluate {
    if (take('-')) {
      const arg = power();
      return (row, read) => -scalar(arg(row, read));
    }
    const arg = atom();
    if (!take('^')) return arg;
    const exponent = power();
    return (row, read) => scalar(arg(row, read)) ** scalar(exponent(row, read));
  }
  function address(s: string) {
    const match = reference.exec(s) ?? fail('#REF!');
    const col = columnIndex(match[2]), row = Number(match[4]) - 1;
    if (!Number.isSafeInteger(col) || !Number.isSafeInteger(row)) fail('#REF!');
    return {col, row};
  }
  function atom(): Evaluate {
    if (take('(')) {
      const arg = expression();
      require(')');
      return arg;
    }
    const t = tokens[i++] ?? fail('#ERROR!');
    if (Number.isFinite(Number(t))) return () => Number(t);
    if (t.startsWith('[')) {
      const index = ids.get(t.slice(1,-1)) ?? fail('#REF!');
      return (row, read) => read(index, row);
    }
    if (take('(')) {
      const args = [expression()];
      while (take(',')) args.push(expression());
      require(')');
      const name = t.toUpperCase();
      if (name === 'IF' && args.length === 3) {
        return (row, read) => args[scalar(args[0](row,read)) ? 1 : 2](row,read);
      }
      return (row, read) => {
        const vs = args.flatMap(a => a(row,read));
        const sum = () => vs.reduce((a,b) => a+b,0);
        switch(name) {
          case 'SUM': return sum();
          case 'AVERAGE': return sum()/vs.length;
          case 'COUNT': return vs.length;
          case 'MIN': return vs.reduce((a,b) => Math.min(a,b));
          case 'MAX': return vs.reduce((a,b) => Math.max(a,b));
          case 'ABS': return Math.abs(vs[0]);
          case 'ROUND': {
            const scale = 10 ** Math.trunc(vs[1] ?? 0);
            return Math.round(vs[0]*scale)/scale;
          }
          default: {
            const custom = Object.entries(functions() ?? {}).find(([key]) => key.toUpperCase() === name)?.[1];
            if (!custom) return fail('#NAME?');
            const result = custom(...vs);
            return typeof result === 'number' ? result : fail('#VALUE!');
          }
        }
      };
    }
    const a = address(t);
    if (!take(':')) return (_,read) => read(a.col, a.row);
    const b = address(tokens[i++]);
    if (b.col < a.col || b.row < a.row || (b.col-a.col+1)*(b.row-a.row+1)>100000) fail('#REF!');
    return (_, read) => {
      const values = [];
      for(let r=a.row;r<=b.row;r++) for(let c=a.col;c<=b.col;c++) values.push(read(c,r));
      return values;
    };
  }
  const result = expression();
  if (i !== tokens.length) fail('#ERROR!');
  return result;
}

const message = (e: unknown) => e instanceof Error && e.message.startsWith('#') ? e.message : '#ERROR!';

/** Source coordinates are independent of display sorting, filtering and pinning. */
export function bindFormulas<T>(all: Column<T>[], source: () => readonly T[], functions?: Functions) {
  const cols = all.filter(c => !c.id.startsWith('__hx_'));
  const ids = new Map(cols.map((c,i) => [c.id,i]));
  const formulas = new Map<number,Evaluate>();
  let data: readonly T[] | undefined;
  const index = new Map<T,number>();
  const cache = new Map<number,number>();
  const stack = new Set<number>();
  let reads = 0;
  const compiled = new Map<string,Evaluate>();
  function read(c:number, r:number): number {
    if (++reads > 1000000) fail('#LIMIT!');
    if (!cols[c] || r < 0 || r >= data!.length) fail('#REF!');
    let fn = formulas.get(c);
    const raw = cols[c].getRawValue;
    if (raw) {
      const v = raw(data![r]);
      if (typeof v !== 'string' || !v.startsWith('=')) {
        if (v == null || v === '') return 0;
        return Number.isFinite(Number(v)) ? Number(v) : fail('#VALUE!');
      }
      fn = compiled.get(v);
      if (!fn) {
        fn = parse(v,ids,functions);
        if (compiled.size >= 1024) compiled.clear();
        compiled.set(v,fn);
      }
    }
    if (!fn) {
      const value = cols[c].getValue(data![r]);
      if (value == null || value === '') return 0;
      return Number.isFinite(Number(value)) ? Number(value) : fail('#VALUE!');
    }
    const key = r*cols.length+c;
    if (stack.has(key)) fail('#CYCLE!');
    if (stack.size > 256) fail('#LIMIT!');
    if (cache.has(key)) return cache.get(key)!;
    stack.add(key);
    try {
      const result = scalar(fn(r,read));
      if (!Number.isFinite(result)) fail('#NUM!');
      cache.set(key,result);
      return result;
    } finally { stack.delete(key); }
  }
  cols.forEach((col,c) => {
    if (!col.def.formula) return;
    if (col.def.formula === true) col.getRawValue = col.getValue;
    else {
      try { formulas.set(c,parse(col.def.formula,ids,functions)); }
      catch(e) { formulas.set(c,() => fail(message(e))); }
    }
    col.getValue = row => {
      if (col.getRawValue) {
        const raw = col.getRawValue(row);
        if (typeof raw !== 'string' || !raw.startsWith('=')) return raw;
      }
      const next = source();
      if (data !== next) {
        data = next;
        index.clear();
        cache.clear();
        data.forEach((item,i) => index.set(item,i));
      }
      reads = 0;
      try { return read(c,index.get(row) ?? -1); }
      catch(e) { return message(e); }
    };
  });
}

/** Functions Excel evaluates the same way as the grid. */
const EXCEL_FUNCTIONS = new Set(['SUM', 'AVERAGE', 'COUNT', 'MIN', 'MAX', 'ABS', 'ROUND', 'IF']);

export interface FormulaSheetMap {
  /** Sheet column (0-based) of a source column index, if it is exported. */
  col(sourceCol: number): number | undefined;
  /** Sheet row (1-based) of a source row index, if it is exported. */
  row(sourceRow: number): number | undefined;
}

/**
 * Rewrites a grid formula for a worksheet whose rows and columns are a
 * filtered, reordered copy of the source. Returns null when a referenced cell
 * or range is not in the sheet, or a function is not one Excel shares.
 */
export function toSheetFormula(source: string, sourceRow: number, ids: Map<string, number>, map: FormulaSheetMap): string | null {
  if (source.length > 4096) return null;
  const tokens = source.replace(/^\s*=/, '').match(tokenPattern) ?? [];
  const name = (col: number) => {
    let s = '';
    for (let n = col + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
  };
  const cell = (token: string) => {
    const m = reference.exec(token);
    if (!m) return null;
    const c = map.col(columnIndex(m[2])), r = map.row(Number(m[4]) - 1);
    return c == null || r == null ? null : { c, r, text: m[1] + name(c) + m[3] + r };
  };
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.startsWith('[')) {
      const c = ids.get(t.slice(1, -1));
      const sc = c == null ? undefined : map.col(c), sr = map.row(sourceRow);
      if (sc == null || sr == null) return null;
      out.push(name(sc) + sr);
    } else if (reference.test(t)) {
      const a = cell(t);
      if (!a) return null;
      if (tokens[i + 1] !== ':') { out.push(a.text); continue; }
      const from = reference.exec(t)!, to = reference.exec(tokens[i + 2] ?? '');
      const b = to && cell(tokens[i + 2]);
      if (!b) return null;
      // The range must land on the same cells, in order, with nothing between them.
      const [c0, c1, r0, r1] = [columnIndex(from[2]), columnIndex(to[2]), Number(from[4]) - 1, Number(to[4]) - 1];
      for (let c = c0; c <= c1; c++) if (map.col(c) !== a.c + c - c0) return null;
      for (let r = r0; r <= r1; r++) if (map.row(r) !== a.r + r - r0) return null;
      out.push(a.text + ':' + b.text);
      i += 2;
    } else if (/^[A-Za-z]+$/.test(t)) {
      if (tokens[i + 1] !== '(' || !EXCEL_FUNCTIONS.has(t.toUpperCase())) return null;
      out.push(t.toUpperCase());
    } else out.push(t);
  }
  return out.join('');
}
