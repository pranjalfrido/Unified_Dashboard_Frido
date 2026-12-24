// Courier allocation action cards. Pure functions: every sentence comes from allocInsightRules.js (overviewAlerts, overviewLines),
// this file only adds why / owner / ₹ / button around them. No new triggers: one card per existing alert (same key, same order).
import { makeAction, dataCheck, exportButton, linkButton, rankActions } from '../actions/actionModel.js'
import { ACTION_ALLOC } from '../config/metricTargets.js'
import { overviewAlerts, overviewLines, discountNotCredited, pickupHolds } from './allocInsightRules.js'
import { pct0, int, rs, nameOf, monShort } from './allocData.js'

const NAV = { page: 'courier-allocation' }
const plain = s => String(s || '').replace(/\*\*/g, '')
const impact = v => (Number.isFinite(v) && v >= ACTION_ALLOC.minImpactInr ? v : null)
const open = (label, filters) => linkButton(label, NAV, filters)

export function buildAllocActions(ov, meta, rules) {
  if (!ov) return []
  const alerts = overviewAlerts(ov, meta, rules)
  const lines = overviewLines(ov, meta)
  const lineBy = k => lines.find(l => l.key === k)
  const list = rules || ov.week12 || []
  const out = []
  const perm = ACTION_ALLOC.perm
  const add = (a, o) => out.push(o.severity === 'data' ? dataCheck({ id: `alloc:${a.key}`, page: 'courier-allocation', problem: a.text, action: a.act, perm, nav: NAV, ...o })
    : makeAction({ id: `alloc:${a.key}`, page: 'courier-allocation', problem: a.text, action: a.act, perm, nav: NAV, ...o }))
  for (const a of alerts) {
    const sev = a.sev === 'r' ? 'bad' : 'warn'
    const k = a.key
    if (k === 'rule5') {
      const l = lineBy('rule5')
      add(a, { severity: sev, owner: 'Logistics', why: l ? plain(l.text) : 'A rule listed above it catches the parcels first.', button: open('Open rule proposals', { tab: 'rules' }) })
    } else if (k.startsWith('pickup:')) {
      const wh = k.slice(7)
      const hs = pickupHolds(ov, meta, rules).filter(h => h.facility === wh)
      const held = list.filter(r => r.hold && ['a', 'b', 'c'].includes(r.list) && r.warehouse === wh && hs.some(h => h.code === r.new_account) && (!r.hold_reason || /same-day pickup/.test(r.hold_reason)))
      const saving = -held.reduce((t, r) => t + Math.min(0, r.cost_pm || 0), 0)
      const n = hs.reduce((t, h) => t + h.n, 0)
      add(a, { severity: sev, owner: 'Logistics', why: `${n} held rule${n === 1 ? '' : 's'} for ${wh} wait for a pickup commitment${saving >= 1000 ? `, worth ${rs(saving)} a month once they go live` : ''}.`, impactInr: impact(saving), impactKind: 'loss', impactPer: 'month', button: open('Open held rules', { tab: 'rules', list: 'c', q: wh }) })
    } else if (/^acct:.+:rto$/.test(k)) {
      const code = k.split(':')[1]
      const acc = (ov.account_health || []).find(x => x.account_code === code) || {}
      const gap = acc.COD_rto_pct != null && acc.COD_rto_expected_for_its_mix != null ? (acc.COD_rto_pct - acc.COD_rto_expected_for_its_mix) * 100 : null
      const cod = (acc.last_month || 0) * (acc.COD_share || 0)
      add(a, { severity: sev, owner: 'Logistics', why: gap != null ? `COD is ${pct0(acc.COD_share)} of its ${int(acc.last_month)} parcels last month, ${gap.toFixed(1)} points above what its mix normally returns.` : '', impactInr: gap != null ? impact((gap / 100) * cod * ACTION_ALLOC.returnCostInr) : null, impactKind: 'loss', impactPer: 'month', button: open('Open its proposals', { tab: 'rules', list: 'a', q: acc.display || nameOf(meta, code) }) })
    } else if (k === 'kol') {
      const ro = ov.levers?.rule_order, kol = ro?.kol_extended_sepnov
      const mon = (ro?.monthly || []).filter(m => m.rule === kol?.rule && m.P1_share != null && m.month <= (meta?.window?.end || '').slice(0, 7)).slice(-3)
      add(a, { severity: sev, owner: 'Logistics', why: mon.length ? `First-choice share by month: ${mon.map(m => `${monShort(m.month)} ${pct0(m.P1_share)}`).join(', ')}.` : '', button: open('Open Kolkata proposals', { tab: 'rules', q: 'Kolkata' }) })
    } else if (k === 'ermin') {
      const miss = (ov.elasticrun_min || []).filter(e => !e.meets_100_NDD_most_days)
      add(a, { severity: sev, owner: 'Logistics', why: `Short of the 100 a day minimum by ${miss.map(m => `${100 - Math.round(m.orders_per_day_avg)} at ${m.warehouse}`).join(', ')}.`, button: exportButton('Export the shortfall', miss.map(m => ({ warehouse: m.warehouse, orders_per_day_avg: m.orders_per_day_avg, contract_minimum: 100 })), 'elasticrun_minimum.csv') })
    } else if (k === 'discount') {
      const disc = discountNotCredited(ov)
      const t = (ov.tier_restated || []).find(x => x.tier_effect_rs_pm != null && disc.some(d => d.courier && String(x.tier_account || '').toLowerCase().includes(d.courier.toLowerCase())))
      const codes = new Set(disc.map(d => d.code))
      add(a, { severity: sev, owner: 'Finance', why: t ? `Ledger lines are before the volume discount; ${t.tier_account} moves from ${t.tier_now_pct}% to ${t.tier_new_pct}% if the proposed rules go live (${int(t.Nov_volume)} to ${int(t.new_volume)} parcels).` : 'Ledger lines are before the volume discount, so the billed rate looks above the card.',
        impactInr: t ? impact(Math.abs(t.tier_effect_rs_pm)) : null, impactKind: 'loss', impactPer: 'month', button: exportButton('Export invoice vs card', (ov.rate_flags || []).filter(r => codes.has(r.account_code)).map(r => ({ account: r.display, parcels: r.n, ledger_avg: r.ledger_avg, card_avg: r.contract_avg, gap_pct: r.gap_pct })), 'discount_not_credited.csv') })
    } else if (k === 'overcard') {
      const rows = (ov.rate_flags || []).filter(r => r.account_code)
      const bad = rows.filter(r => (r.not_priced_n || 0) > 0 || (r.contract_avg && r.ledger_avg / r.contract_avg - 1 > 0.05))
      const gapRs = rows.reduce((t, r) => t + (r.contract_avg && r.ledger_avg / r.contract_avg - 1 > 0.05 && !(r.causes || []).some(c => /BEFORE the volume discount/.test(c.cause)) ? (r.ledger_avg - r.contract_avg) * r.n : 0), 0)
      add(a, { severity: sev, owner: 'Finance', why: 'Billed freight sits above the contract card, or the zone has no card rate to compare with.', impactInr: impact(gapRs), impactKind: 'loss', impactPer: 'once', button: exportButton('Export invoice audit', bad.map(r => ({ account: r.display, parcels: r.n, ledger_avg: r.ledger_avg, card_avg: r.contract_avg, gap_pct: r.gap_pct, not_priced_parcels: r.not_priced_n, not_priced_zones: (r.not_priced_zones || []).join(' ') })), 'invoice_audit.csv') })
    } else if (k === 'contracts') {
      add(a, { severity: sev, owner: 'Finance', why: 'Renewal terms (volume tiers, minimums) are agreed before the end date.', button: open('Open contracts', { tab: 'standards' }) })
    } else if (k === 'deadrules' || k === 'peak') {
      add(a, { severity: 'data', why: k === 'peak' ? 'The sale-date setting is empty.' : 'The rule is switched on for an account with no recent shipments.' })
    } else {
      add(a, { severity: sev, owner: 'Logistics' })
    }
  }
  // far-warehouse lever (the "What stands out" line about local share): a stock action, not a courier one
  const far = ov.levers?.far, fl = lineBy('far')
  if (fl && far?.rto_yr) {
    const pairs = (far.pairs || []).slice(0, 2).map(p => `${p.from} stock for ${p.nearest}-area pincodes (${p.pins})`).filter(Boolean)
    out.push(makeAction({ id: 'alloc:far', page: 'courier-allocation', severity: 'warn', problem: plain(fl.text), why: pairs.length ? `Biggest lanes: ${pairs.join(' and ')}.` : '', action: 'Stock the nearest warehouse for the problem pincodes instead of changing couriers', owner: 'Supply',
      impactInr: impact((far.rto_yr / 12) * ACTION_ALLOC.returnCostInr), impactKind: 'loss', impactPer: 'month', button: linkButton('Open Inventory sales & allocation', { page: 'inventory', sub: 'sales' }), perm, nav: NAV }))
  }
  return rankActions(out.filter(Boolean))
}

// "What stands out" keeps only lines that are not already an action card (same key).
export function standsWithoutActions(lines, actions) {
  const keys = new Set((actions || []).map(a => String(a.id).replace(/^alloc:/, '')))
  return (lines || []).filter(l => !keys.has(l.key))
}

// Where an action card sends the person on this page: { tab, list, q, acct }.
export const allocFocus = f => (f && typeof f === 'object' ? { tab: f.tab || null, list: f.list || null, q: f.q || '', acct: f.acct || null } : null)
