/// Pure-Dart entry point (no Flutter): bring your own loader.
///
/// ```dart
/// final geo = NepalGeoEngine((path) => File('data/$path').readAsBytes());
/// ```
library;

export 'src/core.dart' show NepalGeoEngine, NepalGeoLoader, toolNames;
export 'src/model.dart' show toNepaliDigits;
export 'src/tools.dart' show nepalGeoTools;
