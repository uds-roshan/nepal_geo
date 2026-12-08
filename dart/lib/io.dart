/// Loads the data files from a directory on disk (dart:io). Handy for tests, servers and CLIs.
library;

import 'dart:io';
import 'dart:typed_data';

import 'src/core.dart';

/// A loader reading `<dir>/index.json` and `<dir>/geo/*.bin`.
NepalGeoLoader directoryLoader(String dir) => (String path) async => Uint8List.fromList(await File('$dir/$path').readAsBytes());

/// An engine over the data files in [dir] (for example this package's `data/` folder).
NepalGeoEngine nepalGeoFromDirectory(String dir) => NepalGeoEngine(directoryLoader(dir));
