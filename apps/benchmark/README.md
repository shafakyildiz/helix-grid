# Browser benchmark

[Median results](./RESULTS.md) · [Raw samples](./results.json)

This private app compares two production React grids on the same deterministic, flat data. AG Grid Enterprise is only a local benchmark dependency. Its evaluation behavior and licensing checks remain enabled. Do not deploy this app as the demo.

From the repository root with Google Chrome installed, run the following commands.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --filter grid-benchmark compare
cd apps/benchmark
node report.mjs results.json --charts > RESULTS.md
```

The default run launches a new headless Chrome for each sample and takes three samples per engine per size. The order reverses each round. Set `SIZES=100000 REPEATS=1` before the comparison command for a quick check. Results overwrite `results.json`. The largest dataset requires substantial RAM.

## What is timed

- Both libraries are in the same Vite bundle. Scripts load and six numeric fields per row are generated before timing. There is no network or backend in the test.
- Each grid occupies 1,200 × 720 pixels, with 36px rows, a 40px header and eight rows of overscan. Row animations are off. Both grids receive the entire data array.
- Mount waits for the correct row count and a rendered cell. Sort orders all rows by descending numeric score, checking the maximum in both the model and DOM. Filtering then keeps scores of at least 90,000 and checks the exact count against the generator. Each timing includes one more animation frame after its check. These are end-to-end latencies, including frame scheduling.
- Scroll moves two logical rows per animation frame for 90 frames and checks that row 180 is rendered. Helix compresses scroll offsets above 15 million pixels. The reported frame rate measures animation callbacks, not a count of fully painted frames.
- Main thread milliseconds are the change in Chrome DevTools Performance.TaskDuration across mount, sort, filter and scroll. This excludes the explicit garbage collections. It is not process-wide CPU usage.
- JS heap is Runtime.getHeapUsage.usedSize after forced collection, including input rows and the shared bundle. It excludes external backing stores such as typed array buffers and is not process RAM. Helix uses typed arrays extensively.

These results describe one local numeric workload. They do not measure bundle startup, network paging, text sorting, custom components, grouping, charts, editing, accessibility or support quality.
