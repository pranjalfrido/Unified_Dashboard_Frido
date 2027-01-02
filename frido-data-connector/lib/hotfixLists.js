// List / channel hotfix (2 Jan 2027, live 00207-xit WhatsApp chats). NAVAI_HOTFIX_LISTS=1 only; off = today's behaviour exactly.
//
// 1) List follow-up hijack. After the D2C loss list, "give me the channel wise net revenue we generated for the last month GIVE ME
//    COMPLETE LIST AT ONCE" re-ran the loss list ("complete list" matched the follow-up words), and right after the channel answer
//    "gve me full list at once please" re-ran the OLDER loss list (the channel question was not a list, so it was skipped).
//    Rules: a message with its own subject — a metric, a dimension ("channel wise", by courier / state / month …) or a product /
//    category — is always a new question; list words ("full list", "complete list", "at once", "all", "more", "everything",
//    "poori list", "saari", "sab") only say "show every row". Only a message with no subject of its own is a follow-up, and it
//    refers to the MOST RECENT question that has a subject — if that one was not a list, it is not a list follow-up at all (never
//    an older list). A period or a channel alone ("full list for November") still modifies the recent list, as today, and a
//    clear back-reference ("same list with ASP", "those 20 with mentioned details") stays a follow-up even with column names.
//
// 2) Channel-wise net revenue / gross / CM1 / CM2 for any period: the agent's own SQL gave rounded values (Myntra ₹88.00 L,
//    Flipkart ₹73.00 L …) and "4 more" for ~14 channels. Now each Channel-wise P&L tab the person can open is read through the
//    P&L lane (lib/pnlTool.js getPnlSummary → lib/pnlProduct.js channelValues): the page's own numbers, exact (formatRupees),
//    every channel, a Total row that is the sum of the rows (checked before sending), "Verified · matches P&L". Tabs the person
//    cannot open are named as left out, with no numbers. Returns % keeps ONE definition — the Sales / Overview channel Return %
//    (lib/channelReturns.js through the fast lane); this lane never prints a P&L-tab return %.
//
// 3) Answer checker: roundedFigures(answer) — figures an agent answer presents as data but that look estimated / rounded (two or
//    more "₹X.00 L / Cr" values, or "~ / approx / around ₹…") — are sent to the existing number-fix path (rewrite, then drop).
import { parseIntent, CHANNEL_LABEL } from './intent.js';
import { REFER, STRONG, MORE_RE, NOT_LIST } from './listFollowUp.js';
import { DETAIL_RE, explicitCount } from './listShared.js';
import { PNL_CHANNELS } from './metricRegistry.js';
import { TABS } from './pnlTool.js';
import { channelValues, periodName } from './pnlProduct.js';
import { formatRupees, indianInt } from './format.js';
import { istDates } from './dates.js';

export { hotfixOn } from './hotfix.js'; // one switch reader for the whole hotfix

// "show every row" words — case-insensitive, a few common typos ("ful", "complet", "lsit"), Hinglish
const LISTW = String.raw`(?:list|lsit|lits|lst|lis|table|rows|data)`;
export const ALLROWS = new RegExp([
  String.raw`\b(?:fu+l+|fulll|complete|complet|compelte|complte|whole|entire|poori|puri|pura|poora|saari|sari|saare|sare|sab(?:hi)?)\s+(?:the\s+)?${LISTW}\b`,
  String.raw`\b${LISTW}\s+(?:poori|puri|pura|poora|saari|sari|saare|sare|full|complete)\b`,
  String.raw`\bat\s*once\b`, String.raw`\bek\s*(?:saath|sath|baar)\b`, String.raw`\beverything\b`,
  String.raw`\ball\s+(?:of\s+)?(?:them|rows|the rows|items|products|channels|of it)\b`,
  String.raw`\bsab(?:hi|\s+kuch)?\s+(?:dikhao|dikha\s*do|do|de\s*do|bhejo|bhej\s*do)\b`,
  String.raw`\b(?:show|give|send|list)\s+(?:me\s+)?(?:them\s+)?all\b`,
  String.raw`^\s*(?:all|sab|saari|saare|everything|poori|full)\s*(?:please|pls|plz)?\s*[.!?]*\s*$`,
  String.raw`\bbaaki\b`, String.raw`\brest of (?:the )?(?:list|rows|channels|products)\b`,
].join('|'), 'i');

// "channel wise" and friends, also when the parser sets no channel breakdown ("har channel ka", "each channel")
export const CHANNEL_WISE = /\b(?:channel[\s-]?wise|by channels?|per channel|across channels|each channel|every channel|all (?:the )?channels|har channel|sab(?:hi)? channels?|saare channels?|channels? ke hisaab se)\b/i;

