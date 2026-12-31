// Excel export (#31, 31 Dec 2026; NAVAI_EXCEL=1 only — off: "excel" behaves exactly as before).
//   Dashboard: "excel" / "excel bhejo" / "download" after an answer → an .xlsx of that answer's tables, attached to the reply
//     (built only from the answer text the person already has: no new data is read, so no new permission is needed).
//   WhatsApp: the same .xlsx behind a short-lived signed link <NAVAI_PUBLIC_URL>/x/<token>: valid 24 h, opaque (a random id +
//     an HMAC; no question, name or number in it), and checked again on download — the person must still be an enabled
//     Navigator user with NavAI access and must not have lost any page access since the link was made. The file stays in
//     this instance's memory only (max 200 files / 40 MB, oldest dropped); a restart or another instance → "link expired,
//     reply excel again". Logs carry the link id's first 6 characters, never the token or the file.
import crypto from 'node:crypto';

export const excelOn = (env = process.env) => env.NAVAI_EXCEL === '1';
// the whole message is an excel request: "excel", "excel bhejo", "send excel", "download", "excel file please", "xlsx"
export const EXCEL_RE = /^\s*(?:pls\s+|please\s+)?(?:(?:send|share|give(?:\s+me)?)\s+(?:the\s+|an?\s+|me\s+)?(?:excel|xlsx|sheet|file)|download(?:\s+(?:it|this|that|the\s+(?:file|table|excel)|excel))?|excel(?:\s+(?:file|sheet|me(?:in)?|mai|mein))?(?:\s+(?:bhejo|bhej\s*do|bhejdo|do|de\s*do|chahiye|send|please|pls))?|xlsx)\s*(?:please|pls|bhai|na)?\s*[!.?]*\s*$/i;

