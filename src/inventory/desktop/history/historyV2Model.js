// Inventory history card (new Health layout): the derived bits the card shows on top of src/inventory/history/model.js
// (which stays the single source of every number: opening, closing, change, movers, product rows, date rows). Pure, no React.
// Thresholds and wording live in src/inventory/inventoryInsightRules.js (HISTORY_RULES / HISTORY_TEXT).
import { HISTORY_RULES as R, HISTORY_TEXT as T, fill, evenLines } from '../../inventoryInsightRules.js'
import { big, signed, num, pct, fmtDay, fmtTime, stockOn } from '../../history/model.js'

// ── Trend ─────────────────────────────────────────────────────────────────────
export function splitMovers(rows, n = R.moversEach) {
  const up = rows.filter(x => x.change > 0).sort((a, b) => b.change - a.change).slice(0, n)
  const down = rows.filter(x => x.change < 0).sort((a, b) => a.change - b.change).slice(0, n)
  return { up, down }
}

const pctText = (open, close) => {
  const p = pct(open, close)
  return p.v == null || !Number.isFinite(p.v) || Math.abs(p.v) > R.maxQuotedPct ? null : `${Math.abs(p.v).toFixed(p.v >= 100 || p.v <= -100 ? 0 : 1)}%`
}

// Two summary lines under the tiles (even count: both or none). `cards` = trendCards(), `subMovers` = movers(model, r, 'sub').
export function summaryLines(cards, subMovers, days) {
  if (!cards || cards.open.total < R.minUnits) return []
  const out = []
  const { up, down } = splitMovers(subMovers, 3)
  const changeP = pctText(cards.open.total, cards.close.total)
  if (changeP && cards.change !== 0) {
    const led = (cards.change > 0 ? up : down).filter(x => Math.abs(x.change) >= R.minRiseUnits).slice(0, R.topRisers)
    const names = led.map(x => `**${x.name}** (${x.open ? '' : 'new, '}${signed(x.change)})`).join(' and ')
    out.push({ id: 'change', key: 'hist-change', tone: cards.change > 0 ? 'good' : 'bad', w: 3, text: fill(T.change, { dir: cards.change > 0 ? 'rose' : 'fell', pct: changeP, days: days, led: names ? fill(T.led, { names }) : '' }) })
  }
  const worst = down.find(x => Math.abs(x.change) >= R.minRiseUnits)
  if (worst) {
    const p = pctText(worst.open, worst.close)
    out.push({ id: 'faller', key: 'hist-faller', tone: 'bad', w: 2, text: fill(p && worst.open >= R.minUnits ? T.faller : T.fallerNoPct, { name: `**${worst.name}**`, pct: p || '', close: num(worst.close), oos: num(cards.wentOos) }) })
  } else if (cards.wentOos > 0) {
    out.push({ id: 'oos', key: 'hist-oos', tone: 'watch', w: 2, text: fill(T.oosOnly, { oos: num(cards.wentOos) }) })
  }
  return evenLines(out, R.maxLines)
}

// ── Product history ───────────────────────────────────────────────────────────
// hist = productHistory(); every figure is a sum of hist.days[].parts (one entry per facility, same order as hist.facilities).
export function productAgg(hist, fi = null) {
  if (!hist) return null
  const days = hist.days.map(d => {
    if (!d.parts) return { ...d, rtd: null, raw: null, rb: null, total: null, hasData: false }
    const ps = fi == null ? d.parts : [d.parts[fi]].filter(Boolean)
    const rtd = ps.reduce((s, x) => s + x.rtd, 0), raw = ps.reduce((s, x) => s + x.raw, 0), rb = ps.reduce((s, x) => s + x.rb, 0)
    return { date: d.date, hasData: true, isToday: d.isToday, cutoff: d.cutoff, closedEarly: d.closedEarly, rtd, raw, rb, total: rtd + raw + rb }
  })
  const data = days.filter(d => d.hasData)
  const open = data[0] || null, close = data[data.length - 1] || null
  return { days, open, close, change: open && close ? close.total - open.total : null, pct: open && close ? pct(open.total, close.total) : null }
}

// Days (with data) with no ready-to-ship stock: company-wide, and per facility that had stock in the range.
export function noRtdDays(hist) {
  const dataDays = hist.days.filter(d => d.parts)
  const company = dataDays.filter(d => d.parts.reduce((s, x) => s + x.rtd, 0) === 0).length
  const perFac = hist.facilities.map((f, i) => ({ f, n: dataDays.filter(d => d.parts[i].rtd === 0).length }))
  return { company, perFac }
}

// Days the item's stock rose clearly day over day ("stock added on …"). History holds stock only, not inward receipts, so these are inferred.
export function stockAddedDates(days) {
  const data = days.filter(d => d.hasData)
  const out = []
  for (let i = 1; i < data.length; i++) {
    const a = data[i - 1].total, b = data[i].total, up = b - a
    if (up >= R.stockRiseMinUnits && (a === 0 || (up / a) * 100 >= R.stockRiseMinPct)) out.push({ date: data[i].date, up })
  }
  return out.sort((x, y) => y.up - x.up).slice(0, R.stockRiseMaxDates).sort((x, y) => (x.date < y.date ? -1 : 1))
}