// a dimension that makes a question of its own (product / category / SKU are the lists' own rows, not a new subject)
const DIM_SUBJECT = new Set(['channel', 'courier', 'platform', 'warehouse', 'location', 'day', 'week', 'month', 'state']);

const safeParse = q => { try { return parseIntent(q, {}); } catch { return null; } };
const colCount = q => (String(q).match(new RegExp(DETAIL_RE.source, 'gi')) || []).length;

// the message points back at a list (or only asks for its rows / columns)
export function refersBack(q) {
  const s = String(q || '');
  return REFER.test(s) || ALLROWS.test(s) || MORE_RE.test(s) || (colCount(s) >= 2 && s.split(/\s+/).length <= 14);
}

// a metric, a dimension or a product / category of its own → a new question
export function hasOwnSubject(q, intent = null) {
  const s = String(q || '').trim();
  if (!s) return false;
  const i = intent || safeParse(s);
  if (!i) return false;
  const dim = (i.breakdown && DIM_SUBJECT.has(i.breakdown)) || CHANNEL_WISE.test(s);
  const entity = !!i.entity;
  const metric = (i.metrics || []).length > 0 && !refersBack(s);
  return !!(dim || entity || metric);
}

const rowsShown = t => String(t || '').split('\n').map(l => /^\|\s*(\d{1,3})\s*\|/.exec(l)).filter(Boolean).map(m => Number(m[1]));

// The list follow-up under the switch. Same shape as lib/listFollowUp.js: null | { question (root), n, offset, detail, explicit, via }
export function hotfixFollowUp({ question, prior = [], prevAssistant = '', isList }) {
  const q = String(question || '').trim();
  if (!q || !prior.length || typeof isList !== 'function') return null;
  const strong = STRONG.test(q);
  if (hasOwnSubject(q) && !strong) return null;                      // its own subject: a new question
  const all = ALLROWS.test(q), more = MORE_RE.test(q);
  if (!all && !more && !refersBack(q)) return null;
  if (NOT_LIST.test(q)) return null;
  // the most recent question with a subject of its own; a list follow-up only if THAT one was a list (never an older list)
  let root = -1;
  for (let i = prior.length - 1; i >= 0; i--) if (hasOwnSubject(prior[i])) { root = i; break; }
  if (root < 0 || !isList(prior[root])) return null;
  const rootQ = prior[root];
  const turns = [...prior.slice(root + 1), q];
  const detail = turns.some(t => DETAIL_RE.test(t)) || /\bmentioned (?:details|columns|fields|metrics)\b/i.test(q);
  const own = explicitCount(q);
  // "more" after a numbered list = the next page, as today
  const shown = rowsShown(prevAssistant);
  if (more && !all && shown.length) {
    const m = /\bnext\s+(\d{1,3})\b/i.exec(q);
    return { question: rootQ, n: m ? Number(m[1]) : shown.length, offset: Math.max(...shown), detail: detail || /\|\s*ASP\s*\|/.test(prevAssistant), explicit: true, via: 'more' };
  }
  const counts = turns.map(t => explicitCount(t)).filter(Boolean);
  const rootN = explicitCount(rootQ);
  // "full list / at once / all / everything" with no number of its own = every row (list lanes cap at 100)
  const n = all && !own ? 100 : counts.length ? counts[counts.length - 1] : rootN || null;
  return { question: rootQ, n, offset: 0, detail, explicit: !!(all || more || counts.length || rootN), via: all ? 'all' : more ? 'more' : 'refer' };
}

// ── the verified P&L channel lane ──
const MONEY = {
  net_revenue: { key: 'net', label: 'Net revenue' },
  gross_revenue: { key: 'gross', label: 'Gross revenue' },
  gross_revenue_ex_gst: { key: 'excRev', label: 'Gross revenue ex GST' },
  cm1: { key: 'cm1', label: 'CM1', pct: true },
  cm2: { key: 'cm2', label: 'CM2', pct: true },
};
const RETURNS = new Set(['returns_pct', 'return_pct_d2c']);
const AGENT_Q = /\b(?:why|kyu|kyun|kyon|reason|explain|because|compare|vs\.?|versus|trend|forecast|predict|drop(?:ped)?|fell|gira)\b/i;

export function wantsChannelLane(intent, question) {
  if (!intent) return null;
  const q = String(question || '');
  if (!(intent.breakdown === 'channel' || CHANNEL_WISE.test(q))) return null;
  if (intent.channel || intent.channels?.length || intent.subChannel || intent.entity || intent.comparison) return null;
  if (AGENT_Q.test(q)) return null;
  const ms = intent.metrics || [];
  if (!ms.length || !ms.every(m => MONEY[m] || RETURNS.has(m))) return null;
  const metrics = ms.filter(m => MONEY[m]);
  if (!metrics.length) return null;                                   // Returns % alone: the fast lane (Sales page), unchanged
  return { metrics, returns: ms.some(m => RETURNS.has(m)) };
}

