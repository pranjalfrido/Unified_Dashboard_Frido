// Code fixes for a finished NavAI agent answer, replacing the extra model calls (Suraj, 20 Dec 2026, items 7–10).
// Pure functions, no I/O, unit-tested in scripts/test-answer-fix.mjs.
//
//   fixFormats(text)              bare counts ≥ 1,00,000 written without Indian commas (210091, 1,234,567) → 2,10,091 / 12,34,567.
//                                 ₹ amounts are fixed by sanitizeAnswer (lib/answerGuard.js); this replaces the "format_fix" call.
//   capTables(text, {full})       a markdown table with more than LIST_TOP data rows keeps the top 10 and says "N more — ask for
//                                 the full list". Skipped when the question asks for the full list.
//   headlineFirst(text)           the answer starts with the headline number line: a leading table or heading gets the first
//                                 prose line with a number moved above it, or a headline built from the table.
//   claimCheck(text, {totals})    "majority / most / more than half / half / doubled / tripled / halved" must match the numbers;
//                                 a claim the numbers contradict is replaced by the computed share or change.
//   changeHeadline(q, text)       a change / comparison question gets the % change (pp for % metrics) in the first line.
//   cogsNoteFix(text, note)       one COGS note, copied from the pnl tool's "COGS month used:" line; reworded notes removed.
//   trimToLimit(text, limit)      over the length limit: tables are cut to 5 rows, then trailing prose paragraphs are dropped.
//   finishAnswer(text, opts)      all of the above in order; returns { text, fixes: [names] }.
import { indianInt } from './format.js';
import { LIST_TOP } from './fastLane.js';

