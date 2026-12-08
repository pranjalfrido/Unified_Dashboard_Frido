// Product Cost Analysis, Phase 2: import landed cost and the Overall (domestic + import) blend. Pure functions, no I/O.
// Rules (docs/PRODUCT_COST_PROMPT.md Phase 2, approved by Suraj 2026-12-03):
//   Shipment   each Import of Goods invoice (date + voucher no). Goods ₹ = $ value × that invoice's exchange rate (the
//              uploader stores it as gross_total_rs).
//   Linking    every charge voucher (Custom Duty, SWS, CAIDC, Cess, Freight, CHA) goes to shipment(s):
//                L1 same date, and one or several invoices that day together hold all the voucher's products;
//                L2 nearest shipment of the same product, charge dated 0–7 days after the goods. A shipment takes one
//                   Custom Duty / SWS / CAIDC / Cess bill per product (one Bill of Entry); CHA and Freight can take several;
//                L3 the linked shipment is dated before the first month shown (the March export): used for linking and
//                   carry-forward only;
//              anything else is unallocated (Gaps). Never linked beyond 7 days. Within the linked shipment(s) each charge
//              line goes to the same product's goods lines, split by qty.
//   Flag       a link whose charge is over 60% of the goods value of the products it covers on the linked shipment(s).
//   Landed     per goods line = goods + duty (Custom Duty + SWS + CAIDC + Cess) + freight + CHA.
//              Monthly SKU landed rate = Σ landed ₹ ÷ Σ qty by goods date, carried forward like domestic.
//   Pending    a shipment with no duty linked yet is "charges pending": its cost is provisional, never final.
//   COGS       landed rate + packaging + band % × (goods + packaging); band picked on goods + packaging.
//   Journals   CHA / Freight Journal vouchers excluded while IMPORT_INCLUDE_JOURNALS is false (src/config/importCost.js).
//   Dates      +1 day like domestic (the uploader saves one day early), see correctedDate.
import {
  IMPORT_INCLUDE_JOURNALS, DUTY_EXEMPT_SKUS, LINK_MAX_DAYS, FLAG_CHARGE_PCT, IMPORT_FIRST_MONTH, GOODS_LEDGER, CHARGE_LEDGERS, DUTY_PARTS, JOURNAL_LEDGERS, SAMPLE_QTY_SHARE,
} from '../src/config/importCost.js'
import {
  buildResolver, prepareLines, packagingContext, cogsOf, correctedDate, monthOf, addMonths, addDays, monthsBetween, skuKey, normName, overrideAt, reviewLinesFor,
} from './_productCostCalc.js'

const OPTIONAL_ZERO = new Set(['duty', 'fc', 'dq', 'iq', 'qty', 'spend'])
const PARTS = ['customDuty', 'sws', 'caidc', 'cess', 'freight', 'cha']
const dayNo = ymd => Date.parse(`${ymd}T00:00:00Z`) / 864e5
const zeroParts = () => Object.fromEntries(PARTS.map(p => [p, 0]))
const dutyOf = o => DUTY_PARTS.reduce((a, p) => a + (o[p] || 0), 0)
const r4 = x => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10000) / 10000)
const r2 = x => (x == null || !Number.isFinite(x) ? null : Math.round(x * 100) / 100)

// Rows of purchase_ledger_import → goods lines, charge lines and the journal summary.
export function prepareImport(raw, resolver, fixAt, { includeJournals = IMPORT_INCLUDE_JOURNALS } = {}) {
  const goods = [], charges = [], unknownLedgers = new Map()
  const journals = { included: includeJournals, freight: 0, cha: 0, lines: 0, vouchers: new Set() }
  for (const r of raw) {
    const ledger = String(r.ledger_name || '').trim()
    const part = ledger === GOODS_LEDGER ? 'goods' : CHARGE_LEDGERS[ledger]
    const value = Number(r.gross_total_rs)
    if (!part) { unknownLedgers.set(ledger, (unknownLedgers.get(ledger) || 0) + (Number.isFinite(value) ? value : 0)); continue }
    if (!Number.isFinite(value)) continue
    const type = String(r.voucher_type || '').trim()
    const date = correctedDate(r.date, r.inserted_at, fixAt)
    const voucher = String(r.voucher_no || '').trim()
    if (part !== 'goods' && JOURNAL_LEDGERS.includes(part) && type === 'Journal') {
      journals[part] += value; journals.lines += 1; journals.vouchers.add(`${ledger}|${date}|${voucher}`)
      if (!includeJournals) continue
    }
    const name = String(r.product_name || '').trim()
    const { sku } = resolver.resolve(name, 'product')
    const key = sku ? skuKey(sku) : `NAME:${normName(name)}`
    const base = { id: r.id, part, ledger, type, date, month: monthOf(date), voucher, vendor: String(r.vendor_name || '').trim() || '(no vendor)', name, sku: sku || null, key, value }
    if (part === 'goods') goods.push({ ...base, qty: Number(r.quantity) || 0, usd: Number(r.gross_total_usd) || 0, roe: Number(r.roe) || null, parts: zeroParts(), alloc: [] })
    else charges.push(base)
  }
  return { goods, charges, journals: { ...journals, vouchers: journals.vouchers.size }, unknownLedgers: [...unknownLedgers].map(([ledger, value]) => ({ ledger, value })) }
}

