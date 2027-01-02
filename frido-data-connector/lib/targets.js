// Targets (item 28, 31 Dec 2026): 2027 monthly net revenue targets + benchmarks from knowledge/notebook/targets.json, and the
// judge line ("97% of target · at risk"). Visible to admins and to anyone with a P&L tab (one NavAI permission, 1 Jan 2027; the
// retired keys overview:targets and 'targets' still work); everyone else is told which tab they need (no number). Pure apart from reading the JSON once.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
let T = null;
export function targets() { if (!T) T = JSON.parse(fs.readFileSync(path.join(here, '..', 'knowledge', 'notebook', 'targets.json'), 'utf8')); return T; }
export const _setTargets = t => { T = t; };

const pnlTab = t => t === 'pnl' || (t.startsWith('pnl:') && !t.startsWith('pnl:product-cost'));
export const mayTargets = user => !user || user.access === undefined || !!user.access?.isAdmin || (user.access?.tabs || []).some(t => pnlTab(t) || t === 'overview:targets' || t === 'targets');
export const TARGETS_REFUSAL = "Targets are visible to people with a P&L tab on the dashboard. Ask your admin if you need them.";
export const wantsTarget = q => /\btargets?\b|\bon track\b|\bahead of plan\b|\bbehind plan\b|\blakshya\b/i.test(String(q || ''));

export function targetFor(month) { const v = targets().net_revenue_cr_2027?.[month]; return Number.isFinite(v) ? v * 1e7 : null; }

const DAY = 86400000;
const daysInMonth = ym => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate();
// actual (₹, net revenue month to date up to `through`) vs the target pro-rated to the days covered
export function judge(month, actual, through) {
  const tgt = targetFor(month);
  if (tgt == null || !Number.isFinite(actual)) return null;
  const d = through && through.slice(0, 7) === month ? Number(through.slice(8)) : daysInMonth(month);
  const pace = tgt * (d / daysInMonth(month));
  const pct = pace ? (actual / pace) * 100 : 0;
  const j = targets().judge || { on_track_pct: 100, at_risk_pct: 90 };
  const status = pct >= j.on_track_pct ? 'on track' : pct >= j.at_risk_pct ? 'at risk' : 'behind';
  return { target: tgt, pace, pct, status, line: `${Math.round(pct)}% of target · ${status}` };
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "what is the target for March 2027" / "2027 targets" → text (only for people allowed to see targets)
export function targetAnswer(question, user) {
  if (!mayTargets(user)) return { text: TARGETS_REFUSAL, denied: true };
  const t = targets().net_revenue_cr_2027 || {};
  const q = String(question || '').toLowerCase();
  const mi = MON.findIndex(m => new RegExp(`\\b${m.toLowerCase()}`).test(q));
  if (mi >= 0) { const k = `2027-${String(mi + 1).padStart(2, '0')}`; if (t[k] != null) return { text: `Net revenue target for ${MON[mi]} 2027: ₹${t[k].toFixed(2)} Cr.` }; }
  const total = Object.values(t).reduce((a, b) => a + b, 0);
  return { text: ['Net revenue targets 2027 (₹ Cr):', ...Object.entries(t).map(([k, v]) => `${MON[Number(k.slice(5)) - 1]} ${v.toFixed(2)}`), `Year: ₹${total.toFixed(2)} Cr`].join('\n') };
}
