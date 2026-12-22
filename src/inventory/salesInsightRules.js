// Sales & allocation (Inventory, new desktop layout): every threshold and every sentence template for the insight lines.
// Nothing here is a number from the data; the lines are computed in salesInsights.js from the loaded response.
// (inventoryInsightRules.js, written by the Health side, re-exports SALES_INSIGHT_RULES from this file and owns the shared makeDedupe.
//  Until then this file carries its own copy so the page does not depend on build order.)

export const SALES_INSIGHT_RULES = {
  maxLines: 6,                    // "What stands out" shows 6 points; the count is always even (the weakest is dropped when a rule set yields an odd number)
  minBase: 100,                   // no % insight on a base under 100 units
  fill: { target: 0.9 },          // fill rate target (also in the tile's definition)
  swap: { minUnits: 500, minShare: 0.02 },     // two-way swap: the smaller direction must be 500+ units and 2%+ of all units
  gap: { minUnits: 100 },         // stock-placement gap line needs a sub-category + flow with 100+ units
  momentum: { minBaseUnits: 100, minAbsPct: 15 },  // first day must be 100+ units; move of 15%+ either way
  riser: { floorUnits: 20, minBaseForPct: 100 },    // top riser must reach 20+ units; a % is quoted only when the "before" is 100+
  channel: { topShare: 0.5, minUnits: 100 },        // one channel above half of the units
  movers: { floorUnits: 20 },     // movers (units view): rows where both days are under 20 units hide behind "Show all"
  chips: { regionsListed: 3 },    // regions named in the "no local stock" callout
  lists: { rows: 6, showAllRows: 25 },              // rows shown in the Avoidable / Stock-to-place cards before "Show all"
  tops: { rows: 10 },             // Top products / Channels / Categories rows before the long tail
  // weakest first when a point has to be dropped
  priority: { fill: 100, swap: 90, momentum: 85, gap: 80, riser: 60, channel: 50 },
  text: {
    fillBad: 'Only **{pct}** of units ship from the nearest warehouse. **{avoid}** units ({avoidPct}) went far even though the nearest warehouse had ready stock (stock as of the {snap} snapshot): a routing fix, not a stock problem.',
    fillOk: '**{pct}** of units ship from the nearest warehouse, above the {target} target.',
    fillNoStock: 'Only **{pct}** of units ship from the nearest warehouse.',
    swap: '**{a}** and **{b}** swap volume: {ab} {aName}-region units came from {bName} and {ba} {bName}-region units from {aName} in the period.',
    gap: '**{units}** units went far because the nearest warehouse had none; **{sub}** alone is {top} ({region} region, shipped from {src}).',
    momentum: 'Momentum is **{pct}**: {last} units in the last {n} days against {first} in the first {n}{peak}.',
    momentumPeak: ', after a {peak} peak on {peakDay}',
    riser: '**{name}** jumped from {before} to {now} units a day{pct}{next}.',
    channel: '**{name}** is {pct} of units{revPct}; next by units: {others}.',
  },
  // spare points for an odd count (A7), same guards (minBase, movers floor)
  spare: {
    faller: '**{name}** fell from {before} to {now} units a day (▼{pct}%).',
    category: '**{name}** is {pct} of units; next by units: {others}.',
    region: '**{name}** region is served locally for only **{pct}** of its {demand} units.',
  },
  chipText: {
    swap: { label: 'Swap', text: '{a} region got {ab} units from {b} while {b} region got {ba} from {a}' },
    noLocal: { label: 'No local stock', text: '{list}' },
    chLargest: { label: 'Largest', text: '{name} {pct}' },
    chNext: { label: 'Next', text: '{list}' },
    catLargest: { label: 'Largest', text: '{list}' },
  },
}

export const REGION_NAME = { PNQ: 'Pune', MUM: 'Mumbai', GGN: 'Gurugram', BLR: 'Bengaluru', HYD: 'Hyderabad', KOL: 'Kolkata', CHN: 'Chennai' }

export const fillText = (tpl, vars) => String(tpl).replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? '' : String(vars[k])))

// One dedupe per page render: a callout never repeats a line (same wording, or the same fact via `topic`) already shown in an earlier card.
// `owner` names the card asking: it can ask again on every re-render and keeps its own lines; only a different card is blocked by them.
export function makeDedupe() {
  const seen = new Map() // key -> owner
  return (lines, owner = '') => (lines || []).filter(l => {
    const k = String(l.text).toLowerCase().replace(/\s+/g, ' ').trim()
    const keys = [k, ...(l.topic ? [].concat(l.topic) : [])]
    if (keys.some(x => seen.has(x) && seen.get(x) !== owner)) return false
    keys.forEach(x => seen.set(x, owner))
    return true
  })
}
