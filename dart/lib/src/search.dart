// Name search, mirroring js/src/search.js exactly.
import 'model.dart';

const _neDigits = '०१२३४५६७८९';
const _accents = {
  'ā': 'a', 'á': 'a', 'à': 'a', 'â': 'a', 'ä': 'a', 'ī': 'i', 'í': 'i', 'ì': 'i', 'î': 'i', 'ï': 'i', //
  'ū': 'u', 'ú': 'u', 'ù': 'u', 'û': 'u', 'ü': 'u', 'ē': 'e', 'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e', //
  'ō': 'o', 'ó': 'o', 'ò': 'o', 'ô': 'o', 'ö': 'o', 'ṅ': 'n', 'ñ': 'n', 'ṇ': 'n', 'ṃ': 'm', 'ṁ': 'm', //
  'ṛ': 'r', 'ṣ': 's', 'ś': 's', 'ṭ': 't', 'ḍ': 'd', 'ḥ': 'h',
};

String asciiDigits(String s) => s.replaceAllMapped(RegExp('[०-९]'), (m) => '${_neDigits.indexOf(m[0]!)}');
bool _isNepali(String s) => RegExp(r'[ऀ-ॿ]').hasMatch(s);

String plainKey(String s) {
  final out = StringBuffer();
  for (final rune in s.toLowerCase().runes) {
    final ch = String.fromCharCode(rune);
    final c = _accents[ch] ?? ch;
    final u = c.codeUnitAt(0);
    if (c.length == 1 && ((u >= 97 && u <= 122) || (u >= 48 && u <= 57))) out.write(c);
  }
  return out.toString();
}

String soundKey(String s) => plainKey(s)
    .replaceAllMapped(RegExp('([bcdgjkpt])h'), (m) => m[1]!)
    .replaceAll('sh', 's')
    .replaceAll('ph', 'f')
    .replaceAll(RegExp('[vw]'), 'b')
    .replaceAll('ee', 'i')
    .replaceAll('oo', 'u')
    .replaceAllMapped(RegExp(r'(.)\1+'), (m) => m[1]!);

String nepaliKey(String s) => s
    .replaceAll(RegExp(r'[\s‌‍़.\-,]'), '')
    .replaceAll('ी', 'ि')
    .replaceAll('ू', 'ु')
    .replaceAll('ँ', 'ं')
    .replaceAll('व', 'ब')
    .replaceAll(RegExp('[शष]'), 'स');

const _inf = 1 << 30;

