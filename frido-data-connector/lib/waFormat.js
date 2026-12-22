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

export const MAX_CHARS = 1500;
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
const plainText = s => inline(s).replace(/[*_~]/g, '').trim();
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

// ── the answer → one WhatsApp message ────────────────────────────────────────────────────────────────────────────────────
export function toWhatsApp(markdown, { baseUrl = 'https://frido-navigator.vercel.app' } = {}) {
  const lines = String(markdown || '').replace(/\r/g, '').split('\n');
  const tables = tablesOf(lines);
  const inTable = new Set(tables.flatMap(t => Array.from({ length: t.end - t.start }, (_, k) => t.start + k)));
  const textLines = lines.map((l, i) => ({ l, i })).filter(x => !inTable.has(x.i) && x.l.trim() && !/^\s*-{3,}\s*$/.test(x.l));
  const isSource = l => /^\s*_?\**\s*Sources?:/i.test(l);
  // headline: the first text line before any table; a table-first answer leads with the table's first row
  let headline = '';
  const firstText = textLines[0];
  if (firstText && (!tables.length || firstText.i < tables[0].start) && !isSource(firstText.l)) headline = plainText(firstText.l);
  else if (tables.length) headline = plainText(rowLine(tables[0].head, tables[0].rows[0] || []).replace(/^• /, ''));
  headline = short(headline.replace(/\.$/, ''), 300);
  const body = textLines.filter(x => x !== firstText || !headline || isSource(x.l)).filter(x => !isSource(x.l)).map(x => short(inline(x.l)));
  const source = textLines.find(x => isSource(x.l));
  const t = tables[0];
  const link = t ? deepLink(markdown, baseUrl) : null;
  const build = (nText, nRows) => {
    const out = [`*${headline}*`];
    if (t) {
      const rows = t.rows.filter(r => !isTotal(r));
      const tot = t.rows.find(isTotal);
      out.push('', ...rows.slice(0, nRows).map(r => rowLine(t.head, r)));
      if (tot) out.push(`*${rowLine(t.head, tot).replace(/^• /, '')}*`);
      if (rows.length > nRows) out.push(`+ ${rows.length - nRows} more`);
    }
    const txt = body.slice(0, nText);
    if (txt.length) out.push('', ...txt);
    if (source) out.push('', `_${short(plainText(source.l), 160)}_`);
    if (t) out.push('', `View full table in Navigator: ${link}`);
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  };
  let nText = Math.min(MAX_LINES, body.length), nRows = TABLE_ROWS;
  let text = build(nText, nRows);
  while (text.length > MAX_CHARS && nText > 0) text = build(--nText, nRows);
  while (text.length > MAX_CHARS && nRows > 1) text = build(nText, --nRows);
  if (text.length > MAX_CHARS) text = `${text.slice(0, MAX_CHARS - 1)}…`;
  return { text, hadTable: !!t, link, trimmed: nText < Math.min(MAX_LINES, body.length) || body.length > MAX_LINES || nRows < TABLE_ROWS };
}

// ── quick questions (list message; Meta allows 3 reply buttons, so the 4 quick questions are one list) ────────────────────
// Each maps to a question the fast lane / P&L lane answers in code (scripts/test-whatsapp.mjs checks the mapping).
export const QUICK = {
  qr_sales: { title: "📊 Yesterday's sales", question: 'Gross revenue yesterday' },
  qr_stock: { title: '📦 Stock alerts', question: 'Critical and low SKUs' },
  qr_pnl: { title: '💰 D2C P&L', question: 'Full D2C P&L this month', pnl: true },
  qr_logistics: { title: '🚚 Logistics', question: 'RTO % this month' },
};
export function menuMessage({ pnl = true, text = 'Ask me anything about sales, inventory, P&L, ads or logistics — or pick a quick question.' } = {}) {
  const rows = Object.entries(QUICK).filter(([, q]) => pnl || !q.pnl).map(([id, q]) => ({ id, title: q.title }));
  return { type: 'list', body: { text }, action: { button: 'Quick questions', sections: [{ title: 'NavAI', rows }] } };
}
