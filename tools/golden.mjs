// Writes fixtures/golden.json: the JS package's answers to fixtures/cases.json plus locate() for
// 1,000 fixture points. The Dart package must return exactly the same JSON.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createNepalGeo } from '../js/src/index.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const geo = createNepalGeo();
const cases = JSON.parse(readFileSync(join(root, 'fixtures/cases.json'), 'utf8'));
const points = JSON.parse(readFileSync(join(root, 'fixtures/points.json'), 'utf8'));
const out = [];
for (const [tool, args] of cases) out.push({ tool, args, result: await geo.call(tool, args) });
for (let i = 0; i < points.length; i += Math.ceil(points.length / 1000)) {
  const p = points[i];
  const args = { lat: p.lat.toFixed(7), lon: p.lon.toFixed(7) };
  out.push({ tool: 'locate', args, result: await geo.call('locate', args) });
}
writeFileSync(join(root, 'fixtures/golden.json'), JSON.stringify(out) + '\n');
console.log(`fixtures/golden.json: ${out.length} cases`);
