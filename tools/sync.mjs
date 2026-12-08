// Copies the data bundle into the packages and writes js/schemas/tools.json.
//   js/data:   index.json.gz + geo/*.bin      dart/data: index.json + geo/*.bin
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tools } from '../js/src/tools.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
for (const pkg of ['js', 'dart']) {
  const dir = join(root, pkg, 'data');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  cpSync(join(root, 'data/geo'), join(dir, 'geo'), { recursive: true });
}
const index = readFileSync(join(root, 'data/index.json'));
writeFileSync(join(root, 'js/data/index.json.gz'), gzipSync(index, { level: 9 }));
writeFileSync(join(root, 'dart/data/index.json'), index);
mkdirSync(join(root, 'js/schemas'), { recursive: true });
writeFileSync(join(root, 'js/schemas/tools.json'), JSON.stringify(tools, null, 2) + '\n');
mkdirSync(join(root, 'dart/lib/src'), { recursive: true });
console.log('synced data into js/ and dart/');
