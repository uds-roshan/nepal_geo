# nepal_geo

Offline place lookup for Nepal: turn a point into its ward, municipality, district and province (with postal codes), search places by name in English or Nepali, and get outlines, neighbours and point-in-area checks. It covers all 7 provinces, 77 districts, 753 municipalities and 6,720 wards.

- Fully offline: the data ships inside the package (index 86 KB gzipped, plus one 17–115 KB geometry file per district, loaded on first use).
- Zero dependencies. ESM, works in Node 18+ and browsers. TypeScript types are included.
- A warm lookup takes about 0.2 ms.
- Eight tool-style calls. Each takes one object and returns plain JSON. JSON-Schema tool definitions for AI agents are included.

```sh
npm install nepal_geo
```

```js
import { locate, search, get, parent, children, neighbors, outline, within } from 'nepal_geo';
```

## locate({ lat, lon, accuracy_m? })

```js
await locate({ lat: 27.9775008, lon: 83.1766748 });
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

The result takes the precision of your input into account. `27.98, 83.18` is only good to about ±550 m, so you get `municipality: Sandhikharka`, `ward: null` and `possible_wards: [Sandhikharka-4, Sandhikharka-12]` with `confidence: "approximate"`. Pass `accuracy_m` to set the uncertainty yourself. `confidence` is `"near-border"` when the point is less than 25 m from a border. Swapped lat/lon are fixed and flagged with `"swapped": true`. Points outside Nepal return `{ "found": false, "reason": "outside_nepal" }`.

## search({ query, level?, limit? })

```js
await search({ query: 'sandikharka' });   // typo
await search({ query: 'Sandhikharka 4' }); // ward; "Sandhikharka-4" and "सन्धिखर्क-४" work too
await search({ query: '50504' });          // postal code
```
```json
{ "query": "sandikharka", "count": 1, "results": [
  { "id": "NP0550302", "level": "municipality", "name": "Sandhikharka", "name_ne": "सन्धिखर्क", "label": "Sandhikharka, Arghakhanchi, Lumbini" } ] }
```

## get({ id })

```js
await get({ id: 'NP0550302' });
```
```json
{ "id": "NP0550302", "level": "municipality", "name": "Sandhikharka", "name_ne": "सन्धिखर्क", "type": "Municipality",
  "postal_code": "50504", "area_km2": 129.42, "wards": 12, "label": "Sandhikharka, Arghakhanchi, Lumbini",
  "label_ne": "सन्धिखर्क, अर्घाखाँची, लुम्बिनी",
  "parents": { "district": { "id": "NP0550", "name": "Arghakhanchi", "name_ne": "अर्घाखाँची" },
               "province": { "id": "NP05", "name": "Lumbini", "name_ne": "लुम्बिनी" } } }
```

IDs: province `NP05`, district `NP0550`, municipality `NP0550302`, ward `NP0550302-04`.

## parent({ id })

```js
await parent({ id: 'NP0550302-04' });
```
```json
{ "id": "NP0550302", "level": "municipality", "name": "Sandhikharka", "name_ne": "सन्धिखर्क", "label": "Sandhikharka, Arghakhanchi, Lumbini" }
```

## children({ id })

```js
await children({ id: 'NP0550302' });
```
```json
{ "id": "NP0550302", "count": 12, "children": [
  { "id": "NP0550302-01", "level": "ward", "name": "Sandhikharka-1", "name_ne": "सन्धिखर्क-१", "label": "Sandhikharka-1, Arghakhanchi, Lumbini" },
  "… wards 2 to 12, in number order" ] }
```

## neighbors({ id })

Areas of the same level that share a border. Wards can neighbour wards of other municipalities.

```js
(await neighbors({ id: 'NP0550302-04' })).neighbors.map((n) => n.name);
// ["Sandhikharka-1", "Sandhikharka-5", "Sandhikharka-6", "Sandhikharka-12", "Chhatradev-6", "Panini-7"]
```

## outline({ id })

```js
await outline({ id: 'NP0550302-04' });
```
```json
{ "type": "Feature", "id": "NP0550302-04", "bbox": [83.15667, 27.94783, 83.20201, 27.99238],
  "properties": { "id": "NP0550302-04", "level": "ward", "name": "Sandhikharka-4", "name_ne": "सन्धिखर्क-४",
                  "label": "Sandhikharka-4, Arghakhanchi, Lumbini", "label_point": [83.17246, 27.97243] },
  "geometry": { "type": "MultiPolygon", "coordinates": [[[[83.20197, 27.97941], "… 431 more points"]]] } }
```

## within({ id, points })

```js
await within({ id: 'NP0550302', points: [{ id: 'a', lat: 27.9775008, lon: 83.1766748 }, { id: 'b', lat: 27.7172, lon: 85.324 }] });
```
```json
{ "id": "NP0550302", "inside": ["a"], "outside": ["b"] }
```

A point exactly on a border shared by two areas counts for only one of them.

## For AI agents

```js
import { tools, call } from 'nepal_geo';   // tools: [{ name, description, input_schema }, …]
await call('locate', { lat: 27.7172, lon: 85.324 });
```

The same definitions are in `nepal_geo/tools.json`.

## Custom loading

The data files are read relative to the module (`new URL('../data/', import.meta.url)`). This works in Node and in bundlers that understand that pattern (Vite, webpack 5, esbuild with a file loader). To serve the files from somewhere else:

```js
import { createNepalGeo } from 'nepal_geo';
const geo = createNepalGeo({ load: async (path) => new Uint8Array(await (await fetch(`/static/nepal_geo/${path}`)).arrayBuffer()) });
```

## Notes

- Province, district and municipality borders are official. **Ward lines are community data, not legal records.** For about 1 point in 10 they disagree with the municipality border (about 4%) or leave a gap (about 6%). In those cases `locate` returns `ward: null` with `possible_wards` or `nearest_ward` and a `note`; it does not guess.
- Coordinates are WGS84 and stored on a 0.00001° grid (about 1 m).

MIT © Roshan Bhusal. Data credits are in [NOTICE](NOTICE).
