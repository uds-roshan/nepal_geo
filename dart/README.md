# nepal_geo

Offline place lookup for Nepal, for Flutter: turn a point into its ward, municipality, district and province (with postal codes), search places by name in English or Nepali, and get outlines, neighbours and point-in-area checks. It covers all 7 provinces, 77 districts, 753 municipalities and 6,720 wards.

- Fully offline: the data ships as package assets (5.6 MB). Only the files a call needs are read.
- No dependencies beyond Flutter. A warm lookup takes about 0.2 ms.
- Eight tool-style calls return plain JSON (`Map<String, dynamic>`). They give the same results as the npm package `nepal_geo`, and JSON-Schema tool definitions for AI agents are included.

```yaml
dependencies:
  nepal_geo: ^1.2.1
```

```dart
import 'package:nepal_geo/nepal_geo.dart';

final geo = nepalGeo; // shared instance using the bundled assets
```

## locate(lat:, lon:, accuracyM:)

```dart
await geo.locate(lat: 27.9775008, lon: 83.1766748);
```
```json
{
  "found": true,
  "label": "Sandhikharka-4, Arghakhanchi, Lumbini",
  "label_ne": "सन्धिखर्क-४, अर्घाखाँची, लुम्बिनी",
  "ward": { "id": "NP0550302-04", "number": 4, "name": "Sandhikharka-4", "postal_code": "5050404" },
  "municipality": { "id": "NP0550302", "name": "Sandhikharka", "type": "Municipality", "postal_code": "50504" },
  "district": { "id": "NP0550", "name": "Arghakhanchi" },
  "province": { "id": "NP05", "name": "Lumbini" },
  "border_distance_m": 702.8,
  "confidence": "exact"
}
```

The result takes the precision of your input into account. `27.98, 83.18` is only good to about ±550 m, so you get `municipality: Sandhikharka`, `ward: null` and `possible_wards: [Sandhikharka-4, Sandhikharka-12]` with `confidence: "approximate"`. Pass `accuracyM` (for example a GPS fix's accuracy) to set the uncertainty yourself. `confidence` is `"near-border"` when the point is less than 25 m from a border. Swapped lat/lon are fixed and flagged with `"swapped": true`. Points outside Nepal return `{"found": false, "reason": "outside_nepal"}`.

## search(query:, level:, limit:)

```dart
await geo.search(query: 'sandikharka');    // typo
await geo.search(query: 'Sandhikharka 4'); // ward; "Sandhikharka-4" and "सन्धिखर्क-४" work too
await geo.search(query: '50504');          // postal code
```
```json
{ "query": "sandikharka", "count": 1, "results": [
  { "id": "NP0550302", "level": "municipality", "name": "Sandhikharka", "name_ne": "सन्धिखर्क", "label": "Sandhikharka, Arghakhanchi, Lumbini" } ] }
```

## get(id:)

```dart
await geo.get(id: 'NP0550302');
```
```json
{ "id": "NP0550302", "level": "municipality", "name": "Sandhikharka", "name_ne": "सन्धिखर्क", "type": "Municipality",
  "postal_code": "50504", "area_km2": 129.42, "wards": 12, "label": "Sandhikharka, Arghakhanchi, Lumbini",
  "label_ne": "सन्धिखर्क, अर्घाखाँची, लुम्बिनी",
  "parents": { "district": { "id": "NP0550", "name": "Arghakhanchi", "name_ne": "अर्घाखाँची" },
               "province": { "id": "NP05", "name": "Lumbini", "name_ne": "लुम्बिनी" } } }
```

IDs: province `NP05`, district `NP0550`, municipality `NP0550302`, ward `NP0550302-04`.

## parent(id:)

```dart
await geo.parent(id: 'NP0550302-04');
```
```json
{ "id": "NP0550302", "level": "municipality", "name": "Sandhikharka", "name_ne": "सन्धिखर्क", "label": "Sandhikharka, Arghakhanchi, Lumbini" }
```

## children(id:)

```dart
await geo.children(id: 'NP0550302');
```
```json
{ "id": "NP0550302", "count": 12, "children": [
  { "id": "NP0550302-01", "level": "ward", "name": "Sandhikharka-1", "name_ne": "सन्धिखर्क-१", "label": "Sandhikharka-1, Arghakhanchi, Lumbini" },
  "… wards 2 to 12, in number order" ] }
```

## neighbors(id:)

Areas of the same level that share a border. Wards can neighbour wards of other municipalities.

```dart
final r = await geo.neighbors(id: 'NP0550302-04');
// names: Sandhikharka-1, Sandhikharka-5, Sandhikharka-6, Sandhikharka-12, Chhatradev-6, Panini-7
```

## outline(id:)

```dart
await geo.outline(id: 'NP0550302-04');
```
```json
{ "type": "Feature", "id": "NP0550302-04", "bbox": [83.15667, 27.94783, 83.20201, 27.99238],
  "properties": { "id": "NP0550302-04", "level": "ward", "name": "Sandhikharka-4", "name_ne": "सन्धिखर्क-४",
                  "label": "Sandhikharka-4, Arghakhanchi, Lumbini", "label_point": [83.17246, 27.97243] },
  "geometry": { "type": "MultiPolygon", "coordinates": [[[[83.20197, 27.97941], "… 431 more points"]]] } }
```

## within(id:, points:)

```dart
await geo.within(id: 'NP0550302', points: [
  {'id': 'a', 'lat': 27.9775008, 'lon': 83.1766748},
  {'id': 'b', 'lat': 27.7172, 'lon': 85.324},
]);
```
```json
{ "id": "NP0550302", "inside": ["a"], "outside": ["b"] }
```

A point exactly on a border shared by two areas counts for only one of them.

## For AI agents

```dart
nepalGeoTools;                                         // [{name, description, input_schema}, …]
await geo.call('locate', {'lat': 27.7172, 'lon': 85.324});
```

## Without Flutter, or with your own files

`package:nepal_geo/engine.dart` has no Flutter dependency, and `package:nepal_geo/io.dart` reads the files from disk:

```dart
import 'package:nepal_geo/io.dart';
final geo = nepalGeoFromDirectory('path/to/nepal_geo/data');
```

`NepalGeo(loader: (path) async => ...)` accepts any loader that returns the bytes of `index.json` or `geo/<id>.bin`.

## Notes

- Province, district and municipality borders are official. **Ward lines are community data, not legal records.** For about 1 point in 10 they disagree with the municipality border (about 4%) or leave a gap (about 6%). In those cases `locate` returns `ward: null` with `possible_wards` or `nearest_ward` and a `note`; it does not guess.
- Coordinates are WGS84 and stored on a 0.00001° grid (about 1 m).

MIT © Roshan Bhusal. Data credits are in [NOTICE](NOTICE).