// markdown tables in an answer → [{ title, header: [...], rows: [[...]] }]; a table's title = the nearest non-empty line above
export function tablesFromMarkdown(md) {
  const lines = String(md || '').split(/\r?\n/), out = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*\|.*\|\s*$/.test(lines[i]) || !/^\s*\|\s*:?-{2,}/.test(lines[i + 1] || '')) continue;
    const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim().replace(/\*\*/g, ''));
    let title = '';
    for (let k = i - 1; k >= 0 && k >= i - 3; k--) if (lines[k].trim()) { title = lines[k].replace(/[*_#]/g, '').trim().slice(0, 80); break; }
    const t = { title, header: cells(lines[i]), rows: [] };
    let j = i + 2;
    for (; j < lines.length && /^\s*\|.*\|\s*$/.test(lines[j]); j++) t.rows.push(cells(lines[j]));
    out.push(t);
    i = j - 1;
  }
  return out;
}
// "₹1.2 L" / "−₹9.12 L" / "12.5%" / "1,234" → numbers (₹ in rupees, % as a fraction for Excel's % format); else the text
const UNIT = { K: 1e3, L: 1e5, Cr: 1e7 };
export function cellValue(s) {
  const t = String(s ?? '').trim().replace(/−/g, '-');
  let m = t.match(/^(-?)₹\s?([\d,]+(?:\.\d+)?)\s?(K|L|Cr)?$/);
  if (m) return { v: (m[1] ? -1 : 1) * Number(m[2].replace(/,/g, '')) * (UNIT[m[3]] || 1), fmt: '₹#,##0' };
  m = t.match(/^(-?[\d,]+(?:\.\d+)?)%$/);
  if (m) return { v: Number(m[1].replace(/,/g, '')) / 100, fmt: '0.0%' };
  m = t.match(/^(-?[\d,]+(?:\.\d+)?)x$/);
  if (m) return { v: Number(m[1].replace(/,/g, '')), fmt: '0.00"x"' };
  if (/^-?[\d,]+(?:\.\d+)?$/.test(t) && !/^0\d/.test(t)) return { v: Number(t.replace(/,/g, '')), fmt: '#,##0.##' };
  return { v: t };
}
// → { name, mime, data (base64), rows } or null (no table / no xlsx library)
export async function workbookFromMarkdown(md, { title = 'NavAI answer', now = new Date() } = {}) {
  const tables = tablesFromMarkdown(md);
  if (!tables.length) return null;
  let X; try { const m = await import('xlsx'); X = m.default || m; } catch { return null; }
  const wb = X.utils.book_new();
  const used = new Set();
  let rows = 0;
  tables.forEach((t, n) => {
    const aoa = [t.header, ...t.rows.map(r => r.map(c => cellValue(c).v))];
    const ws = X.utils.aoa_to_sheet(aoa);
    t.rows.forEach((r, ri) => r.forEach((c, ci) => { const cv = cellValue(c); if (cv.fmt) { const ref = X.utils.encode_cell({ r: ri + 1, c: ci }); if (ws[ref]) ws[ref].z = cv.fmt; } }));
    ws['!cols'] = t.header.map((h, ci) => ({ wch: Math.min(48, Math.max(8, h.length + 2, ...t.rows.map(r => String(r[ci] ?? '').length + 1))) }));
    let name = (t.title || `Table ${n + 1}`).replace(/[\\/?*[\]:]/g, ' ').slice(0, 28).trim() || `Table ${n + 1}`;
    while (used.has(name.toLowerCase())) name = `${name.slice(0, 25)} ${n + 1}`;
    used.add(name.toLowerCase());
    X.utils.book_append_sheet(wb, ws, name);
    rows += t.rows.length;
  });
  const about = X.utils.aoa_to_sheet([[title], [`Made by NavAI ${now.toISOString().slice(0, 16).replace('T', ' ')} UTC from the answer's own tables (the numbers as shown in the answer).`]]);
  X.utils.book_append_sheet(wb, about, 'About');
  const data = X.write(wb, { type: 'base64', bookType: 'xlsx' });
  return { name: `NavAI-${now.toISOString().slice(0, 10)}.xlsx`, mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', data, rows, sheets: tables.length };
}

// ── signed links (WhatsApp) ───────────────────────────────────────────────────────────────────────────────────────────
// secret: NAVAI_LINK_SECRET, else derived from NAVAI_API_SECRET / CONNECTOR_API_KEY (HMAC with a fixed label, so the link key
// is never the API secret itself). No secret → links are off (the old "open the page" reply stays).
export function linkSecret(env = process.env) {
  const s = env.NAVAI_LINK_SECRET || env.NAVAI_API_SECRET || env.CONNECTOR_API_KEY || '';
  if (String(s).length < 16) return null;
  return env.NAVAI_LINK_SECRET ? String(s) : crypto.createHmac('sha256', String(s)).update('navai-excel-link-v1').digest('hex');
}
const b64u = b => Buffer.from(b).toString('base64url');
// tabs a person has that the link was made with; any removed since → no download
const lostAccess = (then, now) => (then.isAdmin && !now.isAdmin) || (then.tabs || []).some(t => !(now.tabs || []).includes(t));

export function createLinkStore({ secret, now = () => Date.now(), ttlMs = 24 * 3600e3, maxFiles = 200, maxBytes = 40e6 } = {}) {
  const files = new Map();   // id → { owner, email, access, file, exp, bytes }
  let bytes = 0;
  const sign = (id, exp) => crypto.createHmac('sha256', secret).update(`${id}.${exp}`).digest('base64url').slice(0, 32);
  function sweep() {
    const t = now();
    for (const [id, f] of files) if (f.exp <= t) { files.delete(id); bytes -= f.bytes; }
    while (files.size > maxFiles || bytes > maxBytes) { const [id, f] = files.entries().next().value; files.delete(id); bytes -= f.bytes; }
  }
  return {
    size: () => files.size,
    // owner = how to look the person up again on download (WhatsApp: the E.164 number); email must still match then
    put({ owner, email, access, file }) {
      const id = b64u(crypto.randomBytes(12)), exp = now() + ttlMs, size = Math.ceil(String(file.data).length * 0.75);
      files.set(id, { owner: String(owner || ''), email: String(email || '').toLowerCase(), access: { isAdmin: !!access?.isAdmin, tabs: [...(access?.tabs || [])] }, file, exp, bytes: size });
      bytes += size; sweep();
      return { token: `${id}.${exp.toString(36)}.${sign(id, exp)}`, id: id.slice(0, 6), exp };
    },
    // → { ok, file } | { ok: false, status, reason }. lookupPerson(owner) → { ok, user: { email }, access } (CURRENT access)
    async get(token, lookupPerson) {
      const [id, exp36, sig] = String(token || '').split('.');
      const exp = parseInt(exp36, 36);
      if (!id || !sig || !Number.isFinite(exp)) return { ok: false, status: 404, reason: 'bad_token' };
      const want = sign(id, exp);
      if (want.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(sig))) return { ok: false, status: 404, reason: 'bad_signature' };
      if (exp <= now()) return { ok: false, status: 410, reason: 'expired' };
      sweep();
      const f = files.get(id);
      if (!f) return { ok: false, status: 410, reason: 'gone' };
      const who = lookupPerson ? await lookupPerson(f.owner).catch(() => null) : null;
      if (!who?.ok || String(who.user?.email || '').toLowerCase() !== f.email) return { ok: false, status: 403, reason: 'not_allowed' };
      if (lostAccess(f.access, who.access || {})) return { ok: false, status: 403, reason: 'access_changed' };
      return { ok: true, file: f.file, id: id.slice(0, 6) };
    },
  };
}
export const EXCEL_LINK_REPLY = (link, rows) => `Excel of your last answer${rows ? ` (${rows} rows)` : ''} — valid 24 hours, only for you:\n${link}`;
export const EXCEL_NO_TABLE = 'That answer has no table to put in Excel. Ask for a list or a breakdown, then reply "excel".';
export const EXCEL_GONE = 'This Excel link has expired or was already cleared. Reply "excel" on WhatsApp again for a new one.';
export const EXCEL_DENIED = 'This Excel link is not available to you (or your dashboard access changed). Ask the question again.';
