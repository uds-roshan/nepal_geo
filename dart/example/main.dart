import 'package:flutter/widgets.dart';
import 'package:nepal_geo/nepal_geo.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final r = await nepalGeo.locate(lat: 27.9775008, lon: 83.1766748);
  debugPrint('${r['label']} (${r['confidence']})'); // Sandhikharka-4, Arghakhanchi, Lumbini (exact)
  final s = await nepalGeo.search(query: 'sandikharka');
  debugPrint('${s['results'][0]['label']}');
}
