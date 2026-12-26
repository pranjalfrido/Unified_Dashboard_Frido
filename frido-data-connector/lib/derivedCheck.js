// Derived numbers in an answer, recomputed in code from the answer's own numbers (Suraj, 21 Dec 2026, canary 00114: MyFrido
// "blended ASP moved from ₹1,385 to ₹1,363 (across all D2C)" — the answer's own table gives gross ÷ units = ₹1,274 → ₹1,158).
// The number check only proves that a number exists in a tool result; an ASP / AOV / % change / share the model worked out (or
// copied from another scope) is checked here against the numbers it is derived from.
//
//   derivedFix(text) → { text, fixed: [labels] }
//     ASP / AOV in prose      ₹ values next to "ASP" / "average selling price" / "AOV" / "average order value" must equal
//                             gross revenue ÷ units (orders) from the answer's metric table, per period column ("from X to Y" =
//                             previous → current). Wrong → replaced; a scope note right after them ("(across all D2C)") goes.
//     % change in a table     a Change column cell must equal (current − previous) ÷ previous of its row; wrong → replaced.
//     % change in prose       "from ₹A to ₹B … −x%", "₹B, down from ₹A (−x%)": the % must match; wrong → replaced.
//     share in prose          "₹A … x% of …" against the headline total (first line): wrong → replaced.
//   Values are compared as intervals: every shown number stands for anything that rounds to it (₹17.65 Cr = 17.645–17.655 Cr),
//   so a claim is only replaced when no rounding of the inputs can give it.
// Pure functions, no I/O, unit-tested in scripts/test-derived-check.mjs.
import { indianInt } from './format.js';

