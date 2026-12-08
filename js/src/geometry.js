// Planar geometry on integer rings (1e-5 degree units, x = lon, y = lat; rings are closed, x,y interleaved).

// Even-odd crossing test with a half-open rule: a point exactly on a border shared by two areas
// is inside exactly one of them.
export function containsPoint(polygons, x, y) {
  let inside = false;
  for (const rings of polygons) {
    for (const r of rings) {
      for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
        const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
    }
  }
  return inside;
}

// Does segment (x1,y1)-(x2,y2) touch the closed box? (Liang-Barsky clipping)
function segmentTouchesBox(x1, y1, x2, y2, bx0, by0, bx1, by1) {
  let t0 = 0, t1 = 1;
  const dx = x2 - x1, dy = y2 - y1;
  const p = [-dx, dx, -dy, dy];
  const q = [x1 - bx0, bx1 - x1, y1 - by0, by1 - y1];
  for (let k = 0; k < 4; k++) {
    if (p[k] === 0) { if (q[k] < 0) return false; continue; }
    const t = q[k] / p[k];
    if (p[k] < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return true;
}

export const OUTSIDE = 0, PARTIAL = 1, COVERS = 2;

// Relation of an area to the box [bx0, by0, bx1, by1]: COVERS (whole box inside the area),
// PARTIAL (the area's border passes through the box) or OUTSIDE.
export function boxRelation(geom, bx0, by0, bx1, by1) {
  const b = geom.bbox;
  if (b[0] > bx1 || b[2] < bx0 || b[1] > by1 || b[3] < by0) return OUTSIDE;
  for (const rings of geom.polygons) {
    for (const r of rings) {
      for (let i = 2; i < r.length; i += 2) {
        const x1 = r[i - 2], y1 = r[i - 1], x2 = r[i], y2 = r[i + 1];
        if ((x1 < bx0 && x2 < bx0) || (x1 > bx1 && x2 > bx1) || (y1 < by0 && y2 < by0) || (y1 > by1 && y2 > by1)) continue;
        if (segmentTouchesBox(x1, y1, x2, y2, bx0, by0, bx1, by1)) return PARTIAL;
      }
    }
  }
  return containsPoint(geom.polygons, (bx0 + bx1) / 2, (by0 + by1) / 2) ? COVERS : OUTSIDE;
}

// Metres per 1e-5 degree of longitude (kx) and latitude (ky) at a latitude (WGS84 ellipsoid series).
export function metresPerUnit(lat) {
  const f = lat * (Math.PI / 180);
  return [(111412.84 * Math.cos(f) - 93.5 * Math.cos(3 * f)) / 1e5, (111132.92 - 559.82 * Math.cos(2 * f) + 1.175 * Math.cos(4 * f)) / 1e5];
}

// Distance in metres from a point to the nearest border of the area.
export function borderDistance(geom, x, y) {
  const [kx, ky] = metresPerUnit(y / 1e5);
  let best = Infinity;
  for (const rings of geom.polygons) {
    for (const r of rings) {
      for (let i = 2; i < r.length; i += 2) {
        const ax = (r[i - 2] - x) * kx, ay = (r[i - 1] - y) * ky;
        const bx = (r[i] - x) * kx, by = (r[i + 1] - y) * ky;
        const dx = bx - ax, dy = by - ay;
        const len = dx * dx + dy * dy;
        let t = len === 0 ? 0 : -(ax * dx + ay * dy) / len;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        const px = ax + t * dx, py = ay + t * dy;
        const d = px * px + py * py;
        if (d < best) best = d;
      }
    }
  }
  return Math.sqrt(best);
}

// Twice the signed area of a ring (positive = counter-clockwise).
export function ringArea2(r) {
  let s = 0;
  for (let i = 2; i < r.length; i += 2) s += r[i - 2] * r[i + 1] - r[i] * r[i - 1];
  return s;
}
