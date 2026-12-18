import type { ColumnFilter } from './types';

const isoDay = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Date-only values represent calendar days in the same local zone as the editor. */
function boundary(text: string, next = false) {
  const match = isoDay.exec(text);
  if (!match) return NaN;
  const year = Number(match[1]), month = Number(match[2]) - 1, day = Number(match[3]);
  const date = new Date(0);
  date.setFullYear(year,month,day);
  date.setHours(0,0,0,0);
  if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) return NaN;
  if (next) date.setDate(day + 1);
  return date.getTime();
}

export function datePredicate(filter: Extract<ColumnFilter, {kind:'date'}>) {
  const {op,value,value2} = filter;
  const start = op === 'before' ? -Infinity : op === 'between' && !value
    ? value2 ? -Infinity : NaN : boundary(value, op === 'after');
  const end = op === 'after' ? Infinity : op === 'between'
    ? value2 ? boundary(value2,true) : Infinity : boundary(value,op === 'on');
  return (v:unknown) => {
    const t = v instanceof Date ? v.getTime() : typeof v === 'number' ? v
      : typeof v === 'string' ? isoDay.test(v) ? boundary(v) : Date.parse(v) : NaN;
    return Number.isFinite(t) && t >= start && t < end;
  };
}
