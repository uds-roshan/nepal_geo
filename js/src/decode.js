// Decoder for nepal_geo geometry files (format NPG1).
//
// Layout (all integers are LEB128 varints, signed ones zigzag-encoded; coordinates in 1e-5 degrees):
//   "NPG1"
//   arcCount, then per arc: pointCount, first point as a delta from the previous arc's first point,
//                           then (dx, dy) deltas for the remaining points
//   areaCount, then per area: idLength, id (ASCII), label point (delta from previous label),
//                             polygonCount, per polygon ringCount, per ring arcRefCount and arc refs
//                             (each ref is a delta from the previous ref; ref r >= 0 is arc r,
//                             r < 0 is arc -r-1 reversed). Consecutive arcs share their joining point.
//
// Returns Map<id, { polygons: Int32Array[][] (closed rings, x,y interleaved), bbox, label }>.

export function decodeGeometry(bytes) {
  let pos = 4;
  if (bytes[0] !== 78 || bytes[1] !== 80 || bytes[2] !== 71 || bytes[3] !== 49) throw new Error('nepal_geo: bad geometry file');
  const uint = () => {
    let result = 0, shift = 1, b;
    do { b = bytes[pos++]; result += (b & 127) * shift; shift *= 128; } while (b & 128);
    return result;
  };
  const int = () => { const u = uint(); return u % 2 ? -(u + 1) / 2 : u / 2; };

  const arcCount = uint();
  const arcs = new Array(arcCount);
  let sx = 0, sy = 0;
  for (let a = 0; a < arcCount; a++) {
    const n = uint();
    const pts = new Int32Array(n * 2);
    sx += int(); sy += int();
    let x = sx, y = sy;
    pts[0] = x; pts[1] = y;
    for (let i = 1; i < n; i++) { x += int(); y += int(); pts[2 * i] = x; pts[2 * i + 1] = y; }
    arcs[a] = pts;
  }

  const out = new Map();
  const areaCount = uint();
  let lx = 0, ly = 0, ref = 0;
  for (let k = 0; k < areaCount; k++) {
    const len = uint();
    let id = '';
    for (let i = 0; i < len; i++) id += String.fromCharCode(bytes[pos++]);
    lx += int(); ly += int();
    let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    const polygons = new Array(uint());
    for (let p = 0; p < polygons.length; p++) {
      const rings = new Array(uint());
      for (let r = 0; r < rings.length; r++) {
        const refCount = uint();
        const refs = new Array(refCount);
        let total = 0;
        for (let i = 0; i < refCount; i++) {
          ref += int();
          refs[i] = ref;
          total += arcs[ref < 0 ? -ref - 1 : ref].length / 2 - (i ? 1 : 0);
        }
        const ring = new Int32Array(total * 2);
        let o = 0;
        for (let i = 0; i < refCount; i++) {
          const rr = refs[i];
          const arc = arcs[rr < 0 ? -rr - 1 : rr];
          const n = arc.length / 2;
          for (let j = i ? 1 : 0; j < n; j++) {
            const s = rr < 0 ? n - 1 - j : j;
            const x = arc[2 * s], y = arc[2 * s + 1];
            ring[o++] = x; ring[o++] = y;
            if (x < minx) minx = x; if (x > maxx) maxx = x;
            if (y < miny) miny = y; if (y > maxy) maxy = y;
          }
        }
        rings[r] = ring;
      }
      polygons[p] = rings;
    }
    out.set(id, { polygons, bbox: [minx, miny, maxx, maxy], label: [lx, ly] });
  }
  return out;
}