// Link charge vouchers to shipments and allocate every charge line. Mutates goods lines' parts / alloc.
export function linkCharges(goods, charges, { firstMonth = IMPORT_FIRST_MONTH, maxDays = LINK_MAX_DAYS, flagPct = FLAG_CHARGE_PCT, dutyExempt = DUTY_EXEMPT_SKUS } = {}) {
  const exempt = new Set(dutyExempt.map(skuKey))
  const shipMap = new Map()
  for (const g of goods) {
    const id = `${g.date} ${g.voucher}`
    if (!shipMap.has(id)) shipMap.set(id, { id, date: g.date, month: g.month, voucher: g.voucher, vendor: g.vendor, lines: [], keys: new Set() })
    const s = shipMap.get(id); s.lines.push(g); s.keys.add(g.key)
  }
  const ships = [...shipMap.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.voucher < b.voucher ? -1 : 1))
  const vMap = new Map()
  for (const c of charges) {
    const k = `${c.ledger}|${c.date}|${c.type}|${c.voucher}`
    if (!vMap.has(k)) vMap.set(k, { ledger: c.ledger, part: c.part, type: c.type, date: c.date, voucher: c.voucher, vendor: c.vendor, lines: [] })
    vMap.get(k).lines.push(c)
  }
  const vouchers = [...vMap.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.ledger < b.ledger ? -1 : a.ledger > b.ledger ? 1 : a.voucher < b.voucher ? -1 : 1))
  const claimed = new Set()
  const isDuty = v => DUTY_PARTS.includes(v.part)
  const claim = v => { if (isDuty(v)) for (const s of v.group) for (const k of v.keys) if (s.keys.has(k)) claimed.add(`${v.part}|${s.id}|${k}`) }
  const pending = []
  for (const v of vouchers) {
    v.keys = [...new Set(v.lines.map(x => x.key))]
    v.value = v.lines.reduce((a, x) => a + x.value, 0)
    const same = ships.filter(s => s.date === v.date && v.keys.some(k => s.keys.has(k)))
    if (same.length && v.keys.every(k => same.some(s => s.keys.has(k)))) { v.group = same; v.days = 0; v.how = 'same date'; claim(v) } else pending.push(v)
  }
  for (const v of pending) {
    const cand = ships.map(s => ({ s, lag: dayNo(v.date) - dayNo(s.date) }))
      .filter(x => x.lag >= 0 && x.lag <= maxDays && v.keys.some(k => x.s.keys.has(k) && !(isDuty(v) && claimed.has(`${v.part}|${x.s.id}|${k}`))))
    if (!cand.length) continue
    const best = Math.min(...cand.map(x => x.lag))
    v.group = cand.filter(x => x.lag === best).map(x => x.s); v.days = best; v.how = `nearest, ${best}d after goods`; claim(v)
  }
  const firstDay = `${firstMonth}-01`
  const hasEarlyShips = ships.some(s => s.date < firstDay)
  const links = [], unallocated = []
  for (const v of vouchers) {
    let linked = 0
    const lost = (x, reason) => unallocated.push({ ledger: v.ledger, part: v.part, type: v.type, voucher: v.voucher, date: v.date, vendor: v.vendor, name: x.name, sku: x.sku, value: x.value, reason })
    if (v.group) {
      v.rule = v.group.every(s => s.date < firstDay) ? 'L3' : v.days === 0 ? 'L1' : 'L2'
      for (const x of v.lines) {
        const gl = v.group.flatMap(s => s.lines.filter(y => y.key === x.key))
        if (!gl.length) { lost(x, 'product not on the linked shipment'); continue }
        const tq = gl.reduce((a, y) => a + (y.qty > 0 ? y.qty : 0), 0)
        for (const y of gl) {
          const share = x.value * (tq ? (y.qty > 0 ? y.qty : 0) / tq : 1 / gl.length)
          y.parts[v.part] += share
          y.alloc.push({ link: links.length, part: v.part, value: share })
        }
        linked += x.value
      }
    } else {
      v.rule = null
      const early = !hasEarlyShips && v.date < addDays(firstDay, maxDays)
      for (const x of v.lines) lost(x, early ? `shipment likely before ${firstDay} (upload the earlier import export to link it)` : `no shipment of this product on the same date or up to ${maxDays} days earlier`)
    }
    const goodsOf = v.group ? v.group.flatMap(s => s.lines.filter(y => v.keys.includes(y.key))).reduce((a, y) => a + y.value, 0) : 0
    const ratio = goodsOf ? v.value / goodsOf : null
    const flag = ratio != null && ratio > flagPct ? 'over60' : v.group && linked + 0.01 < v.value ? 'partial' : null
    links.push({ ledger: v.ledger, part: v.part, type: v.type, voucher: v.voucher, date: v.date, vendor: v.vendor, value: v.value, linked,
      rule: v.rule, how: v.how || null, days: v.days ?? null, shipments: v.group ? v.group.map(s => s.id) : [], goodsOf, ratio, flag })
  }
  // Shipment totals and status.
  for (const s of ships) {
    s.goods = s.lines.reduce((a, y) => a + y.value, 0)
    s.usd = s.lines.reduce((a, y) => a + y.usd, 0)
    s.roe = s.usd ? s.goods / s.usd : null
    s.parts = zeroParts()
    for (const y of s.lines) for (const p of PARTS) s.parts[p] += y.parts[p]
    s.duty = dutyOf(s.parts)
    s.landed = s.goods + s.duty + s.parts.freight + s.parts.cha
    s.flagged = links.some(l => l.flag === 'over60' && l.shipments.includes(s.id))
    // No duty linked → charges pending, unless every mapped SKU on the shipment is confirmed duty-exempt.
    const mapped = s.lines.filter(y => y.sku)
    s.exempt = mapped.length > 0 && mapped.every(y => exempt.has(y.key))
    s.pending = !(s.duty > 0) && !s.exempt
    s.status = s.pending ? 'pending' : s.flagged ? 'flagged' : 'complete'
  }
  return { ships, links, unallocated, vouchers }
}

// Sample shipments (see SAMPLE_QTY_SHARE in src/config/importCost.js): per SKU and shipment, qty under `share` of the
// SKU's median shipment qty AND the SKU's own charges there over `flagPct` of its goods. Marks those goods lines
// `sample = true` (importMonthly leaves them out of the rate) and returns them for Gaps. Needs 2+ shipments of the SKU.
export function markSamples(ships, { share = SAMPLE_QTY_SHARE, flagPct = FLAG_CHARGE_PCT } = {}) {
  const byKey = new Map()
  for (const s of ships) {
    const per = new Map()
    for (const g of s.lines) {
      if (!g.sku || !(g.qty > 0)) continue
      const e = per.get(g.key) || { ship: s, key: g.key, sku: g.sku, lines: [], qty: 0, goods: 0, charges: 0 }
      e.lines.push(g); e.qty += g.qty; e.goods += g.value; e.charges += PARTS.reduce((a, p) => a + g.parts[p], 0)
      per.set(g.key, e)
    }
    for (const e of per.values()) { if (!byKey.has(e.key)) byKey.set(e.key, []); byKey.get(e.key).push(e) }
  }
  const med = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2 }
  const out = []
  for (const list of byKey.values()) {
    if (list.length < 2) continue
    const usual = med(list.map(e => e.qty))
    const hits = list.filter(e => e.qty < share * usual && e.goods > 0 && e.charges / e.goods > flagPct)
    if (hits.length === list.length) continue // never leave a SKU with no shipment at all
    for (const e of hits) {
      for (const g of e.lines) g.sample = true
      out.push({ date: e.ship.date, voucher: e.ship.voucher, vendor: e.ship.vendor, shipment: e.ship.id, sku: e.sku, key: e.key, qty: e.qty, usualQty: usual,
        goods: r2(e.goods), charges: r2(e.charges), ratio: r4(e.charges / e.goods), landedRate: r2((e.goods + e.charges) / e.qty),
        reason: `${e.qty} units vs usual ${usual}; charges ${Math.round(e.charges / e.goods * 100)}% of goods` })
    }
  }
  return out.sort((a, b) => b.charges - a.charges)
}

