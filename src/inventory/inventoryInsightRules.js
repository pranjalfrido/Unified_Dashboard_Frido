// Inventory (new desktop layout): every insight rule's threshold and wording lives here (Health and Out-of-stock loss), and the shared
// helpers every Inventory tab uses. Sales & allocation and Inward keep their own rule files (salesInsightRules.js / inwardInsightRules.js)
// next to their tabs and are re-exported at the bottom, so every Inventory threshold is reachable from this one file.
// A rule's text is a template filled from the loaded data; a rule hides when its data is missing or its base is too small.
// `**bold**` marks the numbers that are bolded in the card.

export const INV_COMMON = {
  minUnits: 100,   // no % insight on a base under this many units
  evenCount: true, // every "What stands out" block shows an even number of points (weakest dropped if odd)
}

export const HEALTH_RULES = {
  maxLines: 6,
  rtdCoverVsDoi: 1 / 3,     // ready-to-ship cover < this share of DOI
  excessWatchLocations: 1,  // warehouses in Excess to mention
  allocLow: 70, allocHigh: 120,
  deadTopN: 3,
  websiteTop: 1,
}

export const OOS_RULES = {
  maxLines: 4,
  topCategories: 2,
  longDays: 30,
  highAspShareTop: 5,       // top N SKUs' share of the daily loss
  highAspMinSkus: 20,
}

export const HEALTH_TEXT = {
  rtdCover: 'Only **{rtdShare}%** of stock is ready to ship: ready-to-ship cover is **{rtdCover} days** against **{doi} days** of total inventory (snapshot {snap}).',
  excess: '**{n}** of {m} warehouses are in Excess; {top} holds the most cover at **{doi} days**.',
  alloc: '{names} ship{s} **{pct}%** of their orders\' demand ({dir}): the allocation band is 90–110%.',
  dead: 'Dead stock is led by {names}: **{units}** units across the top {n} sub-categories.',
  webCrit: '**{n}** SKUs are live on the website with no or critical stock{top}.',
  webOut: '**{n}** SKUs show "Stock out" on the website while the warehouse has stock.',
  oos: '**{n}** selling SKUs are out of stock: **{loss}** of sales lost so far and **{perDay}** each day.',
  oosLink: 'Open out-of-stock loss ›',
}

export const OOS_TEXT = {
  topCats: '{names} account for **{share}%** of the loss so far.',
  long: '**{n}** SKUs have been out for over {days} days and carry **{share}%** of the loss.',
  perDay: 'The loss is **{perDay}** each day; the largest single SKU is {sku} at **{skuDay}** a day.',
  highAsp: 'The top {n} SKUs by selling price carry **{share}%** of the daily loss.',
  daily: 'Out-of-stock days update once a day (to {date}).',
}

// Tone → edge colour: good green, bad red, watch muted red.
export const TONES = { good: 'good', bad: 'bad', watch: 'watch' }

// One dedupe step per tab: a line is dropped if the same wording, or the same fact in other words (its key), is already shown on this tab.
export function makeDedupe() {
  const seen = new Set()
  const norm = s => String(s).toLowerCase().replace(/\*\*/g, '').replace(/[^a-z0-9₹%.]+/g, ' ').trim()
  return lines => (lines || []).filter(l => {
    if (!l || !l.text) return false
    const keys = [norm(l.text), l.key ? `key:${l.key}` : null].filter(Boolean)
    if (keys.some(k => seen.has(k))) return false
    keys.forEach(k => seen.add(k))
    return true
  })
}

export const fill = (tpl, vars) => tpl.replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? '' : vars[k]))

// Spare points (preview round A7): the next-best fact, from data already on the page, used when the rule set yields an ODD number of points.
// A "What stands out" block never drops a point to get even: it adds the strongest spare instead. Same `fill` templates, same guards (minUnits).
export const SPARE_TEXT = {
  coverTop: '{top} holds the most cover at **{doi} days**; {low} the least at **{doiLow} days**.',
  critical: '**{n}** SKUs are Out of Stock or Critical at warehouse level.',
  vendorTop: '**{name}** is the largest inward source at **{share}%** of units ({units}).',
  sourceTop: '**{name}** supplies **{share}%** of inward units.',
  topLoss: '**{sku}** alone has lost **{loss}** to date after **{days}** days out of stock.',
  avgDays: '**{n}** SKUs are out of stock, **{days}** days on average.',
}

// lines + spares: cap at `max` (weakest dropped), then, while the count is odd, ADD the strongest spare that is not already there.
// Only when no spare exists (data too thin) is the weakest point dropped, as evenLines does.
export function evenFill(lines, spares = [], max = 6) {
  let list = (lines || []).filter(Boolean)
  const wOf = l => l.w ?? l.weight ?? 0
  const dropWeakest = () => { let wi = 0; list.forEach((l, i) => { if (wOf(l) < wOf(list[wi])) wi = i }); list = list.filter((_, i) => i !== wi) }
  while (list.length > max) dropWeakest()
  if (list.length % 2 === 1) {
    const have = new Set(list.map(l => l.id))
    const add = [...(spares || []).filter(x => x && !have.has(x.id))].sort((a, b) => wOf(b) - wOf(a))[0]
    if (add) list = [...list, { ...add, spare: true }]; else dropWeakest()
  }
  return list
}

// Keep an even number of points: cap at `max`, then drop the weakest (lowest `w`) while the count is odd. Original order is kept.
export function evenLines(lines, max = 6) {
  let list = (lines || []).filter(Boolean)
  const drop = () => {
    let wi = 0
    list.forEach((l, i) => { if ((l.w ?? 0) < (list[wi].w ?? 0)) wi = i })
    list = list.filter((_, i) => i !== wi)
  }
  while (list.length > max) drop()
  if (list.length % 2 === 1) drop()
  return list
}

// Inventory history card (Health, admin only): the two summary lines under the tiles, plus the thresholds of the other derived bits.
export const HISTORY_RULES = {
  maxLines: 2,
  minUnits: 100,        // no % quoted on an opening base under this many units
  maxQuotedPct: 300,    // a change above this is shown as "new" / left out of the text, never as a number
  topRisers: 2,         // sub-categories named in the first line
  minRiseUnits: 1000,   // a rise / fall under this many units is not worth a line
  stockRiseMinPct: 5,   // Product history: a day counts as "stock added" when stock rises by this % of the day before ...
  stockRiseMinUnits: 200, // ... and by at least this many units
  stockRiseMaxDates: 3, // dates named in the Change tile
  topWarehouses: 2,     // warehouse buttons shown before "More"
  moversEach: 5,        // Rising / Falling rows
  dateTop: 5,           // Stock on a date: rows before "Show all"
  searchMin: 2,         // letters before the Find box answers
  searchGroup: 4,       // results per group
}
export const HISTORY_TEXT = {
  change: 'Stock {dir} **{pct}** in {days} days{led}.',
  led: ', led by {names}',
  faller: '{name} fell **{pct}** to {close} units; **{oos}** SKUs ran out at some point in the range.',
  fallerNoPct: '{name} fell to {close} units; **{oos}** SKUs ran out at some point in the range.',
  oosOnly: '**{oos}** SKUs ran out at some point in the range.',
  partial: 'Today is included as of {time}; the last day is not yet a full day.',
}

// Sales & allocation and Inward keep their own rule files next to the other inventory files; re-exported so every threshold is reachable from here.
export { SALES_INSIGHT_RULES, REGION_NAME } from './salesInsightRules.js'
export { INWARD_INSIGHT_RULES, INWARD_INSIGHT_TEXT } from './inwardInsightRules.js'
