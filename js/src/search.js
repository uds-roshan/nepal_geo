// Name search: exact, phonetic (common romanisation variants), prefix and typo-tolerant matching,
// in English or Nepali, plus ward queries ("Sandhikharka 4", "सन्धिखर्क-४") and postal codes.

const NE_DIGITS = '०१२३४५६७८९';
const ACCENTS = { 'ā': 'a', 'á': 'a', 'à': 'a', 'â': 'a', 'ä': 'a', 'ī': 'i', 'í': 'i', 'ì': 'i', 'î': 'i', 'ï': 'i', 'ū': 'u', 'ú': 'u', 'ù': 'u', 'û': 'u', 'ü': 'u', 'ē': 'e', 'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e', 'ō': 'o', 'ó': 'o', 'ò': 'o', 'ô': 'o', 'ö': 'o', 'ṅ': 'n', 'ñ': 'n', 'ṇ': 'n', 'ṃ': 'm', 'ṁ': 'm', 'ṛ': 'r', 'ṣ': 's', 'ś': 's', 'ṭ': 't', 'ḍ': 'd', 'ḥ': 'h' };

export const asciiDigits = (s) => s.replace(/[०-९]/g, (d) => String(NE_DIGITS.indexOf(d)));
const isNepali = (s) => /[ऀ-ॿ]/.test(s);

// Latin: lower case, accents removed, letters and digits only.
export function plainKey(s) {
  let out = '';
  for (const ch of s.toLowerCase()) {
    const c = ACCENTS[ch] || ch;
    if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')) out += c;
  }
  return out;
}
// Latin phonetic key: folds common Nepali romanisation variants (dh/d, aa/a, sh/s, v/w/b, double letters).
export function soundKey(s) {
  return plainKey(s)
    .replace(/([bcdgjkpt])h/g, '$1')
    .replace(/sh/g, 's')
    .replace(/ph/g, 'f')
    .replace(/[vw]/g, 'b')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/(.)\1+/g, '$1');
}
// Nepali: drop spaces/joiners/nukta, fold long/short vowels, chandrabindu, ब/व and श/ष/स.
export function nepaliKey(s) {
  return s
    .replace(/[\s‌‍़.\-,]/g, '')
    .replace(/ी/g, 'ि').replace(/ू/g, 'ु').replace(/ँ/g, 'ं').replace(/व/g, 'ब').replace(/[शष]/g, 'स');
}

// Optimal string alignment distance; returns Infinity once it exceeds max.
export function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return Infinity;
  let prev2 = null, prev = new Array(b.length + 1), cur;
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur = new Array(b.length + 1);
    cur[0] = i;
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return Infinity;
    prev2 = prev; prev = cur;
  }
  return prev[b.length] <= max ? prev[b.length] : Infinity;
}

const maxTypos = (len) => (len <= 4 ? 0 : len <= 7 ? 1 : len <= 11 ? 2 : 3);

// Name keys are computed once per area.
function keysOf(a) {
  return a._keys || (a._keys = { p: plainKey(a.name), s: soundKey(a.name), ne: nepaliKey(a.name_ne || '') });
}

// Score how well query keys `q` match an area's name; 0 = no match.
function scoreName(q, a) {
  const nameNe = a.name_ne, K = keysOf(a);
  if (q.ne) {
    const k = K.ne;
    if (!k) return 0;
    if (nameNe === q.raw) return 1000;
    if (k === q.ne) return 900;
    const d = editDistance(q.ne, k, maxTypos(q.ne.length));
    if (d === 1) return 750;
    if (q.ne.length >= 2 && k.startsWith(q.ne)) return 700 - Math.min(99, k.length - q.ne.length);
    if (d === 2) return 650;
    if (q.ne.length >= 3 && k.includes(q.ne)) return 500;
    if (d === 3) return 400;
    return 0;
  }
  const p = K.p, s = K.s;
  if (!q.plain) return 0;
  if (p === q.plain) return 1000;
  if (s === q.sound) return 900;
  const d = Math.min(editDistance(q.plain, p, maxTypos(q.plain.length)), editDistance(q.sound, s, maxTypos(q.sound.length)));
  if (d === 1) return 750;
  if (q.plain.length >= 2 && p.startsWith(q.plain)) return 700 - Math.min(99, p.length - q.plain.length);
  if (q.sound.length >= 2 && s.startsWith(q.sound)) return 690 - Math.min(99, s.length - q.sound.length);
  if (d === 2) return 650;
  if (q.plain.length >= 3 && p.includes(q.plain)) return 500;
  if (d === 3) return 400;
  return 0;
}

const LEVEL_RANK = { province: 0, district: 1, municipality: 2, ward: 3 };
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function keys(text) {
  const raw = text.trim();
  return isNepali(raw) ? { raw, ne: nepaliKey(raw) } : { raw, plain: plainKey(raw), sound: soundKey(raw) };
}

export function searchAreas(geo, query, level, limit) {
  const text = asciiDigits(query).trim();
  const results = new Map(); // id -> [score, area]
  const add = (a, score) => {
    if (level && a.level !== level) return;
    const prev = results.get(a.id);
    if (!prev || prev[0] < score) results.set(a.id, [score, a]);
  };

  // Id ("NP0550302", "NP0550302-04") or postal code ("50504", "5050404").
  const byId = geo._area(text);
  if (byId) add(byId, 2000);
  if (/^\d{5}$|^\d{7}$/.test(text) && geo.byPostal.has(text)) add(geo.byPostal.get(text), 2000);

  // "name, context": the context must match an ancestor's name.
  const [head, ...ctx] = text.split(',').map((s) => s.trim()).filter(Boolean);
  if (!head) return [];
  const ctxKeys = ctx.map(keys);
  const fitsContext = (a) => ctxKeys.every((k) => {
    for (let p = a.parent; p; p = p.parent) if (scoreName(k, p) >= 650) return true;
    return false;
  });

  const scan = (q, levels, fn) => {
    for (const list of geo.lists) {
      for (const a of list) {
        if (!levels.includes(a.level)) continue;
        const s = scoreName(q, a);
        if (s && fitsContext(a)) fn(a, s);
      }
    }
  };

  // Ward query: "<municipality> [ward|wada|वडा|no.] <number>".
  const wm = head.match(/^(.*?)[\s\-–,.#]*(?:ward|wada|wd|वडा)?\s*(?:no\.?|नं\.?)?\s*[-#]?\s*(\d{1,2})$/i);
  if (wm && wm[1].trim() && !/^\d+$/.test(wm[1].trim())) {
    const n = Number(wm[2]);
    scan(keys(wm[1]), ['municipality'], (m, s) => {
      const w = m.children.find((c) => c.number === n);
      if (w) add(w, s + 1);
    });
  }
  scan(keys(head), ['province', 'district', 'municipality'], add);

  return [...results.values()]
    .sort((x, y) => y[0] - x[0] || LEVEL_RANK[x[1].level] - LEVEL_RANK[y[1].level] || cmp(x[1].name.length, y[1].name.length) || cmp(x[1].id, y[1].id))
    .slice(0, limit)
    .map(([, a]) => a);
}
