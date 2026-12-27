// Who is asking on WhatsApp (NavAI on WhatsApp, v1). A phone number is allowed only if it is on the allow-list table
// (public.navai_whatsapp_numbers, docs/sql/navai-whatsapp.sql) and enabled, and the Navigator user it maps to is active.
// The connector reads it through one SECURITY DEFINER function (public.navai_whatsapp_lookup), in a read-only transaction;
// the table itself is not readable by the connector's SQL tools. The person's page access is built exactly like
// api/pulse.js does for the dashboard (user_profiles.is_admin + user_permissions.tab), so every data check in the chat
// pipeline (lib/pageAccess.js) applies unchanged. No cache: disabling a number takes effect on its next message.
import { checkEndpoint } from './pageAccess.js';
import { findMetrics } from './intent.js';

// api/pulse.js: NavAI is open to these two owners, or anyone granted the 'ask' tab. Being an admin alone does not grant it.
export const PULSE_WHITELIST = ['pranjal.t@myfrido.com', 'suraj.s@myfrido.com'];
export const NOT_AUTHORISED = 'Not authorised. Ask the admin to add your number.';
export const NO_NAVAI = "You don't have access to NavAI. Ask the admin for access.";
export const NO_PNL = "You don't have access to P&L → Channel-wise P&L on the dashboard, so NavAI can't answer P&L numbers (margins, CM1 / CM2, COGS, SnD) for you. Ask your admin for access to that tab.";

// WhatsApp sends "919876543210"; the table holds E.164 "+919876543210".
export function toE164(from) {
  const d = String(from || '').replace(/[^\d]/g, '');
  return /^\d{8,15}$/.test(d) ? `+${d}` : null;
}
// "+91******3210": country code (2 digits) and the last 4; for logs.
export function maskPhone(p) {
  const d = String(p || '').replace(/[^\d]/g, '');
  if (d.length < 7) return '+***';
  return `+${d.slice(0, 2)}${'*'.repeat(d.length - 6)}${d.slice(-4)}`;
}

// queryRows(sql) is lib/supabase.js's read-only query. The phone is validated to "+digits" before it reaches the SQL.
export async function lookupNumber(e164, queryRows) {
  if (!/^\+\d{8,15}$/.test(String(e164 || ''))) return null;
  const rows = await queryRows(`SELECT * FROM public.navai_whatsapp_lookup('${e164}')`);
  return rows?.[0] || null;
}

// row → { ok, user, access } or { ok: false, reply }
export function personFrom(row) {
  if (!row || row.enabled !== true || row.is_active !== true || !row.email) return { ok: false, reply: NOT_AUTHORISED, reason: !row ? 'unknown' : row.enabled !== true ? 'disabled' : 'inactive_user' };
  const email = String(row.email).toLowerCase();
  const tabs = Array.isArray(row.tabs) ? row.tabs.filter(t => typeof t === 'string') : [];
  const access = { isAdmin: row.is_admin === true, tabs };
  if (!PULSE_WHITELIST.includes(email) && !tabs.includes('ask')) return { ok: false, reply: NO_NAVAI, reason: 'no_navai' };
  // role 'analyst' = what /chat gets from api/pulse.js (the connector key); the person's own limits come from `access`
  return { ok: true, user: { email, role: 'analyst', name: row.full_name || email, channel: 'whatsapp' }, access };
}

// P&L, margins and COGS only for people with P&L access (the dashboard's Channel-wise P&L, 'pnl:*' minus Product Cost).
const PNL_RE = /\b(?:p\s?&\s?l|pnl|p and l|profit(?:ability|s)?|margins?|cm\s?[123]|contribution margin|cogs|cost of goods|gross margin|gm\s?%?|breakeven|break-even|s\s?&\s?d|snd|waterfall)\b/i;
export const hasPnl = access => checkEndpoint({ access }, 'pnl-data').ok;
// A short follow-up ("Amazon?", "and last month?") carries the previous question's subject.
export function asksPnl(text, priorUserTexts = []) {
  if (PNL_RE.test(String(text || ''))) return true;
  const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
  const prev = priorUserTexts.at(-1);
  // a short message with its own metric ("Gross revenue yesterday") is a new question, not a follow-up (refused questions now stay in the chat)
  return words <= 4 && !!prev && PNL_RE.test(prev) && !findMetrics(String(text || '')).ids.length;
}
