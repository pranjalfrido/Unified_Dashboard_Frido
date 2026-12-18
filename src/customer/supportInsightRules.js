// Customer Support (new desktop layout): every threshold and rule setting behind the "What stands out" card and the in-card
// callout lines, in one place. The lines themselves are computed from the loaded response by support/supportInsights.js;
// nothing here is hand-written text that can go stale. Same pattern as costInsightRules.js / perfInsightRules.js.
// (customerInsightRules.js re-exports this file for the Intelligence rules and the shared makeDedupe.)
import { SUPPORT_RULES } from '../config/metricTargets.js'

export const SUPPORT_INSIGHT_RULES = {
  maxLines: 6,                 // lines in the "What stands out" card (even: the card shows two columns, so an odd count gets one more point from `extras`)
  extras: { levelMinBase: 100 }, // the "next best" points added when the count is odd: levels of FCR, escalation, calls, volume (same base rule as the lines above)
  calloutLines: 3,             // items in an in-card callout
  labels: { bad: 'Watch', good: 'Good', watch: 'Note' },
  minBase: 100,                // no ratio insight on a base under 100 (interactions, orders, tickets, calls, agent replies)
  maxPct: 300,                 // no line quotes a % change above this; it is shown as a data check instead
  ito: { watchPct: 10 },       // contacts per order moved by at least this %
  frt: { minReplies: SUPPORT_RULES.frtMinReplies, targetSec: SUPPORT_RULES.frtTargetSec, maxChannels: 2 },
  sla: { dropPts: 10, maxLines: 2 },           // a first-reply SLA share fell by this many points
  escalation: { upPts: SUPPORT_RULES.escalationUpPts },
  pending: { days: SUPPORT_RULES.pendingDays, overShare: 0.15, minGroupTickets: 20 },  // "Over 8d" turns red above 15% of the row
  calls: { improvePts: 1 },    // calls answered / FCR improved by this many points -> a good line
  fcr: { improvePts: 1 },
  drivers: { minCount: 100, rising: 3, perOrdersMin: 100 },  // a rising driver needs 100+ contacts; "per 100 orders" needs 100+ orders
  hours: { top: 3, minMissed: 5 },             // the hours with the most missed calls
  orders: { dropPct: 25 },     // "why ITO jumped": orders at least 25% below the peak of the chart window
}

// One dedupe per page render: a callout never repeats a line (same wording, or the same fact via `topic`)
// already shown in an earlier card. Call it in the order the cards render.
export function makeDedupe() {
  const seen = new Set()
  return lines => (lines || []).filter(l => {
    const k = String(l.text).toLowerCase().replace(/\s+/g, ' ').trim()
    const tp = l.topic ? [].concat(l.topic) : []
    if (seen.has(k) || tp.some(x => seen.has(x))) return false
    seen.add(k); tp.forEach(x => seen.add(x))
    return true
  })
}