const isRow = l => /^\s*\|.*\|\s*$/.test(l);
const isSep = l => /^\s*\|[\s:|-]+\|\s*$/.test(l);
const isTotalCell = c => /^\W*(?:grand\s+)?total\b/i.test(String(c).replace(/\*/g, '').trim());
const cellsOf = l => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
const plainCell = c => String(c).replace(/\*\*/g, '').replace(/`/g, '').trim();

// ── 1. bare big counts ───────────────────────────────────────────────────────
export function fixFormats(text) {
  let t = String(text);
  // western grouping 1,234,567 → 12,34,567 (not inside ₹ amounts, which sanitizeAnswer handles; not decimals)
  t = t.replace(/(?<![\d,.₹#A-Za-z/-])(\d{1,3}(?:,\d{3}){2,})(?![\d,]*\.\d)(?!\d)/g, (m, g) => indianInt(Number(g.replace(/,/g, ''))));
  // bare 6–9 digit counts (not years, not order ids / codes: no letter, # or - next to them)
  t = t.replace(/(?<![\d,.₹#A-Za-z/_-])(\d{6,9})(?![\d,]*\.\d)(?![\d\w/-])(?!\s?(?:Cr|L|K)\b)/g, (m, g) => indianInt(Number(g)));
  return t;
}

// ── 2. tables: top 10 ────────────────────────────────────────────────────────
export const WANTS_FULL = /\b(?:full\s+list|complete\s+list|all\s+(?:the\s+)?(?:skus?|products?|rows?|items?|couriers?|channels?|warehouses?|categories|sub[- ]?categories|facilities)|every\s+(?:sku|product|row|item)|entire\s+list|list\s+all|show\s+all|full\s+table)\b/i;
function tableBlocks(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (isRow(lines[i]) && isSep(lines[i + 1] || '')) {
      let j = i + 2;
      while (j < lines.length && isRow(lines[j])) j++;
      out.push({ start: i, end: j });               // [start, end)
      i = j - 1;
    }
  }
  return out;
}
export function capTables(text, opts = {}) {
  const top = opts.top ?? LIST_TOP;
  if (opts.full) return String(text);
  const lines = String(text).split('\n');
  const blocks = tableBlocks(lines);
  if (!blocks.length) return String(text);
  const out = [];
  let k = 0;
  for (const b of blocks) {
    out.push(...lines.slice(k, b.start + 2));
    const body = lines.slice(b.start + 2, b.end);
    const data = body.filter(l => !isTotalCell(cellsOf(l)[0]));
    const totals = body.filter(l => isTotalCell(cellsOf(l)[0]));
    if (data.length > top) {
      out.push(...data.slice(0, top), ...totals);
      const already = /\bmore\b.*\bfull list\b/i.test(lines[b.end] || '') || /\bmore\b.*\bfull list\b/i.test(lines[b.end + 1] || '');
      if (!already) out.push('', `${data.length - top} more — ask for the full list.`);
    } else out.push(...body);
    k = b.end;
  }
  out.push(...lines.slice(k));
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

// ── 3. headline first ────────────────────────────────────────────────────────
const NOT_HEADLINE = l => !l.trim() || isRow(l) || /^\s*#{1,6}\s/.test(l) || /^\s*(?:_?source\b|_?data\s+as\s+of\b|as\s+of\b|\d+\s+more\b)/i.test(l.replace(/[*_>]/g, ''));
const hasNumber = l => /\d/.test(l.replace(/\b\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\b(?:\s+\d{4})?/gi, '').replace(/\b(?:19|20)\d{2}\b/g, ''));
const pctOf = c => { const m = /(-?\d+(?:\.\d+)?)\s?%/.exec(c); return m ? Number(m[1]) : null; };
export function headlineFirst(text) {
  const lines = String(text).split('\n');
  const first = lines.findIndex(l => l.trim());
  if (first < 0) return String(text);
  const L = lines[first];
  if (!NOT_HEADLINE(L) && hasNumber(L)) return String(text);
  // a later prose line with a number becomes the headline (moved up, not duplicated)
  const idx = lines.findIndex((l, i) => i > first && !NOT_HEADLINE(l) && hasNumber(l) && !/^\s*[-*•]\s/.test(l));
  if (idx > 0) {
    const line = lines[idx].trim();
    const rest = lines.filter((_, i) => i !== idx);
    return [line, '', ...rest].join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  // otherwise a headline from the first table
  const blocks = tableBlocks(lines);
  if (!blocks.length) return String(text);
  const b = blocks[0];
  const head = cellsOf(lines[b.start]).map(plainCell);
  const body = lines.slice(b.start + 2, b.end).map(cellsOf);
  const data = body.filter(r => !isTotalCell(r[0]));
  const total = body.find(r => isTotalCell(r[0]));
  let headline = null;
  const pcol = head.findIndex((h, j) => j > 0 && (/%|share|pct|percent/i.test(h) || data.every(r => pctOf(r[j] || '') !== null)));
  if (pcol > 0 && data.length) {
    const best = data.reduce((a, r) => ((pctOf(r[pcol]) ?? -Infinity) > (pctOf(a[pcol]) ?? -Infinity) ? r : a), data[0]);
    headline = `**${plainCell(best[pcol])}** — ${plainCell(best[0])}, the largest of ${data.length}.`;
  } else if (total) {
    const j = total.findIndex((c, i) => i > 0 && /\d/.test(c));
    if (j > 0) headline = `**${plainCell(total[j])}** total ${head[j] ? head[j].toLowerCase() : ''} across ${data.length} rows.`.replace(/\s+across/, ' across');
  } else if (data.length) {
    const j = data[0].findIndex((c, i) => i > 0 && /\d/.test(c));
    if (j > 0) headline = `**${plainCell(data[0][j])}** — ${plainCell(data[0][0])} (${head[j] ? head[j].toLowerCase() : 'top row'}), top of ${data.length}.`;
  }
  if (!headline) return String(text);
  return [headline, '', ...lines.slice(first)].join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ── 4. claims ────────────────────────────────────────────────────────────────
const SHARE_CLAIM = /\b(?:the\s+)?(?:(?:vast\s+|large\s+|clear\s+)?majority|most|bulk|lion'?s\s+share|more\s+than\s+half|over\s+half|over\s+50\s?%)(?=\s+of\b)/i;
const HALF_CLAIM = /\b(?:about|roughly|nearly|almost|around|close\s+to)?\s*half(?=\s+of\b)/i;
const MULT_CLAIM = /\b(doubled|tripled|halved|twice\s+as\s+(?:much|many|high)|three\s+times)\b/i;
const NUMV = /(₹\s?)?(-?\d(?:[\d,]*\d)?(?:\.\d+)?)\s?(%|Cr|L|K)?(?![A-Za-z0-9])/g;
const SCALE = { Cr: 1e7, L: 1e5, K: 1e3 };
const numsIn = s => [...String(s).replace(/\b\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\b(?:\s+\d{4})?/gi, '').matchAll(NUMV)]
  .map(m => ({ v: Number(m[2].replace(/,/g, '')) * (SCALE[m[3]] || 1), pct: m[3] === '%', rs: !!m[1] }))
  .filter(n => Number.isFinite(n.v) && !(n.v >= 1900 && n.v <= 2100 && !n.rs && !n.pct));
const fmtPct = p => (Math.abs(p) >= 10 ? `${Math.round(p)}%` : `${p.toFixed(1)}%`);
function tablesOf(text) {
  const lines = String(text).split('\n');
  return tableBlocks(lines).map(b => {
    const head = cellsOf(lines[b.start]).map(plainCell);
    const body = lines.slice(b.start + 2, b.end).map(cellsOf);
    return { head, data: body.filter(r => !isTotalCell(r[0])), total: body.find(r => isTotalCell(r[0])) };
  });
}
// The share of the whole held by the table rows the sentence names, or null.
function namedShare(sentence, tables, firstLine, totals) {
  const s = sentence.toLowerCase();
  for (const t of tables) {
    const named = t.data.filter(r => { const lab = plainCell(r[0]).toLowerCase(); return lab.length >= 3 && s.includes(lab); });
    if (!named.length) continue;
    const pcol = t.head.findIndex((h, j) => j > 0 && /%|share|pct|percent/i.test(h));
    if (pcol > 0) {
      const ps = named.map(r => pctOf(r[pcol]));
      if (ps.every(p => p !== null)) return ps.reduce((a, b) => a + b, 0);
    }
    const col = t.head.findIndex((h, j) => j > 0 && t.data.every(r => numsIn(r[j] || '').length));
    if (col < 0) continue;
    const val = r => numsIn(r[col])[0];
    const part = named.reduce((a, r) => a + val(r).v, 0);
    const rs = val(t.data[0]).rs;
    let whole = t.total && numsIn(t.total[col] || '')[0] ? numsIn(t.total[col])[0].v : null;
    if (whole === null) {
      const colSum = t.data.reduce((a, r) => a + val(r).v, 0);
      const cands = [...numsIn(firstLine).filter(n => n.rs === rs && !n.pct).map(n => n.v), ...totals].filter(v => v >= colSum * 0.999);
      whole = cands.length ? Math.min(...cands) : null;
    }
    if (whole) return (100 * part) / whole;
  }
  return null;
}
export function claimCheck(text, opts = {}) {
  const fixes = [];
  const tables = tablesOf(text);
  const lines = String(text).split('\n');
  const firstLine = lines.find(l => l.trim()) || '';
  const out = lines.map(line => {
    if (isRow(line)) return line;
    return line.split(/(?<=[^\d][.!?])\s+(?=[A-Z*"'(])/).map(sent => {
      let s = sent;
      const sm = SHARE_CLAIM.exec(s) || HALF_CLAIM.exec(s);
      if (sm) {
        const isHalf = !SHARE_CLAIM.test(s);
        const pcts = numsIn(s).filter(n => n.pct).map(n => n.v);
        const share = pcts.length === 1 ? pcts[0] : namedShare(s, tables, firstLine, opts.totals || []);
        if (share !== null && Number.isFinite(share)) {
          const ok = isHalf ? share >= 40 && share <= 60 : share > 50;
          if (!ok) {
            const phrase = sm[0].trim();
            const cap = w => (/^[A-Z]/.test(phrase) ? w[0].toUpperCase() + w.slice(1) : w);
            s = pcts.length === 1 ? s.replace(phrase, cap(isHalf ? 'part' : 'a large part')) : s.replace(phrase, fmtPct(share));
            fixes.push(`${phrase} → ${fmtPct(share)}`);
          }
        }
      }
      const mm = MULT_CLAIM.exec(s);
      if (mm) {
        const ns = numsIn(s).filter(n => !n.pct && n.v > 0);
        if (ns.length >= 2) {
          const [a, b] = ns, hi = Math.max(a.v, b.v), lo = Math.min(a.v, b.v), r = hi / lo;
          const w = mm[1].toLowerCase();
          const want = /tripled|three/.test(w) ? 3 : 2;
          if (Math.abs(r - want) / want > 0.1) {
            const rep = /halved/.test(w) ? `fell ${Math.round((1 - lo / hi) * 100)}%` : /twice|three/.test(w) ? `${r.toFixed(1)}× as ${w.split(/\s+/).at(-1)}` : `grew ${Math.round((r - 1) * 100)}%`;
            s = s.replace(mm[0], rep);
            fixes.push(`${mm[0]} → ${rep}`);
          }
        }
      }
      return s;
    }).join(' ');
  });
  return { text: out.join('\n'), fixes };
}

// ── 4b. counts add up (item 18) ──────────────────────────────────────────────
// "52 products … top 10 … remaining 25" → remaining 42. The whole M comes from "N of M" or the first "M products/SKUs/…";
// the part shown K from "top K", "N of M", or the rows of the first table; the rest R must be M − K.
const NOUN = '(?:products?|skus?|items?|rows?|couriers?|categories|category|sub-?categories|warehouses?|facilities|facility|channels?|customers?|states?|cities|campaigns?)';
const nint = x => Number(String(x).replace(/,/g, ''));
export function fixCounts(text) {
  const t = String(text);
  const prose = t.split('\n').filter(l => !isRow(l)).join('\n');
  let M = null, K = null;
  const of = new RegExp(`\\b(?:top|showing|first)\\s+(\\d{1,3})\\s+(?:of|out of)\\s+(\\d[\\d,]*)\\b`, 'i').exec(prose);
  if (of) { K = nint(of[1]); M = nint(of[2]); }
  if (M === null) { const m = new RegExp(`\\b(\\d[\\d,]*)\\s+${NOUN}\\b`, 'i').exec(prose); if (m) M = nint(m[1]); }
  if (K === null) { const k = /\btop\s+(\d{1,3})\b/i.exec(prose); if (k) K = nint(k[1]); }
  if (K === null) { const b = tableBlocks(t.split('\n'))[0]; if (b) K = t.split('\n').slice(b.start + 2, b.end).filter(l => !isTotalCell(cellsOf(l)[0])).length; }
  if (!(M > 0 && K > 0 && K < M)) return t;
  const want = M - K;
  return t.replace(new RegExp(`\\b(remaining|other|the rest of the|the other)\\s+(\\d[\\d,]*)(?=\\s+${NOUN}\\b)|\\b(\\d[\\d,]*)(\\s+(?:more|others?|remaining)\\b)(?=\\s*(?:${NOUN}\\b|[—–(.,;-]|$))`, 'gim'), (m, w1, n1, n2, w2) => {
    const n = nint(n1 ?? n2);
    if (n === want || n === M) return m;
    return n1 !== undefined ? `${w1} ${indianInt(want)}` : `${indianInt(want)}${w2}`;
  });
}

// ── 4c. one COGS note, copied from the P&L result (item 19) ──────────────────
// The pnl tool prints "COGS month used: Nov 2026 uses its own per-SKU cost (actual)". An answer that mentions COGS keeps exactly
// one note, that line as given; every reworded COGS-basis sentence (carried forward / actual / uses … cost / estimated) is
// removed. Sentences with a ₹ or % value are figures, not notes, and stay. No P&L result → the answer is left as it is.
const COGS_WORD = /\b(?:cogs|cost of goods(?: sold)?|per-sku cost|product cost)\b/i;
const COGS_NOTE = /\b(?:carried(?:\s+forward)?|own per-sku cost|its own|actual(?:s)?|uses|used|based on|basis|estimated|provisional|month used|not yet (?:final|available))\b/i;
export function cogsNoteFix(text, note) {
  const t = String(text);
  if (!note || /^not available$/i.test(note.trim()) || !COGS_WORD.test(t)) return t;
  const canon = `COGS basis: ${note.trim().replace(/\.$/, '')}.`;
  const out = [];
  for (const line of t.split('\n')) {
    if (isRow(line) || !COGS_WORD.test(line)) { out.push(line); continue; }
    const kept = line.split(/(?<=[.!?])\s+/).filter(s => !(COGS_WORD.test(s) && COGS_NOTE.test(s) && !/₹|%/.test(s)));
    const joined = kept.join(' ').trim();
    if (joined && !/^[\s*_>•-]*$/.test(joined)) out.push(kept.join(' '));
  }
  const lines = out.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '').split('\n');
  const src = lines.findIndex(l => /^\W*source\b/i.test(l.replace(/[*_>]/g, '')));
  if (src >= 0) lines.splice(src, 0, canon, '');
  else lines.push('', canon);
  return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}

// ── 4d. a change question gets the % change in the headline (item 22) ───────
// "How did MyFrido revenue change …" → the first line carries the change: "₹1.2 Cr vs ₹1.41 Cr (−14.9%)". Taken from the two
// values the headline already gives ("from A to B", "B vs A", "B, down from A"); % metrics get a pp difference. A headline
// that already states a change, or gives fewer than two values of one kind, is left as it is.
export const CHANGE_Q = /\b(?:change[ds]?|vs\.?|versus|compared?|comparison|growth|grew|drop(?:ped)?|declined?|fell|fall(?:en)?|increased?|decreased?|rise|rose|mom|wow|week on week|month on month|previous period|last period)\b/i;
const VAL = '(₹\\s?)?(-?\\d(?:[\\d,]*\\d)?(?:\\.\\d+)?)\\s?(%|Cr|L|K)?(?![A-Za-z0-9])';
const HAS_CHANGE = /[+−-]\s?\d+(?:\.\d+)?\s?(?:%|pp)|\b(?:up|down|higher|lower|rose|fell|grew|dropped|declined|increased|decreased|gained|lost)\s+(?:by\s+)?\**[+−-]?\d+(?:\.\d+)?\s?(?:%|pp)|\(\s*[+−-]?\d+(?:\.\d+)?\s?(?:%|pp)\s*\)/i;
const valOf = (rs, n, u) => ({ v: Number(n.replace(/,/g, '')) * (SCALE[u] || 1), kind: u === '%' ? 'pct' : rs ? 'rs' : 'n' });
export function changeHeadline(question, text) {
  const t = String(text);
  if (!CHANGE_Q.test(String(question || ''))) return t;
  const lines = t.split('\n');
  const i = lines.findIndex(l => l.trim());
  if (i < 0 || isRow(lines[i]) || HAS_CHANGE.test(lines[i])) return t;
  const h = lines[i];
  const pats = [
    { re: new RegExp(`\\bfrom\\s+\\**${VAL}\\**\\s+to\\s+\\**${VAL}`, 'i'), prev: 1, cur: 4 },
    { re: new RegExp(`${VAL}\\**\\s*[,(]?\\s*(?:vs\\.?|versus|against|compared (?:to|with)|(?:down|up) from|from)\\s+\\**${VAL}`, 'i'), prev: 4, cur: 1 },
  ];
  for (const { re, prev, cur } of pats) {
    const m = re.exec(h);
    if (!m) continue;
    const a = valOf(m[prev], m[prev + 1], m[prev + 2]), b = valOf(m[cur], m[cur + 1], m[cur + 2]);
    if (a.kind !== b.kind || !Number.isFinite(a.v) || !Number.isFinite(b.v)) continue;
    let add;
    if (a.kind === 'pct') { const d = b.v - a.v; add = ` (${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(1)} pp)`; }
    else { if (!a.v) continue; const p = ((b.v - a.v) / Math.abs(a.v)) * 100; add = ` (${p >= 0 ? '+' : '−'}${Math.abs(p).toFixed(1)}%)`; }
    let end = m.index + m[0].length;
    while (h[end] === '*') end++; // keep "**…**" bold intact: insert after the closing marks
    lines[i] = h.slice(0, end) + add + h.slice(end);
    return lines.join('\n');
  }
  return t;
}

// ── 4e. unsettled period (item 20) ───────────────────────────────────────────
// periodInfo() (lib/dateRange.js) marks a comparison of outcome metrics whose current period ended < 15 days ago. The model is
// told to start with "Not comparable yet"; if it did not, the line is added in code.
export function unsettledFix(text, unsettled) {
  const t = String(text);
  if (!unsettled || /\bnot comparable yet\b/i.test(t)) return t;
  const ago = unsettled.ago === 0 ? 'today' : unsettled.ago === 1 ? '1 day ago' : `${unsettled.ago} days ago`;
  return `**Not comparable yet** — ${unsettled.label} ended ${ago}; returns, RTO and delivery outcomes keep arriving for about 15 days, so the figures below will still move.\n\n${t}`;
}

// ── 5. length ────────────────────────────────────────────────────────────────
export function trimToLimit(text, limit) {
  let t = String(text);
  if (!limit || t.length <= limit) return t;
  t = capTables(t, { top: 5 }).replace(/(\d+) more — ask for the full list\./, m => m);
  if (t.length <= limit) return t;
  const paras = t.split(/\n{2,}/);
  const keep = paras.map(() => true);
  const essential = (p, i) => i === 0 || p.split('\n').some(isRow) || /\bmore — ask for the full list\b/.test(p) || /^\W*(?:source|data as of|as of)\b/i.test(p.replace(/[*_>]/g, ''));
  for (let i = paras.length - 1; i > 0 && keep.reduce((n, k, j) => n + (k ? paras[j].length + 2 : 0), 0) > limit; i--) if (!essential(paras[i], i)) keep[i] = false;
  return paras.filter((_, i) => keep[i]).join('\n\n');
}

// ── 6. a quantity question gets a quantity (item 23) ──────────────────────────
// "How much FR-OPC-M1 should we send to BLR?" must end with a number of units, or one line saying what is missing.
export const QUANTITY_Q = /\b(?:how\s+(?:much|many)|what\s+(?:qty|quantity)|quantity|qty)\b[^?]*\b(?:send|transfer|move|ship|dispatch|allocate|replenish|reorder|order|stock\s+up)\b|\b(?:send|transfer|move|replenish)\b[^?]*\bto\s+[A-Z]{3}\b/i;
const QTY_IN = /\b\d[\d,]*\s*(?:units?|pcs|pieces|qty)\b|\b(?:send|transfer|move|ship|order)\s+\**\d[\d,]*\b/i;
export function quantityBackstop(question, text, missing = []) {
  if (!QUANTITY_Q.test(String(question || '')) || QTY_IN.test(String(text || ''))) return String(text || '');
  const why = missing.length ? missing.slice(0, 2).join('; ') : 'a stock and sales figure for this SKU at the destination warehouse';
  return `**Quantity not computed yet** — missing: ${why}.\n\n${String(text || '')}`.trim();
}

// ── all ──────────────────────────────────────────────────────────────────────
export function finishAnswer(text, opts = {}) {
  const fixes = [];
  let t = String(text);
  const step = (name, next) => { if (next !== t) { fixes.push(name); t = next; } };
  step('format', fixFormats(t));
  step('list_cap', capTables(t, { full: WANTS_FULL.test(opts.question || ''), top: opts.top }));
  step('count', fixCounts(t));
  const c = claimCheck(t, { totals: opts.totals });
  if (c.fixes.length) { fixes.push('claim'); t = c.text; }
  step('headline', headlineFirst(t));
  step('change_pct', changeHeadline(opts.question, t));
  step('cogs_note', cogsNoteFix(t, opts.cogsNote));
  step('unsettled', unsettledFix(t, opts.unsettled));
  step('length', trimToLimit(t, opts.limit));
  return { text: t, fixes, claims: c.fixes };
}