// exact values: a value that formatRupees would show as "₹X.00 L / Cr" without being that round is written in full rupees
// ("₹2,00,40,955"), so no cell ever looks like a rounded placeholder
const fmt = n => {
  if (n == null || !Number.isFinite(n)) return '—';
  const f = formatRupees(n);
  const m = /^(-?)₹(\d+)\.00\s?(L|Cr)$/.exec(f);
  if (m && Math.abs(Math.abs(n) - Number(m[2]) * (m[3] === 'Cr' ? 1e7 : 1e5)) >= 1) return `${n < 0 ? '-' : ''}₹${indianInt(Math.round(Math.abs(n)))}`;
  return f;
};
const pct = n => (n == null || !Number.isFinite(n) ? '—' : `${n.toFixed(1)}%`);
const istStamp = iso => {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return null;
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(d) + ' IST';
};

// the Total row must be the sum of the rows, value by value (before rounding)
export function totalsOk(rows, total, keys) {
  return keys.every(k => {
    const vals = rows.map(r => r.v[k]).filter(x => x != null && Number.isFinite(x));
    const sum = vals.reduce((a, b) => a + b, 0);
    return vals.length ? Math.abs(sum - total[k]) < 0.5 : total[k] == null;
  });
}

// the same check on the sent text: each ₹ column of the table sums (within display rounding) to its Total cell
const RS = /^(-|−)?₹([\d.,]+)\s*(Cr|L|K)?$/;
const rupeesOf = s => { const m = RS.exec(String(s).trim()); if (!m) return null; const v = Number(m[2].replace(/,/g, '')) * ({ Cr: 1e7, L: 1e5, K: 1e3 }[m[3]] || 1); return m[1] ? -v : v; };
const unitOf = s => { const m = RS.exec(String(s).trim()); return m ? ({ Cr: 1e7, L: 1e5, K: 1e3 }[m[3]] || 1) * (/\./.test(m[2]) ? 0.01 : 1) : 0; };
export function tableTotalOk(text) {
  const lines = String(text).split('\n').filter(l => /^\|/.test(l) && !/^\|[\s:|-]+\|$/.test(l));
  if (lines.length < 3) return false;
  const cells = lines.map(l => l.split('|').slice(1, -1).map(x => x.trim()));
  const totalRow = cells.find(c => /^\**total\**$/i.test(c[0]));
  if (!totalRow) return false;
  const data = cells.slice(1).filter(c => c !== totalRow);
  for (let j = 1; j < totalRow.length; j++) {
    const t = rupeesOf(totalRow[j].replace(/\*/g, ''));
    if (t == null) continue;
    const vals = data.map(c => c[j]).filter(x => rupeesOf(x) != null);
    const sum = vals.reduce((a, x) => a + rupeesOf(x), 0);
    const tol = vals.reduce((a, x) => a + unitOf(x) / 2, 0) + unitOf(totalRow[j].replace(/\*/g, '')) / 2 + 1e-6;
    if (Math.abs(sum - t) > tol) return false;
  }
  return true;
}

