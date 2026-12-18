import type { Column } from './types';

type Value = number | number[];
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
function parse(source: string, ids: Map<string, number>): Evaluate {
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
          default: return fail('#NAME?');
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
export function bindFormulas<T>(all: Column<T>[], source: () => readonly T[]) {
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
        fn = parse(v,ids);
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
      try { formulas.set(c,parse(col.def.formula,ids)); }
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
