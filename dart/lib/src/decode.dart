import 'dart:typed_data';

/// One area's geometry: polygons -> rings (closed, x,y interleaved, 1e-5 degree units).
class Geom {
  Geom(this.polygons, this.bbox, this.label);
  final List<List<Int32List>> polygons;

  /// [minx, miny, maxx, maxy]
  final List<int> bbox;

  /// [x, y] of a point well inside the area
  final List<int> label;
}

/// Decodes a geometry file (format NPG1, see js/src/decode.js for the layout).
Map<String, Geom> decodeGeometry(Uint8List bytes) {
  if (bytes.length < 4 || bytes[0] != 78 || bytes[1] != 80 || bytes[2] != 71 || bytes[3] != 49) {
    throw const FormatException('nepal_geo: bad geometry file');
  }
  var pos = 4;
  int uint() {
    var result = 0, shift = 1, b = 0;
    do {
      b = bytes[pos++];
      result += (b & 127) * shift;
      shift *= 128;
    } while (b & 128 != 0);
    return result;
  }

  int sint() {
    final u = uint();
    return u.isOdd ? -(u + 1) ~/ 2 : u ~/ 2;
  }

  final arcCount = uint();
  final arcs = List<Int32List>.filled(arcCount, Int32List(0));
  var sx = 0, sy = 0;
  for (var a = 0; a < arcCount; a++) {
    final n = uint();
    final pts = Int32List(n * 2);
    sx += sint();
    sy += sint();
    var x = sx, y = sy;
    pts[0] = x;
    pts[1] = y;
    for (var i = 1; i < n; i++) {
      x += sint();
      y += sint();
      pts[2 * i] = x;
      pts[2 * i + 1] = y;
    }
    arcs[a] = pts;
  }

  final out = <String, Geom>{};
  final areaCount = uint();
  var lx = 0, ly = 0, ref = 0;
  for (var k = 0; k < areaCount; k++) {
    final len = uint();
    final id = String.fromCharCodes(bytes, pos, pos + len);
    pos += len;
    lx += sint();
    ly += sint();
    var minx = 1 << 40, miny = 1 << 40, maxx = -(1 << 40), maxy = -(1 << 40);
    final polygons = <List<Int32List>>[];
    final polyCount = uint();
    for (var p = 0; p < polyCount; p++) {
      final rings = <Int32List>[];
      final ringCount = uint();
      for (var r = 0; r < ringCount; r++) {
        final refCount = uint();
        final refs = List<int>.filled(refCount, 0);
        var total = 0;
        for (var i = 0; i < refCount; i++) {
          ref += sint();
          refs[i] = ref;
          total += arcs[ref < 0 ? -ref - 1 : ref].length ~/ 2 - (i > 0 ? 1 : 0);
        }
        final ring = Int32List(total * 2);
        var o = 0;
        for (var i = 0; i < refCount; i++) {
          final rr = refs[i];
          final arc = arcs[rr < 0 ? -rr - 1 : rr];
          final n = arc.length ~/ 2;
          for (var j = i > 0 ? 1 : 0; j < n; j++) {
            final s = rr < 0 ? n - 1 - j : j;
            final x = arc[2 * s], y = arc[2 * s + 1];
            ring[o++] = x;
            ring[o++] = y;
            if (x < minx) minx = x;
            if (x > maxx) maxx = x;
            if (y < miny) miny = y;
            if (y > maxy) maxy = y;
          }
        }
        rings.add(ring);
      }
      polygons.add(rings);
    }
    out[id] = Geom(polygons, [minx, miny, maxx, maxy], [lx, ly]);
  }
  return out;
}