// Per SKU key per goods month: qty, goods and each charge part (mapped lines with qty > 0 only; sample lines left out).
function importMonthly(goods) {
  const by = new Map()
  for (const g of goods) {
    if (!g.sku || !(g.qty > 0) || g.sample) continue
    if (!by.has(g.key)) by.set(g.key, new Map())
    const m = by.get(g.key)
    const e = m.get(g.month) || { qty: 0, goods: 0, ...zeroParts(), vendors: new Map(), ships: new Set(), pending: new Set() }
    e.qty += g.qty; e.goods += g.value
    for (const p of PARTS) e[p] += g.parts[p]
    const landed = g.value + PARTS.reduce((a, p) => a + g.parts[p], 0)
    const v = e.vendors.get(g.vendor) || { qty: 0, value: 0 }
    v.qty += g.qty; v.value += landed
    e.vendors.set(g.vendor, v)
    e.ships.add(g.shipId)
    m.set(g.month, e)
  }
  return by
}

// Months from a key's first purchase to lastMonth: the month's own entry, else the last one carried forward.
function carrySeries(byMonth, lastMonth, has = e => e && e.qty > 0) {
  const out = new Map()
  const first = [...byMonth.keys()].sort()[0]
  if (!first) return out
  let carry = null
  for (const m of monthsBetween(first, lastMonth > first ? lastMonth : first)) {
    const e = byMonth.get(m)
    if (has(e)) { carry = { e, from: m }; out.set(m, { e, basis: 'ledger', from: m }) } else if (carry) out.set(m, { e: carry.e, basis: 'carried', from: carry.from })
  }
  return out
}

function coverageFor(range, lastDataDate) {
  const monthEnd = ym => addDays(`${addMonths(ym, 1)}-01`, -1)
  const coverage = {}
  for (const m of range) {
    if (!lastDataDate || m > monthOf(lastDataDate)) coverage[m] = { partial: true, noData: true, lastDate: lastDataDate }
    else if (m === monthOf(lastDataDate) && lastDataDate < monthEnd(m)) coverage[m] = { partial: true, noData: false, lastDate: lastDataDate }
    else coverage[m] = { partial: false }
  }
  const latestCompleteMonth = lastDataDate ? (lastDataDate < monthEnd(monthOf(lastDataDate)) ? addMonths(monthOf(lastDataDate), -1) : monthOf(lastDataDate)) : null
  return { coverage, latestCompleteMonth }
}

