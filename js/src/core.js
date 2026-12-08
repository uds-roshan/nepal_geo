import { decodeGeometry } from './decode.js';
import { containsPoint, boxRelation, borderDistance, metresPerUnit, ringArea2, COVERS, PARTIAL } from './geometry.js';
import { searchAreas } from './search.js';

// Nepal's bounding box, with a small margin.
const NEPAL = { minLat: 26.3, maxLat: 30.5, minLon: 80.0, maxLon: 88.3 };
const NEAR_BORDER_M = 25;
const LEVELS = ['province', 'district', 'municipality', 'ward'];
const NE_DIGITS = '०१२३४५६७८९';

export const toNepaliDigits = (n) => String(n).replace(/[0-9]/g, (d) => NE_DIGITS[d]);

const fail = (reason, message) => (message ? { found: false, reason, message } : { found: false, reason });

// Digits after the decimal point, as written ("27.98" -> 2). Numbers use their shortest form.
function decimalsOf(v) {
  const s = typeof v === 'string' ? v.trim() : String(v);
  if (/e/i.test(s)) {
    const [m, e] = s.toLowerCase().split('e');
    return Math.max(0, (m.split('.')[1] || '').length - Number(e));
  }
  return (s.split('.')[1] || '').length;
}

function toNumber(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && v.trim() !== '' && /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(v.trim())) return Number(v);
  return NaN;
}

const inNepalBox = (lat, lon) => lat >= NEPAL.minLat && lat <= NEPAL.maxLat && lon >= NEPAL.minLon && lon <= NEPAL.maxLon;
const round1 = (n) => Math.round(n * 10) / 10;

export class NepalGeo {
  /** @param {{ load: (path: string) => Promise<Uint8Array>, gunzip?: (b: Uint8Array) => Promise<Uint8Array> }} options */
  constructor({ load, indexPath = 'index.json.gz', gunzip }) {
    this._load = load;
    this._indexPath = indexPath;
    this._gunzip = gunzip;
    this._ready = null;
    this._files = new Map();
  }

  // ---------- loading ----------
  ready() {
    if (!this._ready) this._ready = this._loadIndex().catch((e) => { this._ready = null; throw e; });
    return this._ready;
  }

  async _loadIndex() {
    let bytes = await this._load(this._indexPath);
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = await (this._gunzip || gunzip)(bytes);
    this._build(JSON.parse(new TextDecoder().decode(bytes)));
  }

  _build(ix) {
    const byId = new Map();
    const make = (level, fields) => { const a = { level, children: [], ...fields }; byId.set(a.id, a); return a; };
    const provinces = ix.provinces.map(([id, name, name_ne, area_km2, nb]) => make('province', { id, name, name_ne, area_km2, nb }));
    const districts = ix.districts.map(([id, name, name_ne, area_km2, nb, fileBbox]) =>
      make('district', { id, name, name_ne, area_km2, nb, fileBbox, parent: byId.get(id.slice(0, 4)) }));
    const wards = [];
    const munis = ix.municipalities.map(([id, name, name_ne, type, postal_code, area_km2, nb, officialWards, ws]) => {
      const m = make('municipality', { id, name, name_ne, type: ix.types[type], postal_code, area_km2, nb, officialWards, parent: byId.get(id.slice(0, 6)) });
      for (const [number, warea, wnb] of ws) {
        const pad = String(number).padStart(2, '0');
        const w = make('ward', {
          id: `${id}-${pad}`, number, name: `${name}-${number}`, name_ne: `${name_ne}-${toNepaliDigits(number)}`,
          postal_code: postal_code + pad, area_km2: warea, nb: wnb, parent: m,
        });
        m.children.push(w);
        wards.push(w);
      }
      return m;
    });
    const lists = [provinces, districts, munis, wards];
    for (const list of lists) list.forEach((a, i) => { a.nb = a.nb.map((d) => list[i + d]); });
    for (const list of [districts, munis]) for (const a of list) a.parent.children.push(a);
    for (const a of byId.values()) {
      a.children.sort((x, y) => (x.level === 'ward' ? x.number - y.number : byName(x, y)));
      // "Sandhikharka-4, Arghakhanchi, Lumbini": a ward name already contains its municipality.
      const chain = [];
      for (let p = a; p; p = p.parent) if (!(a.level === 'ward' && p.level === 'municipality')) chain.push(p);
      a.label = chain.map((p) => p.name).join(', ');
      a.label_ne = chain.map((p) => p.name_ne).join(', ');
    }
    this.byId = byId;
    this.lists = lists;
    this.districts = districts;
    this.byPostal = new Map();
    for (const a of [...munis, ...wards]) this.byPostal.set(a.postal_code, a);
  }

