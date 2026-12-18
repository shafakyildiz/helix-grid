import { expect, it } from 'vitest';
import { defaultBinCount, heatmap, histogram, linearScale, trendLine } from '../src';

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
