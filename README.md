# nepal_geo

Offline Nepal place lookup in two packages with the same API and the same results:

- [`js/`](js/): npm package `nepal_geo` (ESM, zero dependencies, Node 18+ and browsers)
- [`dart/`](dart/): Flutter package `nepal_geo` (assets, no dependencies beyond Flutter)

There are eight tool-style calls: `locate`, `search`, `get`, `parent`, `children`, `neighbors`, `outline`, `within`. See each package's README.

## Layout

| Path | What |
|---|---|
| `tools/` | export from the local PostGIS service, bundle builder, fixtures, package sync |
| `data/` | generated bundle: `index.json` (names, hierarchy, postal codes, areas, neighbours) and `geo/*.bin` (one file per province and per district; shared-arc geometry, lossless on a 1e-5° grid) |
| `fixtures/` | `points.json` (8,500 ground-truth points from full-resolution PostGIS), `cases.json` (API cases), `golden.json` (JS answers that Dart must match exactly) |

## Rebuild

The PostGIS database must be running (`docker compose up -d db` in the source service).

```sh
node tools/build.mjs --export     # SQL export -> data/
node tools/fixtures.mjs --export  # ground truth -> fixtures/points.json
node tools/sync.mjs               # data -> js/data, dart/data; tool schemas
node tools/golden.mjs             # fixtures/golden.json from the JS package
(cd js && npm test)
(cd dart && flutter test)
```

## Results (2026-12-08)

Agreement with PostGIS `ST_Covers` on full-resolution geometry, over 8,500 points: 6,000 random points in Nepal, 2,000 points 2–60 m from a ward or municipality border, and 500 points outside Nepal. JS and Dart give identical results.

| Level | Random | Near borders | All |
|---|---|---|---|
| inside / outside Nepal | 100% | 100% | 100% (8500/8500) |
| province | 100% | 100% | 100% |
| district | 100% | 100% | 100% |
| municipality | 100% | 99.95% | 99.99% (7978/7979) |
| ward | 100% | 99.60% | 99.90% (7971/7979) |

All 9 disagreements are within about 3 m of a border, which is the limit of the 1e-5° grid. Every one of them is flagged `near-border` or `approximate`; none is reported as `exact`.

Speed (Node 22 / Dart VM on this machine): a warm `locate` takes 0.18–0.24 ms. Loading the index takes about 80 ms in Node (once). Loading a district file takes about 3 ms (once each). `search` takes 0.5 ms.

Size: data 5.6 MB (index 262 KB, or 86 KB gzipped; geometry 5.4 MB). The npm tarball is 5.0 MB (5.8 MB unpacked) and the pub archive 4 MB.

MIT © Roshan Bhusal. Data credits are in [NOTICE](NOTICE).
