// Answer labels (Track B item 29, 31 Dec 2026; flag NAVAI_LABELS=1, default OFF = answers unchanged). Every answer ends with
// one line saying how it was made:
//   "Verified · matches <page>"  — answered in code from a page's own data (fast lane, Sales / P&L / allocation / product /
//                                  purchase-cost / unit-cost lanes, record lookups); <page> = the page the answer's Source line
//                                  already names, else the lane's own page
//   "Analysis · <method>"        — written by the agent (model + tools) or computed by an analysis flow (liquidation plan)
// Refusals, clarifying questions, empty answers and errors get no label.
//
//   labelsOn(env)                        → true only when NAVAI_LABELS=1
//   sourcePage(text)                     → the page named on the answer's Source line, or null
//   answerLabel({ path, text, model, sql, fast, denied }) → the label line, or null
//   withLabel(text, label)               → text + the label as its last paragraph (idempotent)
//   LABEL_LINE                           → matches a label line (WhatsApp keeps it in the short form: lib/whatsapp.js)
// Pure: no I/O.

export const labelsOn = (env = process.env) => env.NAVAI_LABELS === '1';

export const LABEL_LINE = /^(?:Verified · matches .+|Analysis · .+)$/m;

const SOURCE_LINE = /^\s*_?\**\s*Sources?\s*:\s*\**\s*(.+)$/im;
export function sourcePage(text) {
  const m = SOURCE_LINE.exec(String(text || ''));
  if (!m) return null;
  let p = m[1].replace(/[*_`]/g, '').trim();
  p = p.split(/\s+·\s+|\s+\(|\.\s|;\s|,\s(?:data|as of|to)\b/)[0].replace(/\.$/, '').replace(/^the\s+/i, '').trim();
  return p ? p.slice(0, 70) : null;
}

// the page each code lane reads when its answer carries no Source line
const LANE_PAGE = {
  fast_lane: 'Overview / Sales', product_sales: 'Sales', product_windows: 'Sales', allocation: 'Inventory → Sales Allocation',
  pnl_lane: 'P&L → Channel-wise P&L', purchase_cost: 'P&L → Product Cost Analysis', unit_cost: 'P&L → Product Cost Analysis',
  lookup: 'the order / record data', lane: 'the dashboard page',
};
const NOT_AN_ANSWER = /^\s*(?:You don't have access|I don't have access|I can't change my rules|Which one did you mean|NavAI (?:couldn't|can't|is temporarily))/i;

export function answerLabel({ path = null, text = '', model = null, sql = null, fast = false, denied = false } = {}) {
  const t = String(text || '');
  if (denied || !t.trim() || NOT_AN_ANSWER.test(t) || /which one did you mean/i.test(t)) return null;
  // analyst answers end with their own 'Analysis · <method> · Source' line; understanding replies (greetings, menus, one
  // clarifying question, 'how did you calculate this?') are not data answers (integration, 31 Dec 2026)
  if (path === 'analyst' || path === 'understanding') return null;
  const page = sourcePage(t);
  if (path === 'flow') return `Analysis · stock calculation in code from ${page || 'Inventory > Health'}`;
  const verified = path ? path !== 'agent' : !!fast;
  if (verified) return `Verified · matches ${page || LANE_PAGE[path] || LANE_PAGE.lane}`;
  const method = sql ? 'AI-written query on the sales data' : 'AI reading of dashboard data';
  return `Analysis · ${method}${page ? ` (${page})` : ''}`;
}

export function withLabel(text, label) {
  const t = String(text || '');
  if (!label || LABEL_LINE.test(t)) return t;
  return `${t.replace(/\s+$/, '')}\n\n${label}`;
}
