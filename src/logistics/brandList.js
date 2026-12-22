// Brand grouping for every courier list on Logistics > Performance except the Courier-wise breakdown (that one: courierGroup.js).
// A list row is keyed by courier group (Bluedart, Delhivery, Delhivery NDD ...): the payload has no ClickPost account in these lists, so each
// courier group stands in as an account and groups under its brand through the courier map (Delhivery + Delhivery NDD -> Delhivery).
// Counts add up; a rate is always computed from the summed counts by the caller; averages are weighted. The service toggle needs no work here:
// the API already filters every list (or the page filters the cached lists by courier group before they get here).
import { brandOf, accountLabel } from './courierMap.js'

// A row from an account-level twin list (api/_logisticsAcc.js) carries `account`: its brand and label come from the account, so Bluedart Air
// splits from Bluedart B2C. A row without it (old cached files, lists with no twin) stands in by its courier group, as before.
const accOf = r => (r && typeof r.account === 'string' && r.account !== '' ? r.account : null)
export const brandOfRow = (r, nameOf) => { const a = accOf(r); return a ? brandOf(a) : brandOf(nameOf(r)) }
export const labelOfRow = (r, nameOf) => { const a = accOf(r); return a ? accountLabel(a) : nameOf(r) }


const num = v => (v != null && Number.isFinite(+v) ? +v : 0)

// sum every numeric field of the rows except `skip` and `avg` fields; avg = { field: weightField } (weighted by the weight field, null when no weight)
export function mergeRows(rows, { avg = {}, skip = [] } = {}) {
  const o = {}
  const keys = new Set()
  rows.forEach(r => Object.keys(r).forEach(k => { if (!k.startsWith('_') && !skip.includes(k) && !(k in avg) && typeof r[k] === 'number') keys.add(k) }))
  keys.forEach(k => { o[k] = rows.reduce((s, r) => s + num(r[k]), 0) })
  for (const [k, w] of Object.entries(avg)) {
    const ok = rows.filter(r => r[k] != null && Number.isFinite(+r[k]) && num(r[w]) > 0)
    const wt = ok.reduce((s, r) => s + num(r[w]), 0)
    o[k] = wt ? ok.reduce((s, r) => s + +r[k] * num(r[w]), 0) / wt : null
  }
  return o
}

// rows -> [{ brand, row (merged), accounts: [row + _label], many }] ordered by the merged `weight` (default total) high to low; accounts keep the incoming order.
// nameOf(row) = the courier-group name; merge(rows) = how the list adds rows up (default: mergeRows).
export function groupByBrand(rows, { nameOf = r => r.courier_group, merge = mergeRows, weight = r => r.total } = {}) {
  const m = new Map()
  for (const r of rows || []) {
    const name = labelOfRow(r, nameOf)
    const b = brandOfRow(r, nameOf)
    if (!m.has(b)) m.set(b, [])
    m.get(b).push({ ...r, _label: name, _brand: b })
  }
  return [...m.entries()].map(([brand, accounts]) => ({
    brand,
    row: { ...merge(accounts), _brand: brand, _label: brand, _n: accounts.length },
    accounts,
    many: accounts.length > 1 || (accounts.length === 1 && accounts[0]._label !== brand),
  })).sort((a, b) => num(weight(b.row)) - num(weight(a.row)))
}

// one expand/collapse state for a list: { [brand]: true }
export const openAll = brands => Object.fromEntries(brands.filter(b => b.many).map(b => [b.brand, true]))
export const allOpen = (brands, open) => { const m = brands.filter(b => b.many); return m.length > 0 && m.every(b => open[b.brand]) }

// Daily / weekly / monthly courier tables: rows are (courier group x period). -> brands with a merged row per period.
export function periodBrands(periodRows, periodKey) {
  const rowsAll = periodRows || []
  const nameOf = r => (accOf(r) ? accountLabel(accOf(r)) : r.courier_group)
  const brandKey = r => brandOfRow(r, x => x.courier_group)
  const names = [...new Set(rowsAll.map(nameOf))]
  const byName = new Map(names.map(n => [n, rowsAll.filter(r => nameOf(r) === n)]))
  const m = new Map()
  for (const n of names) { const b = brandKey(byName.get(n)[0]); if (!m.has(b)) m.set(b, []); m.get(b).push(n) }
  const cell = (rows, p) => { const x = rows.filter(r => r[periodKey] === p); return x.length ? mergeRows(x) : null }
  const periods = [...new Set(rowsAll.map(r => r[periodKey]))].sort()
  const brands = [...m.entries()].map(([brand, accNames]) => {
    const all = accNames.flatMap(n => byName.get(n))
    const total = all.reduce((s, r) => s + num(r.total), 0)
    return {
      brand, total, many: accNames.length > 1 || accNames[0] !== brand,
      cells: Object.fromEntries(periods.map(p => [p, cell(all, p)])),
      accounts: accNames.map(n => ({ name: n, cells: Object.fromEntries(periods.map(p => [p, cell(byName.get(n), p)])) })),
    }
  }).sort((a, b) => b.total - a.total)
  const grand = Object.fromEntries(periods.map(p => [p, cell(rowsAll, p)]))
  return { periods, brands, grand }
}

// Export / View all rows for the period tables: Level, Courier, then Total / Del % / RTO % per period; Total row last.
export function periodTable(pb, order = 'export') {
  const f1 = v => (v == null ? '' : +(+v).toFixed(2))
  const cells = c => (c && c.total ? [c.total, f1((c.delivered / c.total) * 100), f1((c.rto / c.total) * 100)] : ['', '', ''])
  const show = a => (order === 'export' ? a : a.map(x => (x === '' ? '\u2014' : x)))
  const lead = (level, name) => (order === 'export' ? [level, name] : [name, level])
  const rows = []
  for (const b of pb.brands) {
    rows.push([...lead('Brand', b.brand), ...pb.periods.flatMap(p => show(cells(b.cells[p])))])
    for (const a of b.accounts) rows.push([...lead('Account', `${b.brand} \u203a ${a.name}`), ...pb.periods.flatMap(p => show(cells(a.cells[p])))])
  }
  rows.push([...lead('Total', 'Total'), ...pb.periods.flatMap(p => show(cells(pb.grand[p])))])
  const head = order === 'export' ? ['Level', 'Courier'] : ['Courier', 'Level']
  return { headers: [...head, ...pb.periods.flatMap(p => [`${p} Total`, `${p} Del %`, `${p} RTO %`])], rows }
}

// ── per-list merges ──
export const TAT_KEYS = ['total', 'delivered', 'proc_0_12h', 'proc_12_24h', 'proc_24_48h', 'proc_48plus', 'ord_0_1', 'ord_2_3', 'ord_4_5', 'ord_5plus', 'op_0_1', 'op_2_3', 'op_4_5', 'op_5plus', 'bucket_0_1', 'bucket_2_3', 'bucket_4_5', 'bucket_5plus']
export const ageingGroups = rows => groupByBrand(rows, { nameOf: r => r.courier_group, weight: r => r.total_rto })
export const ndrMerge = rows => {
  const o = mergeRows(rows, { avg: { avg_att: 'ndr_count', avg_intransit_days: 'ndr_del', avg_o2d: 'ndr_del' } })
  const r2 = v => (v == null ? null : +v.toFixed(2))
  return { ...o, avg_att: r2(o.avg_att), avg_intransit_days: r2(o.avg_intransit_days), avg_o2d: r2(o.avg_o2d) }
}
