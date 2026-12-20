// "Every number in an answer comes from a tool, never from the model's own arithmetic."
//
// knownNumbers(texts)   all numbers that appear in the tool results (raw and formatted: 66,074 / 1,53,451 / ₹1.5 L / 12.3% / 66.07K)
// unverified(answer, k) numbers in the model's text that are not in the tool results (allowing formatting and rounding)
//
// What is checked: rupee amounts, percentages, K / L / Cr / M amounts, decimals, and plain numbers of 1,000 or more (not years).
// What is not: small whole numbers (counts like "3 SKUs", dates, day numbers, list numbers), years, and anything inside a
// SKU code or size ("FR-OPC-L1", "35x40x8"). A number is verified when a tool result holds a value that rounds to what is shown,
// at the precision shown (₹5.13 L matches 513,000 within ±₹500).

const SCALE = { cr: 1e7, l: 1e5, k: 1e3, m: 1e6 };
const NUM = /(?<![A-Za-z0-9_\-.,])(₹\s?)?(-?\d(?:[\d,]*\d)?(?:\.\d+)?)(\s?%|\s?(?:Cr|L|K|M)(?![A-Za-z0-9]))?(?![A-Za-z0-9_])/g;

function parse(m) {
  const rupee = !!m[1];
  const raw = m[2];
  const suffix = (m[3] || '').trim();
  const clean = raw.replace(/,/g, '');
  const value = Number(clean);
  if (!Number.isFinite(value)) return null;
  const decimals = (clean.split('.')[1] || '').length;
  const pct = suffix === '%';
  const scale = pct ? 1 : SCALE[suffix.toLowerCase()] || 1;
  return { raw: (m[1] || '') + raw + (m[3] || ''), value, decimals, scale, pct, rupee, plain: !rupee && !suffix, grouped: raw.includes(',') };
}

// Numbers the answer must be able to prove.
function needsProof(t) {
  if (t.pct || t.rupee || !t.plain) return true;                       // %, ₹, K/L/Cr/M
  if (t.decimals > 0) return true;                                     // 1.34, 4.34
  const a = Math.abs(t.value);
  if (!t.grouped && a >= 1900 && a <= 2100) return false;               // a year
  return a >= 1000;                                                    // 66,074 / 18290
}

export function knownNumbers(texts) {
  const vals = [];
  for (const text of texts) {
    for (const m of String(text).matchAll(NUM)) {
      const t = parse(m);
      if (!t) continue;
      const v = t.value * t.scale;
      vals.push(v);
      if (Math.abs(v) <= 2) vals.push(v * 100);                          // a fraction shown as a percentage
    }
  }
  vals.sort((a, b) => a - b);
  return vals;
}

function has(sorted, x, tol) {
  let lo = 0, hi = sorted.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] < x - tol) lo = mid + 1; else hi = mid; }
  return lo < sorted.length && sorted[lo] <= x + tol;
}

export function unverified(answer, known) {
  const bad = [];
  for (const m of String(answer).matchAll(NUM)) {
    const t = parse(m);
    if (!t || !needsProof(t)) continue;
    const x = t.value * t.scale;
    const tol = 0.5 * Math.pow(10, -t.decimals) * t.scale + 1e-6;
    if (!has(known, x, tol) && !has(known, -x, tol)) bad.push(t.raw.trim());
  }
  return [...new Set(bad)];
}

