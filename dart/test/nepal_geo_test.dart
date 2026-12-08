import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:nepal_geo/io.dart';
import 'package:nepal_geo/nepal_geo.dart';

// Tests run from the package root (dart/); fixtures are shared with the JS package.
final fixtures = Directory('../fixtures');

String? diff(Object? a, Object? b, [String path = r'$']) {
  if (a is num && b is num) return a == b ? null : '$path: $a != $b';
  if (a is Map && b is Map) {
    final keys = {...a.keys, ...b.keys};
    for (final k in keys) {
      if (!a.containsKey(k) || !b.containsKey(k)) return '$path.$k: missing on one side';
      final d = diff(a[k], b[k], '$path.$k');
      if (d != null) return d;
    }
    return null;
  }
  if (a is List && b is List) {
    if (a.length != b.length) return '$path: length ${a.length} != ${b.length}';
    for (var i = 0; i < a.length; i++) {
      final d = diff(a[i], b[i], '$path[$i]');
      if (d != null) return d;
    }
    return null;
  }
  return a == b ? null : '$path: $a != $b';
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final geo = nepalGeoFromDirectory('data');

  test('locate: exact ward with postal codes', () async {
    final r = await geo.locate(lat: 27.9775008, lon: 83.1766748);
    expect(r['label'], 'Sandhikharka-4, Arghakhanchi, Lumbini');
    expect(r['label_ne'], 'सन्धिखर्क-४, अर्घाखाँची, लुम्बिनी');
    expect(r['ward'], {'id': 'NP0550302-04', 'number': 4, 'name': 'Sandhikharka-4', 'postal_code': '5050404'});
    expect(r['municipality']['postal_code'], '50504');
    expect(r['confidence'], 'exact');
    expect((r['border_distance_m'] as num) - 702, lessThan(5));
  });

  test('locate: low precision lists possible wards', () async {
    final r = await geo.locate(lat: 27.98, lon: 83.18);
    expect(r['municipality']['name'], 'Sandhikharka');
    expect(r['ward'], isNull);
    expect([for (final w in r['possible_wards']) w['name']], ['Sandhikharka-4', 'Sandhikharka-12']);
  });

  test('search, get, children, neighbors', () async {
    expect((await geo.search(query: 'sandikharka'))['results'][0]['id'], 'NP0550302');
    expect((await geo.search(query: 'Sandhikharka 4'))['results'][0]['id'], 'NP0550302-04');
    expect((await geo.search(query: '50504'))['results'][0]['id'], 'NP0550302');
    expect((await geo.get(id: 'NP0550302'))['area_km2'], 129.42);
    expect((await geo.children(id: 'NP0550302'))['count'], 12);
    final n = await geo.neighbors(id: 'NP0550302-04');
    expect([for (final w in n['neighbors']) w['name']],
        ['Sandhikharka-1', 'Sandhikharka-5', 'Sandhikharka-6', 'Sandhikharka-12', 'Chhatradev-6', 'Panini-7']);
  });

  test('tool definitions match the JS package', () {
    final js = jsonDecode(File('../js/schemas/tools.json').readAsStringSync());
    expect(diff(nepalGeoTools, js), isNull);
  });

  test('golden: same JSON as the JS package for every case', () async {
    final golden = jsonDecode(File('${fixtures.path}/golden.json').readAsStringSync()) as List;
    final failures = <String>[];
    for (final c in golden) {
      final got = await geo.call(c['tool'] as String, (c['args'] as Map).cast<String, dynamic>());
      final d = diff(jsonDecode(jsonEncode(got)), c['result']);
      if (d != null) failures.add('${c['tool']} ${jsonEncode(c['args'])}: $d');
    }
    expect(failures, isEmpty, reason: failures.take(10).join('\n'));
    // ignore: avoid_print
    print('golden: ${golden.length} cases identical to JS');
  });

  test('fixtures: agreement with PostGIS', () async {
    final points = (jsonDecode(File('${fixtures.path}/points.json').readAsStringSync()) as List).cast<Map<String, dynamic>>();
    const levels = ['found', 'province', 'district', 'municipality', 'ward'];
    final stats = {for (final k in ['all', 'random', 'border', 'outside']) k: {for (final l in levels) l: [0, 0]}};
    var exactMisses = 0;
    Future<void> run(bool count) async {
      for (final p in points) {
        final r = await geo.locate(lat: (p['lat'] as num).toStringAsFixed(7), lon: (p['lon'] as num).toStringAsFixed(7));
        if (!count) continue;
        final muni = p['municipality'] as String?, ward = p['ward'] as String?;
        final want = {
          'found': p['district'] != null,
          'province': p['province'],
          'district': p['district'],
          'municipality': muni,
          'ward': ward != null && muni != null && ward.startsWith('$muni-') ? ward : null,
        };
        String? idOf(String k) => (r[k] as Map?)?['id'] as String?;
        final got = {
          'found': r['found'] == true,
          'province': idOf('province'),
          'district': idOf('district'),
          'municipality': idOf('municipality'),
          'ward': idOf('ward'),
        };
        for (final l in levels) {
          if (l != 'found' && want['found'] != true) continue;
          for (final k in ['all', p['kind'] as String]) {
            stats[k]![l]![1]++;
            if (want[l] == got[l]) stats[k]![l]![0]++;
          }
          if (want[l] != got[l] && r['confidence'] == 'exact') exactMisses++;
        }
      }
    }

    final cold = Stopwatch()..start();
    await run(true);
    cold.stop();
    final warm = Stopwatch()..start();
    await run(false);
    warm.stop();
    final perLocate = warm.elapsedMicroseconds / 1000 / points.length;
    String pct(List<int> s) => s[1] == 0 ? '-' : '${(100 * s[0] / s[1]).toStringAsFixed(2)}% (${s[0]}/${s[1]})';
    // ignore: avoid_print
    print(jsonEncode({
      'agreement': {for (final k in stats.keys) k: {for (final l in levels) l: pct(stats[k]![l]!)}},
      'cold_total_ms': cold.elapsedMilliseconds,
      'warm_ms_per_locate': double.parse(perLocate.toStringAsFixed(4)),
    }));
    double ratio(String k, String l) => stats[k]![l]![0] / stats[k]![l]![1];
    for (final l in levels) {
      expect(ratio('random', l), greaterThanOrEqualTo(0.999), reason: 'random $l');
      expect(ratio('all', l), greaterThanOrEqualTo(0.995), reason: 'all $l');
    }
    expect(ratio('outside', 'found'), 1.0);
    expect(exactMisses, 0, reason: 'disagreements must be flagged near-border or approximate');
    expect(perLocate, lessThan(1.0));
  });

  test('Flutter asset loader (rootBundle) works', () async {
    final r = await NepalGeo().locate(lat: 27.9775008, lon: 83.1766748);
    expect(r['ward']['id'], 'NP0550302-04');
  });
}
