// In-memory index of all areas, built from data/index.json.
const _neDigits = '०१२३४५६७८९';

/// Converts 0-9 to Nepali digits: 12 -> "१२".
String toNepaliDigits(Object n) => '$n'.replaceAllMapped(RegExp('[0-9]'), (m) => _neDigits[int.parse(m[0]!)]);

int _cmp(String a, String b) => a.compareTo(b).sign;

class Area {
  Area(this.level, this.id, this.name, this.nameNe, this.areaKm2, this.nbOffsets);
  final String level, id, name, nameNe;
  final num areaKm2;
  final List<int> nbOffsets;
  List<Area> nb = const [];
  Area? parent;
  final List<Area> children = [];
  String? type, postalCode;
  int? number, officialWards;
  List<int>? fileBbox;
  String label = '', labelNe = '';
}

int byName(Area p, Area q) {
  final c = _cmp(p.name, q.name);
  return c != 0 ? c : _cmp(p.id, q.id);
}

int byLabel(Area p, Area q) {
  final c = _cmp(p.label, q.label);
  return c != 0 ? c : _cmp(p.id, q.id);
}

/// Wards of [home] first (by number), then the others by municipality name and number.
int Function(Area, Area) byWard(Area? home) => (p, q) {
      final ph = p.parent == home, qh = q.parent == home;
      if (ph != qh) return ph ? -1 : 1;
      if (p.parent != q.parent) return byName(p.parent!, q.parent!);
      return p.number! - q.number!;
    };

class Index {
  Index(Map<String, dynamic> ix) {
    final types = (ix['types'] as List).cast<String>();
    List<int> ints(Object? v) => (v as List).map((e) => (e as num).toInt()).toList();
    Area make(String level, List r) {
      final a = Area(level, r[0] as String, r[1] as String, r[2] as String, r[3] as num, ints(r[4]));
      byId[a.id] = a;
      return a;
    }

    final provinces = [for (final r in ix['provinces'] as List) make('province', r as List)];
    final districts = [
      for (final r in ix['districts'] as List)
        make('district', r as List)
          ..fileBbox = ints(r[5])
          ..parent = byId[(r[0] as String).substring(0, 4)]
    ];
    final wards = <Area>[];
    final munis = <Area>[];
    for (final r in ix['municipalities'] as List) {
      final row = r as List;
      final id = row[0] as String, name = row[1] as String, nameNe = row[2] as String;
      final postal = row[4] as String;
      final m = Area('municipality', id, name, nameNe, row[5] as num, ints(row[6]))
        ..type = types[(row[3] as num).toInt()]
        ..postalCode = postal
        ..officialWards = (row[7] as num?)?.toInt()
        ..parent = byId[id.substring(0, 6)];
      byId[id] = m;
      munis.add(m);
      for (final w in row[8] as List) {
        final wr = w as List;
        final number = (wr[0] as num).toInt();
        final pad = '$number'.padLeft(2, '0');
        final ward = Area('ward', '$id-$pad', '$name-$number', '$nameNe-${toNepaliDigits(number)}', wr[1] as num, ints(wr[2]))
          ..number = number
          ..postalCode = postal + pad
          ..parent = m;
        byId[ward.id] = ward;
        m.children.add(ward);
        wards.add(ward);
      }
    }
    lists = [provinces, districts, munis, wards];
    for (final list in lists) {
      for (var i = 0; i < list.length; i++) {
        list[i].nb = [for (final d in list[i].nbOffsets) list[i + d]];
      }
    }
    for (final list in [districts, munis]) {
      for (final a in list) {
        a.parent!.children.add(a);
      }
    }
    for (final a in byId.values) {
      a.children.sort((x, y) => x.level == 'ward' ? x.number! - y.number! : byName(x, y));
      // "Sandhikharka-4, Arghakhanchi, Lumbini": a ward name already contains its municipality.
      final chain = <Area>[];
      for (Area? p = a; p != null; p = p.parent) {
        if (!(a.level == 'ward' && p.level == 'municipality')) chain.add(p);
      }
      a.label = chain.map((p) => p.name).join(', ');
      a.labelNe = chain.map((p) => p.nameNe).join(', ');
    }
    this.districts = districts;
    for (final a in [...munis, ...wards]) {
      byPostal[a.postalCode!] = a;
    }
  }

  final byId = <String, Area>{};
  final byPostal = <String, Area>{};
  late final List<List<Area>> lists;
  late final List<Area> districts;

  Area? area(Object? id) {
    if (id is! String) return null;
    final s = id.trim().toUpperCase().replaceFirst(RegExp(r'^NP:\w+:'), '').replaceFirst(':WARD:', '-');
    return byId[s];
  }
}