export function computeImport({ importRaw, packagingRaw, mapping, pkgMaster, bom, itemMaster, sales60, current, startMonth, endMonth, fixAt = null, includeJournals = IMPORT_INCLUDE_JOURNALS, firstMonth = IMPORT_FIRST_MONTH, dutyExempt = DUTY_EXEMPT_SKUS, adj = null }) {
  const pkgMasterByKey = new Map(pkgMaster.map(p => [skuKey(p.packaging_sku), p]))
  const resolver = buildResolver(mapping, new Set(pkgMasterByKey.keys()))
  const prep = prepareImport(importRaw, resolver, fixAt, { includeJournals })
  const { ships, links, unallocated } = linkCharges(prep.goods, prep.charges, { firstMonth, dutyExempt })
  const exemptKeys = new Set(dutyExempt.map(skuKey))
  for (const s of ships) for (const g of s.lines) g.shipId = s.id
  const samples = markSamples(ships)
  const shipById = new Map(ships.map(s => [s.id, s]))
  // Review & sign-off: packaging lines excluded and packaging rate overrides apply here too (import goods lines can't be
  // excluded — their charges are linked per shipment; an import SKU is corrected with an override on Overall).
  const pkg = prepareLines(packagingRaw, resolver, 'packaging', fixAt, { reviewExclude: adj?.exclude })

  const range = startMonth && endMonth ? monthsBetween(startMonth, endMonth) : []
  const goodsMonths = prep.goods.map(g => g.month).sort()
  const latestDataMonth = goodsMonths.at(-1) || null
  const lastMonth = [endMonth, goodsMonths.at(-1), ...pkg.lines.map(l => l.month)].filter(Boolean).sort().at(-1)
  let lastDataDate = null
  for (const r of importRaw) { const d = correctedDate(r.date, r.inserted_at, fixAt); if (d && (!lastDataDate || d > lastDataDate)) lastDataDate = d }
  const { coverage, latestCompleteMonth } = coverageFor(range, lastDataDate)

  const { bomByKey, packagingFor } = packagingContext({ pkgLines: pkg.lines, pkgMasterByKey, bom, lastMonth, overrides: adj?.packaging })
  const byKey = importMonthly(prep.goods)
  for (const m of byKey.values()) for (const e of m.values()) e.prov = [...e.ships].some(id => shipById.get(id)?.pending)
  const skuName = new Map()
  for (const g of prep.goods) if (g.sku && !skuName.has(g.key)) skuName.set(g.key, g.sku)
  const curByKeyMonth = new Map()
  for (const c of current || []) curByKeyMonth.set(`${skuKey(c.sku)}|${monthOf(c.month)}`, { cogs: Number(c.cogs), source: c.cogs_source })

  const cogsAt = new Map()
  for (const [key, byMonth] of byKey) {
    const im = itemMaster.get(key) || {}
    for (const [m, s] of carrySeries(byMonth, lastMonth)) {
      const e = s.e, q = e.qty
      const gRate = e.goods / q, duty = dutyOf(e) / q, frt = e.freight / q, cha = e.cha / q
      const p = packagingFor(key, m)
      const c = cogsOf(gRate, duty + frt + cha, p.cost)
      const vendors = [...e.vendors].sort((a, b) => b[1].value - a[1].value)
      cogsAt.set(`${key}|${m}`, { key, sku: skuName.get(key), name: im.name || null, cat: im.category || null, sub: im.sub_category || null, m,
        qty: s.basis === 'ledger' ? q : 0, goods: s.basis === 'ledger' ? e.goods : 0, rate: gRate, duty, frt, cha, landed: gRate + duty + frt + cha,
        parts: { customDuty: e.customDuty / q, sws: e.sws / q, caidc: e.caidc / q, cess: e.cess / q },
        rateBasis: s.basis, rateFrom: s.from, pack: p.cost, packBasis: p.basis, ...c, prov: e.prov, nsh: e.ships.size,
        vendor: vendors[0]?.[0] || null, vendors: vendors.map(v => v[0]) })
    }
  }

  const rows = [], skus = {}
  for (const r of cogsAt.values()) {
    if (!range.includes(r.m)) continue
    const prev = cogsAt.get(`${r.key}|${addMonths(r.m, -1)}`)
    const cur = curByKeyMonth.get(`${r.key}|${r.m}`)
    if (!skus[r.key]) {
      const s = sales60.get(r.key)
      skus[r.key] = { sku: r.sku, name: r.name, cat: r.cat, sub: r.sub, rev60: s ? Math.round(s.revenue) : 0, qty60: s ? s.qty : 0, rev30: s ? Math.round(s.revenue30 || 0) : 0, qty30: s ? s.qty30 || 0 : 0 }
    }
    rows.push({ k: r.key, m: r.m, qty: r.qty, spend: Math.round(r.goods), rate: r4(r.rate), duty: r4(r.duty), frt: r4(r.frt), cha: r4(r.cha), landed: r4(r.landed),
      rb: r.rateBasis, rf: r.rateFrom, pack: r4(r.pack), pb: r.packBasis, band: r.band, dexp: r4(r.dexp), cogs: r4(r.cogs), prov: r.prov, nsh: r.nsh,
      vendor: r.vendor, nv: r.vendors.length,
      prev: prev ? r4(prev.cogs) : null, prevRate: prev ? r4(prev.rate) : null, prevPack: prev ? r4(prev.pack) : null, prevBand: prev ? prev.band : null, prevVendor: prev ? prev.vendor : null,
      prevLanded: prev ? r4(prev.landed) : null, cur: cur ? r4(cur.cogs) : null, curSrc: cur ? cur.source : null })
  }
  rows.sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.m < b.m ? -1 : 1))

  // Landed cost by goods month (every shipment line, mapped or not), plus mapped / unmapped goods.
  const monthly = new Map(range.map(m => [m, { m, goods: 0, ...zeroParts(), duty: 0, mappedGoods: 0, unmappedGoods: 0, shipments: 0, pending: 0, flagged: 0, usd: 0 }]))
  for (const s of ships) {
    const e = monthly.get(s.month)
    if (!e) continue
    e.goods += s.goods; e.usd += s.usd; e.shipments += 1; if (s.pending) e.pending += 1; if (s.flagged) e.flagged += 1
    for (const p of PARTS) e[p] += s.parts[p]
    e.duty += s.duty
    for (const g of s.lines) { if (g.sku) e.mappedGoods += g.value; else e.unmappedGoods += g.value }
  }
  const skusByMonth = new Map()
  for (const r of rows) if (r.rb === 'ledger') skusByMonth.set(r.m, (skusByMonth.get(r.m) || 0) + 1)
  const landedByMonth = [...monthly.values()].map(e => ({ ...e, landed: e.goods + e.duty + e.freight + e.cha, skus: skusByMonth.get(e.m) || 0 }))

  const shipList = ships.filter(s => range.includes(s.month)).map(s => ({ id: s.id, date: s.date, voucher: s.voucher, vendor: s.vendor, usd: r2(s.usd), roe: r4(s.roe),
    goods: r2(s.goods), duty: r2(s.duty), freight: r2(s.parts.freight), cha: r2(s.parts.cha), landed: r2(s.landed), mult: s.goods ? r4(s.landed / s.goods) : null,
    status: s.status, lines: s.lines.length, skus: [...new Set(s.lines.map(g => g.sku || g.name))].slice(0, 6), unmappedGoods: r2(s.lines.filter(g => !g.sku).reduce((a, g) => a + g.value, 0)) }))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.voucher < b.voucher ? 1 : -1))

  // Duty and charges by sub-category (range, mapped lines; unmapped names in one row).
  const sub = new Map()
  for (const g of prep.goods) {
    if (!range.includes(g.month)) continue
    const im = g.sku ? itemMaster.get(g.key) || {} : {}
    const k = g.sku ? im.sub_category || '(no sub-category)' : '(unmapped names)'
    const e = sub.get(k) || { sub: k, cat: g.sku ? im.category || null : null, goods: 0, duty: 0, freight: 0, cha: 0, skus: new Set() }
    e.goods += g.value; e.duty += dutyOf(g.parts); e.freight += g.parts.freight; e.cha += g.parts.cha; e.skus.add(g.key)
    sub.set(k, e)
  }
  const bySub = [...sub.values()].map(e => ({ ...e, skus: e.skus.size, dutyPct: e.goods ? e.duty / e.goods : null, fcPct: e.goods ? (e.freight + e.cha) / e.goods : null, mult: e.goods ? (e.goods + e.duty + e.freight + e.cha) / e.goods : null }))
    .sort((a, b) => b.goods - a.goods)

  // Exchange rate: per invoice, $-weighted per month, and this month's rate vs last month's on the same $ value.
  const fxInvoices = ships.filter(s => s.usd > 0 && s.month >= addMonths(range[0] || firstMonth, -1) && (!range.length || s.month <= range.at(-1)))
    .map(s => ({ date: s.date, voucher: s.voucher, vendor: s.vendor, usd: r2(s.usd), roe: r4(s.roe), goods: r2(s.goods) }))
  const fxBy = new Map()
  for (const s of ships) { if (!(s.usd > 0)) continue; const e = fxBy.get(s.month) || { usd: 0, inr: 0, n: 0 }; e.usd += s.usd; e.inr += s.goods; e.n += 1; fxBy.set(s.month, e) }
  const fxMonthly = range.map(m => {
    const e = fxBy.get(m), p = fxBy.get(addMonths(m, -1))
    const roe = e ? e.inr / e.usd : null, prevRoe = p ? p.inr / p.usd : null
    return { m, usd: e ? r2(e.usd) : 0, invoices: e ? e.n : 0, roe: r4(roe), prevRoe: r4(prevRoe), impact: roe != null && prevRoe != null ? r2(e.usd * (roe - prevRoe)) : null, impactPct: roe != null && prevRoe ? r4((roe - prevRoe) / prevRoe) : null }
  })

  // Linking quality and reconciliation, per ledger, over every uploaded row (journals per the setting).
  const ledgers = [GOODS_LEDGER, ...Object.keys(CHARGE_LEDGERS)]
  const linking = ledgers.map(L => {
    if (L === GOODS_LEDGER) {
      const up = prep.goods.reduce((a, g) => a + g.value, 0)
      return { ledger: L, part: 'goods', uploaded: r2(up), L1: null, L2: null, L3: null, unallocated: 0, check: 0, vouchers: ships.length }
    }
    const part = CHARGE_LEDGERS[L]
    const up = prep.charges.filter(c => c.ledger === L).reduce((a, c) => a + c.value, 0)
    const ls = links.filter(l => l.ledger === L)
    const by = rule => ls.filter(l => l.rule === rule).reduce((a, l) => a + l.linked, 0)
    const un = unallocated.filter(u => u.ledger === L).reduce((a, u) => a + u.value, 0)
    const n = rule => ls.filter(l => l.rule === rule).length
    return { ledger: L, part, uploaded: r2(up), L1: r2(by('L1')), L2: r2(by('L2')), L3: r2(by('L3')), unallocated: r2(un), check: r2(by('L1') + by('L2') + by('L3') + un - up),
      vouchers: ls.length, nL1: n('L1'), nL2: n('L2'), nL3: n('L3'), nNone: n(null), journalExcluded: prep.journals.included ? 0 : r2(prep.journals[part] || 0) }
  })

  // Vendors (import, range): goods ₹ and SKUs.
  const vend = new Map()
  for (const s of ships) {
    if (!range.includes(s.month)) continue
    const v = vend.get(s.vendor) || { vendor: s.vendor, goods: 0, landed: 0, shipments: 0, skus: new Set(), lastDate: null }
    v.goods += s.goods; v.landed += s.landed; v.shipments += 1; s.lines.forEach(g => v.skus.add(g.key)); if (!v.lastDate || s.date > v.lastDate) v.lastDate = s.date
    vend.set(s.vendor, v)
  }
  const vendors = [...vend.values()].map(v => ({ ...v, skus: v.skus.size, spend: v.goods })).sort((a, b) => b.goods - a.goods)

  // Gaps.
  const unm = new Map()
  for (const g of prep.goods) {
    if (g.sku) continue
    const e = unm.get(g.name) || { name: g.name, value: 0, charges: 0, qty: 0, lines: 0, lastDate: null, reason: resolver.resolve(g.name, 'product').reason || 'unmapped' }
    e.value += g.value; e.charges += PARTS.reduce((a, p) => a + g.parts[p], 0); e.qty += g.qty; e.lines += 1; if (!e.lastDate || g.date > e.lastDate) e.lastDate = g.date
    unm.set(g.name, e)
  }
  const unmappedImport = [...unm.values()].sort((a, b) => b.value - a.value)
  const zd = new Map()
  for (const g of prep.goods) {
    if (!g.sku || !range.includes(g.month)) continue
    const e = zd.get(g.key) || { sku: g.sku, key: g.key, goods: 0, duty: 0, qty: 0, ships: new Set(), pendingShips: new Set() }
    e.goods += g.value; e.duty += dutyOf(g.parts); e.qty += g.qty; e.ships.add(g.shipId); if (shipById.get(g.shipId)?.pending) e.pendingShips.add(g.shipId)
    zd.set(g.key, e)
  }
  const zeroDuty = [...zd.values()].filter(e => !(e.duty > 0) && e.goods > 0).map(e => {
    const im = itemMaster.get(e.key) || {}
    return { sku: e.sku, key: e.key, name: im.name || null, sub: im.sub_category || null, goods: e.goods, qty: e.qty, shipments: e.ships.size, pendingShipments: e.pendingShips.size, exempt: exemptKeys.has(e.key) }
  }).sort((a, b) => b.goods - a.goods)
  const costedKeys = new Set(rows.filter(r => r.m === endMonth).map(r => r.k))
  const noBom = [...costedKeys].filter(k => !bomByKey.has(k)).map(k => {
    const im = itemMaster.get(k) || {}, s = sales60.get(k)
    return { sku: skuName.get(k) || k, key: k, name: im.name || null, sub: im.sub_category || null, cat: im.category || null, revenue60: s?.revenue || 0 }
  }).sort((a, b) => b.revenue60 - a.revenue60)
  const linkOut = l => ({ ledger: l.ledger, part: l.part, type: l.type, voucher: l.voucher, date: l.date, vendor: l.vendor, value: r2(l.value), linked: r2(l.linked), rule: l.rule, how: l.how, days: l.days, shipments: l.shipments, ratio: r4(l.ratio), flag: l.flag })

  return {
    rows, skus, range, latestDataMonth, latestCompleteMonth, lastDataDate, coverage,
    landedByMonth, shipments: shipList, bySub, fxInvoices, fxMonthly, linking, vendors,
    journals: prep.journals, settings: { includeJournals, maxDays: LINK_MAX_DAYS, flagPct: FLAG_CHARGE_PCT, firstMonth, dutyExempt: [...exemptKeys] },
    totals: { uploaded: r2(prep.goods.reduce((a, g) => a + g.value, 0) + prep.charges.reduce((a, c) => a + c.value, 0)) },
    gaps: {
      unmappedImport, unallocated: unallocated.map(u => ({ ...u, value: r2(u.value) })).sort((a, b) => b.value - a.value),
      flagged: links.filter(l => l.flag === 'over60').map(linkOut).sort((a, b) => b.ratio - a.ratio),
      partial: links.filter(l => l.flag === 'partial').map(linkOut),
      zeroDuty, pending: shipList.filter(s => s.status === 'pending'), noBom, multiSku: [...resolver.multi.values()], unknownLedgers: prep.unknownLedgers,
      sampleShipments: samples,
    },
    _detail: { goods: prep.goods, links, shipById, cogsAt, packagingFor, byKey, skuName, lastMonth, linkOut, ships, pkgLines: pkg.lines, reviewExcluded: pkg.reviewExcluded },
  }
}