// ── Find box ──────────────────────────────────────────────────────────────────
// Sub-categories and SKUs of Health's item master that match ≥ 2 letters; units = closing stock in the loaded range when known.
export function searchGroups(index, model, q, limit = R.searchGroup) {
  const s = q.trim().toLowerCase()
  if (s.length < R.searchMin) return []
  const subUnits = new Map(), skuUnits = new Map()
  if (model) {
    const last = (() => { for (let i = model.days.length - 1; i >= 0; i--) if (model.days[i].hasData) return i; return -1 })()
    if (last >= 0) {
      for (const x of model.subcats) subUnits.set(x.key, x.v[last])
      for (const x of model.skus) skuUnits.set(x.ms, x.v[last])
    }
  }
  const subs = [], skus = []
  for (const [k, n] of index.subCount) {
    const [cat, sub] = k.split('|')
    if (sub && sub.toLowerCase().includes(s)) subs.push({ type: 'sub', cat, sub, n, units: subUnits.get(k) })
  }
  for (const x of index.list) {
    if (x.ms.toLowerCase().includes(s) || x.sub.toLowerCase().includes(s)) skus.push({ type: 'sku', ...x, units: skuUnits.get(x.ms) })
  }
  const byUnits = (a, b) => (b.units ?? -1) - (a.units ?? -1)
  const out = []
  if (subs.length) out.push({ title: 'Sub-categories', items: subs.sort(byUnits).slice(0, limit) })
  if (skus.length) out.push({ title: 'SKUs', items: skus.sort(byUnits).slice(0, limit) })
  return out
}

// ── Stock on a date ───────────────────────────────────────────────────────────
// Rows by Sub-category / SKU / Warehouse: on `a`, and on `b` (today); change = b − a. resp = the date answer (with compare).
export function dateRows(resp, a, b, level) {
  if (!resp) return []
  const base = stockOn(resp, a)
  const cmp = b && b !== a ? stockOn(resp, b) : null
  const m = new Map()
  const put = (key, name, note, on, today) => {
    const g = m.get(key) || { key, name, note, on: 0, today: 0 }
    g.on += on; g.today += today
    m.set(key, g)
  }
  if (level === 'wh') {
    const todayBy = new Map()
    if (cmp) for (const s of cmp) for (const f of s.facs) todayBy.set(f.f, (todayBy.get(f.f) || 0) + f.t)
    const onBy = new Map()
    for (const s of base) for (const f of s.facs) onBy.set(f.f, (onBy.get(f.f) || 0) + f.t)
    for (const f of new Set([...onBy.keys(), ...todayBy.keys()])) put(f, f, '', onBy.get(f) || 0, cmp ? todayBy.get(f) || 0 : onBy.get(f) || 0)
  } else {
    const other = cmp ? new Map(cmp.map(x => [x.ms, x])) : null
    const seen = new Set()
    for (const s of base) {
      seen.add(s.ms)
      const today = other ? other.get(s.ms)?.total ?? 0 : s.total
      if (level === 'sku') put(s.ms, s.ms, s.sub, s.total, today)
      else put(`${s.cat}|${s.sub}`, s.sub, s.cat, s.total, today)
    }
    if (other) for (const [ms, s] of other) if (!seen.has(ms)) {
      if (level === 'sku') put(ms, ms, s.sub, 0, s.total)
      else put(`${s.cat}|${s.sub}`, s.sub, s.cat, 0, s.total)
    }
  }
  return [...m.values()].map(x => ({ ...x, change: x.today - x.on, pct: pct(x.on, x.today) })).sort((p, q) => q.on - p.on)
}

// Export "the full day, by SKU × warehouse": every item-master SKU of that day (zero rows included), one row per warehouse with stock.
export function daySheetFull(resp, a, b) {
  const base = stockOn(resp, a)
  const today = b && b !== a ? new Map(stockOn(resp, b).map(x => [x.ms, x])) : null
  const head = ['Date', 'Category', 'Sub-category', 'Product ID', 'Warehouse', 'RTD', 'RAW', 'RAW blocked', 'Total', ...(today ? [`Total on ${b}`] : [])]
  const rows = [head]
  for (const s of base.sort((x, y) => (x.cat + x.sub + x.ms).localeCompare(y.cat + y.sub + y.ms))) {
    const t = today ? [today.get(s.ms)?.total ?? 0] : []
    if (!s.facs.length) rows.push([a, s.cat, s.sub, s.ms, '', 0, 0, 0, 0, ...t])
    else s.facs.forEach((f, i) => rows.push([a, s.cat, s.sub, s.ms, f.f, f.rtd, f.raw, f.rb, f.t, ...(i === 0 ? t : today ? [''] : [])]))
  }
  return rows
}

export const changeTone = v => (v == null || v === 0 ? '' : v > 0 ? 'pos' : 'neg')
export { big, signed, num, pct, fmtDay, fmtTime }
