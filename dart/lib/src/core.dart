// The engine, mirroring js/src/core.js: same inputs give the same JSON.
import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;
import 'dart:typed_data';

import 'decode.dart';
import 'geometry.dart';
import 'model.dart';
import 'search.dart';

/// Loads a bundled data file ("index.json" or "geo/NP0550.bin") and returns its bytes.
typedef NepalGeoLoader = Future<Uint8List> Function(String path);

const _nepal = (minLat: 26.3, maxLat: 30.5, minLon: 80.0, maxLon: 88.3);
const _nearBorderM = 25;
const _levels = ['province', 'district', 'municipality', 'ward'];

/// Names of the 8 tools, in order.
const toolNames = ['locate', 'search', 'get', 'parent', 'children', 'neighbors', 'outline', 'within'];

Map<String, dynamic> _fail(String reason, [String? message]) =>
    {'found': false, 'reason': reason, if (message != null) 'message': message};

/// Digits after the decimal point, as written ("27.98" -> 2). Numbers use their shortest form.
int _decimalsOf(Object? v) {
  String s;
  if (v is String) {
    s = v.trim();
  } else if (v is double && v == v.truncateToDouble() && v.abs() < 1e21) {
    s = v.toInt().toString(); // 28.0 is written "28", as in JavaScript
  } else {
    s = '$v';
  }
  if (s.toLowerCase().contains('e')) {
    final parts = s.toLowerCase().split('e');
    final m = parts[0].split('.');
    return math.max(0, (m.length > 1 ? m[1].length : 0) - int.parse(parts[1]));
  }
  final d = s.split('.');
  return d.length > 1 ? d[1].length : 0;
}

final _numberPattern = RegExp(r'^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$', caseSensitive: false);

double _toNumber(Object? v) {
  if (v is num) return v.toDouble();
  if (v is String && v.trim().isNotEmpty && _numberPattern.hasMatch(v.trim())) {
    return double.tryParse(v.trim()) ?? double.nan;
  }
  return double.nan;
}

bool _inNepalBox(double lat, double lon) =>
    lat >= _nepal.minLat && lat <= _nepal.maxLat && lon >= _nepal.minLon && lon <= _nepal.maxLon;
double _round1(double n) => (n * 10).round() / 10;

typedef _Hit = (Area, Geom);

/// Offline lookup of Nepal's provinces, districts, municipalities and wards.
///
/// Every call returns plain JSON (`Map<String, dynamic>`); failures are
/// `{"found": false, "reason": ...}`.
class NepalGeoEngine {
  NepalGeoEngine(this._load, {String indexPath = 'index.json'}) : _indexPath = indexPath;

  final NepalGeoLoader _load;
  final String _indexPath;
  Future<Index>? _ready;
  final _files = <String, Future<Map<String, Geom>>>{};

  /// Loads the index now (optional; every call loads what it needs).
  Future<void> ready() => _index();

  Future<Index> _index() {
    return _ready ??= () async {
      try {
        final bytes = await _load(_indexPath);
        return Index(jsonDecode(utf8.decode(bytes)) as Map<String, dynamic>);
      } catch (_) {
        _ready = null;
        rethrow;
      }
    }();
  }

  Future<Map<String, Geom>> _file(String fileId) {
    return _files.putIfAbsent(fileId, () {
      final f = _load('geo/$fileId.bin').then(decodeGeometry);
      f.catchError((Object _) {
        _files.remove(fileId);
        return <String, Geom>{};
      });
      return f;
    });
  }

  Future<Geom?> _geometry(Area a) async {
    final file = await _file(a.level == 'province' ? a.id : a.id.substring(0, 6));
    return file[a.id];
  }

  Map<String, dynamic> _brief(Area a) =>
      {'id': a.id, 'level': a.level, 'name': a.name, 'name_ne': a.nameNe, 'label': a.label};

