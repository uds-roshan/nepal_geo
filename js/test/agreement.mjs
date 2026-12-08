// Runs every fixture point through locate() and reports agreement with PostGIS per level.
// Usage: node test/agreement.mjs [--json]
import { readFileSync } from 'node:fs';
import { createNepalGeo } from '../src/index.js';

export async function agreement(geo = createNepalGeo()) {
  const points = JSON.parse(readFileSync(new URL('../../fixtures/points.json', import.meta.url), 'utf8'));
  await geo.ready();
  const levels = ['found', 'province', 'district', 'municipality', 'ward'];
  const stats = {};
  for (const kind of ['all', 'random', 'border', 'outside']) stats[kind] = Object.fromEntries(levels.map((l) => [l, [0, 0]]));
  const misses = [];
  // Coordinates are passed as 7-decimal strings so trailing zeros keep their precision.
  const run = async (count) => {
    for (const p of points) {
      const r = await geo.locate({ lat: p.lat.toFixed(7), lon: p.lon.toFixed(7) });
      if (!count) continue;
      const expectWard = p.ward && p.municipality && p.ward.startsWith(p.municipality + '-') ? p.ward : null;
      const want = { found: !!p.district, province: p.province, district: p.district, municipality: p.municipality, ward: expectWard };
      const got = { found: !!r.found, province: r.province?.id ?? null, district: r.district?.id ?? null, municipality: r.municipality?.id ?? null, ward: r.ward?.id ?? null };
      for (const l of levels) {
        if (l !== 'found' && !want.found) continue;
        for (const k of ['all', p.kind]) { stats[k][l][1]++; if (want[l] === got[l]) stats[k][l][0]++; }
        if (want[l] !== got[l]) misses.push({ level: l, kind: p.kind, lat: p.lat, lon: p.lon, want: want[l], got: got[l], ward_edge_m: p.ward_edge_m, confidence: r.confidence });
      }
    }
  };
  let t = performance.now();
  await run(true); // cold: loads every district file
  const coldMs = performance.now() - t;
  t = performance.now();
  await run(false);
  const warmMs = (performance.now() - t) / points.length;
  const pct = (s) => Object.fromEntries(Object.entries(s).map(([l, [ok, n]]) => [l, n ? `${((100 * ok) / n).toFixed(2)}% (${ok}/${n})` : '-']));
  return { points: points.length, agreement: Object.fromEntries(Object.entries(stats).map(([k, s]) => [k, pct(s)])), cold_total_ms: Math.round(coldMs), warm_ms_per_locate: Number(warmMs.toFixed(4)), misses, stats };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = await agreement();
  const { misses, stats, ...rest } = r;
  console.log(JSON.stringify(rest, null, 1));
  console.log('misses:', misses.length);
  for (const m of misses.slice(0, 30)) console.log(JSON.stringify(m));
}
