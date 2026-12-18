import { expect, it } from 'vitest';
import { defaultBinCount, heatmap, histogram, linearScale, squarify, sumBy, trendLine, waterfall } from '../src';

it('bins values on round edges and counts each value once', () => {
  const bins = histogram([1, 2, 2, 3, 9.5, 10, null, 'x', NaN], 5);
  expect(bins.map((b) => [b.from, b.to])).toEqual([[0, 2], [2, 4], [4, 6], [6, 8], [8, 10], [10, 12]]);
  expect(bins.map((b) => b.count)).toEqual([1, 3, 0, 0, 1, 1]);
  expect(bins.reduce((n, b) => n + b.count, 0)).toBe(6);
  expect(histogram([4, 4])).toEqual([{ from: 4, to: 4, count: 2 }]);
  expect(histogram([])).toEqual([]);
  expect(defaultBinCount(1000)).toBe(11);
});

it('aggregates a heatmap by row and column label', () => {
  const records = [
    { row: 'TR', col: 'Pro', value: 10 }, { row: 'TR', col: 'Pro', value: 30 },
    { row: 'TR', col: 'Free', value: 5 }, { row: 'DE', col: 'Pro', value: 7 }, { row: null, col: 'Pro', value: 1 },
  ];
  const sum = heatmap(records);
  expect(sum.rows).toEqual(['TR', 'DE', '(Blanks)']);
  expect(sum.cols).toEqual(['Pro', 'Free']);
  expect(sum.values).toEqual([[40, 5], [7, null], [1, null]]);
  expect([sum.min, sum.max]).toEqual([1, 40]);
  expect(heatmap(records, 'avg').values[0][0]).toBe(20);
  expect(heatmap(records, 'count').values[0][0]).toBe(2);
  expect(heatmap(records, 'sum', 1).rows).toEqual(['TR']);
});

it('scales and fits a trend line', () => {
  expect(linearScale(0, 10, 0, 100)(2.5)).toBe(25);
  expect(linearScale(5, 5, 0, 100)(5)).toBe(50);
  const fit = trendLine([{ x: 0, y: 1 }, { x: 1, y: 3 }, { x: 2, y: 5 }])!;
  expect(fit.slope).toBeCloseTo(2);
  expect(fit.intercept).toBeCloseTo(1);
  expect(trendLine([{ x: 1, y: 1 }, { x: 1, y: 2 }])).toBeNull();
});

it('lays out a squarified treemap that fills the area', () => {
  const tiles = squarify([{ key: 'a', label: 'A', value: 6 }, { key: 'b', label: 'B', value: 6 }, { key: 'c', label: 'C', value: 4 },
    { key: 'd', label: 'D', value: 3 }, { key: 'e', label: 'E', value: 2 }, { key: 'f', label: 'F', value: 2 }, { key: 'g', label: 'G', value: 1 },
    { key: 'z', label: 'Z', value: 0 }, { key: 'n', label: 'N', value: -3 }], 6, 4);
  expect(tiles.map((t) => t.key)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  const area = tiles.reduce((n, t) => n + t.w * t.h, 0);
  expect(area).toBeCloseTo(24);
  for (const t of tiles) {
    expect(t.w * t.h).toBeCloseTo((t.value / 24) * 24);
    expect(t.x).toBeGreaterThanOrEqual(-1e-9);
    expect(t.x + t.w).toBeLessThanOrEqual(6 + 1e-9);
    expect(t.y + t.h).toBeLessThanOrEqual(4 + 1e-9);
  }
  // The paper's example: the first two tiles split the left column.
  expect(tiles[0]).toMatchObject({ x: 0, y: 0, w: 3, h: 2 });
  expect(squarify([], 10, 10)).toEqual([]);
});

it('builds waterfall steps and sums by key', () => {
  const steps = waterfall([{ key: 1, label: 'Q1', value: 10 }, { key: 2, label: 'Q2', value: -4 }, { key: 3, label: 'Q3', value: 6 }]);
  expect(steps.map((s) => [s.label, s.start, s.end, s.kind])).toEqual([
    ['Q1', 0, 10, 'up'], ['Q2', 10, 6, 'down'], ['Q3', 6, 12, 'up'], ['Total', 0, 12, 'total'],
  ]);
  expect(waterfall([{ key: 1, label: 'A', value: 1 }], false)).toHaveLength(1);
  expect(sumBy([{ key: 'TR', value: 2 }, { key: 'DE', value: 1 }, { key: 'TR', value: 3 }, { key: null, value: 4 }, { key: 'DE', value: 'x' }]))
    .toEqual([{ key: 'TR', label: 'TR', value: 5, count: 2 }, { key: 'DE', label: 'DE', value: 1, count: 1 }, { key: null, label: '(Blanks)', value: 4, count: 1 }]);
});
