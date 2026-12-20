# Browser benchmark

[Median results](./RESULTS.md) · [Raw samples](./results.json)

This private app compares production React grids on the same deterministic, flat data. AG Grid Enterprise is only a local benchmark dependency. Its evaluation behavior and licensing checks remain enabled. Do not deploy this app as the demo.

## Four-library comparison

From the repository root, with Google Chrome installed:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --filter grid-benchmark compare:libraries
SIZES=1000000,5000000 RESULTS=libraries-large.json pnpm --filter grid-benchmark compare:libraries
node apps/benchmark/libraries.mjs apps/benchmark/libraries.json apps/benchmark/libraries-large.json
```

The first comparison writes [10,000 and 100,000 rows](./libraries.json). The second writes [1 million and 5 million rows](./libraries-large.json). The final command combines both files into the README table. Each sample uses a fresh headless Chrome process. The grid order reverses in round two.

The large run can put significant pressure on memory. A 120-second watchdog closes the browser if an entire trial stalls, including data preparation and garbage collection. The in-page display check also has a 15-second polling limit once the main thread can respond. The runner records the failed stage and continues with the next sample. If any trial failed, the comparison command exits nonzero after saving the data. Run the report separately in that case.

The report expects three rounds for every grid at each size and checks that all completed filters agree. Each operation needs three valid samples for a median. A dash means at least one sample is missing. Earlier operations can still have valid timings if a later stage failed.

The four grids share the data generator, viewport, row and header heights, and the mount, sort and filter checks described below. All JavaScript and CSS load before timing. This run stops after filtering, so the raw task durations exclude scrolling. Do not combine these measurements with the separate large-data run.

- Helix and AG Grid Enterprise use their React components and built-in sort and filter APIs.
- TanStack Table 8.21.3 supplies the row models. TanStack Virtual 3.15.4 renders a window with eight rows of overscan. The minimal React view uses CSS grid and plain numeric cells.
- React Data Grid 7.0.0-beta.59 uses its default virtualization settings. The application supplies the rows. The timed operations include copying and numerically sorting the array, then filtering the sorted array with JavaScript.

See [the React adapters](./adapters.jsx) and [shared checks](./grid.jsx). The rendered controls and styling differ across libraries. The numbers describe these integrations and include React rendering and frame scheduling.

## Large-data comparison with AG Grid Enterprise

From the repository root with Google Chrome installed, run the following commands.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --filter grid-benchmark compare
cd apps/benchmark
node report.mjs results.json --charts > RESULTS.md
```

The default run launches a new headless Chrome for each sample and takes three samples per engine per size. The order reverses each round. Set `SIZES=100000 REPEATS=1` before the comparison command for a quick check. Results overwrite `results.json`. The largest dataset requires substantial RAM.

### What is timed

- Both libraries are in the same Vite bundle. Scripts load and six numeric fields per row are generated before timing. There is no network or backend in the test.
- Each grid occupies 1,200 × 720 pixels, with 36px rows, a 40px header and eight rows of overscan. Row animations are off. Both grids receive the entire data array.
- Mount waits for the correct row count and a rendered cell. Sort orders all rows by descending numeric score, checking the maximum in both the model and DOM. Filtering then keeps scores of at least 90,000 and checks the exact count against the generator. Each timing includes one more animation frame after its check. These are end-to-end latencies, including frame scheduling.
- Scroll moves two logical rows per animation frame for 90 frames and checks that row 180 is rendered. Helix compresses scroll offsets above 15 million pixels. The reported frame rate measures animation callbacks, not a count of fully painted frames.
- Main thread milliseconds are the change in Chrome DevTools Performance.TaskDuration across mount, sort, filter and scroll. This excludes the explicit garbage collections. It is not process-wide CPU usage.
- JS heap is Runtime.getHeapUsage.usedSize after forced collection, including input rows and the shared bundle. It excludes external backing stores such as typed array buffers and is not process RAM. Helix uses typed arrays extensively.

These results describe one local numeric workload. They do not measure bundle startup, network paging, text sorting, custom components, grouping, charts, editing, accessibility or support quality.
