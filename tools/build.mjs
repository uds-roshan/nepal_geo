// Builds the offline data bundle in data/ from the PostGIS export cached in tools/.cache/.
//   node tools/build.mjs [--export]   (--export re-runs tools/areas.sql and tools/geometry.sql via tools/pg.sh)
//
// Outputs:
//   data/index.json      names, hierarchy, type, postal code, area, neighbours for all 7,557 areas
//   data/geo/NPxx.bin    province outline
//   data/geo/NPxxyy.bin  district outline + its municipalities + their wards
// Geometry is full resolution (1e-5 degree grid, no simplification) stored as shared arcs: a border
// shared by two areas is stored once. See js/src/decode.js for the byte layout.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeGeometry } from '../js/src/decode.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cache = join(root, 'tools/.cache');
mkdirSync(cache, { recursive: true });

if (process.argv.includes('--export')) {
  for (const [sql, out] of [['areas.sql', 'areas.jsonl'], ['geometry.sql', 'geom.tsv']]) {
    const res = execFileSync(join(root, 'tools/pg.sh'), { input: readFileSync(join(root, 'tools', sql)), maxBuffer: 1 << 30 });
    writeFileSync(join(cache, out), res);
  }
}

const LEVELS = { province: 0, district: 1, local_level: 2, ward: 3 };
const TYPES = ['Metropolitan City', 'Sub-Metropolitan City', 'Municipality', 'Rural Municipality'];
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const rows = readFileSync(join(cache, 'areas.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
rows.sort((a, b) => LEVELS[a.level] - LEVELS[b.level] || byId(a, b));
const level = (l) => rows.filter((r) => r.level === l);
const provinces = level('province'), districts = level('district'), munis = level('local_level'), wards = level('ward');
const pos = new Map();
for (const list of [provinces, districts, munis, wards]) list.forEach((r, i) => pos.set(r.id, i));
const muniById = new Map(munis.map((m) => [m.id, m]));

// The packages derive ward names and ward postal codes; make sure that is exact.
for (const w of wards) {
  const m = muniById.get(w.id.split('-')[0]);
  if (w.postal !== m.postal + String(w.ward).padStart(2, '0')) throw new Error(`ward postal not derivable: ${w.id}`);
  if (w.name_en !== `${m.name_en} Ward ${w.ward}`) throw new Error(`ward name not derivable: ${w.id}`);
}

// ---------- geometry ----------
const geomOf = new Map();
for (const line of readFileSync(join(cache, 'geom.tsv'), 'utf8').trim().split('\n')) {
  const sep = line.indexOf('|');
  geomOf.set(line.slice(0, sep), JSON.parse(line.slice(sep + 1)));
}
// polygons -> rings -> [[x, y], ...] closed, integer 1e-5 degrees, no repeated points
const ringsOf = (id) => {
  const g = geomOf.get(id);
  if (!g) throw new Error(`no geometry for ${id}`);
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  return polys.map((poly) => poly.map((ring) => {
    const out = [];
    for (const [lon, lat] of ring) {
      const x = Math.round(lon * 1e5), y = Math.round(lat * 1e5);
      const last = out[out.length - 1];
      if (!last || last[0] !== x || last[1] !== y) out.push([x, y]);
    }
    const f = out[0], l = out[out.length - 1];
    if (f[0] !== l[0] || f[1] !== l[1]) out.push([f[0], f[1]]);
    return out;
  }).filter((r) => r.length >= 4)).filter((p) => p.length);
};

class Writer {
  constructor() { this.buf = []; }
  uint(n) { if (n < 0 || !Number.isInteger(n)) throw new Error(`bad uint ${n}`); while (n >= 128) { this.buf.push((n % 128) | 128); n = Math.floor(n / 128); } this.buf.push(n); }
  int(n) { this.uint(n < 0 ? -n * 2 - 1 : n * 2); }
  bytes() { return Buffer.from(this.buf); }
}

// Build shared arcs for a set of areas: rings are cut wherever the set of rings using an edge changes.
function encodeFile(ids, labels) {
  const areas = ids.map((id) => ({ id, polys: ringsOf(id) }));
  const allRings = [];
  for (const a of areas) for (const p of a.polys) for (const r of p) allRings.push(r);
  const ek = (a, b) => (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]) ? `${a[0]},${a[1]},${b[0]},${b[1]}` : `${b[0]},${b[1]},${a[0]},${a[1]}`);
  const users = new Map();
  allRings.forEach((r, ri) => {
    for (let i = 0; i + 1 < r.length; i++) {
      const k = ek(r[i], r[i + 1]);
      const u = users.get(k);
      if (!u) users.set(k, [ri]); else if (u[u.length - 1] !== ri) u.push(ri);
    }
  });
  const sig = (a, b) => users.get(ek(a, b)).join(' ');

  const arcs = [], arcKey = new Map();
  const ptsKey = (pts) => pts.map((p) => `${p[0]},${p[1]}`).join(';');
  const addArc = (pts, closed) => {
    if (closed) {
      // junction-free closed ring: canonical start = smallest point, try both directions
      const open = pts.slice(0, -1);
      const rot = (list) => {
        let m = 0;
        for (let i = 1; i < list.length; i++) if (list[i][0] < list[m][0] || (list[i][0] === list[m][0] && list[i][1] < list[m][1])) m = i;
        const r = list.slice(m).concat(list.slice(0, m)); r.push(r[0]); return r;
      };
      const fwd = rot(open), rev = rot(open.slice().reverse());
      const kf = ptsKey(fwd), kr = ptsKey(rev);
      if (arcKey.has(kf)) return arcKey.get(kf);
      if (arcKey.has(kr)) return -arcKey.get(kr) - 1;
      arcs.push(fwd); arcKey.set(kf, arcs.length - 1); return arcs.length - 1;
    }
    const kf = ptsKey(pts);
    if (arcKey.has(kf)) return arcKey.get(kf);
    const kr = ptsKey(pts.slice().reverse());
    if (arcKey.has(kr)) return -arcKey.get(kr) - 1;
    arcs.push(pts); arcKey.set(kf, arcs.length - 1); return arcs.length - 1;
  };
  const ringRefs = (r) => {
    const n = r.length - 1; // r[n] == r[0]
    const junction = [];
    for (let i = 0; i < n; i++) {
      const prev = r[(i - 1 + n) % n];
      if (sig(prev, r[i]) !== sig(r[i], r[i + 1])) junction.push(i);
    }
    if (!junction.length) return [addArc(r, true)];
    const refs = [];
    for (let j = 0; j < junction.length; j++) {
      const a = junction[j], b = junction[(j + 1) % junction.length];
      const pts = [];
      for (let i = a; ; i = (i + 1) % n) { pts.push(r[i]); if (i === b && pts.length > 1) break; }
      refs.push(addArc(pts, false));
    }
    return refs;
  };
  const encoded = areas.map((a) => ({ id: a.id, polys: a.polys.map((p) => p.map(ringRefs)) }));

  const w = new Writer();
  for (const c of 'NPG1') w.buf.push(c.charCodeAt(0));
  w.uint(arcs.length);
  let sx = 0, sy = 0;
  for (const arc of arcs) {
    w.uint(arc.length);
    w.int(arc[0][0] - sx); w.int(arc[0][1] - sy);
    sx = arc[0][0]; sy = arc[0][1];
    for (let i = 1; i < arc.length; i++) { w.int(arc[i][0] - arc[i - 1][0]); w.int(arc[i][1] - arc[i - 1][1]); }
  }
  w.uint(encoded.length);
  let lx = 0, ly = 0, prevRef = 0;
  for (const a of encoded) {
    w.uint(a.id.length);
    for (const c of a.id) w.buf.push(c.charCodeAt(0));
    const [x, y] = labels.get(a.id);
    w.int(x - lx); w.int(y - ly); lx = x; ly = y;
    w.uint(a.polys.length);
    for (const p of a.polys) {
      w.uint(p.length);
      for (const refs of p) { w.uint(refs.length); for (const r of refs) { w.int(r - prevRef); prevRef = r; } }
    }
  }
  const bytes = w.bytes();

  // Verify the round trip is lossless (same rings up to rotation).
  const back = decodeGeometry(bytes);
  for (const a of areas) {
    const got = back.get(a.id).polygons;
    a.polys.forEach((p, pi) => p.forEach((ring, ri) => {
      const g = got[pi][ri];
      const want = ring.slice(0, -1).map((q) => `${q[0]},${q[1]}`);
      const have = [];
      for (let i = 0; i + 2 < g.length; i += 2) have.push(`${g[i]},${g[i + 1]}`);
      if (g[0] !== g[g.length - 2] || g[1] !== g[g.length - 1]) throw new Error(`ring not closed ${a.id}`);
      const start = have.indexOf(want[0]);
      if (want.length !== have.length || start < 0 || want.some((v, i) => have[(start + i) % have.length] !== v)) throw new Error(`round trip mismatch ${a.id}`);
    }));
  }
  let bbox = [Infinity, Infinity, -Infinity, -Infinity];
  for (const v of back.values()) bbox = [Math.min(bbox[0], v.bbox[0]), Math.min(bbox[1], v.bbox[1]), Math.max(bbox[2], v.bbox[2]), Math.max(bbox[3], v.bbox[3])];
  return { bytes, bbox };
}

