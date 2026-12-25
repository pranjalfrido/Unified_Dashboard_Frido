import { useMemo } from 'react'
import { kpis, movement, margin, newVsCurrent, monthLabel, addMonths, composition, whereOf } from './productCostViews.js'
import { pctTxt, total, signedPct } from './productCostFmt.js'
import { aspOf, ptsTxt, toneOf } from './pcDefs.jsx'

// The KPI tiles and "Needs attention" lines of a Product Cost sub-tab, computed once for both layouts (laptop KpiTiles /
// AttentionCard and the phone's MasterTrendCard / attention list), so the two always show the same numbers. Display only.
// act: what a tap / click does, per layout: { tableTo(chip), openSku(row), scrollTo(id), openGap(card) }.
// Each tile also carries its raw change (raw: { kind: 'pct' | 'pts' | 'abs', v }) for the phone's ▲/▼.
const mon3 = m => monthLabel(m).split(' ')[0]

// No-BOM top sellers by sub-category from a (filtered) gap list, as the server's noBomBySub.
export function bySubOf(list) {
  const by = new Map()
  for (const x of list) { const k = x.sub || '(no sub-category)'; const e = by.get(k) || { sub: k, cat: x.cat || null, n: 0, revenue60: 0 }; e.n += 1; e.revenue60 += x.revenue60 || 0; by.set(k, e) }
  return [...by.values()].sort((a, b) => b.revenue60 - a.revenue60)
}