// Drill-down: the SKU's shipments in the month (or in the month its rate is carried from) with every linked charge
// voucher, the BOM lines and a 6-month trend.
export function detailImport(calc, sku, month) {
  const key = skuKey(sku)
  const { goods, links, shipById, cogsAt, packagingFor, linkOut } = calc._detail
  const row = cogsAt.get(`${key}|${month}`) || null
  const sourceMonth = row && row.rateBasis === 'carried' ? row.rateFrom : null
  const m0 = sourceMonth || month
  const lines = goods.filter(g => g.key === key && g.month === m0)
  const byShip = new Map()
  for (const g of lines) {
    const s = shipById.get(g.shipId)
    const e = byShip.get(s.id) || { id: s.id, date: s.date, voucher: s.voucher, vendor: s.vendor, roe: r4(s.roe), status: s.status, qty: 0, usd: 0, goods: 0, ...zeroParts(), charges: new Map() }
    e.qty += g.qty; e.usd += g.usd; e.goods += g.value
    for (const p of PARTS) e[p] += g.parts[p]
    for (const a of g.alloc) {
      const c = e.charges.get(a.link) || { ...linkOut(links[a.link]), toSku: 0 }
      c.toSku += a.value
      e.charges.set(a.link, c)
    }
    byShip.set(s.id, e)
  }
  const shipments = [...byShip.values()].map(e => ({ ...e, duty: dutyOf(e), landed: e.goods + dutyOf(e) + e.freight + e.cha, charges: [...e.charges.values()].map(c => ({ ...c, toSku: r2(c.toSku) })).sort((a, b) => (a.date < b.date ? -1 : 1)) }))
    .sort((a, b) => (a.date < b.date ? -1 : 1))
  const trend = monthsBetween(addMonths(month, -5), month).map(m => {
    const r = cogsAt.get(`${key}|${m}`)
    return r ? { m, product: r.rate, extras: r.duty + r.frt + r.cha, duty: r.duty, fc: r.frt + r.cha, packaging: r.pack, dexp: r.dexp, cogs: r.cogs, basis: r.rateBasis } : { m, product: null, extras: null, packaging: null, dexp: null, cogs: null, basis: 'none' }
  })
  const bom = packagingFor(key, month).lines
  return { source: 'import', sku, month, row, sourceMonth, shipments, bom, trend, ...reviewLinesFor({ key, month, bom, pkgLines: calc._detail.pkgLines || [], reviewExcluded: calc._detail.reviewExcluded || [] }) }
}