const labels = new Map(rows.map((r) => [r.id, r.label]));
const outDir = join(root, 'data');
rmSync(outDir, { recursive: true, force: true });
mkdirSync(join(outDir, 'geo'), { recursive: true });
for (const p of provinces) writeFileSync(join(outDir, 'geo', `${p.id}.bin`), encodeFile([p.id], labels).bytes);
const fileBbox = new Map();
for (const d of districts) {
  const ids = [d.id];
  for (const m of munis) if (m.id.startsWith(d.id)) {
    ids.push(m.id);
    for (const w of wards) if (w.id.startsWith(m.id + '-')) ids.push(w.id);
  }
  const { bytes, bbox } = encodeFile(ids, labels);
  writeFileSync(join(outDir, 'geo', `${d.id}.bin`), bytes);
  fileBbox.set(d.id, bbox);
}

// ---------- index ----------
// Neighbours are positions within the same level, stored as offsets from the area's own position.
const nb = (r) => r.neighbors.map((n) => pos.get(n) - pos.get(r.id));
const area = (r) => Number(r.area_km2);
const index = {
  format: 1,
  types: TYPES,
  // [id, name, name_ne, area_km2, neighbours]
  provinces: provinces.map((r) => [r.id, r.name_en, r.name_ne, area(r), nb(r)]),
  // [id, name, name_ne, area_km2, neighbours, geometry-file bbox]
  districts: districts.map((r) => [r.id, r.name_en, r.name_ne, area(r), nb(r), fileBbox.get(r.id)]),
  // [id, name, name_ne, type, postal_code, area_km2, neighbours, official ward count, wards]
  // wards: [ward_number, area_km2, neighbours]
  municipalities: munis.map((r) => [r.id, r.name_en, r.name_ne, TYPES.indexOf(r.type), r.postal, area(r), nb(r), r.expected_wards,
    wards.filter((w) => w.id.startsWith(r.id + '-')).map((w) => [w.ward, area(w), nb(w)])]),
};
writeFileSync(join(outDir, 'index.json'), JSON.stringify(index));

// ---------- report ----------
const sizes = (p) => { const b = readFileSync(p); return [b.length, gzipSync(b, { level: 9 }).length]; };
const [ir, ig] = sizes(join(outDir, 'index.json'));
let raw = 0, gz = 0;
const geoFiles = readdirSync(join(outDir, 'geo'));
for (const f of geoFiles) { const [a, b] = sizes(join(outDir, 'geo', f)); raw += a; gz += b; }
const mb = (n) => (n / 1048576).toFixed(2) + ' MB';
console.log(`index.json ${(ir / 1024).toFixed(0)} KB raw, ${(ig / 1024).toFixed(0)} KB gz`);
console.log(`geo/ ${geoFiles.length} files ${mb(raw)} raw, ${mb(gz)} gz`);