const SCALE = { Cr: 1e7, L: 1e5, K: 1e3 };
const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const AMT_SRC = '(₹\\s?)?([+−-]?\\d(?:[\\d,]*\\d)?(?:\\.\\d+)?)\\s?(%|Cr|L|K)?(?![A-Za-z0-9])';
const isRow = l => /^\s*\|.*\|\s*$/.test(l);
const isSep = l => /^\s*\|[\s:|-]+\|\s*$/.test(l);
const cellsOf = l => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
const plain = c => String(c).replace(/\*\*|`/g, '').trim();

// a shown number → value and the interval of everything that rounds to it
export function amount(str) {
  const m = new RegExp(`^\\s*${AMT_SRC}`).exec(plain(str));
  if (!m) return null;
  const n = m[2].replace(/,/g, '').replace('−', '-').replace(/^\+/, '');
  const v0 = Number(n);
  if (!Number.isFinite(v0)) return null;
  const dec = (n.split('.')[1] || '').length;
  const unit = m[3] || '';
  const scale = SCALE[unit] || 1;
  const half = 0.5 * 10 ** -dec * scale;
  const v = v0 * scale;
  return { v, lo: v - half, hi: v + half, dec, unit, rs: !!m[1], pct: unit === '%' };
}
const div = (a, b) => (b.lo > 0 ? { v: a.v / b.v, lo: a.lo / b.hi, hi: a.hi / b.lo } : null);
const change = (cur, prev) => (prev.lo > 0 ? { v: (cur.v - prev.v) / prev.v * 100, lo: (cur.lo - prev.hi) / prev.hi * 100, hi: (cur.hi - prev.lo) / prev.lo * 100 } : null);
// does the claim (shown at its own precision) fit the computed interval?
const fits = (claim, iv) => claim.hi >= iv.lo - 1e-9 && claim.lo <= iv.hi + 1e-9;

// "1–20 Dec 2026" → a sortable key; null when the header has no month
function periodKey(h) {
  const m = /(?:(\d{1,2})\s*(?:[–-]\s*(\d{1,2}))?\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:\s+'?(\d{2,4}))?/i.exec(h);
  if (!m) return /\b(?:prev|previous|last|prior|before)\b/i.test(h) ? -1 : null;
  const y = m[4] ? (m[4].length === 2 ? 2000 + Number(m[4]) : Number(m[4])) : 0;
  return y * 400 + MON[m[3].toLowerCase()] * 32 + Number(m[2] || m[1] || 0);
}

// the answer's metric table with two period columns (or one): rows by kind, columns as [current, previous]
export function metricTable(text) {
  const lines = String(text).split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (!isRow(lines[i]) || !isSep(lines[i + 1] || '')) continue;
    const head = cellsOf(lines[i]).map(plain);
    const periodCols = head.map((h, j) => j).filter(j => j > 0 && !/\b(?:change|Δ|diff|delta|share|growth|% of)\b/i.test(head[j]) && !/^%$/.test(head[j]));
    const changeCol = head.findIndex((h, j) => j > 0 && /\b(?:change|Δ|delta|growth)\b/i.test(h));
    const rows = [];
    let k = i + 2;
    for (; k < lines.length && isRow(lines[k]); k++) rows.push({ line: k, cells: cellsOf(lines[k]) });
    const find = re => rows.find(r => re.test(plain(r.cells[0])));
    const rev = find(/^(?:gross\s+)?(?:revenue|sales)\b/i) || find(/revenue/i);
    const units = find(/^units?\b|\bunits sold\b|\bqty\b|\bquantity\b/i);
    const orders = find(/^orders?\b/i);
    if (!rev || (!units && !orders) || !periodCols.length || periodCols.length > 2) { i = k; continue; }
    let cols = periodCols;
    if (cols.length === 2) {
      const [ka, kb] = cols.map(j => periodKey(head[j]));
      if (ka != null && kb != null && ka < kb) cols = [cols[1], cols[0]];
    }
    return { start: i, end: k, head, cols, changeCol, rows, rev, units, orders };
  }
  return null;
}

const per = (tbl, row, col) => {
  const a = amount(tbl.rev.cells[col] || ''), b = row && amount(row.cells[col] || '');
  return a && b ? div(a, b) : null;
};
const rupee = v => `₹${indianInt(v)}`;
const signed = (p, dec, minusGlyph) => `${p >= 0 ? '+' : minusGlyph}${Math.abs(p).toFixed(dec)}%`;

const ASP_RE = /\b(?:blended\s+|average\s+|avg\.?\s+)?(?:ASP|average selling price|avg\.? selling price|revenue per unit)\b/i;
const AOV_RE = /\b(?:blended\s+|average\s+|avg\.?\s+)?(?:AOV|average order value|avg\.? order value|revenue per order)\b/i;

function fixPerUnit(line, tbl, fixed) {
  let out = line;
  for (const [re, row, label] of [[ASP_RE, tbl.units, 'asp'], [AOV_RE, tbl.orders, 'aov']]) {
    if (!row) continue;
    const m = re.exec(out);
    if (!m) continue;
    const calc = tbl.cols.map(c => per(tbl, row, c));
    if (calc.some(x => !x)) continue;
    const from = m.index + m[0].length;
    const tail = out.slice(from, from + 140);
    const two = new RegExp(`from\\s+\\**(₹\\s?[\\d,]+(?:\\.\\d+)?)\\**\\s+to\\s+\\**(₹\\s?[\\d,]+(?:\\.\\d+)?)\\**`, 'i').exec(tail)
      || new RegExp(`(₹\\s?[\\d,]+(?:\\.\\d+)?)\\**\\s*,?\\s*(?:vs\\.?|versus|against|(?:down|up) from|from)\\s+\\**(₹\\s?[\\d,]+(?:\\.\\d+)?)`, 'i').exec(tail);
    if (two && calc.length === 2) {
      const fromTo = /^from/i.test(two[0]);
      const [pv, cv] = fromTo ? [two[1], two[2]] : [two[2], two[1]];
      const ok = fits(amount(pv), calc[1]) && fits(amount(cv), calc[0]);
      if (ok) continue;
      const newPv = rupee(calc[1].v), newCv = rupee(calc[0].v);
      let seg = fromTo ? two[0].replace(two[1], newPv).replace(two[2], newCv) : two[0].replace(two[1], newCv).replace(two[2], newPv);
      const at = from + two.index;
      let rest = out.slice(at + two[0].length);
      rest = rest.replace(/^\**\s*\((?:across|for|on|of|in|over)\s[^()]{1,40}\)/i, m2 => (m2.startsWith('**') ? '**' : ''));
      out = out.slice(0, at) + seg + rest;
      fixed.push(label);
      continue;
    }
    const one = /^[^₹.]{0,40}?(₹\s?[\d,]+(?:\.\d+)?)(?!\s?(?:Cr|L|K)\b)/.exec(tail);
    if (!one) continue;
    const a = amount(one[1]);
    if (calc.some(c => fits(a, c))) continue;
    const at = from + one.index + one[0].length - one[1].length;
    out = out.slice(0, at) + rupee(calc[0].v) + out.slice(at + one[1].length);
    fixed.push(label);
  }
  return out;
}

const CHANGE_WORDS = /\b(?:decline|declined|drop|dropped|down|fell|fall|lower|decrease|decreased|dip|up|rose|rise|grew|growth|higher|increase|increased|change|gain)\b/i;
const NEG_WORDS = /\b(?:decline|declined|drop|dropped|down|fell|fall|lower|decrease|decreased|dip)\b/i;
// "from ₹A to ₹B … x%" / "₹B … (down|up) from ₹A … x%": the % change must be (B − A) ÷ A
function fixProseChange(line, fixed) {
  const pats = [
    { re: new RegExp(`\\bfrom\\s+\\**${AMT_SRC}\\**(?:\\s+in\\s+[^,;.()]{1,30}?)?\\s+to\\s+\\**${AMT_SRC}`, 'i'), prev: 1, cur: 4 },
    { re: new RegExp(`${AMT_SRC}\\**(?:\\s*\\([^()\\n]{1,40}\\))?[^₹%\\n]{0,40}?\\b(?:down|up)\\s+from\\s+\\**${AMT_SRC}`, 'i'), prev: 4, cur: 1 },
  ];
  for (const { re, prev, cur } of pats) {
    const m = re.exec(line);
    if (!m) continue;
    const a = amount((m[prev] || '') + m[prev + 1] + (m[prev + 2] ? ` ${m[prev + 2]}` : ''));
    const b = amount((m[cur] || '') + m[cur + 1] + (m[cur + 2] ? ` ${m[cur + 2]}` : ''));
    if (!a || !b || a.pct || b.pct || a.rs !== b.rs || !(a.lo > 0)) continue;
    const after = line.slice(m.index + m[0].length);
    const pm = /^[^₹\n]{0,60}?([+−-]?\d+(?:\.\d+)?)\s?%/.exec(after);
    if (!pm || !CHANGE_WORDS.test(line)) continue;
    const iv = change(b, a);
    const shown = amount(`${pm[1]}%`);
    let claim = shown;
    if (!/^[+−-]/.test(pm[1]) && NEG_WORDS.test(after.slice(0, pm.index) + line.slice(Math.max(0, m.index - 30), m.index))) claim = { ...shown, v: -shown.v, lo: -shown.hi, hi: -shown.lo };
    if (fits(claim, iv)) continue;
    const numStart = line.indexOf(pm[1], m.index + m[0].length + pm.index);
    const glyph = /−/.test(pm[1]) || /−/.test(line) ? '−' : '-';
    const rep = /^[+−-]/.test(pm[1]) ? signed(iv.v, shown.dec, glyph).replace('%', '') : Math.abs(iv.v).toFixed(shown.dec);
    line = line.slice(0, numStart) + rep + line.slice(numStart + pm[1].length);
    fixed.push('change_pct');
    return line;
  }
  return line;
}

// "₹A … x% of <whole>": against the headline total
function fixShare(line, whole, fixed) {
  if (!whole) return line;
  const re = new RegExp(`(₹\\s?\\d(?:[\\d,]*\\d)?(?:\\.\\d+)?\\s?(?:Cr|L|K)?)(?![A-Za-z0-9])[^₹%\\n]{0,50}?(\\d+(?:\\.\\d+)?)\\s?%\\s+of\\b`, 'g');
  let out = line;
  for (const m of [...line.matchAll(re)]) {
    const part = amount(m[1]);
    if (!part || !(part.v < whole.v)) continue;
    const iv = div(part, whole);
    const s = amount(`${m[2]}%`);
    const ivp = { v: iv.v * 100, lo: iv.lo * 100, hi: iv.hi * 100 };
    if (fits(s, ivp)) continue;
    const idx = out.indexOf(m[0]);
    if (idx < 0) continue;
    const fixedSeg = m[0].replace(new RegExp(`${m[2].replace('.', '\\.')}(\\s?%\\s+of)$`), `${ivp.v.toFixed(Math.max(1, s.dec))}$1`);
    out = out.slice(0, idx) + fixedSeg + out.slice(idx + m[0].length);
    fixed.push('share');
  }
  return out;
}

export function derivedFix(text) {
  const t = String(text || '');
  const fixed = [];
  if (!t) return { text: t, fixed };
  const lines = t.split('\n');
  const tbl = metricTable(t);
  // table: Change column
  if (tbl && tbl.changeCol > 0 && tbl.cols.length === 2) {
    for (const r of tbl.rows) {
      const cell = r.cells[tbl.changeCol];
      const pm = /^(\**)\s*([+−-]?\d+(?:\.\d+)?)\s?%(\**)$/.exec(String(cell || '').trim());
      if (!pm) continue;
      const cur = amount(r.cells[tbl.cols[0]] || ''), prev = amount(r.cells[tbl.cols[1]] || '');
      if (!cur || !prev || cur.pct || prev.pct) continue;
      const iv = change(cur, prev);
      if (!iv) continue;
      const shown = amount(`${pm[2]}%`);
      if (fits(shown, iv)) continue;
      const glyph = /−/.test(pm[2]) || /−/.test(t) ? '−' : '-';
      const cells = [...r.cells];
      cells[tbl.changeCol] = `${pm[1]}${signed(iv.v, shown.dec, glyph)}${pm[3]}`;
      lines[r.line] = `| ${cells.join(' | ')} |`;
      fixed.push('table_change');
    }
  }
  const firstIdx = lines.findIndex(l => l.trim());
  const headWhole = (() => {
    const l = lines[firstIdx] || '';
    if (isRow(l)) return null;
    const m = /(₹\s?\d(?:[\d,]*\d)?(?:\.\d+)?\s?(?:Cr|L|K)?)(?![A-Za-z0-9])/.exec(plain(l));
    return m ? amount(m[1]) : null;
  })();
  for (let i = 0; i < lines.length; i++) {
    if (isRow(lines[i]) || !lines[i].trim() || /^\W*source\b/i.test(lines[i])) continue;
    let l = lines[i];
    if (tbl) l = fixPerUnit(l, tbl, fixed);
    l = fixProseChange(l, fixed);
    if (i !== firstIdx) l = fixShare(l, headWhole, fixed);
    lines[i] = l;
  }
  return { text: lines.join('\n'), fixed };
}