// Overall: blended COGS per SKU per month across domestic and import.
//   rate (goods-equivalent) = (domestic ₹ + import goods ₹) ÷ (domestic qty + import qty)
//   landed = (domestic ₹ + import landed ₹) ÷ total qty;  extras = landed − goods-equivalent (import duty, freight, CHA)
//   A month with no purchase from either source carries the last blended month forward. A SKU bought from one source
//   only gets exactly that source's numbers. Packaging and band as usual (band on goods-equivalent + packaging).
export function computeOverall({ dom, imp, packagingRaw, mapping, pkgMaster, bom, itemMaster, sales60, current, startMonth, endMonth, fixAt = null, adj = null }) {
  const pkgMasterByKey = new Map(pkgMaster.map(p => [skuKey(p.packaging_sku), p]))
  const resolver = buildResolver(mapping, new Set(pkgMasterByKey.keys()))
  const pkg = prepareLines(packagingRaw, resolver, 'packaging', fixAt, { reviewExclude: adj?.exclude })
  const lastMonth = [dom._detail.lastMonth, imp._detail.lastMonth, endMonth].filter(Boolean).sort().at(-1)
  const { bomByKey, packagingFor } = packagingContext({ pkgLines: pkg.lines, pkgMasterByKey, bom, lastMonth, overrides: adj?.packaging })
  const range = monthsBetween(startMonth, endMonth)
  const dM = dom._detail.domMonthly, iM = imp._detail.byKey
  const skuName = new Map([...imp._detail.skuName, ...dom._detail.skuName])
  const curByKeyMonth = new Map()
  for (const c of current || []) curByKeyMonth.set(`${skuKey(c.sku)}|${monthOf(c.month)}`, { cogs: Number(c.cogs), source: c.cogs_source })

  const cogsAt = new Map()
  for (const key of new Set([...dM.keys(), ...iM.keys()])) {
    const d = dM.get(key) || new Map(), i = iM.get(key) || new Map()
    const merged = new Map()
    for (const m of new Set([...d.keys(), ...i.keys()])) {
      const a = d.get(m), b = i.get(m)
      const dq = a?.qty || 0, iq = b?.qty || 0
      if (!(dq + iq > 0)) continue
      const iCharges = b ? dutyOf(b) + b.freight + b.cha : 0
      const vendors = new Map()
      for (const [v, x] of a?.vendors || []) vendors.set(v, { value: x.value, src: 'domestic' })
      for (const [v, x] of b?.vendors || []) vendors.set(v, { value: (vendors.get(v)?.value || 0) + x.value, src: 'import' })
      merged.set(m, { qty: dq + iq, dq, iq, dVal: a?.value || 0, iGoods: b?.goods || 0, iDuty: b ? dutyOf(b) : 0, iFc: b ? b.freight + b.cha : 0, iCharges, vendors, prov: !!b?.prov })
    }
    const im = itemMaster.get(key) || {}
    // Review & sign-off: a product rate override replaces the goods rate (import duty / freight / CHA still added).
    // Domestic purchases uploaded after an override end it (import goods carry no upload time: set an end month instead).
    const ovr = adj?.product?.get(key), bought = ovr ? new Map([...d].filter(([, e]) => e.qty > 0).map(([m, e]) => [m, e.lastIns || null])) : null
    for (const [m, s0] of carrySeries(merged, lastMonth)) {
      const e = s0.e, q = e.qty
      const o = ovr ? overrideAt(ovr, m, bought) : null
      const s = o ? { ...s0, basis: 'override', from: o.from_month } : s0
      const ledgerRate = (e.dVal + e.iGoods) / q
      const rate = o ? Number(o.rate) : ledgerRate, duty = e.iDuty / q, fc = e.iFc / q
      const p = packagingFor(key, m)
      const c = cogsOf(rate, duty + fc, p.cost)
      const vendors = [...e.vendors].sort((x, y) => y[1].value - x[1].value)
      cogsAt.set(`${key}|${m}`, { key, sku: skuName.get(key), name: im.name || null, cat: im.category || null, sub: im.sub_category || null, m,
        qty: s.basis === 'ledger' ? q : 0, dq: s.basis === 'ledger' ? e.dq : 0, iq: s.basis === 'ledger' ? e.iq : 0, spend: s.basis === 'ledger' ? e.dVal + e.iGoods + e.iCharges : 0,
        rate, duty, fc, dRate: e.dq ? e.dVal / e.dq : null, iRate: e.iq ? (e.iGoods + e.iCharges) / e.iq : null,
        src: e.dq && e.iq ? 'both' : e.dq ? 'domestic' : 'import', rateBasis: s.basis, rateFrom: s.from, pack: p.cost, packBasis: p.basis, ...c, prov: e.prov,
        ...(o ? { ledgerRate, adjId: o.id } : {}),
        vendor: vendors[0]?.[0] || null, vendors: vendors.map(v => v[0]) })
    }
  }

  const rows = [], skus = {}
  for (const r of cogsAt.values()) {
    if (!range.includes(r.m)) continue
    const prev = cogsAt.get(`${r.key}|${addMonths(r.m, -1)}`)
    const cur = curByKeyMonth.get(`${r.key}|${r.m}`)
    if (!skus[r.key]) {
      const s = sales60.get(r.key)
      skus[r.key] = { sku: r.sku, name: r.name, cat: r.cat, sub: r.sub, rev60: s ? Math.round(s.revenue) : 0, qty60: s ? s.qty : 0, rev30: s ? Math.round(s.revenue30 || 0) : 0, qty30: s ? s.qty30 || 0 : 0 }
    }
    rows.push({ k: r.key, m: r.m, qty: r.qty, dq: r.dq, iq: r.iq, spend: Math.round(r.spend), rate: r4(r.rate), duty: r4(r.duty), fc: r4(r.fc), dRate: r4(r.dRate), iRate: r4(r.iRate), src: r.src,
      rb: r.rateBasis, rf: r.rateFrom, ...(r.adjId ? { lr: r4(r.ledgerRate) } : {}), pack: r4(r.pack), pb: r.packBasis, band: r.band, dexp: r4(r.dexp), cogs: r4(r.cogs), prov: r.prov,
      vendor: r.vendor, nv: r.vendors.length,
      prev: prev ? r4(prev.cogs) : null, prevRate: prev ? r4(prev.rate) : null, prevPack: prev ? r4(prev.pack) : null, prevBand: prev ? prev.band : null, prevVendor: prev ? prev.vendor : null,
      cur: cur ? r4(cur.cogs) : null, curSrc: cur ? cur.source : null })
  }
  rows.sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.m < b.m ? -1 : 1))
  // Keep the response under Vercel's 4.5 MB: drop empty fields (the page reads a missing field as none / 0).
  for (const r of rows) for (const f of Object.keys(r)) if (r[f] == null || (OPTIONAL_ZERO.has(f) && r[f] === 0) || (f === 'prov' && !r[f]) || (f === 'rf' && r.rb === 'ledger') || (f === 'prevVendor' && r[f] === r.vendor)) delete r[f]

  // Spend per month by source (import = landed ₹ of mapped lines; unmapped shown apart).
  const iBy = new Map(imp.landedByMonth.map(x => [x.m, x]))
  const skusBy = new Map()
  for (const r of rows) if (r.rb === 'ledger') skusBy.set(r.m, (skusBy.get(r.m) || 0) + 1)
  const spendByMonth = dom.spendByMonth.map(x => {
    const i = iBy.get(x.m)
    const iMapped = i ? i.landed * (i.goods ? i.mappedGoods / i.goods : 0) : 0
    const iUnm = i ? i.landed - iMapped : 0
    return { m: x.m, domestic: x.domestic, import: iMapped, unmappedDomestic: x.unmappedDomestic, unmappedImport: iUnm, excludedDomestic: x.excludedDomestic,
      total: x.domestic + iMapped, unmappedTotal: x.unmappedDomestic + iUnm, skus: skusBy.get(x.m) || 0 }
  })

  // Vendors across both sources; SKU × vendor rates (domestic: purchase rate; import: landed rate per unit).
  const vendors = [...dom.vendors.map(v => ({ ...v, source: 'Domestic' })), ...imp.vendors.map(v => ({ vendor: v.vendor, spend: v.landed, skus: v.skus, lastDate: v.lastDate, source: 'Import' }))].sort((a, b) => b.spend - a.spend)
  const skuVend = new Map(), both = new Map()
  const addSV = (key, vendor, src, qty, value) => {
    if (!skuVend.has(key)) skuVend.set(key, new Map())
    const e = skuVend.get(key).get(vendor) || { qty: 0, value: 0, src }
    e.qty += qty; e.value += value
    skuVend.get(key).set(vendor, e)
    const b = both.get(key) || { dq: 0, dv: 0, iq: 0, iv: 0, ig: 0 }
    if (src === 'domestic') { b.dq += qty; b.dv += value } else { b.iq += qty; b.iv += value }
    both.set(key, b)
  }
  for (const l of dom._detail.domLines) if (range.includes(l.month)) addSV(l.key, l.vendor, 'domestic', l.qty, l.value)
  for (const g of imp._detail.goods) if (g.sku && g.qty > 0 && range.includes(g.month)) {
    addSV(g.key, g.vendor, 'import', g.qty, g.value + PARTS.reduce((a, p) => a + g.parts[p], 0))
    both.get(g.key).ig += g.value
  }
  const multiVendor = [], singleVendor = [], bothSources = []
  for (const [key, vm] of skuVend) {
    const list = [...vm].map(([vendor, x]) => ({ vendor, source: x.src, qty: x.qty, spend: x.value, rate: x.value / x.qty })).sort((a, b) => a.rate - b.rate)
    const im = itemMaster.get(key) || {}
    const base = { sku: skuName.get(key), key, name: im.name || null, sub: im.sub_category || null, cat: im.category || null, spend: list.reduce((a, x) => a + x.spend, 0) }
    if (list.length > 1) {
      const best = list[0].rate
      multiVendor.push({ ...base, vendors: list.map(x => ({ ...x, gapPct: best > 0 ? (x.rate - best) / best : null })), saving: list.reduce((a, x) => a + (x.rate - best) * x.qty, 0) })
    } else singleVendor.push({ ...base, vendor: list[0].vendor, source: list[0].source, rate: list[0].rate })
    const b = both.get(key)
    if (b && b.dq > 0 && b.iq > 0) {
      const dRate = b.dv / b.dq, iRate = b.iv / b.iq
      bothSources.push({ ...base, dq: b.dq, dRate, iq: b.iq, iRate, iGoodsRate: b.ig / b.iq, gap: iRate - dRate, gapPct: dRate ? (iRate - dRate) / dRate : null })
    }
  }
  multiVendor.sort((a, b) => b.saving - a.saving)
  singleVendor.sort((a, b) => b.spend - a.spend)
  bothSources.sort((a, b) => b.spend - a.spend)

  const coverageKeys = new Set([...rows.map(r => r.k), ...sales60.keys()])
  const bomCoverage = [...coverageKeys].map(key => {
    const im = itemMaster.get(key) || {}, s = sales60.get(key)
    return { sku: im.sku || skuName.get(key) || key, key, name: im.name || null, sub: im.sub_category || null, cat: im.category || null, hasBom: bomByKey.has(key), revenue60: s?.revenue || 0, qty60: s?.qty || 0 }
  }).filter(x => x.cat !== 'Packaging').sort((a, b) => b.revenue60 - a.revenue60)
  const costedKeys = new Set([...cogsAt.values()].filter(r => r.m === endMonth).map(r => r.key))
  const soldNoCost = [...sales60].filter(([key, s]) => !costedKeys.has(key) && s.revenue > 0).map(([key, s]) => {
    const im = itemMaster.get(key) || {}
    return { sku: im.sku || key, key, name: im.name || null, sub: im.sub_category || null, cat: im.category || null, revenue60: s.revenue, qty60: s.qty, current: curByKeyMonth.get(`${key}|${endMonth}`)?.cogs ?? null }
  }).filter(x => x.cat !== 'Packaging').sort((a, b) => b.revenue60 - a.revenue60)

  // Coverage: both sources are complete only up to the earlier of their last dates.
  const lastDataDate = [dom.lastDataDate, imp.lastDataDate].filter(Boolean).sort()[0] || null
  const { coverage, latestCompleteMonth } = coverageFor(range, lastDataDate)
  const multi = new Map([...dom.gaps.multiSku, ...imp.gaps.multiSku].map(x => [x.name, x]))

  return {
    rows, skus, range, latestDataMonth: [dom.latestDataMonth, imp.latestDataMonth].filter(Boolean).sort().at(-1) || null, latestCompleteMonth, lastDataDate, coverage,
    spendByMonth, vendors, multiVendor, singleVendor: singleVendor.slice(0, 200), bothSources: bothSources.slice(0, 300),
    packagingTop: dom.packagingTop, bomCoverage: bomCoverage.slice(0, 500),
    bomSold: { sold: bomCoverage.filter(x => x.revenue60 > 0).length, withBom: bomCoverage.filter(x => x.revenue60 > 0 && x.hasBom).length,
      revenue: bomCoverage.reduce((a, x) => a + (x.revenue60 > 0 ? x.revenue60 : 0), 0), revenueWithBom: bomCoverage.reduce((a, x) => a + (x.revenue60 > 0 && x.hasBom ? x.revenue60 : 0), 0) },
    // Display only: how many SKUs have a single vendor and their spend (the list itself is cut at 200).
    singleVendorTotal: { n: singleVendor.length, spend: singleVendor.reduce((a, x) => a + x.spend, 0) },
    journals: imp.journals,
    gaps: {
      unmappedDomestic: dom.gaps.unmappedDomestic, unmappedPackaging: dom.gaps.unmappedPackaging, unmappedImport: imp.gaps.unmappedImport, soldNoCost,
      noBom: bomCoverage.filter(x => !x.hasBom && x.revenue60 > 0), pkgNotInMaster: dom.gaps.pkgNotInMaster, pkgNoCost: dom.gaps.pkgNoCost, multiSku: [...multi.values()],
      stockistExcluded: dom.gaps.stockistExcluded, excludedByVendor: dom.gaps.excludedByVendor, rateOutliers: dom.gaps.rateOutliers,
      unallocated: imp.gaps.unallocated, flagged: imp.gaps.flagged, zeroDuty: imp.gaps.zeroDuty, pending: imp.gaps.pending,
      sampleShipments: imp.gaps.sampleShipments, debitReversals: dom.gaps.debitReversals,
      // Booking checks (packaging / domestic ledgers, goods rate = domestic): the same lists as the Domestic tab.
      productAsPackaging: dom.gaps.productAsPackaging, packagingAsProduct: dom.gaps.packagingAsProduct, pkgOddRate: dom.gaps.pkgOddRate,
      pkgMixedItems: dom.gaps.pkgMixedItems, pkgMasterOnly: dom.gaps.pkgMasterOnly, pkgHighShare: dom.gaps.pkgHighShare,
    },
    _detail: { cogsAt, packagingFor, pkgLines: pkg.lines, reviewExcluded: [...dom._detail.reviewExcluded, ...pkg.reviewExcluded] },
  }
}

