# Local grid comparison

2026-12-17 · Apple M1 · 8 GiB · Chrome 159.0.8154.59 · AG Grid Enterprise 37.0.0 · React 19.3.1

| Rows | Grid | Runs | Mount ms | Sort ms | Filter ms | Main thread ms | JS heap MiB | rAF/s |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100,000 | Helix | 3 | 35.1 | 24.8 | 31.3 | 298.5 | 13.1 | 60.0 |
| 100,000 | AG Enterprise | 3 | 136.2 | 193.5 | 43.8 | 628.8 | 37.7 | 60.0 |
| 1,000,000 | Helix | 3 | 38.4 | 52.2 | 29.4 | 390.3 | 57.8 | 60.0 |
| 1,000,000 | AG Enterprise | 3 | 402.8 | 2801.1 | 429.7 | 3882.0 | 263.6 | 60.0 |
| 5,000,000 | Helix | 3 | 43.0 | 234.1 | 114.6 | 599.2 | 256.2 | 60.0 |
| 5,000,000 | AG Enterprise | 3 | 2478.7 | 19106.6 | 3932.8 | 26184.2 | 1267.2 | 60.0 |

Medians of independent runs. See [method and limits](./README.md) and [raw measurements](./results.json).