// deps as lib/pnlLane.js: { getSummary(tab, start, end), access(tab) → { ok }, status(label) → done() }
export async function channelPnlAnswer(intent, question, deps) {
  const want = wantsChannelLane(intent, question);
  if (!want) return null;
  let period = intent.period, defaulted = false;
  if (!period) {   // no period named: month to date, as the P&L page opens
    const d = istDates();
    period = { kind: 'mtd', start: d.month_start, end: d.yesterday };
    defaulted = true;
  }
  if (period.empty || !period.start || !period.end || period.start > period.end) return null;
  const { start, end } = period;
  const allowed = [], left = [];
  for (const ch of PNL_CHANNELS) {
    const tab = TABS[ch];
    if (!tab) continue;
    let a = null;
    try { a = deps.access(tab); } catch { a = null; }
    (a?.ok ? allowed : left).push(ch);
  }
  // no P&L tab at all: the agent answers from the Sales pages, as today (permissions unchanged)
  if (!allowed.length) return null;
  const done = deps.status?.('Reading every channel\'s P&L');
  let got;
  try {
    got = await Promise.all(allowed.map(async ch => {
      try { const g = await deps.getSummary(TABS[ch], start, end); const v = channelValues(g?.summary); return { ch, v, asOf: g?.asOf || null }; } catch { return { ch, v: null }; }
    }));
  } finally { done?.(); }
  const rows = got.filter(r => r.v), failed = got.filter(r => !r.v).map(r => r.ch);
  if (!rows.length) return null;
  const first = MONEY[want.metrics[0]].key;
  rows.sort((a, b) => (b.v[first] ?? -Infinity) - (a.v[first] ?? -Infinity));
  const keys = [...new Set([...want.metrics.map(m => MONEY[m].key), ...(want.metrics.some(m => MONEY[m].pct) ? ['net'] : [])])];
  const total = {};
  for (const k of keys) { const vals = rows.map(r => r.v[k]).filter(x => x != null && Number.isFinite(x)); total[k] = vals.length ? vals.reduce((a, b) => a + b, 0) : null; }
  if (!totalsOk(rows, total, keys)) return null;
  // columns: the asked metrics; CM1 / CM2 also as % of net revenue (the P&L page's own %)
  const cols = [];
  for (const m of want.metrics) {
    const { key, label, pct: withPct } = MONEY[m];
    cols.push({ head: label, cell: v => fmt(v[key]), tot: fmt(total[key]) });
    if (withPct) {
      const totPct = total[key] != null && total.net ? total[key] / total.net * 100 : null;
      cols.push({ head: `${label} %`, cell: v => pct(v[`${key}Pct`] ?? (v[key] != null && v.net ? v[key] / v.net * 100 : null)), tot: pct(totPct) });
    }
  }
  const label = ch => CHANNEL_LABEL[ch] || ch;
  const pname = periodName(start, end);
  const headM = MONEY[want.metrics[0]].label;
  const lines = [`**${want.metrics.map(m => MONEY[m].label).join(' · ')} by channel · ${pname}: ${fmt(total[first])} ${headM.toLowerCase()} across ${rows.length} channel${rows.length === 1 ? '' : 's'}**`, ''];
  lines.push(`| Channel | ${cols.map(c => c.head).join(' | ')} |`, `|---|${cols.map(() => '---:').join('|')}|`);
  for (const r of rows) lines.push(`| ${label(r.ch)} | ${cols.map(c => c.cell(r.v)).join(' | ')} |`);
  lines.push(`| **Total** | ${cols.map(c => `**${c.tot}**`).join(' | ')} |`, '');
  const asOf = rows.map(r => r.asOf).filter(Boolean).sort()[0];
  lines.push(`Verified · matches P&L (Channel-wise P&L tabs, the page's own numbers${asOf && istStamp(asOf) ? `; as of ${istStamp(asOf)}` : ''}). Total = the sum of the rows above.`);
  if (left.length) lines.push(`Left out — you can't open these P&L tabs: ${left.map(label).join(', ')} (no numbers shown).`);
  if (failed.length) lines.push(`Not available for this period (the P&L page did not load): ${failed.map(label).join(', ')} — not in the total.`);
  lines.push('Channels without their own P&L tab (e.g. Nykaa, Scapia) are not in this table.');
  if (want.returns) lines.push(`Return % per channel: ask "channel wise return % for ${pname}" — NavAI uses one definition, the Sales / Overview channel Return % (cancelled + RTO + returns + CIR ÷ gross).`);
  if (defaulted) lines.push(`No period named: showing this month (${pname}). Ask "last month" or a month for another period.`);
  const text = lines.join('\n');
  if (!tableTotalOk(text)) return null;
  return { text, waAll: true, tableKeys: [], meta: { kind: 'channel_table', tab: rows.map(r => TABS[r.ch]).join(','), channels: rows.length, left: left.length, failed: failed.length, source: 'pnl' } };
}

// ── answer checker: estimated / rounded figures presented as data ──
const ROUND_RS = /(?:₹|Rs\.?\s?|INR\s?)\s?-?\d{1,4}(?:,\d{2,3})*\.00\s?(?:L|lakhs?|Cr|crores?)\b/gi;
const APPROX_RS = /(?:~|≈|\bapprox(?:\.|imately)?|\baround|\broughly|\bestimated?|\best\.)\s*(?:₹|Rs\.?\s?)\s?-?[\d,]+(?:\.\d+)?\s?(?:L|lakhs?|Cr|crores?|K)?\b/gi;
export function roundedFigures(answer, { userText = '' } = {}) {
  const a = String(answer || ''), u = String(userText || '');
  const zero = t => /(?:₹|Rs\.?\s?|INR\s?)\s?-?0\.00/i.test(t);
  const round = [...new Set((a.match(ROUND_RS) || []).map(t => t.trim()))].filter(t => !zero(t) && !u.includes(t));
  const approx = [...new Set((a.match(APPROX_RS) || []).map(t => t.trim()))].filter(t => !u.includes(t));
  return [...new Set([...(round.length >= 2 ? round : []), ...approx])];
}