/// Optimal string alignment distance; returns a huge value once it exceeds [max].
int editDistance(String a, String b, int max) {
  if ((a.length - b.length).abs() > max) return _inf;
  List<int>? prev2;
  var prev = List<int>.generate(b.length + 1, (j) => j);
  for (var i = 1; i <= a.length; i++) {
    final cur = List<int>.filled(b.length + 1, 0);
    cur[0] = i;
    var rowMin = i;
    for (var j = 1; j <= b.length; j++) {
      final cost = a.codeUnitAt(i - 1) == b.codeUnitAt(j - 1) ? 0 : 1;
      var v = prev[j] + 1;
      if (cur[j - 1] + 1 < v) v = cur[j - 1] + 1;
      if (prev[j - 1] + cost < v) v = prev[j - 1] + cost;
      if (i > 1 && j > 1 && a.codeUnitAt(i - 1) == b.codeUnitAt(j - 2) && a.codeUnitAt(i - 2) == b.codeUnitAt(j - 1)) {
        if (prev2![j - 2] + 1 < v) v = prev2[j - 2] + 1;
      }
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return _inf;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length] <= max ? prev[b.length] : _inf;
}

int _maxTypos(int len) => len <= 4 ? 0 : len <= 7 ? 1 : len <= 11 ? 2 : 3;
int _min(int a, int b) => a < b ? a : b;

class _Q {
  _Q(String text) : raw = text.trim() {
    if (_isNepali(raw)) {
      ne = nepaliKey(raw);
    } else {
      plain = plainKey(raw);
      sound = soundKey(raw);
    }
  }
  final String raw;
  String? ne, plain, sound;
}

final _keys = Expando<List<String>>();
List<String> _keysOf(Area a) => _keys[a] ??= [plainKey(a.name), soundKey(a.name), nepaliKey(a.nameNe)];

int _scoreName(_Q q, Area a) {
  final k = _keysOf(a);
  if (q.ne != null) {
    final qn = q.ne!, kn = k[2];
    if (kn.isEmpty) return 0;
    if (a.nameNe == q.raw) return 1000;
    if (kn == qn) return 900;
    final d = editDistance(qn, kn, _maxTypos(qn.length));
    if (d == 1) return 750;
    if (qn.length >= 2 && kn.startsWith(qn)) return 700 - _min(99, kn.length - qn.length);
    if (d == 2) return 650;
    if (qn.length >= 3 && kn.contains(qn)) return 500;
    if (d == 3) return 400;
    return 0;
  }
  final p = k[0], s = k[1], qp = q.plain!, qs = q.sound!;
  if (qp.isEmpty) return 0;
  if (p == qp) return 1000;
  if (s == qs) return 900;
  final d = _min(editDistance(qp, p, _maxTypos(qp.length)), editDistance(qs, s, _maxTypos(qs.length)));
  if (d == 1) return 750;
  if (qp.length >= 2 && p.startsWith(qp)) return 700 - _min(99, p.length - qp.length);
  if (qs.length >= 2 && s.startsWith(qs)) return 690 - _min(99, s.length - qs.length);
  if (d == 2) return 650;
  if (qp.length >= 3 && p.contains(qp)) return 500;
  if (d == 3) return 400;
  return 0;
}

const _levelRank = {'province': 0, 'district': 1, 'municipality': 2, 'ward': 3};
int _cmp(Comparable a, Comparable b) => a.compareTo(b).sign;

final _wardQuery = RegExp(r'^(.*?)[\s\-–,.#]*(?:ward|wada|wd|वडा)?\s*(?:no\.?|नं\.?)?\s*[-#]?\s*(\d{1,2})$', caseSensitive: false);

List<Area> searchAreas(Index ix, String query, String? level, int limit) {
  final text = asciiDigits(query).trim();
  final results = <String, (int, Area)>{};
  void add(Area a, int score) {
    if (level != null && a.level != level) return;
    final prev = results[a.id];
    if (prev == null || prev.$1 < score) results[a.id] = (score, a);
  }

  final byId = ix.area(text);
  if (byId != null) add(byId, 2000);
  if (RegExp(r'^\d{5}$|^\d{7}$').hasMatch(text) && ix.byPostal.containsKey(text)) add(ix.byPostal[text]!, 2000);

  final parts = text.split(',').map((s) => s.trim()).where((s) => s.isNotEmpty).toList();
  if (parts.isEmpty) return [];
  final head = parts.first;
  final ctx = parts.skip(1).map(_Q.new).toList();
  bool fitsContext(Area a) => ctx.every((k) {
        for (var p = a.parent; p != null; p = p.parent) {
          if (_scoreName(k, p) >= 650) return true;
        }
        return false;
      });

  void scan(_Q q, List<String> levels, void Function(Area, int) fn) {
    for (final list in ix.lists) {
      for (final a in list) {
        if (!levels.contains(a.level)) continue;
        final s = _scoreName(q, a);
        if (s != 0 && fitsContext(a)) fn(a, s);
      }
    }
  }

  final wm = _wardQuery.firstMatch(head);
  if (wm != null && wm[1]!.trim().isNotEmpty && !RegExp(r'^\d+$').hasMatch(wm[1]!.trim())) {
    final n = int.parse(wm[2]!);
    scan(_Q(wm[1]!), ['municipality'], (m, s) {
      for (final c in m.children) {
        if (c.number == n) {
          add(c, s + 1);
          break;
        }
      }
    });
  }
  scan(_Q(head), ['province', 'district', 'municipality'], add);

  final sorted = results.values.toList()
    ..sort((x, y) {
      var c = y.$1 - x.$1;
      if (c != 0) return c;
      c = _levelRank[x.$2.level]! - _levelRank[y.$2.level]!;
      if (c != 0) return c;
      c = _cmp(x.$2.name.length, y.$2.name.length);
      if (c != 0) return c;
      return _cmp(x.$2.id, y.$2.id);
    });
  return sorted.take(limit).map((e) => e.$2).toList();
}
