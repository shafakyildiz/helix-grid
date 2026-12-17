import type { CellRange, CellPosition } from './types';

export function containsCell({ start, end }: CellRange, p: CellPosition) {
  return start.row <= p.row && p.row <= end.row && start.col <= p.col && p.col <= end.col;
}

/** Difference of two normalized rectangles, split into at most four strips. */
export function subtractRange(a: CellRange, b: CellRange): CellRange[] {
  const r0 = Math.max(a.start.row, b.start.row), r1 = Math.min(a.end.row, b.end.row);
  const c0 = Math.max(a.start.col, b.start.col), c1 = Math.min(a.end.col, b.end.col);
  if (r0 > r1 || c0 > c1) return [a];
  const out: CellRange[] = [];
  function add(row: number, col: number, bottom: number, right: number) {
    if (row <= bottom && col <= right) out.push({start:{row,col}, end:{row:bottom,col:right}});
  }
  add(a.start.row,a.start.col,r0-1,a.end.col);
  add(r1+1,a.start.col,a.end.row,a.end.col);
  add(r0,a.start.col,r1,c0-1);
  add(r0,c1+1,r1,a.end.col);
  return out;
}
