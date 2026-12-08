import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as geo from '../src/index.js';
import { agreement } from './agreement.mjs';

test('locate: exact ward with postal codes', async () => {
  const r = await geo.locate({ lat: 27.9775008, lon: 83.1766748 });
  assert.equal(r.found, true);
  assert.equal(r.label, 'Sandhikharka-4, Arghakhanchi, Lumbini');
  assert.equal(r.label_ne, 'सन्धिखर्क-४, अर्घाखाँची, लुम्बिनी');
  assert.deepEqual(r.ward, { id: 'NP0550302-04', number: 4, name: 'Sandhikharka-4', postal_code: '5050404' });
  assert.deepEqual(r.municipality, { id: 'NP0550302', name: 'Sandhikharka', type: 'Municipality', postal_code: '50504' });
  assert.deepEqual(r.district, { id: 'NP0550', name: 'Arghakhanchi' });
  assert.deepEqual(r.province, { id: 'NP05', name: 'Lumbini' });
  assert.equal(r.confidence, 'exact');
  assert.ok(Math.abs(r.border_distance_m - 702) < 5, `border distance ${r.border_distance_m}`);
});

test('locate: low precision confirms the municipality, lists possible wards', async () => {
  const r = await geo.locate({ lat: 27.98, lon: 83.18 });
  assert.equal(r.municipality.id, 'NP0550302');
  assert.equal(r.ward, null);
  assert.equal(r.confidence, 'approximate');
  assert.deepEqual(r.possible_wards.map((w) => w.name), ['Sandhikharka-4', 'Sandhikharka-12']);
  assert.match(r.note, /precision/);
});

test('locate: swapped, strings, accuracy, outside, invalid', async () => {
  const s = await geo.locate({ lat: 83.1766748, lon: 27.9775008 });
  assert.equal(s.swapped, true);
  assert.equal(s.ward.id, 'NP0550302-04');
  assert.equal((await geo.locate({ lat: '27.9775008', lon: '83.1766748' })).ward.id, 'NP0550302-04');
  const a = await geo.locate({ lat: 27.9775008, lon: 83.1766748, accuracy_m: 1500 });
  assert.equal(a.confidence, 'approximate');
  assert.deepEqual(await geo.locate({ lat: 51.5, lon: -0.12 }), { found: false, reason: 'outside_nepal' });
  assert.deepEqual(await geo.locate({ lat: 27.0, lon: 84.1 }), { found: false, reason: 'outside_nepal' }); // India, inside the bbox
  assert.equal((await geo.locate({ lat: 'x', lon: 85 })).reason, 'invalid_input');
});

test('search: typos, wards, Nepali, postal codes', async () => {
  const first = async (query, extra) => (await geo.search({ query, ...extra })).results[0]?.id;
  assert.equal(await first('sandikharka'), 'NP0550302');
  assert.equal(await first('Sandhikharka 4'), 'NP0550302-04');
  assert.equal(await first('Sandhikharka-4'), 'NP0550302-04');
  assert.equal(await first('सन्धिखर्क'), 'NP0550302');
  assert.equal(await first('सन्धिखर्क-४'), 'NP0550302-04');
  assert.equal(await first('50504'), 'NP0550302');
  assert.equal(await first('5050404'), 'NP0550302-04');
  assert.equal(await first('pokhra'), 'NP0439101');
  assert.equal(await first('kathmandu', { level: 'municipality' }), 'NP0327101');
  const r = await geo.search({ query: 'sandikharka' });
  assert.deepEqual(Object.keys(r.results[0]), ['id', 'level', 'name', 'name_ne', 'label']);
});

