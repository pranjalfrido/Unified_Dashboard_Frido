// WhatsApp format (NavAI on WhatsApp, v1). Converts the normal NavAI answer — the same markdown the dashboard shows — into a
// WhatsApp message. It never regenerates or recomputes anything: it only re-lays out the answer's own lines.
//   - headline (the answer's first line) in *bold* first;
//   - then up to 6 short lines of the answer's text;
//   - a markdown table becomes its top 5 rows as lines (+ its Total row) and "View full table in Navigator: <link>";
//   - Indian ₹ grouping (₹12,34,567); WhatsApp markup (*bold*, _italic_), no markdown tables, headers or links;
//   - at most 1,500 characters.
// Pure (no I/O); tested in scripts/test-whatsapp.mjs.
//   toWhatsApp(markdown, { baseUrl, question }) → { text, hadTable, link, trimmed }
//   deepLink(markdown, baseUrl)                 → Navigator URL of the page the answer's Source line names (login required)
//   menuMessage({ pnl })                        → the interactive list of quick questions (Meta "list" message body)
//   QUICK                                       → quick-reply id → { title, question }

// item C16 (24 Dec 2026): the main WhatsApp answer aims at ~900 chars (headline, the key line, top 5 rows, source, link);
// "details" sends the whole answer in messages of up to MSG_MAX. Tables and lines that qualify a number are never cut.
export const MAX_CHARS = 900;
export const MSG_MAX = 1500;
export const MAX_LINES = 6;
export const TABLE_ROWS = 5;

