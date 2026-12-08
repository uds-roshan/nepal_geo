// nepal_geo: offline Nepal place lookup (province, district, municipality, ward).
import { NepalGeo, TOOL_NAMES, toNepaliDigits } from './core.js';
import { tools } from './tools.js';

const DATA = new URL('../data/', import.meta.url);

// Reads bundled data: from disk in Node (file: URLs), with fetch() in browsers and bundlers.
async function defaultLoad(path) {
  const url = new URL(path, DATA);
  if (url.protocol === 'file:') {
    const fsName = 'node:fs/promises';
    const { readFile } = await import(/* @vite-ignore */ /* webpackIgnore: true */ fsName);
    return new Uint8Array(await readFile(url));
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`nepal_geo: cannot load ${url} (${res.status})`);
  return new Uint8Array(await res.arrayBuffer());
}

/**
 * Create an instance with its own data loader (e.g. to serve the data files from a CDN path).
 * `load(path)` receives "index.json.gz" or "geo/NP0550.bin" and resolves to the file's bytes.
 */
export function createNepalGeo({ load = defaultLoad, gunzip } = {}) {
  return new NepalGeo({ load, gunzip });
}

let shared = null;
const geo = () => (shared ||= createNepalGeo());

export const locate = (args) => geo().locate(args);
export const search = (args) => geo().search(args);
export const get = (args) => geo().get(args);
export const parent = (args) => geo().parent(args);
export const children = (args) => geo().children(args);
export const neighbors = (args) => geo().neighbors(args);
export const outline = (args) => geo().outline(args);
export const within = (args) => geo().within(args);
/** Run a tool by name, e.g. call('locate', { lat: 27.7, lon: 85.3 }). */
export const call = (name, args) => geo().call(name, args);
/** Load the index now (optional; every call loads what it needs). */
export const ready = () => geo().ready().then(() => undefined);

export { tools, TOOL_NAMES, NepalGeo, toNepaliDigits };
export default { locate, search, get, parent, children, neighbors, outline, within, call, ready, tools, createNepalGeo };
