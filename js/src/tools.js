// JSON-Schema tool definitions for AI agents ({ name, description, input_schema }).
// The same list ships as schemas/tools.json. Run a tool with call(name, input).
const id = { type: 'string', description: 'Area id, e.g. "NP05" (province), "NP0550" (district), "NP0550302" (municipality), "NP0550302-04" (ward).' };
const coord = (what) => ({ type: ['number', 'string'], description: `${what} in decimal degrees (WGS84). Give as many decimals as you have; fewer decimals mean a less certain answer.` });

export const tools = [
  {
    name: 'locate',
    description: 'Find the ward, municipality, district and province of a point in Nepal. Works offline. Detects swapped lat/lon. If the coordinate is too imprecise to decide, returns the possible wards or municipalities instead of guessing.',
    input_schema: {
      type: 'object',
      properties: {
        lat: coord('Latitude'),
        lon: coord('Longitude'),
        accuracy_m: { type: 'number', description: 'Optional GPS accuracy radius in metres. Overrides the precision implied by the number of decimals.' },
      },
      required: ['lat', 'lon'],
      additionalProperties: false,
    },
  },
  {
    name: 'search',
    description: 'Search Nepal places by name (English or Nepali, typo tolerant), ward ("Sandhikharka 4"), id or postal code ("50504"). Returns ranked matches.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Place name, "Municipality 4" for a ward, an id, or a postal code.' },
        level: { type: 'string', enum: ['province', 'district', 'municipality', 'ward'], description: 'Only return this level.' },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'Maximum results (default 10).' },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'get',
    description: 'Full details of one area: names in English and Nepali, type, postal code, area in km², ward count, label and parents.',
    input_schema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
  },
  {
    name: 'parent',
    description: 'The area one level up (ward -> municipality -> district -> province).',
    input_schema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
  },
  {
    name: 'children',
    description: 'The areas one level down: districts of a province, municipalities of a district, wards of a municipality (in ward-number order).',
    input_schema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
  },
  {
    name: 'neighbors',
    description: 'Areas of the same level that share a border with this one (wards can neighbour wards of other municipalities).',
    input_schema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
  },
  {
    name: 'outline',
    description: 'The boundary of an area as a GeoJSON Feature (MultiPolygon) with bbox and a label point inside the area.',
    input_schema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
  },
  {
    name: 'within',
    description: 'Split a list of points into those inside and outside an area. A point exactly on a border shared by two areas counts for only one of them.',
    input_schema: {
      type: 'object',
      properties: {
        id,
        points: {
          type: 'array',
          description: 'Points to test.',
          items: {
            type: 'object',
            properties: { id: { type: ['string', 'number'], description: 'Your id for the point (defaults to its position).' }, lat: { type: 'number' }, lon: { type: 'number' } },
            required: ['lat', 'lon'],
          },
        },
      },
      required: ['id', 'points'],
      additionalProperties: false,
    },
  },
];
