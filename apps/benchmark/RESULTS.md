# Local grid comparison

2026-12-18 · Apple M1 · 8 GiB · Chrome 159.0.8154.108 · AG Grid Enterprise 37.0.0 · React 19.3.1

| Rows | Grid | Runs | Mount ms | Sort ms | Filter ms | Main thread ms | JS heap MiB | rAF/s |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100,000 | Helix | 3 | 53.9 | 65.2 | 65.9 | 445.3 | 13.3 | 30.0 |
| 100,000 | AG Enterprise | 3 | 111.2 | 183.0 | 65.0 | 671.8 | 37.7 | 30.0 |
| 1,000,000 | Helix | 3 | 49.2 | 66.1 | 65.2 | 404.1 | 57.9 | 30.0 |
| 1,000,000 | AG Enterprise | 3 | 436.0 | 2712.9 | 453.5 | 4008.8 | 263.6 | 30.0 |
| 5,000,000 | Helix | 3 | 65.1 | 261.1 | 83.3 | 746.4 | 256.3 | 30.0 |
| 5,000,000 | AG Enterprise | 3 | 2726.8 | 18056.0 | 3646.9 | 24737.1 | 1267.2 | 30.0 |

Medians of independent runs. See [method and limits](./README.md) and [raw measurements](./results.json).