  _file(fileId) {
    let p = this._files.get(fileId);
    if (!p) {
      p = this._load(`geo/${fileId}.bin`).then(decodeGeometry);
      p.catch(() => this._files.delete(fileId));
      this._files.set(fileId, p);
    }
    return p;
  }

  async _geometry(area) {
    const file = await this._file(area.level === 'province' ? area.id : area.id.slice(0, 6));
    return file.get(area.id) || null;
  }

  _area(id) {
    if (typeof id !== 'string') return null;
    const s = id.trim().toUpperCase().replace(/^NP:\w+:/, '').replace(/:WARD:/, '-');
    return this.byId.get(s) || null;
  }

  // ---------- output shapes ----------
  _brief(a) {
    return { id: a.id, level: a.level, name: a.name, name_ne: a.name_ne, label: a.label };
  }

  // ---------- 1. locate ----------
  async locate(args = {}) {
    await this.ready();
    let lat = toNumber(args.lat), lon = toNumber(args.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return fail('invalid_input', 'lat and lon must be numbers');
    let latDec = decimalsOf(args.lat), lonDec = decimalsOf(args.lon);
    let swapped = false;
    if (!inNepalBox(lat, lon)) {
      if (!inNepalBox(lon, lat)) return fail('outside_nepal');
      [lat, lon, latDec, lonDec] = [lon, lat, lonDec, latDec];
      swapped = true;
    }
    const acc = toNumber(args.accuracy_m);
    // Uncertainty box half-size, in 1e-5 degree units.
    let hx, hy;
    if (Number.isFinite(acc) && acc > 0) {
      const [kx, ky] = metresPerUnit(lat);
      hx = acc / kx;
      hy = acc / ky;
    } else {
      hy = 0.5 * 10 ** (5 - latDec);
      hx = 0.5 * 10 ** (5 - lonDec);
    }
    const x = lon * 1e5, y = lat * 1e5;
    const box = [x - hx, y - hy, x + hx, y + hy];

    // Load the district files whose extent touches the box.
    const files = this.districts.filter((d) => {
      const b = d.fileBbox;
      return !(b[0] > box[2] || b[2] < box[0] || b[1] > box[3] || b[3] < box[1]);
    });
    const loaded = await Promise.all(files.map((d) => this._file(d.id)));

    const classify = (level) => {
      const covers = [], partial = [];
      for (const file of loaded) {
        for (const [id, g] of file) {
          const a = this.byId.get(id);
          if (a.level !== level) continue;
          const rel = boxRelation(g, box[0], box[1], box[2], box[3]);
          if (rel === COVERS) covers.push([a, g]); else if (rel === PARTIAL) partial.push([a, g]);
        }
      }
      return { covers, partial };
    };

    const D = classify('district');
    let district = D.covers.length ? D.covers[0][0] : null;
    const M = classify('municipality');
    const muni = M.covers.length ? M.covers[0][0] : null;
    if (muni) district = muni.parent;
    if (!district && !D.partial.length) return fail('outside_nepal');

    let province = district ? district.parent : null;
    let possibleProvinces = null;
    if (!province) {
      const provs = [...new Set(D.partial.map(([a]) => a.parent))];
      for (const p of provs) {
        const g = await this._geometry(p);
        const rel = boxRelation(g, box[0], box[1], box[2], box[3]);
        if (rel === COVERS) { province = p; break; }
      }
      if (!province) {
        // Box straddles the national border or a province border.
        const inside = D.partial.some(([, g]) => containsPoint(g.polygons, x, y));
        if (!inside) return fail('outside_nepal');
        possibleProvinces = provs;
      }
    }

    const W = muni && muni.children.length ? classify('ward') : { covers: [], partial: [] };
    const own = W.covers.find(([w]) => w.parent === muni);
    const ward = own ? own[0] : null, wardGeom = own ? own[1] : null;

    const result = { found: true };
    if (swapped) result.swapped = true;
    const finest = ward || muni || district || province;
    result.label = finest ? finest.label : 'Nepal';
    result.label_ne = finest ? finest.label_ne : 'नेपाल';
    result.ward = ward ? { id: ward.id, number: ward.number, name: ward.name, postal_code: ward.postal_code } : null;
    result.municipality = muni ? { id: muni.id, name: muni.name, type: muni.type, postal_code: muni.postal_code } : null;
    result.district = district ? { id: district.id, name: district.name } : null;
    result.province = province ? { id: province.id, name: province.name } : null;

    // Below the finest confirmed level, list what the uncertainty box could be.
    let confidence = 'exact';
    const notes = [];
    const possible = (key, areas, level) => {
      confidence = 'approximate';
      result[key] = areas.map((e) => e[0]).sort(level === 'ward' ? byWard(muni) : byLabel).map((a) => this._brief(a));
      notes.push(`the coordinate precision covers more than one ${level}; send more decimals or accuracy_m`);
    };
    if (ward) {
      // ward lines and municipality lines come from different surveys: measure to the nearer one
      const dist = Math.min(borderDistance(wardGeom, x, y), borderDistance(M.covers[0][1], x, y));
      result.border_distance_m = round1(dist);
      if (dist < NEAR_BORDER_M) confidence = 'near-border';
    } else if (muni && !muni.children.length) {
      notes.push('ward boundaries are not available for this municipality');
    } else if (muni && W.covers.length) {
      confidence = 'approximate';
      result.possible_wards = [...W.covers, ...W.partial].map((e) => e[0]).sort(byWard(muni)).map((a) => this._brief(a));
      notes.push('ward lines disagree with the municipality border here');
    } else if (muni && W.partial.length) {
      possible('possible_wards', W.partial, 'ward');
    } else if (muni) {
      // A gap in the ward lines: point to the nearest ward of this municipality.
      notes.push('no ward line covers this point');
      let best = null;
      for (const w of muni.children) {
        const g = await this._geometry(w);
        const d = g ? borderDistance(g, x, y) : Infinity;
        if (!best || d < best.d) best = { w, d };
      }
      if (best && best.d < Infinity) result.nearest_ward = { ...this._brief(best.w), distance_m: round1(best.d) };
    } else if (district && M.partial.length) {
      possible('possible_municipalities', M.partial, 'municipality');
    } else if (district) {
      notes.push('not inside any municipality (protected area or no local-level data)');
    } else if (province) {
      possible('possible_districts', D.partial.filter(([a]) => a.parent === province), 'district');
    } else {
      possible('possible_provinces', possibleProvinces.map((p) => [p]), 'province');
    }
    if (confidence === 'exact' && !ward && (muni || district)) {
      const dist = borderDistance(muni ? M.covers[0][1] : D.covers[0][1], x, y);
      result.border_distance_m = round1(dist);
      if (dist < NEAR_BORDER_M) confidence = 'near-border';
    }
    result.confidence = confidence;
    if (notes.length) result.note = notes.join('; ');
    return result;
  }

  // ---------- 2. search ----------
  async search(args = {}) {
    await this.ready();
    const query = typeof args.query === 'string' ? args.query : String(args.query ?? '');
    if (!query.trim()) return fail('invalid_input', 'query is required');
    if (args.level != null && !LEVELS.includes(args.level)) return fail('invalid_input', `level must be one of ${LEVELS.join(', ')}`);
    const limit = Math.max(1, Math.min(50, Math.floor(Number(args.limit) || 10)));
    const hits = searchAreas(this, query, args.level || null, limit);
    return { query, count: hits.length, results: hits.map((a) => this._brief(a)) };
  }

  // ---------- 3. get ----------
  async get(args = {}) {
    await this.ready();
    const a = this._area(args.id);
    if (!a) return fail('unknown_id');
    const out = { id: a.id, level: a.level, name: a.name, name_ne: a.name_ne };
    if (a.level === 'municipality') out.type = a.type;
    if (a.level === 'ward') out.number = a.number;
    if (a.postal_code) out.postal_code = a.postal_code;
    out.area_km2 = a.area_km2;
    if (a.level === 'province') out.districts = a.children.length;
    if (a.level === 'district') out.municipalities = a.children.length;
    if (a.level === 'municipality') {
      out.wards = a.officialWards ?? a.children.length;
      if (a.children.length !== out.wards) out.ward_lines = a.children.length;
    }
    out.label = a.label;
    out.label_ne = a.label_ne;
    const parents = {};
    for (let p = a.parent; p; p = p.parent) parents[p.level] = { id: p.id, name: p.name, name_ne: p.name_ne };
    out.parents = parents;
    return out;
  }

  // ---------- 4. parent ----------
  async parent(args = {}) {
    await this.ready();
    const a = this._area(args.id);
    if (!a) return fail('unknown_id');
    if (!a.parent) return fail('top_level', 'provinces have no parent');
    return this._brief(a.parent);
  }

  // ---------- 5. children ----------
  async children(args = {}) {
    await this.ready();
    const a = this._area(args.id);
    if (!a) return fail('unknown_id');
    return { id: a.id, count: a.children.length, children: a.children.map((c) => this._brief(c)) };
  }

  // ---------- 6. neighbors ----------
  async neighbors(args = {}) {
    await this.ready();
    const a = this._area(args.id);
    if (!a) return fail('unknown_id');
    const list = a.nb.slice().sort(a.level === 'ward' ? byWard(a.parent) : byName);
    return { id: a.id, count: list.length, neighbors: list.map((n) => this._brief(n)) };
  }

  // ---------- 7. outline ----------
  async outline(args = {}) {
    await this.ready();
    const a = this._area(args.id);
    if (!a) return fail('unknown_id');
    const g = await this._geometry(a);
    if (!g) return fail('no_geometry');
    const coord = (v) => Math.round(v) / 1e5;
    const coordinates = g.polygons.map((rings) => rings.map((r, i) => {
      // RFC 7946 winding: outer rings counter-clockwise, holes clockwise.
      const ccw = ringArea2(r) > 0;
      const flip = i === 0 ? !ccw : ccw;
      const pts = [];
      const n = r.length / 2;
      for (let k = 0; k < n; k++) {
        const s = flip ? n - 1 - k : k;
        pts.push([coord(r[2 * s]), coord(r[2 * s + 1])]);
      }
      return pts;
    }));
    return {
      type: 'Feature',
      id: a.id,
      bbox: [coord(g.bbox[0]), coord(g.bbox[1]), coord(g.bbox[2]), coord(g.bbox[3])],
      properties: { id: a.id, level: a.level, name: a.name, name_ne: a.name_ne, label: a.label, label_point: [coord(g.label[0]), coord(g.label[1])] },
      geometry: { type: 'MultiPolygon', coordinates },
    };
  }

  // ---------- 8. within ----------
  async within(args = {}) {
    await this.ready();
    const a = this._area(args.id);
    if (!a) return fail('unknown_id');
    if (!Array.isArray(args.points)) return fail('invalid_input', 'points must be an array of {id, lat, lon}');
    const g = await this._geometry(a);
    if (!g) return fail('no_geometry');
    const inside = [], outside = [];
    args.points.forEach((p, i) => {
      const id = p && p.id != null ? p.id : i;
      const lat = toNumber(p && p.lat), lon = toNumber(p && p.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) { outside.push(id); return; }
      const x = lon * 1e5, y = lat * 1e5, b = g.bbox;
      const ok = x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && containsPoint(g.polygons, x, y);
      (ok ? inside : outside).push(id);
    });
    return { id: a.id, inside, outside };
  }

  // ---------- tool dispatch ----------
  async call(name, args) {
    const fn = TOOL_NAMES.includes(name) ? this[name] : null;
    if (!fn) return fail('unknown_tool', `tools: ${TOOL_NAMES.join(', ')}`);
    return fn.call(this, args || {});
  }
}

export const TOOL_NAMES = ['locate', 'search', 'get', 'parent', 'children', 'neighbors', 'outline', 'within'];

// Plain code-unit comparison (identical in the Dart package).
export const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const byLabel = (p, q) => cmp(p.label, q.label) || cmp(p.id, q.id);
const byName = (p, q) => cmp(p.name, q.name) || cmp(p.id, q.id);
// Wards of `home` first (by number), then the others by municipality name and number.
function byWard(home) {
  return (p, q) => {
    const ph = p.parent === home, qh = q.parent === home;
    if (ph !== qh) return ph ? -1 : 1;
    if (p.parent !== q.parent) return byName(p.parent, q.parent);
    return p.number - q.number;
  };
}

async function gunzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