// Simple numbers the answer works out from numbers it shows (Suraj, 20 Dec 2026, item 7): a sum, a difference, a share, a
// ratio or a % change of two verified numbers in the same answer, the sum of 2–3 of them, the sum of a table column (or of
// its first k rows), and a share of a column total. Only numbers of the same kind are combined (₹ with ₹, plain with plain),
// and a share must be part ÷ whole (part ≤ whole), so a random % is not "proved" by some pair of unrelated tool values.
// `totals` = extra wholes the connector itself computed (TOTAL rows), used only as the denominator of a share.
// Returns the subset of `odd` that is still unproved.
const kindOfTok = t => (t.pct ? 'pct' : t.rupee ? 'rs' : 'n');
function tableColumns(answer) {
  const cols = [];
  const lines = String(answer).split('\n');
  let block = [];
  const flush = () => {
    if (block.length >= 3) {
      const rows = block.filter(l => !/^\s*\|[\s:|-]+\|\s*$/.test(l)).slice(1).map(l => l.split('|').slice(1, -1));
      const data = rows.filter(r => !/^\W*(?:grand\s+)?total\b/i.test(r[0] || ''));
      const width = Math.max(0, ...data.map(r => r.length));
      for (let j = 1; j < width; j++) {
        const vals = [];
        for (const r of data) { const m = [...String(r[j] || '').matchAll(NUM)].map(parse).filter(Boolean)[0]; if (m) vals.push(m); }
        if (vals.length >= 2) cols.push(vals);
      }
    }
    block = [];
  };
  for (const l of lines) { if (/^\s*\|.*\|\s*$/.test(l)) block.push(l); else flush(); }
  flush();
  return cols;
}
export function underivable(answer, known, odd, totals = []) {
  if (!odd.length) return [];
  const toks = [...String(answer).matchAll(NUM)].map(parse).filter(t => t && needsProof(t));
  const ver = toks.filter(t => { const x = t.value * t.scale, tol = 0.5 * Math.pow(10, -t.decimals) * t.scale + 1e-6; return has(known, x, tol) || has(known, -x, tol); });
  const uniq = (arr) => [...new Map(arr.map(t => [`${kindOfTok(t)}|${t.value * t.scale}`, t])).values()];
  const V = uniq(ver).slice(0, 60);
  const cols = tableColumns(answer);
  // two passes: a number proved in pass 1 (₹15.68 Cr = a + b) may be the part of a share in pass 2 (48.5% of the whole)
  let todo = [...odd];
  for (let pass = 0; pass < 2; pass++) {
    const left = proveAll(todo, toks, V, cols, totals);
    if (left.length === todo.length) return left;
    for (const raw of todo) if (!left.includes(raw)) { const t = toks.find(x => x.raw.trim() === raw); if (t) V.push(t); }
    todo = left;
  }
  return todo;
}
function proveAll(odd, toks, V, cols, totals) {
  const left = [];
  for (const raw of odd) {
    const t = toks.find(x => x.raw.trim() === raw);
    if (!t) { left.push(raw); continue; }
    const x = t.value * t.scale, tol = 0.5 * Math.pow(10, -t.decimals) * t.scale + 1e-6;
    const near = c => Number.isFinite(c) && Math.abs(Math.abs(c) - Math.abs(x)) <= tol;
    let ok = false;
    if (t.pct) {
      // share = part ÷ whole, % change = (b − a) ÷ a, both of the same kind
      const wholes = [...V.filter(v => !v.pct), ...totals.map(v => ({ value: v, scale: 1, rupee: false, pct: false, any: true }))];
      outer: for (const a of V) {
        if (a.pct) continue;
        const av = a.value * a.scale;
        for (const b of wholes) {
          if (b === a || (!b.any && kindOfTok(a) !== kindOfTok(b))) continue;
          const bv = b.value * (b.scale || 1);
          if (!bv) continue;
          if (Math.abs(av) <= Math.abs(bv) && near((100 * av) / bv)) { ok = true; break outer; }
          if (!b.any && near((100 * (av - bv)) / bv)) { ok = true; break outer; }
        }
      }
      // difference of two percentages (pp change), sum of shares
      if (!ok) for (const a of V) for (const b of V) if (a !== b && a.pct && b.pct && (near(a.value - b.value) || near(a.value + b.value))) ok = true;
      // a share of a table column total / of the first k rows
      if (!ok) for (const col of cols) {
        if (col[0].pct) continue;
        const vals = col.map(c => c.value * c.scale), sum = vals.reduce((s, v) => s + v, 0);
        let pre = 0;
        for (const v of vals) { pre += v; if (near((100 * v) / sum) || near((100 * pre) / sum)) { ok = true; break; } }
        if (ok) break;
      }
    } else {
      const same = V.filter(v => kindOfTok(v) === kindOfTok(t));
      // a ratio (1.76 times): two numbers of the same kind, any kind
      if (!t.rupee && t.scale === 1 && t.decimals > 0) {
        for (const a of V) for (const b of V) if (!ok && a !== b && !a.pct && !b.pct && kindOfTok(a) === kindOfTok(b) && b.value && near((a.value * a.scale) / (b.value * b.scale))) ok = true;
      }
      for (let i = 0; i < same.length && !ok; i++) for (let j = 0; j < same.length && !ok; j++) {
        if (i === j) continue;
        const a = same[i].value * same[i].scale, b = same[j].value * same[j].scale;
        if (near(a + b) || near(a - b)) ok = true;
        else for (let k = j + 1; k < same.length && !ok; k++) if (k !== i && near(a + b + same[k].value * same[k].scale)) ok = true;
      }
      if (!ok) for (const col of cols) {
        if (kindOfTok(col[0]) !== kindOfTok(t)) continue;
        let pre = 0;
        for (const c of col) { pre += c.value * c.scale; if (near(pre)) { ok = true; break; } }
        if (ok) break;
      }
    }
    if (!ok) left.push(raw);
  }
  return left;
}

// TOTAL-row values the connector computed (formatTsv), as raw numbers: wholes for a share.
export function connectorTotals(texts) {
  const out = [];
  for (const text of texts) for (const line of String(text).split('\n')) {
    if (!/^\s*(?:TOTAL|grand\s+total)\b/i.test(line)) continue;
    for (const m of line.matchAll(/\(raw (-?[\d.]+)\)/g)) out.push(Number(m[1]));
    for (const cell of line.split('\t').slice(1)) if (/^[\d,]+$/.test(cell.trim())) out.push(Number(cell.replace(/,/g, '')));
  }
  return out.filter(Number.isFinite);
}

// Replace every markdown table in `answer` with `table` (the first one is replaced, the rest dropped).
export function replaceTables(answer, table) {
  const lines = String(answer).split('\n');
  const out = [];
  let inTable = false, placed = false;
  for (const l of lines) {
    const isRow = /^\s*\|.*\|\s*$/.test(l);
    if (isRow) {
      if (!placed) { out.push(table); placed = true; }
      inTable = true;
      continue;
    }
    if (inTable && l.trim() === '') { inTable = false; out.push(l); continue; }
    inTable = false;
    out.push(l);
  }
  return placed ? out.join('\n') : `${answer}\n\n${table}`;
}

// A markdown table from the connector's own tab-separated result (header line first). Max `limit` rows.
export function tsvToMarkdown(tsv, limit = 15) {
  const lines = String(tsv).split('\n').filter(l => l.includes('\t'));
  if (lines.length < 2) return '';
  const head = lines[0].split('\t');
  const clean = c => String(c).replace(/ \(raw [-\d.]+\)/g, '').replace(/\|/g, '/');
  const rows = lines.slice(1, limit + 1).map(l => l.split('\t'));
  return [`| ${head.map(clean).join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map(r => `| ${r.map(clean).join(' | ')} |`)].join('\n');
}
