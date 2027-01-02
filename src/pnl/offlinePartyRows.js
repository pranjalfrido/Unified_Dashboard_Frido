// Shared Party-wise row computation for Offline Sales P&L (desktop's OfflinePartyTable in
// src/pnl/desktop/PnLChannelTabV2.jsx, and PnLMobileView.jsx's mobile Party-wise card) — one place
// for the COGS/S&D/GM/CM1-per-party math so both layouts stay numerically identical.
import { getCogsForRange } from './pnlUtils.js'

const num = v => (typeof v === 'number' ? v : parseFloat(v) || 0)
const isB2BSub = sc => sc === 'Shopify B2B' || sc?.startsWith('Offline_B2B')
const isStockistSub = sc => sc?.startsWith('Stockist')
const displayName = sc => (sc === 'Shopify B2B' ? 'Savio' : sc?.replace(/^(Offline_B2B_|Stockist_)/, '') || sc)

// COGS is priced the same way Product P&L prices it — once per SKU, on that SKU's TOTAL net units
// pooled across every party (see PnLPage.jsx's offSkuAgg + kpiSummary.js's getCogsForRange call) —
// then that one pooled ₹ figure is allocated back down to parties by each party's own share of the
// SKU's POSITIVE units. This makes Party-wise's Total COGS%/GM%/CM1% match Product P&L's Total
// exactly (both now price COGS on the same pooled units), while still giving a per-party breakdown.
// A party whose own units for a SKU are ≤0 (a standalone return with no sale that period) gets 0 of
// that SKU's COGS — there's no positive share to allocate it a piece of — so its row doesn't carry
// cost it didn't drive; this mirrors how Product P&L itself would skip a SKU entirely if the POOLED
// total were ≤0 (getCogsForRange's own `units > 0` gate).

