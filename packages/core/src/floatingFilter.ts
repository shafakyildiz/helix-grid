import type { Column, ColumnFilter } from './types';

export type FloatingFilterKind = 'text' | 'number' | 'date';

const NUMBER_OPS = { '=': 'eq', '!=': 'neq', '<': 'lt', '<=': 'lte', '>': 'gt', '>=': 'gte' } as const;
const NUMBER_SYMBOLS: Record<string, string> = { eq: '', neq: '!=', lt: '<', lte: '<=', gt: '>', gte: '>=' };
const DATE_SYMBOLS: Record<string, string> = { on: '', before: '<', after: '>' };

/** The inline input a column's floating filter uses, or null for none. */
export function floatingFilterKind<T>(column: Column<T>): FloatingFilterKind | null {
  const type = column.def.type;
  if (type === 'boolean') return null;
  return type === 'number' ? 'number' : type === 'date' ? 'date' : 'text';
}

/** The text a floating filter shows for a filter, or null when it cannot edit that filter inline. */
export function floatingText(filter: ColumnFilter | undefined, kind: FloatingFilterKind): string | null {
  if (!filter) return '';
  if (kind === 'text' && filter.kind === 'text') return filter.value;
  if (kind === 'number' && filter.kind === 'number') {
    if (filter.op === 'between') return filter.value2 == null ? '>=' + filter.value : filter.value + '..' + filter.value2;
    return NUMBER_SYMBOLS[filter.op] + filter.value;
  }
  if (kind === 'date' && filter.kind === 'date') {
    if (filter.op === 'between') return filter.value + '..' + (filter.value2 ?? '');
    return DATE_SYMBOLS[filter.op] + filter.value;
  }
  return null;
}

/**
 * Parses floating filter input. Numbers accept `=`, `!=`, `<`, `<=`, `>`, `>=`
 * and `a..b`; dates accept `<`, `>` and `a..b` with ISO dates. Returns
 * `null` to clear, or `undefined` for input that is not valid yet.
 */
export function parseFloating(text: string, kind: FloatingFilterKind, previous?: ColumnFilter): ColumnFilter | null | undefined {
  const t = text.trim();
  if (!t) return null;
  if (kind === 'text') {
    const op = previous?.kind === 'text' ? previous.op : 'contains';
    return { kind: 'text', op, value: text };
  }
  if (kind === 'number') {
    const num = (s: string) => (s.trim() !== '' && Number.isFinite(Number(s)) ? Number(s) : undefined);
    const range = t.split('..');
    if (range.length === 2) {
      const a = num(range[0]), b = num(range[1]);
      return a == null || b == null ? undefined : { kind: 'number', op: 'between', value: Math.min(a, b), value2: Math.max(a, b) };
    }
    const m = /^(>=|<=|!=|=|>|<)?\s*(.+)$/.exec(t)!;
    const value = num(m[2]);
    if (value == null) return undefined;
    return { kind: 'number', op: NUMBER_OPS[(m[1] ?? '=') as keyof typeof NUMBER_OPS], value };
  }
  const iso = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s.trim()) && !Number.isNaN(Date.parse(s.trim())) ? s.trim() : undefined);
  const range = t.split('..');
  if (range.length === 2) {
    const a = iso(range[0]), b = iso(range[1]);
    return a && b ? { kind: 'date', op: 'between', value: a < b ? a : b, value2: a < b ? b : a } : undefined;
  }
  const m = /^([<>])?\s*(.+)$/.exec(t)!;
  const value = iso(m[2]);
  if (!value) return undefined;
  return { kind: 'date', op: m[1] === '<' ? 'before' : m[1] === '>' ? 'after' : 'on', value };
}
