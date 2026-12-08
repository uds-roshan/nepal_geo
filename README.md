# nepal_geo

Offline place lookup for Nepal, for JavaScript and Flutter.

Give it a point and get back the ward, municipality, district and province, with English and Nepali names and postal codes. You can also search places by name, list children and neighbours, get GeoJSON outlines and check which points fall inside an area. Everything runs locally: the data ships inside the package and no network calls are made.

- All 7 provinces, 77 districts, 753 municipalities and 6,720 wards
- About 0.2 ms per lookup, with no dependencies
- The same API and the same results in both packages
- JSON-Schema tool definitions, ready for AI agents

| Package | Install | Docs |
|---|---|---|
| npm (Node 18+, browsers) | `npm install nepal_geo` | [js/README.md](js/README.md) |
| pub.dev (Flutter) | `flutter pub add nepal_geo` | [dart/README.md](dart/README.md) |

## Quick start

JavaScript:

```js
import { locate, search } from 'nepal_geo';

const place = await locate({ lat: 27.9775008, lon: 83.1766748 });
place.label;                  // "Sandhikharka-4, Arghakhanchi, Lumbini"
place.ward.postal_code;       // "5050404"

const hits = await search({ query: 'sandikharka' });
hits.results[0].id;           // "NP0550302"
```

Flutter:

```dart
import 'package:nepal_geo/nepal_geo.dart';

final place = await nepalGeo.locate(lat: 27.9775008, lon: 83.1766748);
print(place['label']);        // Sandhikharka-4, Arghakhanchi, Lumbini
```

## The eight calls

| Call | What it returns |
|---|---|
| `locate({lat, lon, accuracy_m?})` | Ward, municipality, district and province of a point, plus a confidence (`exact`, `near-border` or `approximate`) |
| `search({query, level?, limit?})` | Ranked matches by English or Nepali name (typos allowed), ward ("Sandhikharka 4"), id or postal code |
| `get({id})` | Full details: names, type, postal code, area in km², ward count, parents |
| `parent({id})` | The area one level up |
| `children({id})` | The areas one level down (wards in number order) |
| `neighbors({id})` | Areas of the same level that share a border |
| `outline({id})` | GeoJSON Feature with bbox and label point |
| `within({id, points})` | Which points are inside an area and which are outside |

IDs look like `NP05` (province), `NP0550` (district), `NP0550302` (municipality) and `NP0550302-04` (ward).

## Accuracy

Results were checked against PostGIS `ST_Covers` on the full-resolution boundaries, using 8,500 test points:

| Level | Random points | Points near borders |
|---|---|---|
| province, district | 100% | 100% |
| municipality | 100% | 99.95% |
| ward | 100% | 99.60% |

The few disagreements are all within about 3 m of a border. `locate` flags every one of them as `near-border` or `approximate`.

Province, district and municipality borders are official. Ward lines are community data, not legal records. Where they disagree with the municipality border or leave a gap, `locate` returns `ward: null` with the possible or nearest wards; it does not guess.

## Repository layout

```
js/         npm package (source, typings, tests)
dart/       Flutter package (source, tests, example)
data/       generated data bundle shared by both packages
fixtures/   test points with PostGIS ground truth, API cases, golden answers
tools/      data export, bundle builder and fixture scripts
```

## Development

Run the tests:

```sh
cd js && npm test
cd dart && flutter test
```

Both test suites run the same `fixtures/golden.json`, so any difference between the JavaScript and Dart results fails the build.

Rebuilding the data needs a PostGIS database with the boundary tables. Point `tools/pg.sh` at it with `DATABASE_URL` (or `NEPAL_GEO_SOURCE` for a docker compose project), then run:

```sh
node tools/build.mjs --export     # export from PostGIS and build data/
node tools/fixtures.mjs --export  # regenerate the test points
node tools/sync.mjs               # copy data into js/ and dart/, write tool schemas
node tools/golden.mjs             # regenerate the golden answers from the JS package
```

Geometry is stored on a 0.00001° grid (about 1 m) in a compact binary format. Each district has one file, and a border shared by two areas is stored only once. The full bundle is 5.6 MB.

## License

MIT © Roshan Bhusal. Boundary data credits are in [NOTICE](NOTICE).
