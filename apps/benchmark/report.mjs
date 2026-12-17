import {readFileSync} from 'node:fs';

const {runs, cpu, ram, chrome, date} = JSON.parse(readFileSync(process.argv[2] ?? 'results.json'));
if (runs.some(r=>r.error)) throw Error('Incomplete runs, see raw results');
console.log('# Local grid comparison\n');
console.log(date.slice(0,10), '·',cpu,'·',ram/2**30,'GiB · Chrome',chrome,'· AG Grid Enterprise 37.0.0 · React 19.3.1\n');
console.log('| Rows | Grid | Runs | Mount ms | Sort ms | Filter ms | Main thread ms | JS heap MiB | rAF/s |');
console.log('| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
for (const n of new Set(runs.map(r=>r.size))) {
  const group = runs.filter(r=>r.size===n);
  if (new Set(group.map(r=>r.matches)).size!==1) throw Error('Different filtered counts');
  const engines = ['Helix','AG Enterprise'].map(engine=>group.filter(r=>r.engine===engine));
  if (!engines[0].length || engines[0].length!==engines[1].length) throw Error('Unpaired runs');
  for (const rows of engines) {
    const median = key => {
      const v=rows.map(r=>r[key]).sort((a,b)=>a-b);
      if(!v.every(Number.isFinite)) throw Error('Missing measurement: '+key);
      return ((v[Math.floor(v.length/2)] + v[Math.floor((v.length-1)/2)])/2).toFixed(1);
    };
    console.log('|', [n.toLocaleString('en-US'),rows[0].engine,rows.length,
      ...['mountMs','sortMs','filterMs','taskMs','heapMiB','fps'].map(median)].join(' | '),'|');
  }
}
console.log('\nMedians of independent runs. See [method and limits](./README.md) and [raw measurements](./results.json).');