  // ---------- 1. locate ----------
  Future<Map<String, dynamic>> locate({required Object? lat, required Object? lon, Object? accuracyM}) async {
    final ix = await _index();
    var la = _toNumber(lat), lo = _toNumber(lon);
    if (!la.isFinite || !lo.isFinite) return _fail('invalid_input', 'lat and lon must be numbers');
    var latDec = _decimalsOf(lat), lonDec = _decimalsOf(lon);
    var swapped = false;
    if (!_inNepalBox(la, lo)) {
      if (!_inNepalBox(lo, la)) return _fail('outside_nepal');
      (la, lo, latDec, lonDec) = (lo, la, lonDec, latDec);
      swapped = true;
    }
    final acc = _toNumber(accuracyM);
    double hx, hy;
    if (acc.isFinite && acc > 0) {
      final k = metresPerUnit(la);
      hx = acc / k[0];
      hy = acc / k[1];
    } else {
      hy = 0.5 * math.pow(10, 5 - latDec);
      hx = 0.5 * math.pow(10, 5 - lonDec);
    }
    final x = lo * 1e5, y = la * 1e5;
    final box = [x - hx, y - hy, x + hx, y + hy];

    final files = ix.districts.where((d) {
      final b = d.fileBbox!;
      return !(b[0] > box[2] || b[2] < box[0] || b[1] > box[3] || b[3] < box[1]);
    }).toList();
    final loaded = await Future.wait(files.map((d) => _file(d.id)));

    ({List<_Hit> covers, List<_Hit> partial}) classify(String level) {
      final c = <_Hit>[], p = <_Hit>[];
      for (final file in loaded) {
        file.forEach((id, g) {
          final a = ix.byId[id]!;
          if (a.level != level) return;
          final rel = boxRelation(g, box[0], box[1], box[2], box[3]);
          if (rel == covers) {
            c.add((a, g));
          } else if (rel == partial) {
            p.add((a, g));
          }
        });
      }
      return (covers: c, partial: p);
    }

    final D = classify('district');
    var district = D.covers.isNotEmpty ? D.covers.first.$1 : null;
    final M = classify('municipality');
    final muni = M.covers.isNotEmpty ? M.covers.first.$1 : null;
    if (muni != null) district = muni.parent;
    if (district == null && D.partial.isEmpty) return _fail('outside_nepal');

    var province = district?.parent;
    List<Area>? possibleProvinces;
    if (province == null) {
      final provs = <Area>{for (final h in D.partial) h.$1.parent!}.toList();
      for (final p in provs) {
        final g = await _geometry(p);
        if (g != null && boxRelation(g, box[0], box[1], box[2], box[3]) == covers) {
          province = p;
          break;
        }
      }
      if (province == null) {
        final inside = D.partial.any((h) => containsPoint(h.$2.polygons, x, y));
        if (!inside) return _fail('outside_nepal');
        possibleProvinces = provs;
      }
    }

    final W = muni != null && muni.children.isNotEmpty ? classify('ward') : (covers: <_Hit>[], partial: <_Hit>[]);
    _Hit? own;
    for (final h in W.covers) {
      if (h.$1.parent == muni) {
        own = h;
        break;
      }
    }
    final ward = own?.$1, wardGeom = own?.$2;

    final result = <String, dynamic>{'found': true};
    if (swapped) result['swapped'] = true;
    final finest = ward ?? muni ?? district ?? province;
    result['label'] = finest?.label ?? 'Nepal';
    result['label_ne'] = finest?.labelNe ?? 'नेपाल';
    result['ward'] = ward == null
        ? null
        : {'id': ward.id, 'number': ward.number, 'name': ward.name, 'postal_code': ward.postalCode};
    result['municipality'] = muni == null
        ? null
        : {'id': muni.id, 'name': muni.name, 'type': muni.type, 'postal_code': muni.postalCode};
    result['district'] = district == null ? null : {'id': district.id, 'name': district.name};
    result['province'] = province == null ? null : {'id': province.id, 'name': province.name};

    var confidence = 'exact';
    final notes = <String>[];
    void possible(String key, List<Area> areas, String level) {
      confidence = 'approximate';
      result[key] = (areas.toList()..sort(level == 'ward' ? byWard(muni) : byLabel)).map(_brief).toList();
      notes.add('the coordinate precision covers more than one $level; send more decimals or accuracy_m');
    }

    if (ward != null) {
      // ward lines and municipality lines come from different surveys: measure to the nearer one
      final dist = math.min(borderDistance(wardGeom!, x, y), borderDistance(M.covers.first.$2, x, y));
      result['border_distance_m'] = _round1(dist);
      if (dist < _nearBorderM) confidence = 'near-border';
    } else if (muni != null && muni.children.isEmpty) {
      notes.add('ward boundaries are not available for this municipality');
    } else if (muni != null && W.covers.isNotEmpty) {
      confidence = 'approximate';
      result['possible_wards'] =
          ([...W.covers, ...W.partial].map((h) => h.$1).toList()..sort(byWard(muni))).map(_brief).toList();
      notes.add('ward lines disagree with the municipality border here');
    } else if (muni != null && W.partial.isNotEmpty) {
      possible('possible_wards', W.partial.map((h) => h.$1).toList(), 'ward');
    } else if (muni != null) {
      // A gap in the ward lines: point to the nearest ward of this municipality.
      notes.add('no ward line covers this point');
      Area? bestW;
      var bestD = double.infinity;
      for (final w in muni.children) {
        final g = await _geometry(w);
        final d = g != null ? borderDistance(g, x, y) : double.infinity;
        if (bestW == null || d < bestD) {
          bestW = w;
          bestD = d;
        }
      }
      if (bestW != null && bestD < double.infinity) {
        result['nearest_ward'] = {..._brief(bestW), 'distance_m': _round1(bestD)};
      }
    } else if (district != null && M.partial.isNotEmpty) {
      possible('possible_municipalities', M.partial.map((h) => h.$1).toList(), 'municipality');
    } else if (district != null) {
      notes.add('not inside any municipality (protected area or no local-level data)');
    } else if (province != null) {
      possible('possible_districts', [for (final h in D.partial) if (h.$1.parent == province) h.$1], 'district');
    } else {
      possible('possible_provinces', possibleProvinces!, 'province');
    }
    if (confidence == 'exact' && ward == null && (muni != null || district != null)) {
      final dist = borderDistance(muni != null ? M.covers.first.$2 : D.covers.first.$2, x, y);
      result['border_distance_m'] = _round1(dist);
      if (dist < _nearBorderM) confidence = 'near-border';
    }
    result['confidence'] = confidence;
    if (notes.isNotEmpty) result['note'] = notes.join('; ');
    return result;
  }