// Returns { rows, total } — rows: one per party (revenue-sorted desc), each with
// { party, subChannel, units, grossUnits, rev, excRev, cnRev, cnPct, cogsPct, gmPct, sndPct, cm1Pct }.
// total: the same shape as one row, for a Total row/line — { units, rev, excRev, cnRev, cogsPct, gmPct, sndPct, cm1Pct }.
export function computeOfflinePartyRows({ partySkuRows, offSndBySku, cogsMonthlyMap, startDate, endDate, offlineSub, categoryFilter = [], subCategoryFilter = [] , categoryFinanceFilter = [] }) {
  const filtered = (partySkuRows || []).filter(r => {
    if (offlineSub === 'all') { /* no sub-channel filter */ }
    else if (offlineSub === 'b2b') { if (!isB2BSub(r.subChannel)) return false }
    else if (offlineSub === 'Stockist') { if (!isStockistSub(r.subChannel)) return false }
    else if (offlineSub === 'misc') { if (isB2BSub(r.subChannel) || isStockistSub(r.subChannel)) return false }
    else if (r.subChannel !== offlineSub) return false
    if (categoryFilter.length > 0 && !categoryFilter.includes(r.category)) return false
    if (subCategoryFilter.length > 0 && !subCategoryFilter.includes(r.subCategory)) return false
    if (categoryFinanceFilter.length > 0 && !categoryFinanceFilter.includes(r.categoryFinance)) return false
    return true
  })
  const byParty = new Map()
  filtered.forEach(r => {
    const key = r.party || '(Unknown)'
    if (!byParty.has(key)) byParty.set(key, { party: key, rev: 0, excRev: 0, units: 0, grossUnits: 0, cnRev: 0, orders: 0, subChannels: new Set() })
    const g = byParty.get(key)
    g.rev += num(r.rev); g.excRev += num(r.excRev); g.units += num(r.units); g.grossUnits += num(r.grossUnits); g.cnRev += Math.abs(num(r.cnRev)); g.orders += num(r.orders)
    g.subChannels.add(displayName(r.subChannel))
  })
  const partySet = new Set(byParty.keys())

  // offSndBySku[sku] is a TOTAL ₹ figure for that SKU across the whole filtered offline dataset —
  // divide by the sum of each PARTY's own POSITIVE units (not the net pooled total) to get a true
  // per-unit rate before multiplying by each party's own units. Dividing by the net pooled total
  // instead would over-allocate whenever some parties net the SKU down with a standalone return
  // (negative units) while other parties bought positively — confirmed live for Nov 2026: the
  // pooled S&D total summed to 36.7L but the old per-unit-rate approach summed to 41.6L across
  // parties, a ~13% overshoot purely from this denominator choice (same root cause as the COGS
  // pooled-allocation fix above).
  const posUnitsBySku = {}
  filtered.forEach(r => { if (num(r.units) > 0) posUnitsBySku[r.sku] = (posUnitsBySku[r.sku] || 0) + num(r.units) })
  const sndPerUnitBySku = {}
  Object.entries(offSndBySku || {}).forEach(([sku, totalSnd]) => {
    const units = posUnitsBySku[sku]
    if (units > 0) sndPerUnitBySku[sku] = totalSnd / units
  })

  // Pool each SKU's units/revenue across every party first — exactly like Product P&L's offSkuAgg —
  // then price COGS once per SKU on that pooled total (getCogsForRange's own units>0 gate applies at
  // this pooled level, same as Product P&L).
  const bySku = new Map()
  filtered.forEach(r => {
    const sku = r.sku
    if (!bySku.has(sku)) bySku.set(sku, { units: 0, rev: 0, posUnits: 0 })
    const s = bySku.get(sku)
    s.units += num(r.units); s.rev += num(r.rev)
    // posUnits: sum of only each PARTY's own positive units for this SKU — the allocation base.
    // Using the net poolUnits here instead would make the per-party shares sum to MORE than the
    // pooled COGS whenever some parties net the SKU down with a standalone return (negative units)
    // while other parties bought positively — confirmed live: 96 of 972 SKUs this period have that
    // shape, and allocating against the smaller net pool over-allocated COGS by ~774k ₹ overall.
    if (num(r.units) > 0) s.posUnits += num(r.units)
  })
  const cogsBySku = new Map()
  bySku.forEach((s, sku) => {
    const asp = s.units > 0 ? s.rev / s.units : 0
    const { totalCogs } = getCogsForRange({ sku, units: s.units, startDate, endDate, cogsMonthlyMap, asp, offlineOverride: true })
    cogsBySku.set(sku, { totalCogs, poolPosUnits: s.posUnits })
  })

  // Product P&L's own credit-note spreading (PnLPage.jsx offSkuAgg/offCnByGroup/offCnPool, same
  // "tab" grouping as there: b2b / Stockist / misc) — pools each sub-category group's credit notes
  // and spreads them over that group's SKUs by Sales-revenue share, falling back to a whole-tab pool
  // for CNs with no sub-category or whose group sold nothing. This is what netRevenueOf's
  // totalReturnRev (and therefore Product P&L's net-revenue denominator) is actually built from —
  // Party-wise's ratios must use the same denominator to agree with Product P&L's Total.
  const offSubTabOf = sc => (isB2BSub(sc) ? 'b2b' : isStockistSub(sc) ? 'Stockist' : 'misc')
  const revByGroup = {}, revByTab = {}
  filtered.forEach(r => {
    const tab = offSubTabOf(r.subChannel)
    const g = `${tab}|${r.category}|${r.subCategory}`
    revByGroup[g] = (revByGroup[g] || 0) + num(r.rev)
    revByTab[tab] = (revByTab[tab] || 0) + num(r.rev)
  })
  const cnByGroup = {}, cnPool = {}
  filtered.forEach(r => {
    const cn = Math.abs(num(r.cnRev))
    if (!cn) return
    const tab = offSubTabOf(r.subChannel)
    const g = `${tab}|${r.category}|${r.subCategory}`
    const noSubCategory = !r.subCategory || r.subCategory === 'Others'
    if (!noSubCategory && revByGroup[g] > 0) cnByGroup[g] = (cnByGroup[g] || 0) + cn
    else cnPool[tab] = (cnPool[tab] || 0) + cn
  })
  const spreadReturnRevFor = r => {
    const tab = offSubTabOf(r.subChannel)
    const g = `${tab}|${r.category}|${r.subCategory}`
    let rr = 0
    if (cnByGroup[g] && revByGroup[g] > 0) rr += cnByGroup[g] * (num(r.rev) / revByGroup[g])
    if (cnPool[tab] && revByTab[tab] > 0) rr += cnPool[tab] * (num(r.rev) / revByTab[tab])
    return rr
  }
  // Net revenue per party — same formula as netRevenueOf: (gross - spread CN) * (1 - gstRatio),
  // accumulated from each raw row (gstRatio computed per row, same as the real per-SKU rows
  // netRevenueOf is actually called on upstream), but ONLY for SKUs that are COGS-covered at the
  // pooled level (bySku's net units > 0 — the same gate getCogsForRange itself uses). Product P&L's
  // netCovered total (kpiSummary.js) excludes a SKU's net revenue entirely when it's uncosted —
  // confirmed live for Nov 2026: 279 such SKUs exist, together netting to −340,549 ₹ (a standalone
  // return with no sale that period, at the pooled SKU level), and including them dragged this
  // table's net-revenue denominator down by that same amount versus Product P&L's Total.
  const netRevByParty = new Map()
  filtered.forEach(r => {
    const party = r.party || '(Unknown)'
    if (!partySet.has(party)) return
    const pool = bySku.get(r.sku)
    if (!pool || !(pool.units > 0)) return
    const gross = num(r.rev)
    const excRev = num(r.excRev)
    const gstRatio = gross > 0 ? (gross - excRev) / gross : 0
    const returnRev = spreadReturnRevFor(r)
    const net = (gross - returnRev) * (1 - gstRatio)
    netRevByParty.set(party, (netRevByParty.get(party) || 0) + net)
  })

  const costByParty = new Map()
  filtered.forEach(r => {
    const party = r.party || '(Unknown)'
    if (!partySet.has(party)) return
    const units = num(r.units)
    const sndPerUnit = sndPerUnitBySku[r.sku]
    const snd = sndPerUnit != null && units > 0 ? sndPerUnit * units : 0
    // "S&D covered" is a per-SKU fact (does this SKU have S&D data at all — matches
    // kpiSummary.js's activeSndBySku[sku] != null gate), not gated on this row's own units sign —
    // a party's return-only row for an S&D-covered SKU still counts as covered, same as Product
    // P&L's rowSndNetCovered (which adds the SKU's full net regardless of sign).
    const hasSnd = sndPerUnit != null
    if (!costByParty.has(party)) costByParty.set(party, { cogs: 0, snd: 0, hasSnd: false })
    const c = costByParty.get(party)
    // This party's share of the SKU's pooled COGS, by its own positive-units share of the SKU's
    // pooled positive units — a party with units<=0 for this SKU gets none of the pooled COGS.
    if (units > 0) {
      const pool = cogsBySku.get(r.sku)
      if (pool && pool.poolPosUnits > 0) c.cogs += pool.totalCogs * (units / pool.poolPosUnits)
    }
    c.snd += snd; c.hasSnd = c.hasSnd || hasSnd
  })

  const rows = [...byParty.values()].map(g => {
    const c = costByParty.get(g.party)
    const cogs = c?.cogs || 0
    const snd = c?.hasSnd ? c.snd : null
    const netRev = netRevByParty.get(g.party) || 0
    const gm = netRev > 0 ? netRev - cogs : null
    const gmPct = gm != null && netRev > 0 ? gm / netRev * 100 : null
    const sndPct = snd != null && netRev > 0 ? snd / netRev * 100 : null
    const cogsPct = netRev > 0 ? cogs / netRev * 100 : null
    const cm1 = gm != null && snd != null ? gm - snd : null
    const cm1Pct = cm1 != null && netRev > 0 ? cm1 / netRev * 100 : null
    return { ...g, netRev, cnPct: g.rev > 0 ? g.cnRev / g.rev * 100 : 0, subChannel: [...g.subChannels].join(', '), cogsPct, gmPct, sndPct, cm1Pct }
  }).sort((a, b) => b.rev - a.rev)

  const totalAgg = rows.reduce((s, r) => {
    const c = costByParty.get(r.party)
    return {
      rev: s.rev + r.rev, units: s.units + r.units, grossUnits: s.grossUnits + r.grossUnits, cnRev: s.cnRev + r.cnRev,
      excRev: s.excRev + r.excRev, netRev: s.netRev + r.netRev, cogs: s.cogs + (c?.cogs || 0), snd: s.snd + (c?.hasSnd ? c.snd : 0), sndCoveredNetRev: s.sndCoveredNetRev + (c?.hasSnd ? r.netRev : 0),
    }
  }, { rev: 0, units: 0, grossUnits: 0, cnRev: 0, excRev: 0, netRev: 0, cogs: 0, snd: 0, sndCoveredNetRev: 0 })
  const totalGm = totalAgg.netRev > 0 ? totalAgg.netRev - totalAgg.cogs : null
  const totalCogsPct = totalAgg.netRev > 0 ? totalAgg.cogs / totalAgg.netRev * 100 : null
  const totalGmPct = totalGm != null && totalAgg.netRev > 0 ? totalGm / totalAgg.netRev * 100 : null
  const totalSndPct = totalAgg.sndCoveredNetRev > 0 ? totalAgg.snd / totalAgg.sndCoveredNetRev * 100 : null
  const totalCm1 = totalGm != null && totalAgg.sndCoveredNetRev > 0 ? totalGm - totalAgg.snd : null
  // Same denominator as totalSndPct (sndCoveredNetRev) — see PnLChannelTabV2.jsx's OfflinePartyTable
  // for why: CM1%'s Total must match S&D%'s Total denominator, or it understates CM1% vs
  // Product P&L's Total row (which uses one consistent "covered" denominator for both).
  const totalCm1Pct = totalCm1 != null && totalAgg.sndCoveredNetRev > 0 ? totalCm1 / totalAgg.sndCoveredNetRev * 100 : null

  const total = {
    rev: totalAgg.rev, units: totalAgg.units, grossUnits: totalAgg.grossUnits, cnRev: totalAgg.cnRev,
    cnPct: totalAgg.rev > 0 ? totalAgg.cnRev / totalAgg.rev * 100 : 0,
    cogsPct: totalCogsPct, gmPct: totalGmPct, sndPct: totalSndPct, cm1Pct: totalCm1Pct,
  }
  return { rows, total }
}