// ── Overall and Domestic ──────────────────────────────────────────────────────
export function useCostSummary(p, source, act) {
  const isAll = source === 'overall'
  const { d, skus, cov } = p
  const spendBy = useMemo(() => (d ? (isAll ? d.spendByMonth.map(x => ({ ...x, domestic: x.total, unmappedDomestic: x.unmappedTotal })) : d.spendByMonth) : []), [d, isAll])
  const k = useMemo(() => (d ? kpis(p.rowsAll, skus, spendBy, d.endMonth, 0) : null), [d, p.rowsAll, skus, spendBy])
  // With a filter on: KPI sparklines and both charts from every month's filtered rows (p.everyRows; until they arrive,
  // the months already here). Purchases not mapped to a SKU have no category or vendor, so they drop out.
  const fRows = p.filtered ? p.everyRows || p.rowsAll : null
  const fSeries = useMemo(() => (fRows && d ? d.range.map(m => {
    const kk = kpis(fRows, skus, spendBy, m, 0), at = fRows.filter(r => r.m === m)
    return { m, spend: at.length ? kk.spend.value : null, avgCogs: kk.avgCogs.delta, cogsPct: kk.cogsPct.value, skus: at.length ? kk.skus.value : null, mapped: null, comp: composition(at, skus) }
  }) : null), [fRows, d, skus, spendBy])
  // KPIs and Needs attention use the end month of the picked range; table-month sections follow the SKU table's month.
  const endRows = useMemo(() => (d ? p.rowsAll.filter(r => r.m === d.endMonth) : []), [d, p.rowsAll])
  const mvEnd = useMemo(() => movement(endRows, skus), [endRows, skus])
  const mgEnd = useMemo(() => margin(endRows, skus), [endRows, skus])
  const nvcEnd = useMemo(() => newVsCurrent(endRows, skus), [endRows, skus])
  if (!d || !k) return null

  const endPartial = cov(d.endMonth).partial
  const series = fSeries || d.kpiSeries || []
  const last7 = key => series.filter(x => x.m <= d.endMonth).slice(-7).map(x => x[key] ?? null)
  const partialTag = endPartial ? (cov(d.endMonth).noData ? 'No purchase data yet' : 'Partial month') : null
  const cards = p.gapCardsOf(d.gapCards || [])
  const atStake = cards.filter(c => ['unmappedDomestic', 'unmappedPackaging', 'unmappedImport', 'unallocated'].includes(c.key)).reduce((a, c) => a + c.value, 0)
  const endM = monthLabel(d.endMonth), prevM = monthLabel(addMonths(d.endMonth, -1)), rangeL = `${monthLabel(d.startMonth)} – ${endM}`
  const spendD = endPartial ? null : k.spend.delta, skusD = endPartial || !k.skus.prev ? null : k.skus.value - k.skus.prev
  const pctD = endPartial || k.cogsPct.value == null || k.cogsPct.prev == null ? null : k.cogsPct.value - k.cogsPct.prev
  const mapD = endPartial || k.mapped.value == null || k.mapped.prev == null ? null : k.mapped.value - k.mapped.prev
  const tiles = [
    { key: 'spend', label: `Purchase spend · ${mon3(d.endMonth)}`, value: total(k.spend.value), delta: spendD == null ? null : signedPct(spendD), tone: 'neutral', spark: last7('spend'), sub: isAll ? 'Domestic + import landed' : 'Domestic, mapped', partial: partialTag, title: 'Value bought in the month, as the SKU table: domestic at purchase value ex-GST, import at landed value with the charges linked to each SKU. Equals the table total for this month with no filters.', raw: { kind: 'pct', v: spendD } },
    { key: 'avgCogs', label: `COGS / unit vs ${mon3(addMonths(d.endMonth, -1))}`, value: endPartial || k.avgCogs.delta == null ? '—' : signedPct(k.avgCogs.delta), spark: last7('avgCogs'), sub: `${k.avgCogs.n.toLocaleString('en-IN')} SKUs, by sales`, partial: partialTag, raw: null },
    { key: 'cogsPct', label: 'COGS % of price', value: pctTxt(k.cogsPct.value), delta: pctD == null ? null : ptsTxt(pctD), tone: toneOf(pctD, { invert: true }), spark: last7('cogsPct'), sub: 'Sales-weighted, 60 days', raw: { kind: 'pts', v: pctD } },
    { key: 'skus', label: 'SKUs costed', value: k.skus.value.toLocaleString('en-IN'), delta: skusD == null ? null : `${skusD >= 0 ? '+' : '−'}${Math.abs(skusD).toLocaleString('en-IN')}`, tone: 'neutral', spark: last7('skus'), sub: p.filtered ? 'In the filter' : `of ${(d.bomSold?.sold || 0).toLocaleString('en-IN')} SKUs sold`, raw: { kind: 'abs', v: skusD } },
    { key: 'mapped', label: 'Value mapped', value: pctTxt(k.mapped.value), delta: mapD == null ? null : ptsTxt(mapD), tone: toneOf(mapD), spark: last7('mapped'), sub: p.filtered ? 'All purchases' : 'Purchase ₹ matched', notFiltered: p.filtered, raw: { kind: 'pts', v: mapD } },
    { key: 'notInCogs', label: 'Not in COGS', value: total(atStake), delta: `${cards.length} gaps`, tone: cards.length ? 'bad' : 'neutral', sub: p.filtered ? 'All purchases' : 'See Data health below', notFiltered: p.filtered, onClick: () => act.scrollTo('pc-gaps'), raw: { kind: 'text' },
      // Not an admin: the server sends no Data health, so the tile says so instead of showing ₹0.
      ...(d.gapsHidden ? { value: '—', delta: null, tone: 'neutral', sub: 'Admins only', notFiltered: false, onClick: undefined } : {}) },
  ]

  // Needs attention: headline + grey sub-line + value; same end month as the KPI tiles, other scopes say so.
  const att = []
  const weak = mgEnd.filter(r => r.weak)
  if (weak.length) {
    const top = [...weak].map(r => ({ r, x: aspOf(r.s) ? r.cogs / aspOf(r.s) : 0 })).sort((a, b) => b.x - a.x)[0]
    att.push({ key: 'over50', tone: 'red', text: `${weak.length.toLocaleString('en-IN')} SKUs have COGS above 50% of price`, sub: `${total(weak.reduce((a, r) => a + (r.s.rev60 || 0), 0))} revenue (60 days)${top ? ` · top: ${top.r.k} at ${pctTxt(top.x)}` : ''} · ${endM}`, value: weak.length.toLocaleString('en-IN'), onClick: () => act.tableTo('over50') })
  }
  if (!endPartial && mvEnd.up[0]) { const u = mvEnd.up[0]; att.push({ key: 'up', tone: 'red', text: `Biggest cost increase: ${u.k}`, sub: `${whereOf(u.s) || '—'} · ${u.cause.toLowerCase()} change · ${endM} vs ${prevM}`, value: signedPct(u.dPct), onClick: () => act.openSku(u) }) }
  const mvList = p.filtered ? d.multiVendor.filter(x => p.keepSku(x.sku, () => x.vendors.map(v => v.vendor))) : d.multiVendor
  const saving = mvList.reduce((a, x) => a + (x.saving || 0), 0)
  if (saving > 0) { const v = mvList[0]; att.push({ key: 'vend', tone: 'green', text: 'Vendor savings at best rate', sub: `Top: ${v?.sku}, ${v?.vendors.length} vendors · ${rangeL}`, value: total(saving), onClick: () => act.scrollTo('pc-vendors') }) }
  if (isAll) {
    const un = cards.find(c => c.key === 'unallocated'), pend = cards.find(c => c.key === 'pending')
    if (pend) att.push({ key: 'pend', tone: 'amber', text: `${pend.count} import shipments waiting for duty bills`, sub: `Cost provisional until linked · ${rangeL}`, value: total(pend.value), onClick: () => act.openGap(pend) })
    if (un) att.push({ key: 'un', tone: 'amber', text: 'Import charges not linked to a shipment', sub: 'All uploaded months', value: total(un.value), onClick: () => act.openGap(un) })
  }
  const nb = !p.filtered ? d.noBomBySub || [] : d.gaps?.noBom ? bySubOf(p.gapList('noBom', d.gaps.noBom)) : []
  if (nb.length) att.push({ key: 'bom', tone: 'amber', text: 'Top sellers without a packaging BOM', sub: `${nb[0].sub} first · sales 60 days`, value: total(nb[0].revenue60), onClick: () => act.tableTo('nobom') })
  if (nvcEnd.skuVar[0]) { const g = nvcEnd.skuVar[0]; att.push({ key: 'gap', text: `Largest gap vs P&L COGS: ${g.k}`, sub: `${whereOf(g.s) || '—'} · ${endM}`, value: signedPct(g.varPct), onClick: () => act.openSku(g) }) }

  // Raw facts for the action cards (pcActionRules.js): same rows the attention lines above were made from, nothing recomputed.
  const facts = {
    source, endM, rangeL, endPartial,
    weak: weak.map(r => ({ k: r.k, name: r.s?.sub || '', pct: aspOf(r.s) ? r.cogs / aspOf(r.s) * 100 : null, rev60: r.s.rev60 || 0, cogs: r.cogs, asp: aspOf(r.s) })).sort((a, b) => b.rev60 - a.rev60),
    up: !endPartial && mvEnd.up[0] ? { k: mvEnd.up[0].k, name: mvEnd.up[0].s?.sub || '', dPct: mvEnd.up[0].dPct * 100, cause: mvEnd.up[0].cause, d: mvEnd.up[0].d, qty60: mvEnd.up[0].s?.qty60 || 0 } : null,
    vend: { saving, list: mvList.slice(0, 50).map(x => ({ k: x.k || x.sku, name: skus[x.k || x.sku]?.sub || '', vendors: (x.vendors || []).length, saving: x.saving || 0 })) },
    noBom: nb[0] ? { sub: nb[0].sub, revenue60: nb[0].revenue60 || 0 } : null,
    gap: nvcEnd.skuVar[0] ? { k: nvcEnd.skuVar[0].k, name: nvcEnd.skuVar[0].s?.sub || '', varPct: nvcEnd.skuVar[0].varPct * 100 } : null,
    cards: cards.map(c => ({ key: c.key, count: c.count, value: c.value, label: c.title || c.label || c.key })),
    attKeys: att.map(a => a.key),
  }
  return { k, fRows, series, spendBy, endPartial, cards, atStake, endM, prevM, rangeL, tiles, att, mvList, saving, facts }
}

