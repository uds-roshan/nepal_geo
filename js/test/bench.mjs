// Timing: index load, district file load, warm locate, search.
import { readFileSync } from 'node:fs';
import { createNepalGeo } from '../src/index.js';

const points = JSON.parse(readFileSync(new URL('../../fixtures/points.json', import.meta.url), 'utf8')).filter((p) => p.district);
const geo = createNepalGeo();
let t = performance.now();
await geo.ready();
const indexMs = performance.now() - t;
t = performance.now();
for (const d of geo.districts) await geo._file(d.id);
const fileMs = (performance.now() - t) / geo.districts.length;
const N = 20000;
t = performance.now();
for (let i = 0; i < N; i++) { const p = points[i % points.length]; await geo.locate({ lat: p.lat, lon: p.lon }); }
const locateMs = (performance.now() - t) / N;
const queries = ['sandikharka', 'Sandhikharka 4', 'kathmandu', 'pokhra', 'सन्धिखर्क', '50504', 'bhaktpur', 'Janakpur'];
t = performance.now();
for (let i = 0; i < 2000; i++) await geo.search({ query: queries[i % queries.length] });
const searchMs = (performance.now() - t) / 2000;
const mem = process.memoryUsage();
console.log(JSON.stringify({ index_load_ms: +indexMs.toFixed(1), district_file_load_ms_avg: +fileMs.toFixed(2), locate_ms_warm: +locateMs.toFixed(4), search_ms: +searchMs.toFixed(3), heap_mb_all_loaded: +(mem.heapUsed / 1048576).toFixed(0), rss_mb: +(mem.rss / 1048576).toFixed(0) }));