  // ---------- 2. search ----------
  Future<Map<String, dynamic>> search({required Object? query, String? level, Object? limit}) async {
    final ix = await _index();
    final q = query is String ? query : (query?.toString() ?? '');
    if (q.trim().isEmpty) return _fail('invalid_input', 'query is required');
    if (level != null && !_levels.contains(level)) {
      return _fail('invalid_input', 'level must be one of ${_levels.join(', ')}');
    }
    final l = _toNumber(limit);
    final n = (l.isNaN || l == 0) ? 10 : math.max(1, math.min(50, l.floor()));
    final hits = searchAreas(ix, q, level, n);
    return {'query': q, 'count': hits.length, 'results': hits.map(_brief).toList()};
  }

  // ---------- 3. get ----------
  Future<Map<String, dynamic>> get({required Object? id}) async {
    final ix = await _index();
    final a = ix.area(id);
    if (a == null) return _fail('unknown_id');
    final out = <String, dynamic>{'id': a.id, 'level': a.level, 'name': a.name, 'name_ne': a.nameNe};
    if (a.level == 'municipality') out['type'] = a.type;
    if (a.level == 'ward') out['number'] = a.number;
    if (a.postalCode != null) out['postal_code'] = a.postalCode;
    out['area_km2'] = a.areaKm2;
    if (a.level == 'province') out['districts'] = a.children.length;
    if (a.level == 'district') out['municipalities'] = a.children.length;
    if (a.level == 'municipality') {
      final wards = a.officialWards ?? a.children.length;
      out['wards'] = wards;
      if (a.children.length != wards) out['ward_lines'] = a.children.length;
    }
    out['label'] = a.label;
    out['label_ne'] = a.labelNe;
    final parents = <String, dynamic>{};
    for (var p = a.parent; p != null; p = p.parent) {
      parents[p.level] = {'id': p.id, 'name': p.name, 'name_ne': p.nameNe};
    }
    out['parents'] = parents;
    return out;
  }

  // ---------- 4. parent ----------
  Future<Map<String, dynamic>> parent({required Object? id}) async {
    final a = (await _index()).area(id);
    if (a == null) return _fail('unknown_id');
    if (a.parent == null) return _fail('top_level', 'provinces have no parent');
    return _brief(a.parent!);
  }

