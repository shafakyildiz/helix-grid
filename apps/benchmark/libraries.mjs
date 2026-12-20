import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const files = process.argv.slice(2);
if (!files.length) files.push('libraries.json');
const runs = files.flatMap(file => JSON.parse(readFileSync(file, 'utf8')).runs);
const names = ['Helix', 'AG Enterprise', 'TanStack', 'React Data Grid'];
const sizes = new Set(runs.map(r => r.size));
assert(sizes.size && runs.every(r => names.includes(r.engine) && (!r.error || r.failedAt)), 'Incomplete trial');
console.log('| Rows | Grid | Mount (ms) | Sort (ms) | Filter (ms) |');
console.log('| ---: | --- | ---: | ---: | ---: |');
for (const size of sizes) {
  const sample = runs.filter(r => r.size === size);
  const completed = sample.filter(r => Number.isFinite(r.filterMs));
  assert(completed.every(r => Number.isInteger(r.matches)), 'Missing match count');
  assert.equal(new Set(completed.map(r => r.matches)).size, 1, 'Different filtered counts');
  for (const engine of names) {
    const rows = sample.filter(r => r.engine === engine);
    assert.deepEqual(rows.map(r => r.round), [1, 2, 3], 'Expected three rounds per grid');
    const times = ['mountMs', 'sortMs', 'filterMs'].map(key => {
      const values = rows.map(r => r[key]);
      rows.forEach(r => assert(Number.isFinite(r[key]) || r.error, 'Missing measurement: ' + key));
      // Never report a median based on a subset of attempts.
      if (!values.every(Number.isFinite)) return '—';
      return values.sort((a,b) => a-b)[1].toFixed(1);
    });
    const label = { 'AG Enterprise': 'AG Grid Enterprise', TanStack: 'TanStack Table + Virtual' }[engine] ?? engine;
    console.log('|', [size.toLocaleString('en-US'), label, ...times].join(' | '), '|');
  }
}
