// Courier-wise breakdown grouped by brand: brand row = sum of its accounts, accounts underneath.
// Rows come from payload.byAccount (one row per ClickPost account) when the API sends it; older cached payloads have only byCourier,
// so each courier group stands in as its own account (Delhivery + Delhivery NDD still merge under one Delhivery brand).
// Rates are never averaged: counts add up, the page computes every % from the summed counts; day averages are weighted by shipments.
import { brandOf, accountLabel, classify, SERVICE_LABEL } from './courierMap.js'

export const ADDITIVE = ['total', 'total_value', 'delivered', 'rto', 'in_transit', 'pickup_pending', 'cancelled', 'lost_damaged', 'z_rto', 'd1', 'delivered_1attempt',
  'rasr_num', 'delivered_multi', 'ofd_total', 'total_ofd_attempts', 'rto_undelivered', 'delivered_2attempt_rto', 'on_time', 'sla_breach', 'critical_stuck', 'rto_10plus', 'edd_breached', 'delivered_same_day', 'delivered_next_day']
export const AVG_KEYS = ['avg_processing_days', 'avg_pickup_days', 'avg_intransit_days', 'avg_fulfilment_days', 'avg_rto_tat_days', 'avg_s2a_days']

export function sumRows(rows) {
  const o = {}
  for (const k of ADDITIVE) o[k] = rows.reduce((s, r) => s + (+r[k] || 0), 0)
  for (const k of AVG_KEYS) {
    const w = rows.filter(r => r[k] != null && Number.isFinite(+r[k]))
    const wt = w.reduce((s, r) => s + (+r.total || 0), 0)
    o[k] = w.length && wt ? w.reduce((s, r) => s + (+r[k]) * (+r.total || 0), 0) / wt : null
  }
  return o
}

// source rows -> account rows with brand / service type
export function accountRows(payload) {
  const useAcc = Array.isArray(payload?.byAccount) && payload.byAccount.length > 0
  const src = useAcc ? payload.byAccount : (payload?.byCourier || [])
  return src.map(r => {
    const code = useAcc ? (r.account || r.courier_group) : r.courier_group
    const c = classify(code, useAcc ? accountLabel(code) : undefined)
    const group = r.courier_group
    return { ...r, account: code, courier_group: group, _brand: brandOf(useAcc ? code : group), _label: useAcc ? accountLabel(code) : group, _service: c.serviceType, _doubtful: c.doubtful }
  })
}
export const hasAccountLevel = payload => Array.isArray(payload?.byAccount) && payload.byAccount.length > 0

// toggle: 'all' | 'Standard' | 'SDD/NDD'. cmp: optional comparator (brand rows and accounts use the same one); default volume desc.
export function brandGroups(rows, toggle = 'all', cmp) {
  const m = new Map()
  for (const r of rows) {
    if (toggle && toggle !== 'all' && r._service !== (toggle === 'SDD/NDD' ? 'sdd_ndd' : 'standard')) continue
    if (!m.has(r._brand)) m.set(r._brand, [])
    m.get(r._brand).push(r)
  }
  const by = cmp || ((a, b) => (b.total || 0) - (a.total || 0))
  const brands = [...m.entries()].map(([brand, accs]) => {
    const sum = sumRows(accs)
    return { brand, row: { ...sum, courier_group: brand, _level: 'brand', _brand: brand, _label: brand, _n: accs.length }, accounts: accs.map(a => ({ ...a, _level: 'account' })).sort(by) }
  }).sort((a, b) => by(a.row, b.row))
  const total = { ...sumRows(brands.map(b => b.row)), courier_group: 'Total', _level: 'total' }
  return { brands, total }
}
export const serviceName = t => SERVICE_LABEL[t] || t

// Export / CSV: brand rows then their accounts, with a Level column
export function flattenForExport(groups) {
  const out = []
  for (const b of groups.brands) { out.push({ Level: 'Brand', Courier: b.brand, ...b.row }); for (const a of b.accounts) out.push({ Level: 'Account', Courier: `${b.brand} · ${a._label}`, ...a }) }
  out.push({ Level: 'Total', Courier: 'Total', ...groups.total })
  return out
}

// a brand opens when it has several accounts, or one account that is not just the brand again (Standard view of Bluedart = Bluedart B2C)
export const expandable = (accounts, brand) => accounts.length > 1 || (accounts.length === 1 && (accounts[0]._label || accounts[0]._name) !== brand)
