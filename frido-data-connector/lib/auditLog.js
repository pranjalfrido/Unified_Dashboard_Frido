// Audit log (Track B item 26, 31 Dec 2026; flag NAVAI_AUDIT=1, default OFF): ONE structured log line per question that got a
// reply (answered, refused or failed), target "navai_audit". It holds no question or answer text and no raw PII:
//   user      masked email (lib/lookup/mask.js maskEmail: "s…@myfrido.com")
//   uid       first 16 hex of sha256(lower-case email): lets scripts/audit-person.mjs find one person without storing the email
//   channel   dashboard | whatsapp
//   ts        time (the logger adds it)            mode  the path that answered: gate, guard, lookup, allocation,
//   tabs      the dashboard tabs the question used  product_windows, product_sales, pnl_lane, fast_lane, lane, flow, agent …
//   outcome   answered | refused | error            status  the HTTP-style status of the reply
//   inr / usd the model cost of this answer         ms  time to reply             model  the writing model, if any
//
//   auditOn(env)          → true only when NAVAI_AUDIT=1
//   userId(email)         → the uid above
//   tabsFor(mode, areas)  → tab labels (lib/permGate.js AREAS) for the question's areas, else the lane's own page
//   auditEntry(x)         → the log object
// Pure: no I/O (server.js logs the entry with lib/logger.js).
import { createHash } from 'crypto';
import { maskEmail } from './lookup/mask.js';
import { AREAS } from './permGate.js';

export const auditOn = (env = process.env) => env.NAVAI_AUDIT === '1';
export const AUDIT_TARGET = 'navai_audit';

export const userId = email => (email ? createHash('sha256').update(String(email).trim().toLowerCase()).digest('hex').slice(0, 16) : null);

const MODE_TAB = {
  allocation: 'Inventory → Sales Allocation', product_windows: 'Sales', product_sales: 'Sales', pnl_lane: 'P&L → Channel-wise P&L',
  purchase_cost: 'P&L → Product Cost Analysis', unit_cost: 'P&L → Product Cost Analysis', fast_lane: 'Sales', flow: 'Inventory → Health & Overview',
};
const EXTRA_TAB = { support: 'Customer Support' };

export function tabsFor(mode, areas = []) {
  const fromAreas = [...new Set((areas || []).map(a => AREAS[a]?.label || EXTRA_TAB[a]).filter(Boolean))];
  if (fromAreas.length) return fromAreas;
  return MODE_TAB[mode] ? [MODE_TAB[mode]] : [];
}

export function auditEntry({ email = null, role = null, channel = 'dashboard', mode = null, areas = [], status = 200, denied = false, error = null, ms = null, usd = 0, inrPerUsd = 88, model = null, calls = 0 } = {}) {
  const outcome = denied ? 'refused' : (status >= 400 || error) ? 'error' : 'answered';
  const cost = Number.isFinite(usd) ? usd : 0;
  return {
    user: email ? maskEmail(email) : 'unknown', uid: userId(email), role, target: AUDIT_TARGET, allowed: !denied,
    channel: channel === 'whatsapp' ? 'whatsapp' : 'dashboard', mode: mode || (outcome === 'error' ? 'error' : 'agent'),
    tabs: tabsFor(mode, areas), outcome, status,
    ...(error ? { error_kind: /temporarily unavailable/i.test(String(error)) ? 'billing' : /budget/i.test(String(error)) ? 'budget' : 'failed' } : {}),
    usd: Math.round(cost * 1e4) / 1e4, inr: Math.round(cost * inrPerUsd * 100) / 100, model_calls: calls || 0,
    ...(model ? { model } : {}), ...(Number.isFinite(ms) ? { ms } : {}),
  };
}