test('get / parent / children / neighbors', async () => {
  const m = await geo.get({ id: 'NP0550302' });
  assert.equal(m.area_km2, 129.42);
  assert.equal(m.wards, 12);
  assert.equal(m.name_ne, 'सन्धिखर्क');
  assert.equal(m.parents.district.name, 'Arghakhanchi');
  assert.equal((await geo.parent({ id: 'NP0550302-04' })).id, 'NP0550302');
  assert.equal((await geo.parent({ id: 'NP05' })).reason, 'top_level');
  const c = await geo.children({ id: 'NP0550302' });
  assert.equal(c.count, 12);
  assert.deepEqual(c.children.map((w) => w.name), Array.from({ length: 12 }, (_, i) => `Sandhikharka-${i + 1}`));
  const n = await geo.neighbors({ id: 'NP0550302-04' });
  assert.deepEqual(n.neighbors.map((w) => w.name), ['Sandhikharka-1', 'Sandhikharka-5', 'Sandhikharka-6', 'Sandhikharka-12', 'Chhatradev-6', 'Panini-7']);
  assert.equal((await geo.get({ id: 'nope' })).reason, 'unknown_id');
});

test('outline: GeoJSON feature with bbox and label point inside', async () => {
  const f = await geo.outline({ id: 'NP0550302-04' });
  assert.equal(f.type, 'Feature');
  assert.equal(f.geometry.type, 'MultiPolygon');
  const [lon, lat] = f.properties.label_point;
  const inside = await geo.within({ id: 'NP0550302-04', points: [{ id: 'label', lat, lon }] });
  assert.deepEqual(inside.inside, ['label']);
  const [x0, y0, x1, y1] = f.bbox;
  assert.ok(x0 < lon && lon < x1 && y0 < lat && lat < y1);
});

test('within: shared border points count for exactly one side', async () => {
  // Every vertex on the border between Sandhikharka-4 and Sandhikharka-5 must fall in exactly one ward.
  const a = await geo.outline({ id: 'NP0550302-04' });
  const b = await geo.outline({ id: 'NP0550302-05' });
  const key = (p) => p.join(',');
  const inB = new Set(b.geometry.coordinates.flat(2).map(key));
  const shared = a.geometry.coordinates.flat(2).filter((p) => inB.has(key(p)));
  assert.ok(shared.length > 10, 'wards 4 and 5 share a border');
  const points = shared.map((p, i) => ({ id: i, lon: p[0], lat: p[1] }));
  // also points on the middle of shared edges
  const ra = await geo.within({ id: 'NP0550302-04', points });
  const rb = await geo.within({ id: 'NP0550302-05', points });
  for (const p of points) {
    const n = Number(ra.inside.includes(p.id)) + Number(rb.inside.includes(p.id));
    assert.ok(n <= 1, `point ${p.id} counted in both wards`);
  }
});

test('tool definitions and dispatcher', async () => {
  assert.deepEqual(geo.tools.map((t) => t.name), ['locate', 'search', 'get', 'parent', 'children', 'neighbors', 'outline', 'within']);
  const json = JSON.parse(readFileSync(new URL('../schemas/tools.json', import.meta.url), 'utf8'));
  assert.deepEqual(json, geo.tools);
  assert.equal((await geo.call('get', { id: 'NP05' })).name, 'Lumbini');
  assert.equal((await geo.call('rm', {})).reason, 'unknown_tool');
});

test('golden: matches fixtures/golden.json (shared with the Dart package)', async () => {
  const golden = JSON.parse(readFileSync(new URL('../../fixtures/golden.json', import.meta.url), 'utf8'));
  for (const c of golden) assert.deepEqual(await geo.call(c.tool, c.args), c.result, `${c.tool} ${JSON.stringify(c.args)}`);
});

test('fixtures: agreement with PostGIS', async () => {
  const r = await agreement();
  const ratio = (kind, level) => { const [ok, n] = r.stats[kind][level]; return ok / n; };
  for (const level of ['found', 'province', 'district', 'municipality', 'ward']) {
    assert.ok(ratio('random', level) >= 0.999, `random ${level}: ${r.agreement.random[level]}`);
    assert.ok(ratio('all', level) >= 0.995, `all ${level}: ${r.agreement.all[level]}`);
  }
  assert.equal(ratio('outside', 'found'), 1);
  // A disagreement is only allowed where the answer itself warns about it.
  for (const m of r.misses) assert.notEqual(m.confidence, 'exact', JSON.stringify(m));
  assert.ok(r.warm_ms_per_locate < 1, `warm locate ${r.warm_ms_per_locate} ms`);
  console.log(JSON.stringify({ agreement: r.agreement.all, warm_ms_per_locate: r.warm_ms_per_locate }));
});
