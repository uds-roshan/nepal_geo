// Writes fixtures/points.json: test points with their true areas from full-resolution PostGIS.
//   node tools/fixtures.mjs [--export]   (--export re-runs tools/fixtures.sql; it uses fixed seeds
//   for the random points, but border/outside points use random() so a re-export changes them)
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const raw = join(root, 'tools/.cache/fixtures_raw.json');
if (process.argv.includes('--export')) {
  mkdirSync(dirname(raw), { recursive: true });
  writeFileSync(raw, execFileSync(join(root, 'tools/pg.sh'), { input: readFileSync(join(root, 'tools/fixtures.sql')), maxBuffer: 1 << 28 }));
}
// canonical ids -> package ids: NP:province:NP05 -> NP05, NP:local:NP0550302:ward:04 -> NP0550302-04
const clean = (id) => (id == null ? null : id.replace(/^NP:\w+:/, '').replace(':ward:', '-'));
const points = JSON.parse(readFileSync(raw, 'utf8')).map((p) => ({
  kind: p.kind, lat: Number(p.lat), lon: Number(p.lon),
  province: clean(p.province), district: clean(p.district), municipality: clean(p.municipality), ward: clean(p.ward),
  ward_edge_m: p.ward_edge_m == null ? null : Number(p.ward_edge_m),
}));
mkdirSync(join(root, 'fixtures'), { recursive: true });
writeFileSync(join(root, 'fixtures/points.json'), '[\n' + points.map((p) => JSON.stringify(p)).join(',\n') + '\n]\n');
console.log(`fixtures/points.json: ${points.length} points`);
