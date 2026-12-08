import 'dart:math' as math;
import 'dart:typed_data';

import 'decode.dart';

/// Even-odd crossing test with a half-open rule: a point exactly on a border shared by two
/// areas is inside exactly one of them.
bool containsPoint(List<List<Int32List>> polygons, double x, double y) {
  var inside = false;
  for (final rings in polygons) {
    for (final r in rings) {
      for (var i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
        final xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1];
        if ((yi > y) != (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
    }
  }
  return inside;
}

bool _segmentTouchesBox(int x1, int y1, int x2, int y2, double bx0, double by0, double bx1, double by1) {
  var t0 = 0.0, t1 = 1.0;
  final dx = x2 - x1, dy = y2 - y1;
  final p = [-dx, dx, -dy, dy];
  final q = [x1 - bx0, bx1 - x1, y1 - by0, by1 - y1];
  for (var k = 0; k < 4; k++) {
    if (p[k] == 0) {
      if (q[k] < 0) return false;
      continue;
    }
    final t = q[k] / p[k];
    if (p[k] < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
  }
  return true;
}

const outside = 0, partial = 1, covers = 2;

/// [covers] (whole box inside the area), [partial] (the border passes through the box) or [outside].
int boxRelation(Geom geom, double bx0, double by0, double bx1, double by1) {
  final b = geom.bbox;
  if (b[0] > bx1 || b[2] < bx0 || b[1] > by1 || b[3] < by0) return outside;
  for (final rings in geom.polygons) {
    for (final r in rings) {
      for (var i = 2; i < r.length; i += 2) {
        final x1 = r[i - 2], y1 = r[i - 1], x2 = r[i], y2 = r[i + 1];
        if ((x1 < bx0 && x2 < bx0) || (x1 > bx1 && x2 > bx1) || (y1 < by0 && y2 < by0) || (y1 > by1 && y2 > by1)) continue;
        if (_segmentTouchesBox(x1, y1, x2, y2, bx0, by0, bx1, by1)) return partial;
      }
    }
  }
  return containsPoint(geom.polygons, (bx0 + bx1) / 2, (by0 + by1) / 2) ? covers : outside;
}

/// Metres per 1e-5 degree of longitude and latitude at [lat] (WGS84 ellipsoid series).
List<double> metresPerUnit(double lat) {
  final f = lat * (math.pi / 180);
  return [
    (111412.84 * math.cos(f) - 93.5 * math.cos(3 * f)) / 1e5,
    (111132.92 - 559.82 * math.cos(2 * f) + 1.175 * math.cos(4 * f)) / 1e5,
  ];
}

/// Distance in metres from a point to the nearest border of the area.
double borderDistance(Geom geom, double x, double y) {
  final k = metresPerUnit(y / 1e5);
  final kx = k[0], ky = k[1];
  var best = double.infinity;
  for (final rings in geom.polygons) {
    for (final r in rings) {
      for (var i = 2; i < r.length; i += 2) {
        final ax = (r[i - 2] - x) * kx, ay = (r[i - 1] - y) * ky;
        final bx = (r[i] - x) * kx, by = (r[i + 1] - y) * ky;
        final dx = bx - ax, dy = by - ay;
        final len = dx * dx + dy * dy;
        var t = len == 0 ? 0.0 : -(ax * dx + ay * dy) / len;
        if (t < 0) {
          t = 0;
        } else if (t > 1) {
          t = 1;
        }
        final px = ax + t * dx, py = ay + t * dy;
        final d = px * px + py * py;
        if (d < best) best = d;
      }
    }
  }
  return math.sqrt(best);
}

/// Twice the signed area of a ring (positive = counter-clockwise).
int ringArea2(Int32List r) {
  var s = 0;
  for (var i = 2; i < r.length; i += 2) {
    s += r[i - 2] * r[i + 1] - r[i] * r[i - 1];
  }
  return s;
}
