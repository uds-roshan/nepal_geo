/// Offline Nepal place lookup for Flutter: point to ward, municipality, district and province,
/// search, outlines, neighbours. Data ships as package assets; nothing goes over the network.
///
/// ```dart
/// final r = await nepalGeo.locate(lat: 27.9775008, lon: 83.1766748);
/// print(r['label']); // Sandhikharka-4, Arghakhanchi, Lumbini
/// ```
library;

import 'package:flutter/services.dart' show rootBundle, ByteData, Uint8List;

import 'src/core.dart';

export 'src/core.dart' show NepalGeoEngine, NepalGeoLoader, toolNames;
export 'src/model.dart' show toNepaliDigits;
export 'src/tools.dart' show nepalGeoTools;

/// Reads this package's bundled assets through [rootBundle].
Future<Uint8List> assetLoader(String path) async {
  ByteData data;
  try {
    data = await rootBundle.load('packages/nepal_geo/data/$path');
  } catch (_) {
    data = await rootBundle.load('data/$path'); // when this package is the app under test
  }
  return data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes);
}

/// Nepal place lookup. Uses the bundled assets unless you pass another [loader].
class NepalGeo extends NepalGeoEngine {
  NepalGeo({NepalGeoLoader? loader}) : super(loader ?? assetLoader);
}

/// A shared instance using the bundled assets.
final NepalGeo nepalGeo = NepalGeo();
