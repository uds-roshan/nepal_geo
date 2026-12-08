// Type definitions for nepal_geo

export type Level = 'province' | 'district' | 'municipality' | 'ward';
export type MunicipalityType = 'Metropolitan City' | 'Sub-Metropolitan City' | 'Municipality' | 'Rural Municipality';

/** Returned instead of a result when a call cannot be answered. */
export interface NotFound {
  found: false;
  reason: 'outside_nepal' | 'invalid_input' | 'unknown_id' | 'top_level' | 'no_geometry' | 'unknown_tool';
  message?: string;
}

export interface Place {
  id: string;
  level: Level;
  name: string;
  name_ne: string;
  /** e.g. "Sandhikharka-4, Arghakhanchi, Lumbini" */
  label: string;
}

export interface LocateInput {
  lat: number | string;
  lon: number | string;
  /** GPS accuracy radius in metres; overrides the precision implied by the decimals given. */
  accuracy_m?: number;
}

export interface Located {
  found: true;
  /** lat and lon were swapped in the input and have been fixed */
  swapped?: true;
  label: string;
  label_ne: string;
  ward: { id: string; number: number; name: string; postal_code: string } | null;
  municipality: { id: string; name: string; type: MunicipalityType; postal_code: string } | null;
  district: { id: string; name: string } | null;
  province: { id: string; name: string } | null;
  /** exact: one area covers the whole uncertainty box; near-border: under 25 m from a border; approximate: see possible_* */
  confidence: 'exact' | 'near-border' | 'approximate';
  /** distance from the point to the nearest border of the finest area found, in metres */
  border_distance_m?: number;
  possible_wards?: Place[];
  possible_municipalities?: Place[];
  possible_districts?: Place[];
  possible_provinces?: Place[];
  /** nearest ward when the point falls in a gap between ward lines */
  nearest_ward?: Place & { distance_m: number };
  note?: string;
}

export interface SearchInput { query: string; level?: Level; limit?: number }
export interface SearchResult { query: string; count: number; results: Place[] }

export interface Details {
  id: string;
  level: Level;
  name: string;
  name_ne: string;
  type?: MunicipalityType;
  number?: number;
  postal_code?: string;
  area_km2: number;
  districts?: number;
  municipalities?: number;
  wards?: number;
  /** present when fewer ward boundaries are available than the official ward count */
  ward_lines?: number;
  label: string;
  label_ne: string;
  parents: Partial<Record<'province' | 'district' | 'municipality', { id: string; name: string; name_ne: string }>>;
}

export interface IdInput { id: string }
export interface Children { id: string; count: number; children: Place[] }
export interface Neighbors { id: string; count: number; neighbors: Place[] }

export interface Outline {
  type: 'Feature';
  id: string;
  bbox: [number, number, number, number];
  properties: { id: string; level: Level; name: string; name_ne: string; label: string; label_point: [number, number] };
  geometry: { type: 'MultiPolygon'; coordinates: number[][][][] };
}

export interface WithinInput { id: string; points: Array<{ id?: string | number; lat: number; lon: number }> }
export interface Within { id: string; inside: Array<string | number>; outside: Array<string | number> }

export interface Tool { name: string; description: string; input_schema: Record<string, unknown> }

export interface NepalGeoApi {
  locate(input: LocateInput): Promise<Located | NotFound>;
  search(input: SearchInput): Promise<SearchResult | NotFound>;
  get(input: IdInput): Promise<Details | NotFound>;
  parent(input: IdInput): Promise<Place | NotFound>;
  children(input: IdInput): Promise<Children | NotFound>;
  neighbors(input: IdInput): Promise<Neighbors | NotFound>;
  outline(input: IdInput): Promise<Outline | NotFound>;
  within(input: WithinInput): Promise<Within | NotFound>;
  /** Run a tool by name with its JSON input. */
  call(name: string, input: Record<string, unknown>): Promise<unknown>;
  /** Load the index now (optional). */
  ready(): Promise<unknown>;
}

export declare function locate(input: LocateInput): Promise<Located | NotFound>;
export declare function search(input: SearchInput): Promise<SearchResult | NotFound>;
export declare function get(input: IdInput): Promise<Details | NotFound>;
export declare function parent(input: IdInput): Promise<Place | NotFound>;
export declare function children(input: IdInput): Promise<Children | NotFound>;
export declare function neighbors(input: IdInput): Promise<Neighbors | NotFound>;
export declare function outline(input: IdInput): Promise<Outline | NotFound>;
export declare function within(input: WithinInput): Promise<Within | NotFound>;
export declare function call(name: string, input: Record<string, unknown>): Promise<unknown>;
export declare function ready(): Promise<void>;

/** JSON-Schema tool definitions for AI agents (also in nepal_geo/tools.json). */
export declare const tools: Tool[];
export declare const TOOL_NAMES: string[];
export declare function toNepaliDigits(n: number | string): string;

export interface Options {
  /** Load a bundled data file ("index.json.gz" or "geo/NP0550.bin") and resolve to its bytes. */
  load?: (path: string) => Promise<Uint8Array>;
  /** Gunzip replacement for environments without DecompressionStream. */
  gunzip?: (bytes: Uint8Array) => Promise<Uint8Array>;
}
export declare function createNepalGeo(options?: Options): NepalGeoApi;
export declare class NepalGeo implements NepalGeoApi {
  constructor(options: Options & { load: (path: string) => Promise<Uint8Array> });
  locate(input: LocateInput): Promise<Located | NotFound>;
  search(input: SearchInput): Promise<SearchResult | NotFound>;
  get(input: IdInput): Promise<Details | NotFound>;
  parent(input: IdInput): Promise<Place | NotFound>;
  children(input: IdInput): Promise<Children | NotFound>;
  neighbors(input: IdInput): Promise<Neighbors | NotFound>;
  outline(input: IdInput): Promise<Outline | NotFound>;
  within(input: WithinInput): Promise<Within | NotFound>;
  call(name: string, input: Record<string, unknown>): Promise<unknown>;
  ready(): Promise<unknown>;
}

declare const _default: {
  locate: typeof locate; search: typeof search; get: typeof get; parent: typeof parent; children: typeof children;
  neighbors: typeof neighbors; outline: typeof outline; within: typeof within; call: typeof call; ready: typeof ready;
  tools: Tool[]; createNepalGeo: typeof createNepalGeo;
};
export default _default;