export function detailOverall(overall, dom, imp, domDetail, sku, month) {
  const key = skuKey(sku)
  const row = overall._detail.cogsAt.get(`${key}|${month}`) || null
  const trend = monthsBetween(addMonths(month, -5), month).map(m => {
    const r = overall._detail.cogsAt.get(`${key}|${m}`)
    return r ? { m, product: r.rate, extras: r.duty + r.fc, duty: r.duty, fc: r.fc, packaging: r.pack, dexp: r.dexp, cogs: r.cogs, basis: r.rateBasis, src: r.src } : { m, product: null, extras: null, packaging: null, dexp: null, cogs: null, basis: 'none' }
  })
  const d = domDetail(dom, sku, month)
  const i = imp._detail.byKey.has(key) ? detailImport(imp, sku, row && row.rateBasis === 'carried' ? row.rateFrom : month) : null
  const bom = overall._detail.packagingFor(key, month).lines
  // Excluded lines: domestic product lines + Overall's own packaging pass (same keys as the domestic one).
  const rl = reviewLinesFor({ key, month, bom, pkgLines: overall._detail.pkgLines || [], reviewExcluded: overall._detail.reviewExcluded || [] })
  return { source: 'overall', sku, month, row, sourceMonth: row && row.rateBasis === 'carried' ? row.rateFrom : null,
    lines: d.lines, sourceLines: d.sourceLines, shipments: i ? i.shipments : [], bom, trend, pkgPurchase: rl.pkgPurchase,
    excludedLines: [...new Map([...(d.excludedLines || []), ...rl.excludedLines].map(l => [l.lk, l])).values()] }
}