// ── inline markup ──────────────────────────────────────────────────────────────────────────────────────────────────────
export function indianRupees(s) {
  // ₹ amounts written with western or no grouping → Indian grouping; ₹ x Cr / L / K and decimals-only stay as they are
  return String(s).replace(/₹(\s?)(\d{1,3}(?:,\d{3})+|\d{4,})(\.\d+)?(?!\d|,\d|\s?(?:Cr|L|K|lakh|crore)\b)/g, (m, sp, int, dec = '') => {
    const d = int.replace(/,/g, '');
    const last3 = d.slice(-3), rest = d.slice(0, -3);
    const grouped = rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${last3}` : last3;
    return `₹${sp}${grouped}${dec}`;
  });
}
const stripMd = s => String(s)
  .replace(/\[([^\]]+)\]\((?:[^)]+)\)/g, '$1')       // [text](url) → text
  .replace(/`([^`]*)`/g, '$1')
  .replace(/<[^>]+>/g, '')
  .replace(/~~([^~]+)~~/g, '~$1~');
export function inline(s) {
  return indianRupees(stripMd(s)
    .replace(/\*\*\*([^*]+)\*\*\*/g, '*$1*')
    .replace(/\*\*([^*]+)\*\*/g, '*$1*')
    .replace(/__([^_]+)__/g, '*$1*')
    .replace(/^\s*#{1,6}\s+(.*)$/, '*$1*')
    .replace(/^\s*[-*+]\s+/, '• ')
    .replace(/^\s*(\d+)\.\s+/, '$1. ')
    .replace(/\*{2,}/g, '*')
    .replace(/\s+/g, ' ')
    .trim());
}
// markup only: *bold*, ~strike~, and _italic_ at word edges (an underscore inside a word, e.g. a flag name, stays)
const plainText = s => inline(s).replace(/[*~]/g, '').replace(/(^|[^\w])_+|_+(?=[^\w]|$)/g, '$1').trim();
const short = (s, n = 220) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…`);

// ── tables ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const isRow = l => /^\s*\|.*\|\s*$/.test(l);
const isSep = l => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const cells = l => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => plainText(c));
export function tablesOf(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (!isRow(lines[i]) || !isSep(lines[i + 1] || '')) continue;
    const head = cells(lines[i]);
    const rows = [];
    let j = i + 2;
    for (; j < lines.length && isRow(lines[j]); j++) rows.push(cells(lines[j]));
    out.push({ start: i, end: j, head, rows });
    i = j - 1;
  }
  return out;
}
const isTotal = r => /^(?:grand\s+)?total\b/i.test(r[0] || '');
function rowLine(head, r) {
  if (head.length <= 2) return `• ${r[0]}: ${r[1] ?? ''}`.trim();
  const parts = [];
  for (let k = 1; k < Math.min(head.length, 4); k++) if (r[k] && r[k] !== '—') parts.push(`${head[k]} ${r[k]}`);
  return `• ${r[0]} — ${parts.join(' · ')}`;
}

// ── deep link: the page the answer's Source line names ──────────────────────────────────────────────────────────────────
const PNL_TAB = { d2c: 'shopify', shopify: 'shopify', amazon: 'amazon', flipkart: 'flipkart', ebo: 'ebo', 'offline sales': 'offline', offline: 'offline', blinkit: 'blinkit', zepto: 'zepto', instamart: 'instamart', cred: 'cred', firstcry: 'firstcry', myntra: 'myntra', overall: 'all' };
export function deepLink(markdown, baseUrl) {
  const base = String(baseUrl || '').replace(/\/+$/, '');
  const src = (String(markdown).split('\n').find(l => /^\s*_?\**\s*Sources?:/i.test(l)) || '').toLowerCase();
  let path = '/ask';
  if (/p&l|pnl/.test(src)) {
    const m = src.match(/p&l\s*(?:→|>|·|-)\s*([a-z0-9 &]+?)(?:\s*(?:→|>|·|\(|,|$))/);
    const tab = m && PNL_TAB[m[1].trim()];
    path = `/pnl/${tab || 'all'}`;
  } else if (/inventory/.test(src)) path = /sales allocation/.test(src) ? '/inventory/sales_allocation' : '/inventory/inventory_health';
  else if (/logistics/.test(src)) path = /cost/.test(src) ? '/logistics/cost_analytics' : '/logistics/performance_analytics';
  else if (/\bads\b/.test(src)) path = '/ads';
  else if (/sales/.test(src)) path = '/sales/all';
  else if (/customer/.test(src)) path = '/customer';
  return `${base}${path}`;
}

// ── the answer → WhatsApp (layout only) ───────────────────────────────────────────────────────────────────────────────────
// The answer's own blocks, in their own order (titles stay before their lines). Each table is laid out by type:
//   P&L waterfall (rows Gross / Net / CM1 / CM2 …)  → one step per line, "→ Returns −₹6.91 Cr (21.4%)", Net/CM1/CM2 bold,
//                                                     ROAS / break-even ROAS / orders / ASP rows on one line. Never cut.
//   comparison (two period columns)                 → "Metric: A → B (▲ change)", older period first. Never cut.
//   two columns (item | value)                      → "Item: value". Never cut.
//   ranked / other list                             → a title line, then "1. Name — v · v · v"; more than 5 rows → top 5 +
//                                                     "+N more — reply 'more'" (the rest is kept for "more"); Total always.
// Prose is cut first (from the end); the headline, notes that qualify a number (not comparable, can't tell, estimate…),
// tables and the source line are never cut. Nothing is computed: every number is the answer's own text (parity test:
// scripts/test-wa-parity.mjs). The source (+ data time) is in _italics_, "View in Navigator: <link>" is last.
export const LIST_ROWS = 5;
export const HARD_MAX = 3900;   // WhatsApp's own limit is 4,096; only never-cut tables may take a message past MAX_CHARS
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const MON_RE = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';
const periodish = x => new RegExp(`\\b${MON_RE}\\b|\\b20\\d\\d\\b|\\bq[1-4]\\b|\\bfy\\s?\\d{2}|\\b(?:this|last|previous|prev|current|mtd|ytd|week|month|today|yesterday|before|after|period)\\b|\\b\\d{1,2}\\s*[–-]\\s*\\d{1,2}\\b`, 'i').test(x);
function periodKey(x) {
  const s = String(x).toLowerCase();
  const m = s.match(new RegExp(`\\b${MON_RE}`));
  if (!m) return /\b(?:this|current)\b/.test(s) ? 2 : /\b(?:last|previous|prev|before)\b/.test(s) ? 1 : null;
  const y = Number((s.match(/\b(20\d\d)\b/) || [])[1]) || 0;
  const d = Number((s.match(new RegExp(`\\b(\\d{1,2})(?:\\s*[–-]\\s*\\d{1,2})?\\s+${MON_RE}`)) || [])[1]) || 0;
  return 1000 + y * 10000 + MON[m[1].slice(0, 3)] * 100 + d;
}
const KEY_ROW = /^(?:roas|break[- ]?even|be roas|orders?|asp|aov|units?)\b/i;
const PNL_BOLD = /^(?:net(?: revenue)?|cm1|cm2|contribution margin [12])\b/i;
export function tableKind(t) {
  const h = t.head;
  const labels = t.rows.map(r => String(r[0] || '').toLowerCase());
  const pnlRows = labels.filter(x => /^(?:gross|net\b|net revenue|cogs|gm\b|gross margin|s\s?&\s?d|snd|cm1|cm2|returns?\b|marketing|ad spend)/.test(x)).length;
  if (h.length >= 3 && periodish(h[1]) && periodish(h[2])) return 'compare';
  // periods as rows ("Last week (14–20 Dec)" / "Prev week (7–13 Dec)" / optional "Change"), metrics as columns
  const body = t.rows.filter(r => !/^(?:change|diff|Δ|delta|growth|vs\.?)\b/i.test(r[0] || ''));
  if (h.length >= 2 && body.length === 2 && periodish(body[0][0]) && periodish(body[1][0])) return 'compare_rows';
  if (pnlRows >= 4 && h.length <= 3) return 'pnl';
  if (h.length === 2 && t.rows.length <= 12) return 'kv';   // a long two-column table is a list (capped)
  return 'list';
}
const arrow = c => (/^[▲▼]/.test(c) ? c : /^\+/.test(c) ? `▲ ${c}` : /^[−-]\d/.test(c) ? `▼ ${c}` : c);
const blank = v => !v || v === '—' || v === '-' || v === '–';
function renderTable(t, { cap = true } = {}) {
  const kind = tableKind(t);
  const h = t.head;
  const rows = t.rows.filter(r => r.some(c => !blank(c)));
  if (kind === 'pnl') {
    const pctCol = h.findIndex((x, k) => k > 0 && /%/.test(x));
    const valCol = h.findIndex((x, k) => k > 0 && k !== pctCol);
    const steps = [], keys = [];
    for (const r of rows) {
      // "Returns, RTO & cancellations (−) | ₹6.88 Cr" → "Returns, RTO & cancellations −₹6.88 Cr" (the sign moves, the number does not change)
      const minus = /\s*\((?:−|-|less)\)\s*$/i.test(r[0]);
      const label = r[0].replace(/\s*\((?:−|-|less)\)\s*$/i, ''), p = pctCol > 0 ? r[pctCol] : '';
      const v0 = r[valCol] ?? '', v = minus && /^₹/.test(v0) ? `−${v0}` : v0;
      if (KEY_ROW.test(label)) { if (!blank(v)) keys.push(`${label} ${v}`); else if (!blank(p)) keys.push(`${label} ${p}`); continue; }
      const pct = !blank(p) && !/^100(?:\.0+)?\s?%$/.test(p) ? ` (${p})` : '';
      const step = `${label} ${blank(v) ? p : v}${blank(v) ? '' : pct}`.trim();
      steps.push(PNL_BOLD.test(label) ? `*${step}*` : step);
    }
    const lines = steps.map((s, i) => (i ? `→ ${s}` : s));
    if (pctCol > 0) lines.push(`_% = ${h[pctCol].replace(/^%\s*/, '% ').replace(/^% /, '')}_`.replace('_% = %', '_%'));
    if (keys.length) lines.push(keys.join(' · '));
    return { kind, lines, rest: [] };
  }
  if (kind === 'compare') {
    const chgCol = h.findIndex((x, k) => k > 2 && /change|Δ|diff|delta|vs|var/i.test(x));
    let a = 1, b = 2;
    const ka = periodKey(h[1]), kb = periodKey(h[2]);
    if (ka != null && kb != null && ka > kb) { a = 2; b = 1; }
    const lines = [`_${h[a]} → ${h[b]}_`];
    for (const r of rows) {
      const c = chgCol > 0 && !blank(r[chgCol]) ? ` (${arrow(r[chgCol])})` : '';
      lines.push(`${r[0]}: ${r[a] || '—'} → ${r[b] || '—'}${c}`);
    }
    return { kind, lines, rest: [] };
  }
  if (kind === 'compare_rows') {
    const chg = rows.find(r => /^(?:change|diff|Δ|delta|growth|vs\.?)\b/i.test(r[0] || ''));
    let [pa, pb] = rows.filter(r => r !== chg);
    const ka = periodKey(pa[0]), kb = periodKey(pb[0]);
    if (ka != null && kb != null && ka > kb) [pa, pb] = [pb, pa];
    const lines = [`_${pa[0]} → ${pb[0]}_`];
    for (let k = 1; k < h.length; k++) lines.push(`${h[k]}: ${pa[k] || '—'} → ${pb[k] || '—'}${chg && !blank(chg[k]) ? ` (${arrow(chg[k])})` : ''}`);
    return { kind, lines, rest: [] };
  }
  if (kind === 'kv') return { kind, lines: rows.map(r => (isTotal(r) ? `*${r[0]}: ${r[1]}*` : `${r[0]}: ${r[1]}`)), rest: [] };
  // ranked / other list
  const numbered = /^#|^rank$|^no\.?$/i.test(h[0] || '') || rows.every(r => /^\d{1,3}$/.test(r[0] || ''));
  const nameCol = numbered ? 1 : 0;
  const dataRows = rows.filter(r => !isTotal(r) && !isTotal(r.slice(nameCol)));
  const constText = k => dataRows.length > 1 && dataRows.every(r => r[k] === dataRows[0][k]) && !/\d/.test(dataRows[0][k] || '');
  let valCols = h.map((_, k) => k).filter(k => k > nameCol && !constText(k));
  const totCol = valCols.find(k => /^total\b/i.test(h[k]));
  if (totCol != null) valCols = [totCol, ...valCols.filter(k => k !== totCol)];
  if (cap) valCols = valCols.slice(0, 4);
  const title = `_${h[nameCol]} — ${valCols.map(k => h[k]).join(' · ')}_`;
  const body = rows.filter(r => !isTotal(r) && !isTotal(r.slice(nameCol)));
  const tot = rows.find(r => isTotal(r) || isTotal(r.slice(nameCol)));
  // NAVAI_AGENT_FIXES: a numbered table keeps its own numbers ("more" = rows 21–40 stays 21–40 on WhatsApp)
  const ownNo = numbered && process.env.NAVAI_AGENT_FIXES === '1' && body.every(r => /^\d{1,3}$/.test(r[0] || ''));
  const line = (r, i) => `${ownNo ? r[0] : i + 1}. ${r[nameCol]} — ${valCols.map(k => r[k]).filter(v => !blank(v)).join(' · ')}`;
  const all = body.map(line);
  const shown = cap && all.length > LIST_ROWS ? all.slice(0, LIST_ROWS) : all;
  const rest = all.slice(shown.length);
  const lines = [title, ...shown];
  if (rest.length) lines.push(`+${rest.length} more — reply 'more'`);
  if (tot) lines.push(`*Total — ${valCols.map(k => tot[k]).filter(v => !blank(v)).join(' · ')}*`);
  return { kind, lines, rest };
}

// a line that qualifies the numbers: never cut
const KEEP = /reply "[^"]+" to change|not comparable|can['’]?t tell|cannot tell|not available|no history|estimate|not a dashboard figure|custom calculation|assum|premise|note\b|incomplete|still open|in transit|channel not named|showing d2c/i;
// prose that points at something WhatsApp does not show
const POINTER = /^(?:here(?:'s| is) the (?:full )?(?:picture|breakdown|table|summary)|see (?:the )?(?:table|chart)s? (?:below|above)|as (?:shown|seen) (?:below|above))[^.]*[:.]?$/i;
// footnotes that only define terms (item C15): the dashboard keeps them; a capped WhatsApp answer leaves them out
const DEFN = /^(?:ROAS = |% = |_?% = |% columns|Like for like:|ROAS = gross|CM\d % = |Ranked by gross revenue \(no metric named\)|Loss = negative)/i;
const isSourceLine = l => /^\s*_?\**\s*Sources?:/i.test(l);
const TRANSFER_Q = /\b(?:send|transfer|move|replenish|ship)\b/i;
const TRANSFER_LINE = /\bno transfer (?:is )?needed\b|\b(?:send|transfer|move)\b[^.\n|]{0,80}?\b\d[\d,]*\s*units\b/i;

// markdown → ordered blocks
function blocksOf(markdown, keepRe = null) {
  const lines = String(markdown || '').replace(/\r/g, '').split('\n');
  const tables = tablesOf(lines);
  const tAt = new Map(tables.map(t => [t.start, t]));
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const t = tAt.get(i);
    if (t) { out.push({ type: 'table', t }); i = t.end - 1; continue; }
    const l = lines[i];
    if (!l.trim() || /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(l)) continue;
    if (isSourceLine(l)) { out.push({ type: 'source', text: plainText(l) }); continue; }
    if (/^\s*#{1,6}\s+/.test(l)) { out.push({ type: 'title', text: plainText(l.replace(/^\s*#{1,6}\s+/, '')) }); continue; }
    const s = inline(l.replace(/^\s*>\s?/, ''));
    if (!s || POINTER.test(plainText(l))) continue;
    out.push({ type: DEFN.test(plainText(l)) ? 'defn' : KEEP.test(s) || (keepRe && keepRe.test(plainText(l))) ? 'keep' : 'prose', text: s });
  }
  return out;
}

// render: { text, more: [lines for "more"], link, hadTable, trimmed, kinds }
// detailsHint: the markdown is an answer's WhatsApp short form (waText: the card's sections 1–4, the purchase-cost summary); the full
// answer is kept for "details", so the reply always says how to get it.
export function toWhatsApp(markdown, { baseUrl = 'https://frido-navigator.vercel.app', question = '', cap = true, maxChars = MAX_CHARS, detailsHint = false, keepRe = null } = {}) {
  markdown = stripTechnical(stripInternal(markdown)); // item E2: never send text written for the model; 31 Dec 2026: never SQL, column names or error text
  const blocks = blocksOf(markdown, keepRe);
  const link = deepLink(markdown, baseUrl);
  // headline: the first text line before any table; a table-first answer leads with its first table's title row
  let headline = '';
  const hi = blocks.findIndex(b => b.type !== 'source');
  if (hi >= 0 && blocks[hi].type !== 'table') { headline = plainText(blocks[hi].text); blocks.splice(hi, 1); }
  // transfer questions: the recommendation line leads (the answer's own words)
  if (TRANSFER_Q.test(question)) {
    const ti = blocks.findIndex(b => (b.type === 'prose' || b.type === 'keep' || b.type === 'title') && TRANSFER_LINE.test(b.text));
    if (ti >= 0 && !TRANSFER_LINE.test(headline)) {
      const old = headline; headline = plainText(blocks[ti].text); blocks.splice(ti, 1);
      if (old) blocks.unshift({ type: 'keep', text: old });
    }
  }
  if (!headline) { const t0 = blocks.find(b => b.type === 'table'); headline = t0 ? plainText(`${t0.t.rows[0]?.[0] || ''} ${t0.t.rows[0]?.slice(1).filter(v => !blank(v)).join(' · ') || ''}`) : 'NavAI'; }
  // a long headline is split after its first sentence; the rest follows as a line that is never cut (no number is lost)
  if (headline.length > 200) {
    const m = headline.slice(60).search(/[.;](?:\s|$)|,\s+but\s|\s—\s/);
    if (m >= 0 && 60 + m < headline.length - 20) { const cut = 60 + m; blocks.unshift({ type: 'keep', text: headline.slice(cut).replace(/^[.;,—\s]+/, '').replace(/^but\s+/i, '') }); headline = headline.slice(0, cut); }
  }
  headline = headline.replace(/\.$/, '');
  const rendered = blocks.map(b => (b.type === 'table' ? { ...b, r: renderTable(b.t, { cap }) } : b));
  const more = rendered.find(b => b.r?.rest.length)?.r.rest || [];
  const source = rendered.find(b => b.type === 'source');
  const proseIdx = rendered.map((b, i) => (b.type === 'prose' ? i : -1)).filter(i => i >= 0);
  // definition-only footnotes are left out of a capped answer
  const defnIdx = cap ? rendered.map((b, i) => (b.type === 'defn' ? i : -1)).filter(i => i >= 0) : [];
  const build = drop => {
    const out = [`*${headline}*`];
    let prev = 'head';
    rendered.forEach((b, i) => {
      if (b.type === 'source' || drop.has(i)) return;
      if (b.type === 'title') {   // a title is shown only when something it heads is shown
        const next = rendered.slice(i + 1).find((x, k) => x.type !== 'source' && !drop.has(i + 1 + k));
        if (!next || next.type === 'title') return;
        out.push('', `*${b.text}*`); prev = 'title'; return;
      }
      if (b.type === 'table') { out.push(...(prev === 'title' ? [] : ['']), ...b.r.lines); prev = 'table'; return; }
      if (prev !== 'text' && prev !== 'title') out.push('');
      out.push(cap ? short(b.text, 300) : b.text); prev = 'text';
    });
    // source (+ data time) in italics, then the deep link — only for an answer with data (a refusal / question has neither)
    if (source) out.push('', `_${short(source.text, 200)}_`, '', `View in Navigator: ${link}`);
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  };
  const drop = new Set(defnIdx);
  let text = build(drop);
  for (let k = proseIdx.length - 1; text.length > maxChars && k >= 0; k--) { drop.add(proseIdx[k]); text = build(drop); }
  // something was left out (beyond the list's own "more"): say how to get it
  const cut = [...drop].some(i => !defnIdx.includes(i));
  if (cap && (cut || detailsHint) && source && !/reply 'details'/i.test(text)) text = text.replace(/\n\nView in Navigator: /, `\n\nReply 'details' for the full answer.\n\nView in Navigator: `);
  if (text.length > HARD_MAX) text = `${text.slice(0, HARD_MAX - 1)}…`;
  return { text, more, link, hadTable: rendered.some(b => b.type === 'table'), trimmed: drop.size > 0 || more.length > 0, kinds: rendered.filter(b => b.r).map(b => b.r.kind) };
}

// "full" / "details": the whole answer, nothing capped or cut, split into messages of ≤ MAX_CHARS at line breaks (max 4)
export function fullMessages(markdown, opts = {}) {
  const { text } = toWhatsApp(markdown, { ...opts, cap: false, maxChars: 1e9 });
  const msgs = []; let cur = '';
  for (const l of text.split('\n')) {
    if (cur && (cur.length + l.length + 1) > MSG_MAX) { msgs.push(cur.trim()); cur = ''; }
    cur += `${l}\n`;
  }
  if (cur.trim()) msgs.push(cur.trim());
  return msgs.slice(0, 4);
}
// ── big tables (hotfix 2 Jan 2027; the caller checks NAVAI_HOTFIX_LISTS=1 — lib/hotfix.js) ─────────────────────────────────
// A table with more than 25 rows or more than 6 columns is not sent in full on WhatsApp (it became a wall of "Read more"
// messages, and fullMessages stops at 4 messages): the reply is a short summary — headline, top 5 rows, the insight and
// action lines — plus a line with the Excel download link (the caller builds it). The dashboard keeps the full table.
export const BIG_ROWS = 25;
export const BIG_COLS = 6;
const bodyRows = t => t.rows.filter(r => !isTotal(r) && !isTotal(r.slice(1)));
const isBig = t => bodyRows(t).length > BIG_ROWS || t.head.length > BIG_COLS;
export function bigTable(markdown) {
  const t = tablesOf(String(markdown || '').replace(/\r/g, '').split('\n')).find(isBig);
  return t ? { rows: bodyRows(t).length, cols: t.head.length } : null;
}
// the insight / action / check lines of an answer: kept in the summary however long it gets
export const INSIGHT_RE = /^\s*(?:why|action|also|check|insight|data check)\b[^:]{0,60}:|more rows in the excel/i;
// lines that point at the full list / "reply excel": the summary carries the link itself
const FULL_POINTER = /ask for the full list|^reply '?excel'?\b|^excel attached/i;
const SUMMARY_ROWS = 5;
export function bigSummary(markdown, { baseUrl, question = '', fileLine = '' } = {}) {
  const lines = String(markdown || '').replace(/\r/g, '').split('\n');
  const tables = tablesOf(lines);
  const headline = plainText(lines.find(l => l.trim() && !isRow(l)) || '').toLowerCase();
  const out = [];
  let at = 0;
  for (const t of tables) {
    out.push(...lines.slice(at, t.start));
    at = t.end;
    if (!isBig(t)) { out.push(...lines.slice(t.start, t.end)); continue; }
    // the columns: # and the name, then up to 4 values — the ones the headline names first (CM2 on a CM2 loss list),
    // then revenue / total, then the rest in the table's order
    const h = t.head, numbered = /^#|^rank$|^no\.?$/i.test(h[0] || '') || bodyRows(t).every(r => /^\d{1,3}$/.test(r[0] || ''));
    const nameCol = numbered ? 1 : 0;
    const base = k => h[k].replace(/\s*\((?:₹|rs\.?|%)\)\s*$/i, '').replace(/\s*%$/, '').trim().toLowerCase();
    const named = k => !!base(k) && new RegExp(`(?<![\\w])${base(k).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w])`).test(headline);
    const rank = k => (named(k) ? 0 : /revenue|sales|total/i.test(h[k]) ? 1 : 2);
    const vals = h.map((_, k) => k).filter(k => k > nameCol).sort((a, b) => rank(a) - rank(b) || a - b).slice(0, 4);
    const keep = [...(numbered ? [0] : []), nameCol, ...vals];
    const rowMd = r => `| ${keep.map(k => r[k] ?? '').join(' | ')} |`;
    const body = bodyRows(t), tot = t.rows.filter(r => !body.includes(r));
    out.push(rowMd(h), `| ${keep.map((k, i) => (i > (numbered ? 1 : 0) ? '---:' : '---')).join(' | ')} |`, ...body.slice(0, SUMMARY_ROWS).map(rowMd), ...tot.map(rowMd));
    if (body.length > SUMMARY_ROWS) out.push('', `+${body.length - SUMMARY_ROWS} more rows in the Excel (${body.length} rows, ${h.length} columns).`);
  }
  out.push(...lines.slice(at));
  const md = out.filter(l => !FULL_POINTER.test(plainText(l).trim())).join('\n');
  const wa = toWhatsApp(md, { baseUrl, question, cap: true, maxChars: MSG_MAX, keepRe: INSIGHT_RE });
  let text = wa.text.replace(/\n\nReply 'details' for the full answer\./, '');
  if (fileLine) text = /\n\nView in Navigator: /.test(text) ? text.replace(/\n\nView in Navigator: /, `\n\n${fileLine}\n\nView in Navigator: `) : `${text}\n\n${fileLine}`;
  return { text, link: wa.link, more: [] };
}

// "more": the next rows of the capped list
export const MORE_ROWS = 10;
export function moreMessage(rest, link) {
  if (!rest?.length) return { text: 'Nothing more to show for that answer.', rest: [] };
  const shown = rest.slice(0, MORE_ROWS), left = rest.slice(MORE_ROWS);
  const lines = [...shown];
  if (left.length) lines.push(`+${left.length} more — reply 'more'`);
  if (link) lines.push('', `View in Navigator: ${link}`);
  return { text: lines.join('\n'), rest: left };
}

// ── quick questions (list message; Meta allows 3 reply buttons, so the 4 quick questions are one list) ────────────────────
// Each maps to a question the fast lane / P&L lane answers in code (scripts/test-whatsapp.mjs checks the mapping).
export const QUICK = {
  qr_sales: { title: "📊 Yesterday's sales", question: 'Gross revenue yesterday' },
  qr_stock: { title: '📦 Stock alerts', question: 'Critical and low SKUs' },
  qr_pnl: { title: '💰 D2C P&L', question: 'Full D2C P&L this month', pnl: true },
  qr_logistics: { title: '🚚 Logistics', question: 'RTO % this month' },
  // the why engine (NAVAI_WHY=1) answers this with ranked, computed drivers
  qr_why: { title: '📈 Why did X change?', question: 'Why did D2C CM2 % change last month?', pnl: true },
};
export function menuMessage({ pnl = true, text = 'Ask me anything about sales, inventory, P&L, ads or logistics — or pick a quick question.' } = {}) {
  const rows = Object.entries(QUICK).filter(([, q]) => pnl || !q.pnl).map(([id, q]) => ({ id, title: q.title }));
  return { type: 'list', body: { text }, action: { button: 'Quick questions', sections: [{ title: 'NavAI', rows }] } };
}
import { stripInternal } from './internalText.js';
import { stripTechnical } from './techText.js';

