import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { writeFileSync } from 'node:fs';
import os from 'node:os';
const server = await preview({ preview:{host:'127.0.0.1',port:4781} });
const url = server.resolvedUrls.local[0];
const comparison = process.argv.includes('--libraries');
const defaults = comparison ? '10000,100000' : '100000,1000000,5000000';
const sizes = (process.env.SIZES ?? defaults).split(',').map(Number);
const results = { date:new Date().toISOString(), cpu:os.cpus()[0].model, ram:os.totalmem(), os:os.platform(), runs:[] };
async function trial(engine,size,round) {
  const browser = await chromium.launch({channel:'chrome', headless:true});
  const row = { engine, size, round };
  let stage = 'prepare';
  // A blocked renderer cannot run the in-page animation frame timeout.
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    browser.close().catch(() => {});
  }, 120000);
  let crashed = false;
  try {
    results.chrome = browser.version();
    const page = await browser.newPage({viewport:{width:1280,height:800}});
    page.on('crash', () => { crashed = true; });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    const cpu = async () => (await cdp.send('Performance.getMetrics')).metrics.find(m => m.name==='TaskDuration').value;
    await page.goto(url);
    await page.waitForFunction(() => window.steps);
    await page.evaluate(opts => window.steps.prepare(opts),{engine,size,comparison});
    await cdp.send('HeapProfiler.collectGarbage');
    const start = await cpu();
    const ops = ['mount','sort','filter'];
    if (!comparison) ops.push('scroll');
    for (const op of ops) {
      stage = op;
      const {ms,value} = await page.evaluate(async key => {
        const t = performance.now();
        const value = await window.steps[key]();
        return {ms:performance.now()-t,value};
      },op);
      if (op==='scroll') row.fps = value;
      else row[op+'Ms'] = ms;
      if (op==='filter') row.matches=value;
    }
    stage = 'metrics';
    row.taskMs = ((await cpu())-start)*1000;
    await cdp.send('HeapProfiler.collectGarbage');
    row.heapMiB = (await cdp.send('Runtime.getHeapUsage')).usedSize/1048576;
  } catch(e) {
    row.failedAt = stage;
    row.error = timedOut ? 'Trial exceeded 120 seconds' : crashed ? 'Page crashed' : e.message.slice(0,180);
  } finally {
    clearTimeout(timer);
    await browser.close();
    results.runs.push(row);
    console.log(row);
    writeFileSync(process.env.RESULTS ?? (comparison ? 'libraries.json' : 'results.json'),JSON.stringify(results,null,2)+'\n');
  }
}
try {
  for (const size of sizes) {
    for (let i=0;i<Number(process.env.REPEATS ?? 3);i++) {
      const engines = ['Helix','AG Enterprise'];
      if (comparison) engines.push('TanStack', 'React Data Grid');
      for (const engine of i%2 ? engines.reverse() : engines) await trial(engine,size,i+1);
    }
  }
} finally { await server.close(); }
if (results.runs.some(r=>r.error)) process.exitCode=1;
