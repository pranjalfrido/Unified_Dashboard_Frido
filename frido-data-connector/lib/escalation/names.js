// Escalation finder (NAVAI_ESCALATION=1): customer-name matching. Pure.
//
// A complaint gives a name the way a person typed it on social media ("Ashish Kumar", "aashish", "A. Kumar", "Kumar Ashish").
// The courier / Shopify tables store it the way the customer typed it at checkout. Both go through the SAME light phonetic
// normalisation — in JS here and in SQL (normSql) — so the cheap SQL pre-filter and the score below agree:
//   lower case, letters only; aa→a ee→i oo→u y→i; sh→s ph→f w→v z→j q→k ck→k; aspirated kh gh ch? (no: ch stays) th dh bh→t d b;
//   doubled consonants collapsed (kk→k, ss→s …). "Aashish" = "Ashish" = "Asish"; "Abhishek" = "Abisek".
// The pre-filter matches on ANCHOR tokens: the typed name's words that are not very common surnames (kumar, singh, sharma …),
// each with edit distance ≤ 1 when 5+ letters long. A name of only common words ("Kumar Singh") needs every word to match.
// Candidate names are used only for the score here; they are never shown (lib/escalation/card.js shows what the person typed).

export const PAIRS = [
  ['aa', 'a'], ['ee', 'i'], ['oo', 'u'], ['y', 'i'], ['sh', 's'], ['ph', 'f'], ['w', 'v'], ['z', 'j'], ['q', 'k'], ['ck', 'k'],
  ['kh', 'k'], ['gh', 'g'], ['th', 't'], ['dh', 'd'], ['bh', 'b'],
  ['kk', 'k'], ['ss', 's'], ['tt', 't'], ['nn', 'n'], ['ll', 'l'], ['mm', 'm'], ['pp', 'p'], ['rr', 'r'], ['dd', 'd'], ['bb', 'b'],
  ['gg', 'g'], ['jj', 'j'], ['vv', 'v'], ['ff', 'f'], ['cc', 'c'], ['hh', 'h'],
];
export function normName(s) {
  let t = String(s || '').toLowerCase().replace(/[^a-z ]+/g, ' ');
  for (const [a, b] of PAIRS) t = t.split(a).join(b);
  return t.replace(/\s+/g, ' ').trim();
}
// the same chain in SQL (BigQuery has no back-references, so the pairs are explicit REPLACEs, applied in the same order)
export function normSql(col) {
  let e = `REGEXP_REPLACE(LOWER(IFNULL(${col}, '')), r'[^a-z ]+', ' ')`;
  for (const [a, b] of PAIRS) e = `REPLACE(${e}, '${a}', '${b}')`;
  return `TRIM(REGEXP_REPLACE(${e}, r'\\s+', ' '))`;
}

// very common Indian surnames / name words: never the only anchor when a rarer word was typed
export const COMMON = new Set(['kumar', 'kumari', 'singh', 'sharma', 'verma', 'gupta', 'yadav', 'khan', 'devi', 'patel', 'shah', 'jain', 'das', 'sahu',
  'mishra', 'pandey', 'tiwari', 'chauhan', 'thakur', 'rao', 'reddy', 'nair', 'joshi', 'mehta', 'agarwal', 'aggarwal', 'ali', 'ahmed', 'mohammad',
  'mohammed', 'md', 'shaikh', 'sheikh', 'prasad', 'lal', 'chand', 'bai', 'ben', 'bhai', 'kaur', 'mr', 'mrs', 'ms', 'dr', 'sri', 'shri', 'smt']
  .map(normName));

// typed name → { tokens: normalised words, initials: single letters, anchors, need }
export function nameQuery(typed) {
  const words = String(typed || '').replace(/[._]/g, ' ').split(/\s+/).map(w => w.trim()).filter(Boolean);
  const initials = words.filter(w => /^[a-z]$/i.test(w)).map(w => w.toLowerCase());
  const tokens = words.filter(w => w.replace(/[^a-z]/gi, '').length >= 2).map(normName).filter(t => t.length >= 2 && !['mr', 'mrs', 'ms', 'dr'].includes(t));
  const rare = tokens.filter(t => !COMMON.has(t) && t.length >= 3);
  const anchors = rare.length ? rare : tokens;
  return { tokens, initials, anchors: [...new Set(anchors)].slice(0, 3), need: rare.length ? 1 : Math.min(tokens.length, 3) };
}

export function editDistance(a, b) {
  a = String(a); b = String(b);
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m || !n) return m || n;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
// one typed word vs one stored word: 1 exact (after normalisation), 0.85 one letter off (5+ letters), 0.7 prefix (4+ letters), else 0
export function wordSim(t, w) {
  if (!t || !w) return 0;
  if (t === w) return 1;
  if (t.length >= 5 && w.length >= 4 && editDistance(t, w) <= 1) return 0.85;
  if (t.length >= 4 && (w.startsWith(t) || (w.length >= 4 && t.startsWith(w)))) return 0.7;
  return 0;
}
// typed name vs a stored full name → { sim 0..1, how } (order-insensitive; initials count when a word starts with them)
export function nameScore(q, stored) {
  const words = normName(stored).split(' ').filter(Boolean);
  if (!words.length || (!q.tokens.length && !q.initials.length)) return { sim: 0, how: 'no name' };
  const used = new Set();
  let total = 0, matched = 0, fuzzy = 0;
  for (const t of q.tokens) {
    let best = 0, bi = -1;
    words.forEach((w, i) => { if (used.has(i)) return; const s = wordSim(t, w); if (s > best) { best = s; bi = i; } });
    if (bi >= 0 && best > 0) { used.add(bi); matched++; if (best < 1) fuzzy++; }
    total += best * (COMMON.has(t) ? 0.6 : 1);
  }
  for (const c of q.initials) { const i = words.findIndex((w, k) => !used.has(k) && w.startsWith(normName(c) || c)); if (i >= 0) { used.add(i); total += 0.4; matched++; } }
  const max = q.tokens.reduce((s, t) => s + (COMMON.has(t) ? 0.6 : 1), 0) + q.initials.length * 0.4;
  const sim = max ? Math.min(1, total / max) : 0;
  const n = q.tokens.length + q.initials.length;
  const how = matched === 0 ? 'name differs' : matched === n ? (fuzzy ? 'name matches (spelling differs slightly)' : n > 1 ? 'name matches every word you typed' : 'name matches') : `name matches ${matched} of ${n} words you typed`;
  return { sim: Math.round(sim * 100) / 100, how };
}