// ── Import ────────────────────────────────────────────────────────────────────
export function useImportSummary(p, act) {
  const { d, cov } = p
  // Filters apply to the whole tab. Shipments: kept when one of their SKUs passes (vendor: the shipment's).
  // Landed by month and the KPI tiles: from every month's filtered rows (qty × goods rate / duty / freight / CHA /
  // landed per unit); goods not mapped to a SKU drop out.
  const ships = useMemo(() => (!d ? [] : p.filtered ? d.shipments.filter(s => (s.skus || []).some(k => p.keepSku(k, () => [s.vendor]))) : d.shipments), [d, p])
  const fRows = p.filtered ? p.everyRows || p.rowsAll : null
  const lbmList = useMemo(() => {
    if (!d) return []
    if (!fRows) return d.landedByMonth
    return d.range.map(m => {
      const at = fRows.filter(r => r.m === m), sm = ships.filter(s => s.date.slice(0, 7) === m)
      const t = f => at.reduce((a, r) => a + (r.qty || 0) * (f(r) || 0), 0)
      const goods = t(r => r.rate)
      return { m, goods, mappedGoods: goods, unmappedGoods: 0, duty: t(r => r.duty), freight: t(r => r.frt), cha: t(r => r.cha), landed: t(r => r.landed), shipments: sm.length, pending: sm.filter(s => s.status === 'pending').length, flagged: sm.filter(s => s.status === 'flagged').length }
    })
  }, [d, fRows, ships])
  if (!d) return null

  const endPartial = cov(d.endMonth).partial
  const lbm = new Map(lbmList.map(x => [x.m, x]))
  const cur = lbm.get(d.endMonth) || {}
  const prevM = lbmList[lbmList.findIndex(x => x.m === d.endMonth) - 1]
  const ratio = (a, b) => (a != null && b ? a / b : null)
  const ser = f => lbmList.filter(x => x.m <= d.endMonth).slice(-7).map(f)
  const dl = (a, b) => (endPartial || a == null || b == null || !b ? null : (a - b) / b)
  const pts = (a, b) => (endPartial || a == null || b == null ? null : a - b)
  const j = d.journals || {}
  const lgD = dl(ratio(cur.landed, cur.goods), ratio(prevM?.landed, prevM?.goods))
  const dutyD = pts(ratio(cur.duty, cur.goods), ratio(prevM?.duty, prevM?.goods))
  const fcD = pts(ratio((cur.freight || 0) + (cur.cha || 0), cur.goods), ratio((prevM?.freight || 0) + (prevM?.cha || 0), prevM?.goods))
  const goodsD = dl(cur.goods, prevM?.goods)
  const card = key => (d.gapCards || []).find(c => c.key === key)
  const tiles = [
    { key: 'goods', label: `Goods spend · ${mon3(d.endMonth)}`, value: total(cur.goods), delta: goodsD == null ? null : signedPct(goodsD), tone: 'neutral', spark: ser(x => x.goods), sub: `${cur.shipments || 0} shipments in ${mon3(d.endMonth)}`, partial: endPartial ? 'Partial month' : null, raw: { kind: 'pct', v: goodsD } },
    { key: 'mult', label: 'Landed ÷ goods', value: ratio(cur.landed, cur.goods) ? `${ratio(cur.landed, cur.goods).toFixed(3)}×` : '—', delta: lgD == null ? null : signedPct(lgD), tone: toneOf(lgD, { invert: true }), spark: ser(x => ratio(x.landed, x.goods)), sub: 'Incl. duty, freight, CHA', raw: { kind: 'pct', v: lgD } },
    { key: 'duty', label: 'Duty %', value: pctTxt(ratio(cur.duty, cur.goods)), delta: dutyD == null ? null : ptsTxt(dutyD), tone: toneOf(dutyD, { invert: true }), spark: ser(x => ratio(x.duty, x.goods)), sub: 'All duties, of goods', title: 'Customs duty + SWS + CAIDC + Cess, as a share of goods', raw: { kind: 'pts', v: dutyD } },
    { key: 'fc', label: 'Freight + CHA %', value: pctTxt(ratio((cur.freight || 0) + (cur.cha || 0), cur.goods)), delta: fcD == null ? null : ptsTxt(fcD), tone: toneOf(fcD, { invert: true }), spark: ser(x => ratio(x.freight + x.cha, x.goods)), sub: j.included ? 'Incl. forwarder Journals' : 'Journals excluded', raw: { kind: 'pts', v: fcD } },
    { key: 'pending', label: 'Shipments pending', value: (cur.pending || 0).toLocaleString('en-IN'), spark: ser(x => x.pending), sub: `of ${cur.shipments || 0} · cost provisional`, onClick: () => { const c = card('pending'); if (c) act.openGap(c) }, raw: null },
    { key: 'flagged', label: 'Flagged shipments', value: (cur.flagged || 0).toLocaleString('en-IN'), spark: ser(x => x.flagged), sub: `A charge > ${Math.round(d.settings.flagPct * 100)}% of goods`, title: `Shipments in ${monthLabel(d.endMonth)} with a linked charge over ${Math.round(d.settings.flagPct * 100)}% of their goods. All uploaded months: ${d.gapCounts?.flagged || 0} such links (Data health).`, onClick: () => { const c = card('flagged'); if (c) act.openGap(c) }, raw: null },
  ]

  // Needs attention: the same end month as the KPI tiles; anything over another period says so.
  const endM = monthLabel(d.endMonth), rangeL = `${monthLabel(d.startMonth)} – ${endM}`
  const pendEnd = ships.filter(s => s.date.slice(0, 7) === d.endMonth && s.status === 'pending')
  const att = []
  const pend = card('pending')
  if (cur.pending) att.push({ key: 'pend', tone: 'amber', text: `${cur.pending} of ${cur.shipments} shipments have no duty linked yet`, sub: `Cost provisional until linked · ${endM}`, value: total(pendEnd.reduce((a, s) => a + s.goods, 0)), onClick: pend ? () => act.openGap(pend) : undefined })
  const fl = card('flagged')
  if (cur.flagged) att.push({ key: 'flag', tone: 'amber', text: `${cur.flagged} shipments have a charge over ${Math.round(d.settings.flagPct * 100)}% of their goods`, sub: `Check the linked vouchers · ${endM}`, value: '', onClick: fl ? () => act.openGap(fl) : undefined })
  const fx = (d.fxMonthly || []).find(x => x.m === d.endMonth)
  if (fx && fx.impact != null && !endPartial) att.push({ key: 'fx', tone: fx.impact > 0 ? 'red' : 'green', text: `Exchange rate ${fx.roe?.toFixed(2)} vs ${fx.prevRoe?.toFixed(2)} the month before`, sub: `On $${Math.round(fx.usd).toLocaleString('en-IN')} of goods · ${endM}`, value: `${fx.impact > 0 ? '+' : '−'}${total(Math.abs(fx.impact))}` })
  const un = card('unallocated'); if (un) att.push({ key: 'un', tone: 'amber', text: 'Charges not linked to any shipment', sub: `${un.count} lines · all uploaded months`, value: total(un.value), onClick: () => act.openGap(un) })
  const zd = card('zeroDuty'); if (zd) att.push({ key: 'zd', text: `${zd.count} SKUs carry no duty: confirm exemption`, sub: rangeL, value: total(zd.value), onClick: () => act.openGap(zd) })
  const um = card('unmappedImport'); if (um) att.push({ key: 'um', text: `${um.count} import names not mapped to a SKU`, sub: 'Left out of COGS · all uploaded months', value: total(um.value), onClick: () => act.openGap(um) })

  const cards = p.gapCardsOf(d.gapCards || [])
  const atStake = cards.filter(c => ['unmappedImport', 'unallocated'].includes(c.key)).reduce((a, c) => a + c.value, 0)
  const facts = {
    source: 'import', endM, rangeL, endPartial,
    pend: cur.pending ? { count: cur.pending, shipments: cur.shipments, goods: pendEnd.reduce((a, s) => a + s.goods, 0) } : null,
    flag: cur.flagged ? { count: cur.flagged, pct: Math.round(d.settings.flagPct * 100) } : null,
    fx: fx && fx.impact != null && !endPartial ? { roe: fx.roe, prevRoe: fx.prevRoe, usd: fx.usd, impact: fx.impact } : null,
    cards: cards.map(c => ({ key: c.key, count: c.count, value: c.value, label: c.title || c.label || c.key })),
    attKeys: att.map(a => a.key),
  }
  return { ships, fRows, lbmList, cur, endPartial, j, tiles, att, cards, atStake, endM, rangeL, facts }
}