  // ---------- 5. children ----------
  Future<Map<String, dynamic>> children({required Object? id}) async {
    final a = (await _index()).area(id);
    if (a == null) return _fail('unknown_id');
    return {'id': a.id, 'count': a.children.length, 'children': a.children.map(_brief).toList()};
  }

  // ---------- 6. neighbors ----------
  Future<Map<String, dynamic>> neighbors({required Object? id}) async {
    final a = (await _index()).area(id);
    if (a == null) return _fail('unknown_id');
    final list = a.nb.toList()..sort(a.level == 'ward' ? byWard(a.parent) : byName);
    return {'id': a.id, 'count': list.length, 'neighbors': list.map(_brief).toList()};
  }

  // ---------- 7. outline ----------
  Future<Map<String, dynamic>> outline({required Object? id}) async {
    final a = (await _index()).area(id);
    if (a == null) return _fail('unknown_id');
    final g = await _geometry(a);
    if (g == null) return _fail('no_geometry');
    double coord(int v) => v / 1e5;
    final coordinates = [
      for (final rings in g.polygons)
        [
          for (var i = 0; i < rings.length; i++)
            () {
              // RFC 7946 winding: outer rings counter-clockwise, holes clockwise.
              final r = rings[i];
              final ccw = ringArea2(r) > 0;
              final flip = i == 0 ? !ccw : ccw;
              final n = r.length ~/ 2;
              return [
                for (var k = 0; k < n; k++) [coord(r[2 * (flip ? n - 1 - k : k)]), coord(r[2 * (flip ? n - 1 - k : k) + 1])]
              ];
            }()
        ]
    ];
    return {
      'type': 'Feature',
      'id': a.id,
      'bbox': [coord(g.bbox[0]), coord(g.bbox[1]), coord(g.bbox[2]), coord(g.bbox[3])],
      'properties': {
        'id': a.id,
        'level': a.level,
        'name': a.name,
        'name_ne': a.nameNe,
        'label': a.label,
        'label_point': [coord(g.label[0]), coord(g.label[1])],
      },
      'geometry': {'type': 'MultiPolygon', 'coordinates': coordinates},
    };
  }

  // ---------- 8. within ----------
  Future<Map<String, dynamic>> within({required Object? id, required Object? points}) async {
    final a = (await _index()).area(id);
    if (a == null) return _fail('unknown_id');
    if (points is! List) return _fail('invalid_input', 'points must be an array of {id, lat, lon}');
    final g = await _geometry(a);
    if (g == null) return _fail('no_geometry');
    final inside = <Object?>[], outsideIds = <Object?>[];
    for (var i = 0; i < points.length; i++) {
      final p = points[i];
      final m = p is Map ? p : const {};
      final pid = m['id'] ?? i;
      final lat = _toNumber(m['lat']), lon = _toNumber(m['lon']);
      if (!lat.isFinite || !lon.isFinite) {
        outsideIds.add(pid);
        continue;
      }
      final x = lon * 1e5, y = lat * 1e5, b = g.bbox;
      final ok = x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && containsPoint(g.polygons, x, y);
      (ok ? inside : outsideIds).add(pid);
    }
    return {'id': a.id, 'inside': inside, 'outside': outsideIds};
  }

  /// Runs a tool by name with its JSON input, e.g. `call('locate', {'lat': 27.7, 'lon': 85.3})`.
  Future<Map<String, dynamic>> call(String name, [Map<String, dynamic>? input]) {
    final a = input ?? const <String, dynamic>{};
    switch (name) {
      case 'locate':
        return locate(lat: a['lat'], lon: a['lon'], accuracyM: a['accuracy_m']);
      case 'search':
        final level = a['level'];
        if (level != null && level is! String) return Future.value(_fail('invalid_input', 'level must be one of ${_levels.join(', ')}'));
        return search(query: a['query'], level: level as String?, limit: a['limit']);
      case 'get':
        return get(id: a['id']);
      case 'parent':
        return parent(id: a['id']);
      case 'children':
        return children(id: a['id']);
      case 'neighbors':
        return neighbors(id: a['id']);
      case 'outline':
        return outline(id: a['id']);
      case 'within':
        return within(id: a['id'], points: a['points']);
    }
    return Future.value(_fail('unknown_tool', 'tools: ${toolNames.join(', ')}'));
  }
}
