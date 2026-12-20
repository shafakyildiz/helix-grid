import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const { runs } = JSON.parse(readFileSync(process.argv[2] ?? 'libraries.json', 'utf8'));
const names = ['Helix', 'AG Enterprise', 'TanStack', 'React Data Grid'];
const sizes = new Set(runs.map(r => r.size));
assert(sizes.size && runs.every(r => !r.error && names.includes(r.engine)), 'Incomplete trial');
console.log('| Rows | Grid | Mount (ms) | Sort (ms) | Filter (ms) |');
console.log('| ---: | --- | ---: | ---: | ---: |');
for (const size of sizes) {
  const sample = runs.filter(r => r.size === size);
  assert.equal(new Set(sample.map(r => r.matches)).size, 1, 'Different filtered counts');
  for (const engine of names) {
    const rows = sample.filter(r => r.engine === engine);
    assert.deepEqual(rows.map(r => r.round), [1, 2, 3], 'Expected three rounds per grid');
    const times = ['mountMs', 'sortMs', 'filterMs'].map(key => {
      const values = rows.map(r => r[key]);
      assert(values.every(Number.isFinite), 'Missing measurement: ' + key);
      return values.sort((a,b) => a-b)[1].toFixed(1);
    });
    const label = { 'AG Enterprise': 'AG Grid Enterprise', TanStack: 'TanStack Table + Virtual' }[engine] ?? engine;
    console.log('|', [size.toLocaleString('en-US'), label, ...times].join(' | '), '|');
  }
}
