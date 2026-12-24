// Phone-vs-desktop number check (read-only, cached API). Prints a table: page, metric, desktop, phone, result.
//
//   node .parity/check.mjs [--port 5380] [--only S,P,A,I,L,C,O,U] [--match regex] [--workers 4] [--out .parity/baseline.md] [--json .parity/baseline.json]
//
// Needs (same set-up as .laptop/capture.mjs): the app on --port (VITE_FEEDBACK_LOCAL=1, VITE_API_URL=http://127.0.0.1:3020, ?as=admin test login)
// and the cached read-only API on :3020. Fake clock 12 Dec 2026 10:00 IST, so desktop and phone read the same data and the same date range
// (1 - 11 Dec 2026 vs 20 - 30 Nov). Nothing is written anywhere; no BigQuery / Supabase call is made by this script.
//
// How a number is read:
//   desktop  = the page at 1366 x 900 (new layout, always on): the tile / table cell shown on screen
//   phone    = the same route at 390 x 844 (isMobile, touch): the tile / list row shown on screen
//   Both are read from document.body.innerText, so what is compared is what a person sees (rounded as displayed).
//   A reader returns the display text; parse() turns it into a number (Cr / L / K / %, sign from the arrow or minus) and
//   two numbers match when they differ by at most 0.75 % (display rounding) or 0.06 absolute (percent / points).
//   A number the phone does not show at all is reported as "not shown on phone" (a MUST item in docs/responsive/MOBILE_PARITY.md).
// A drill-down (or a filter, e.g. Reverse via the Filters sheet: 'btn:Filters', 'btn:Reverse', 'btn:Done') is a tap on the phone (e.g. a state row opens its sheet) and the matching row on desktop; "click" lists the taps.
// Add a number = add one entry to SPECS below (route / tabs / readers). Readers: tile(re), delta(re), rx(re), before(re).
// Group letters for --only: O Overview, S Sales, P P&L, A Ads, I Inventory, L Logistics, C Customer Intelligence, U Customer Support.
import { chromium } from 'playwright'
import fs from 'node:fs'

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const MATCH = arg('match', ''), PORT = arg('port', '5380'), WORKERS = +arg('workers', 4), ONLY = arg('only', ''), OUT = arg('out', ''), JSON_OUT = arg('json', '')

// ---- text helpers -------------------------------------------------------------------------------------------------------------------
const norm = s => String(s).replace(/[\u00a0\u202f\u2009]/g, ' ')
const toks = t => norm(t).split(/[\t\n]+/).map(s => s.trim()).filter(Boolean)
const VAL = /^[−+-]?₹?\s?[−-]?[\d][\d,]*(\.\d+)?\s?(Cr|L|K)?\s?(%|x|×|d|m|h|pts?)?(\s.*)?$/
const ARROW = /^[▲▼]/
const SKIP = /^i$|^⋯$/
// value shown under / beside a label (tile): label token, then the first value-looking token within 6 tokens
const tile = (re, nth = 0) => t => {
  const a = toks(t); let seen = -1
  for (let i = 0; i < a.length; i++) if (re.test(a[i]) && ++seen === nth) {
    for (let j = i + 1; j < Math.min(i + 7, a.length); j++) { if (SKIP.test(a[j])) continue; if (VAL.test(a[j]) || a[j] === '—') return a[j] }
    return null
  }
  return null
}
// change shown with the tile: first ▲/▼ (or a dash) after the value, before the next tile label
const delta = (re, nth = 0) => t => {
  const a = toks(t); let seen = -1
  for (let i = 0; i < a.length; i++) if (re.test(a[i]) && ++seen === nth) {
    let sawVal = false
    for (let j = i + 1; j < Math.min(i + 9, a.length); j++) {
      if (SKIP.test(a[j])) continue
      if (!sawVal && (VAL.test(a[j]) || a[j] === '—')) { sawVal = true; continue }
      if (sawVal) {
        if (ARROW.test(a[j])) return a[j].match(/^[▲▼]\s?[\d.,]+\s?(%|pts?)?/)?.[0] || a[j]
        if (a[j] === '—') return '—'
        if (/^[A-Z][A-Z0-9 %/·().&-]{3,}$/.test(a[j])) return '—'
      }
    }
    return null
  }
  return null
}
// capture group 1 of a regex over the whole text (newlines kept; narrow no-break spaces turned into spaces)
const rx = re => t => { const m = norm(t).match(re); return m ? m[1] : null }
// value that sits just before a label ("2,42,374 / TOTAL SHIPMENTS")
const before = re => t => { const a = toks(t); for (let i = 1; i < a.length; i++) if (re.test(a[i])) return a[i - 1]; return null }

function parse(s) {
  if (s == null) return null
  const x = norm(s).trim()
  if (!x || /^—|^n\/a/i.test(x)) return null
  const m = x.match(/^([▲▼−+-])?\s*₹?\s*([−-])?\s*([\d,]*\.?\d+)\s*(Cr|L|K)?/)
  if (!m) return null
  let v = parseFloat(m[3].replace(/,/g, ''))
  if (m[4] === 'Cr') v *= 1e7; else if (m[4] === 'L') v *= 1e5; else if (m[4] === 'K') v *= 1e3
  if (m[1] === '▼' || m[1] === '−' || m[1] === '-' || m[2]) v = -v
  return v
}
const same = (a, b) => Math.abs(a - b) <= Math.max(0.0075 * Math.max(Math.abs(a), Math.abs(b)), 0.06)

// ---- the numbers ---------------------------------------------------------------------------------------------------------------------
// d / p = { route, tabs: [text to click, in order], click: [phone-only taps (drill-down)] }; dr / pr = desktop / phone reader
const T = (route, tabs = [], click = []) => ({ route, tabs, click })
const MONEY = '₹[\\d.,]+ ?(?:Cr|L|K)'
const SPECS = [
  // Overview
  { g: 'O', page: 'Overview', metric: 'Gross revenue', d: T('overview'), p: T('overview'), dr: tile(/^GROSS REVENUE INCL\. GST$/), pr: tile(/^GROSS REVENUE$/) },
  { g: 'O', page: 'Overview', metric: 'Net revenue', d: T('overview'), p: T('overview'), dr: tile(/^NET REVENUE$/), pr: tile(/^NET REV$/) },
  { g: 'O', page: 'Overview', metric: 'Return % (value)', d: T('overview'), p: T('overview'), dr: tile(/^EXPECTED RETURN %$/), pr: tile(/^RETURN %$/) },
  { g: 'O', page: 'Overview', metric: 'Return % (change)', d: T('overview'), p: T('overview'), dr: delta(/^EXPECTED RETURN %$/), pr: delta(/^RETURN %$/) },
  { g: 'O', page: 'Overview', metric: 'Orders (change)', d: T('overview'), p: T('overview'), dr: delta(/^ORDERS$/), pr: delta(/^ORDERS$/) },
  { g: 'O', page: 'Overview > Marketing card', metric: 'Ad spend', d: T('overview'), p: T('overview'), dr: tile(/^AD SPEND$/), pr: tile(/^AD SPEND$/) },
  { g: 'O', page: 'Overview > Logistics', metric: 'Forward shipments (Delivery health)', d: T('overview'), p: T('overview'), dr: rx(/whole business · ([\d,]+) shipments/), pr: before(/^TOTAL SHIPMENTS$/) },
  { g: 'O', page: 'Overview > Logistics', metric: 'RTO % (Delivery health)', d: T('overview'), p: T('overview'), dr: rx(/\nRTO %\n([\d.]+%)/), pr: rx(/\nRTO\n([\d.]+%)/) },
  { g: 'O', page: 'Overview > Top states (drill-down: Maharashtra)', metric: 'Maharashtra revenue', d: T('overview'), p: T('overview', [], ['Maharashtra']), dr: rx(new RegExp(`Maharashtra[\\t\\n ]+(${MONEY})`)), pr: rx(new RegExp(`Maharashtra[\\t\\n ]+(${MONEY})`)) },
  { g: 'O', page: 'Overview > Logistics', metric: 'First attempt %', d: T('overview'), p: T('overview'), dr: tile(/^FIRST ATTEMPT$/), pr: tile(/^FIRST ATTEMPT$/) },
  { g: 'O', page: 'Overview > Logistics', metric: 'NDR %', d: T('overview'), p: T('overview'), dr: tile(/^NDR$/), pr: tile(/^NDR$/) },
  { g: 'O', page: 'Overview > Logistics', metric: 'Delivered %', d: T('overview'), p: T('overview'), dr: rx(/\n([\d.]+%)\ndelivered ·/), pr: rx(/\n([\d.]+%)\nDelivered\n/) },
  // Sales
  { g: 'S', page: 'Sales > Overall', metric: 'Gross revenue', d: T('sales/all'), p: T('sales/all'), dr: tile(/^GROSS REVENUE INCL\. GST$/), pr: tile(/^GROSS REV$/) },
  { g: 'S', page: 'Sales > Overall', metric: 'Return % (value)', d: T('sales/all'), p: T('sales/all'), dr: tile(/^EXPECTED RETURN %$/), pr: tile(/^(EXP\. RETURN|RETURNS?( %)?)$/) },
  { g: 'S', page: 'Sales > Overall', metric: 'Return % (change)', d: T('sales/all'), p: T('sales/all'), dr: delta(/^EXPECTED RETURN %$/), pr: delta(/^(EXP\. RETURN|RETURNS?( %)?)$/) },
  { g: 'S', page: 'Sales > D2C', metric: 'Net revenue (change)', d: T('sales/shopify'), p: T('sales/shopify'), dr: delta(/^NET REVENUE$/), pr: delta(/^NET REV$/) },
  { g: 'S', page: 'Sales > D2C', metric: 'Return % (change)', d: T('sales/shopify'), p: T('sales/shopify'), dr: delta(/^EXPECTED RETURN %$/), pr: delta(/^(EXP\. RETURN|RETURNS)$/) },
  { g: 'S', page: 'Sales > D2C > Mobility (sub-tab)', metric: 'Gross revenue (change)', d: T('sales/shopify/mobility'), p: T('sales/shopify/mobility'), dr: delta(/^D2C · GROSS REVENUE INCL\. GST$/), pr: delta(/^GROSS REV$/) },
  { g: 'S', page: 'Sales > D2C (drill-down: state Maharashtra)', metric: 'Maharashtra revenue', d: T('sales/shopify'), p: T('sales/shopify', [], ['Maharashtra']), dr: rx(new RegExp(`\\nMaharashtra\\n(${MONEY})`)), pr: rx(new RegExp(`\\n(?:1\\. )?Maharashtra\\n(${MONEY})`)) },
  { g: 'S', page: 'Sales > Amazon > Seller Central (sub-tab)', metric: 'Net revenue', d: T('sales/amazon/seller_central'), p: T('sales/amazon/seller_central'), dr: tile(/^NET REVENUE$/), pr: tile(/^NET REV$/) },
  { g: 'S', page: 'Sales > Amazon > Vendor Central (sub-tab)', metric: 'Return %', d: T('sales/amazon/vendor_central'), p: T('sales/amazon/vendor_central'), dr: tile(/^RETURN %$/), pr: tile(/^(RETURNS?( %)?|EXP\. RETURN)$/) },
  { g: 'S', page: 'Sales > Flipkart', metric: 'Net revenue (change)', d: T('sales/flipkart'), p: T('sales/flipkart'), dr: delta(/^NET REVENUE$/), pr: delta(/^NET REV$/) },
  { g: 'S', page: 'Sales > Offline > Stockist (sub-tab)', metric: 'Credit notes ex GST (tile)', d: T('sales/offline', ['Stockist']), p: T('sales/offline', ['Stockist']), dr: tile(/^CREDIT NOTES \(EX GST\)$/), pr: tile(/^CREDIT NOTES( \(EX GST\))?( %)?$/) },
  { g: 'S', page: 'Sales > Offline > Stockist (sub-tab)', metric: 'Return % (tile)', d: T('sales/offline', ['Stockist']), p: T('sales/offline', ['Stockist']), dr: tile(/^RETURN %$/), pr: tile(/^RETURN %$/) },
  { g: 'S', page: 'Sales > Blinkit', metric: 'Orders (change)', d: T('sales/blinkit'), p: T('sales/blinkit'), dr: delta(/^ORDERS$/), pr: delta(/^ORDERS$/) },
  { g: 'S', page: 'Sales > D2C > Return analysis', metric: 'Total return % booked so far (value)', d: T('sales/shopify/return_analysis'), p: T('sales/shopify/return_analysis'), dr: tile(/^TOTAL RETURN % · BOOKED SO FAR$/), pr: tile(/^RETURN %$/) },
  { g: 'S', page: 'Sales > D2C > Return analysis', metric: 'Total return % (change, points)', d: T('sales/shopify/return_analysis'), p: T('sales/shopify/return_analysis'), dr: delta(/^TOTAL RETURN % · BOOKED SO FAR$/), pr: delta(/^RETURN %$/) },
  { g: 'S', page: 'Sales > D2C > Return analysis', metric: 'Cancel %', d: T('sales/shopify/return_analysis'), p: T('sales/shopify/return_analysis'), dr: tile(/^CANCEL %$/), pr: tile(/^CANCEL %$/) },
  { g: 'S', page: 'Sales > D2C > Return analysis', metric: 'RTO %', d: T('sales/shopify/return_analysis'), p: T('sales/shopify/return_analysis'), dr: tile(/^RTO %$/), pr: tile(/^RTO %$/) },
  { g: 'S', page: 'Sales > D2C > Return analysis (drill-down: product row)', metric: 'Orthotics Posture Corrector total return %', d: T('sales/shopify/return_analysis'), p: T('sales/shopify/return_analysis'), dr: rx(/Orthotics Posture Corrector\t[\d,]+\t₹[^\t]+\t[\d.]+%\t[\d.]+%\t[\d.]+%\t([\d.]+%)/), pr: rx(/Orthotics Posture Corrector\nOrthotics · ([\d.]+%) of gross rev/) },
  // P&L
  { g: 'P', page: 'P&L > D2C', metric: 'Net revenue', d: T('pnl/shopify'), p: T('pnl/shopify'), dr: tile(/^NET REVENUE$/), pr: tile(/^NET REV$/) },
  { g: 'P', page: 'P&L > D2C', metric: 'Return % (change, points)', d: T('pnl/shopify'), p: T('pnl/shopify'), dr: delta(/^EXPECTED RETURN %$/), pr: delta(/^EXP\. RETURN$/) },
  { g: 'P', page: 'P&L > D2C', metric: 'CM1 (rupees)', d: T('pnl/shopify'), p: T('pnl/shopify'), dr: rx(new RegExp(`\\nCM1\\ni\\n[\\d.\\-]+%\\n[^\\n]*\\n(${MONEY})`)), pr: tile(/^CM1$/) },
  { g: 'P', page: 'P&L > Overall', metric: 'Return % (value)', d: T('pnl/all'), p: T('pnl/all'), dr: tile(/^EXPECTED RETURN %$/), pr: tile(/^EXP\. RETURN$/) },
  { g: 'P', page: 'P&L > Overall', metric: 'CM1 shown at all', d: T('pnl/all'), p: T('pnl/all'), dr: tile(/^CM1$/), pr: rx(new RegExp(`\\nCM1\\n${MONEY}\\s?([\\d.]+%)`)) },
  { g: 'P', page: 'P&L > Offline', metric: 'Credit notes (ex GST, rupees)', d: T('pnl/offline'), p: T('pnl/offline'), dr: tile(/^CREDIT NOTES$/), pr: tile(/^CREDIT NOTES$/) },
  { g: 'P', page: 'P&L > Amazon > Vendor Central (sub-tab)', metric: 'Gross revenue', d: T('pnl/amazon', ['Vendor Central']), p: T('pnl/amazon', ['Vendor Central']), dr: tile(/^GROSS REVENUE · INCL\. GST$/), pr: tile(/^GROSS$/) },
  { g: 'P', page: 'P&L > D2C (drill-down: product row)', metric: 'Cloud Comfort Arch Support Slippers revenue', d: T('pnl/shopify'), p: T('pnl/shopify', [], ['Cloud Comfort Arch Support Slippers']), dr: rx(new RegExp(`Cloud Comfort Arch Support Slippers[\\t\\n ]+(${MONEY})`)), pr: rx(new RegExp(`Cloud Comfort Arch Support Slippers[\\t\\n ]+(${MONEY})`)) },
  // Ads
  { g: 'P', page: 'P&L > Amazon > Seller Central (sub-tab)', metric: 'Expected return % (value)', d: T('pnl/amazon', ['Seller Central']), p: T('pnl/amazon', ['Seller Central']), dr: tile(/^EXPECTED RETURN %$/), pr: tile(/^EXP\. RETURN$/) },
  { g: 'P', page: 'P&L > Amazon > Seller Central (sub-tab)', metric: 'Expected return % (change, points)', d: T('pnl/amazon', ['Seller Central']), p: T('pnl/amazon', ['Seller Central']), dr: delta(/^EXPECTED RETURN %$/), pr: delta(/^EXP\. RETURN$/) },
  { g: 'P', page: 'P&L > Offline > Stockist (sub-tab)', metric: 'Credit notes (ex GST, rupees)', d: T('pnl/offline', ['Stockist']), p: T('pnl/offline', ['Stockist']), dr: tile(/^CREDIT NOTES$/), pr: tile(/^CREDIT NOTES$/) },
  { g: 'P', page: 'P&L > Offline > Stockist (sub-tab)', metric: 'Return % (value)', d: T('pnl/offline', ['Stockist']), p: T('pnl/offline', ['Stockist']), dr: tile(/^RETURN %$/), pr: tile(/^RETURN %$/) },
  { g: 'P', page: 'P&L > Overall', metric: 'Net revenue', d: T('pnl/all'), p: T('pnl/all'), dr: tile(/^NET REVENUE$/), pr: tile(/^NET REV$/) },
  { g: 'A', page: 'Ads > Overall', metric: 'Orders (change)', d: T('ads'), p: T('ads'), dr: delta(/^ORDERS$/), pr: delta(/^ORDERS$/) },
  { g: 'A', page: 'Ads > Amazon (channel tab)', metric: 'Orders', d: T('ads/Amazon'), p: T('ads/Amazon'), dr: tile(/^ORDERS$/), pr: tile(/^ORDERS$/) },
  { g: 'A', page: 'Ads > Amazon (channel tab)', metric: 'Breakeven ROAS', d: T('ads/Amazon'), p: T('ads/Amazon'), dr: rx(/BE ([\d.]+)x/), pr: rx(/[Bb]reakeven(?: ROAS)?\s*\n?([\d.]+)x/) },
  { g: 'A', page: 'Ads > Overall', metric: 'Orders', d: T('ads'), p: T('ads'), dr: tile(/^ORDERS$/), pr: tile(/^ORDERS$/) },
  { g: 'A', page: 'Ads > Overall', metric: 'Cost / order', d: T('ads'), p: T('ads'), dr: tile(/^COST \/ ORDER$/), pr: tile(/^COST \/ ORDER$/) },
  { g: 'A', page: 'Ads > Overall', metric: 'ROAS', d: T('ads'), p: T('ads'), dr: tile(/^ROAS$/), pr: tile(/^ROAS$/) },
  { g: 'A', page: 'Ads > Overall', metric: 'Watchlist: Spending at a loss (products)', d: T('ads'), p: T('ads'), dr: rx(/Spending at a loss\s+ROAS below P&L breakeven\s+(\d+) products/), pr: rx(/Spending at a loss\n[^\n]*\n(\d+)\n/) },
  { g: 'A', page: 'Ads > D2C (channel tab)', metric: 'Ad spend', d: T('ads/D2C'), p: T('ads/D2C'), dr: tile(/^D2C AD SPEND \(META \+ GOOGLE\)$/), pr: tile(/^SPEND$/) },
  { g: 'A', page: 'Ads > D2C (channel tab)', metric: 'Breakeven ROAS', d: T('ads/D2C'), p: T('ads/D2C'), dr: rx(/BE ([\d.]+)x/), pr: rx(/[Bb]reakeven(?: ROAS)?\s*\n?([\d.]+)x/) },
  { g: 'A', page: 'Ads > Amazon (channel tab)', metric: 'Cost / order', d: T('ads/Amazon'), p: T('ads/Amazon'), dr: tile(/^COST \/ ORDER$/), pr: tile(/^COST \/ ORDER$/) },
  { g: 'A', page: 'Ads > D2C (drill-down: watchlist rule)', metric: 'Spending at a loss (products)', d: T('ads/D2C'), p: T('ads/D2C', [], ['Spending at a loss']), dr: rx(/Spending at a loss\s+ROAS below P&L breakeven\s+(\d+) products/), pr: rx(/Spending at a loss\n(\d+) products/) },
  // Inventory
  { g: 'I', page: 'Inventory > Health', metric: 'Total inventory (units)', d: T('inventory/inventory_health'), p: T('inventory/inventory_health'), dr: tile(/^TOTAL INVENTORY$/), pr: rx(/TOTAL INVENTORY\ni\n([\d.,]+ ?L)\s?units/) },
  { g: 'I', page: 'Inventory > Health', metric: 'Days of inventory', d: T('inventory/inventory_health'), p: T('inventory/inventory_health'), dr: tile(/^DAYS OF INVENTORY$/), pr: rx(/DAYS OF INVENTORY\n(\d+) days/) },
  { g: 'I', page: 'Inventory > Health', metric: 'Ready-to-ship cover (days)', d: T('inventory/inventory_health'), p: T('inventory/inventory_health'), dr: tile(/^READY-TO-SHIP COVER$/), pr: rx(/READY-TO-SHIP COVER\n(?:i\n)?(\d+)/) },
  { g: 'I', page: 'Inventory > Health', metric: 'Website vs warehouse: live with no / critical stock (SKUs)', d: T('inventory/inventory_health'), p: T('inventory/inventory_health'), dr: rx(/\n(\d+) SKUs · top 5 by avg sale/), pr: rx(/Live on the website with no or critical stock\nTop 5 of (\d+) SKUs/) },
  { g: 'I', page: 'Inventory > Health (drill-down: PNQ warehouse)', metric: 'PNQ allocation %', d: T('inventory/inventory_health'), p: T('inventory/inventory_health', [], ['PNQ']), dr: rx(/\nPNQ\n[^\n]*\nDOI\n[^\n]*\n[^\n]*\n[^\n]*\nAvg sale\n[^\n]*\nAllocation\n(\d+%)/), pr: rx(/\nALLOCATION\n(\d+%)/) },
  { g: 'I', page: 'Inventory > Sales & allocation', metric: 'Momentum', d: T('inventory/sales_allocation'), p: T('inventory/sales_allocation'), dr: tile(/^MOMENTUM$/), pr: tile(/^MOMENTUM$/) },
  { g: 'I', page: 'Inventory > Sales & allocation', metric: 'Fill rate', d: T('inventory/sales_allocation'), p: T('inventory/sales_allocation'), dr: tile(/^FILL RATE$/), pr: tile(/^FILL RATE$/) },
  { g: 'I', page: 'Inventory > Sales & allocation', metric: 'B2C share of units', d: T('inventory/sales_allocation'), p: T('inventory/sales_allocation'), dr: rx(/\nB2C\n([\d.]+%)/), pr: rx(/SALES MIX\n([\d.]+%) B2C/) },
  { g: 'I', page: 'Inventory > Sales & allocation (drill-down: PNQ row)', metric: 'PNQ shipped units', d: T('inventory/sales_allocation'), p: T('inventory/sales_allocation', [], ['PNQ']), dr: rx(/\nShipped\t([\d,]+)/), pr: rx(/PNQ\n[\d,]+ \/ ([\d,]+)/) },
  // Logistics
  { g: 'L', page: 'Logistics > Performance (Forward)', metric: 'RTO %', d: T('logistics/performance_analytics'), p: T('logistics/performance_analytics'), dr: tile(/^RTO %$/), pr: tile(/^RTO %$/) },
  { g: 'L', page: 'Logistics > Performance (Forward)', metric: 'FASR % (change of the rate)', d: T('logistics/performance_analytics'), p: T('logistics/performance_analytics'), dr: delta(/^FASR % \(OF ATT\.\)$/), pr: delta(/^FASR$/) },
  { g: 'L', page: 'Logistics > Performance (Forward)', metric: 'RASR % (change of the rate)', d: T('logistics/performance_analytics'), p: T('logistics/performance_analytics'), dr: delta(/^RASR % \(OF ATT\.\)$/), pr: delta(/^RASR$/) },
  { g: 'L', page: 'Logistics > Performance > Reverse (sub-tab)', metric: 'Failed pickup %', d: T('logistics/performance_analytics', ['Reverse']), p: T('logistics/performance_analytics', [], ['btn:Filters', 'btn:Reverse', 'btn:Done']), dr: tile(/^FAILED PICKUP %$/), pr: tile(/^FAILED PICKUP %$/) },
  { g: 'L', page: 'Logistics > Performance > Reverse (sub-tab)', metric: 'FASR % (change of the rate)', d: T('logistics/performance_analytics', ['Reverse']), p: T('logistics/performance_analytics', [], ['btn:Filters', 'btn:Reverse', 'btn:Done']), dr: delta(/^FASR % \(OF ATT\.\)$/), pr: delta(/^FASR$/) },
  { g: 'L', page: 'Logistics > Performance > Reverse (sub-tab)', metric: 'RASR % (change of the rate)', d: T('logistics/performance_analytics', ['Reverse']), p: T('logistics/performance_analytics', [], ['btn:Filters', 'btn:Reverse', 'btn:Done']), dr: delta(/^RASR % \(OF ATT\.\)$/), pr: delta(/^RASR$/) },
  { g: 'L', page: 'Logistics > Performance (drill-down: courier Bluedart)', metric: 'Bluedart RTO %', d: T('logistics/performance_analytics'), p: T('logistics/performance_analytics', [], ['Bluedart']), dr: rx(/\nBluedart\n\t?[\d.]+%\t[\d,]+\t[\d.]+%\t([\d.]+%)/), pr: rx(/Bluedart\n[\d,]+ · del [\d.]+% · RTO ([\d.]+)%/) },
  { g: 'L', page: 'Logistics > Cost > Overview', metric: 'Total logistics cost', d: T('logistics/cost_analytics'), p: T('logistics/cost_analytics'), dr: tile(/^TOTAL LOGISTICS COST$/), pr: tile(/^TOTAL LOGISTICS COST$/) },
  { g: 'L', page: 'Logistics > Cost > Overview', metric: 'Logistics % of value', d: T('logistics/cost_analytics'), p: T('logistics/cost_analytics'), dr: rx(/LOGISTICS % OF VALUE\s*\n?i?\n([\d.]+%)/), pr: rx(/% OF VALUE\n([\d.]+%)/) },
  { g: 'L', page: 'Logistics > Cost > B2C (sub-tab)', metric: 'B2C cost (change vs previous month)', d: T('logistics/cost_analytics', ['B2C']), p: T('logistics/cost_analytics', ['B2C']), dr: delta(/^B2C COURIER COST$/), pr: delta(/^B2C COST$/) },
  { g: 'L', page: 'Logistics > Cost > B2C (drill-down: Bluedart)', metric: 'Bluedart cost', d: T('logistics/cost_analytics', ['B2C']), p: T('logistics/cost_analytics', ['B2C'], ['Bluedart']), dr: rx(new RegExp(`\\nBluedart[^\\n]*\\n?\\t?[^\\n]*?(${MONEY})`)), pr: rx(new RegExp(`Bluedart\\n[^\\n]*\\n(${MONEY})`)) },
  // Customer Intelligence
  { g: 'C', page: 'Customer > Overview', metric: 'Customers', d: T('customer'), p: T('customer'), dr: tile(/^CUSTOMERS$/), pr: tile(/^CUSTOMERS$/) },
  { g: 'C', page: 'Customer > Overview', metric: 'Repeat revenue % (change, points)', d: T('customer'), p: T('customer'), dr: delta(/^REPEAT REVENUE$/), pr: delta(/^REPEAT REV %$/) },
  { g: 'C', page: 'Customer > Overview', metric: 'CAC', d: T('customer'), p: T('customer'), dr: tile(/^CAC$/), pr: tile(/^CAC$/) },
  { g: 'C', page: 'Customer > Segments & RFM (sub-tab)', metric: 'Revenue, last 12 months (value)', d: T('customer', ['Segments & RFM']), p: T('customer', ['Segments & RFM']), dr: tile(/^REVENUE, LAST 12 MONTHS$/), pr: tile(/^(LIFETIME REVENUE|REVENUE, LAST 12 MONTHS|REVENUE, 12 MO)$/) },
  { g: 'C', page: 'Customer > Segments & RFM (sub-tab)', metric: 'Win-back customers', d: T('customer', ['Segments & RFM']), p: T('customer', ['Segments & RFM']), dr: tile(/^WIN-BACK CUSTOMERS$/), pr: tile(/^WIN-BACK( CUSTOMERS)?$/) },
  { g: 'C', page: 'Customer > Segments & RFM (drill-down: Hibernating)', metric: 'Hibernating customers', d: T('customer', ['Segments & RFM']), p: T('customer', ['Segments & RFM'], ['Hibernating']), dr: rx(/\nHibernating\n(?:i\n)?([\d.]+ L)\n/), pr: rx(/Hibernating\n([\d,]+) customers/) },
  // Support
  { g: 'U', page: 'Customer > Support > Overview', metric: 'Tickets (interactions) per day', d: T('customer-support'), p: T('customer-support'), dr: tile(/^TICKETS PER DAY$/), pr: tile(/^INTERACTIONS$/) },
  { g: 'U', page: 'Customer > Support > Overview', metric: 'Avg resolution time', d: T('customer-support'), p: T('customer-support'), dr: tile(/^AVG RESOLUTION TIME$/), pr: tile(/^AVG RESOLUTION( TIME)?$/) },
  { g: 'U', page: 'Customer > Support > Overview', metric: 'Callers answered', d: T('customer-support'), p: T('customer-support'), dr: tile(/^CALLERS ANSWERED$/), pr: rx(/Unique answered\n[\d,]+\n([\d.]+%)/) },
  { g: 'U', page: 'Customer > Support > Overview', metric: 'First response (chat)', d: T('customer-support'), p: T('customer-support'), dr: tile(/^FIRST RESPONSE$/), pr: tile(/^(CHAT AGENT FRT|FIRST RESPONSE)$/) },
  { g: 'U', page: 'Customer > Support > Agent leaderboard (drill-down: agent row)', metric: 'Surajit Sarkar interactions', d: T('customer-support'), p: T('customer-support'), dr: rx(/Surajit Sarkar\t?\n[^\n]*\n([\d,]+)\n/), pr: rx(/Surajit Sarkar\nSocial media\n([\d,]+)\n/) },
  { g: 'U', page: 'Customer > Support > Agent leaderboard (drill-down: agent row)', metric: 'Surajit Sarkar first response (FRT)', d: T('customer-support'), p: T('customer-support'), dr: rx(/Surajit Sarkar\t?\n[^\n]*\n[\d,]+\n\t?([\d.]+m)\t/), pr: rx(/Surajit Sarkar\nSocial media\n[\d,]+\nFRT ([\d.]+m)/) },
  { g: 'U', page: 'Customer > Support > Pending (sub-tab)', metric: 'Pending > 8 days (tickets)', d: T('customer-support', ['Pending']), p: T('customer-support'), dr: rx(/Pending > 8 days\n(?:i\n)?([\d,]+)\n/), pr: rx(/Pending > 8 days\n[^\n]*\n([\d,]+)\n/) },
]

// ---- browser -------------------------------------------------------------------------------------------------------------------------
const browser = await chromium.launch()
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function settle(page, min = 4000) {
  let last = '', same2 = 0; const t0 = Date.now()
  while (Date.now() - t0 < 60000) {
    await sleep(1500)
    const s = await page.evaluate(() => document.body.innerText.length + '|' + /Loading/.test(document.body.innerText))
    same2 = s === last ? same2 + 1 : 0; last = s
    if (same2 >= 3 && Date.now() - t0 > min && !/true$/.test(s)) break
  }
}
async function clickText(page, t, textOnly = false) {
  if (t.startsWith('btn:')) { const l = page.getByRole('button', { name: t.slice(4), exact: true }); const n = await l.count(); for (let i = 0; i < n; i++) if (await l.nth(i).isVisible()) { await l.nth(i).click({ timeout: 5000 }).catch(() => {}); return true } return false }
  for (const l of textOnly ? [page.getByText(t, { exact: true })] : [page.getByRole('tab', { name: t, exact: true }), page.getByRole('button', { name: t, exact: true }), page.getByText(t, { exact: true })]) {
    const n = await l.count()
    for (let i = 0; i < n; i++) if (await l.nth(i).isVisible()) { await l.nth(i).scrollIntoViewIfNeeded().catch(() => {}); await l.nth(i).click({ timeout: 5000 }).catch(() => {}); return true }
  }
  return false
}
async function read(kind, loc) {
  const small = kind === 'phone'
  const ctx = await browser.newContext({ viewport: small ? { width: 390, height: 844 } : { width: 1366, height: 900 }, isMobile: small, hasTouch: small })
  await ctx.route(/supabase\.co|127\.0\.0\.1:1\//, r => r.abort())
  await ctx.addInitScript(() => { localStorage.setItem('nav.sidebar', JSON.stringify({ w: 240, collapsed: false })) })
  const page = await ctx.newPage()
  await page.clock.install({ time: new Date('2026-12-12T10:00:00+05:30') })
  let text = '', note = ''
  try {
    await page.goto(`http://127.0.0.1:${PORT}/${loc.route}?as=admin`, { waitUntil: 'domcontentloaded', timeout: 90000 })
    await settle(page)
    for (const t of loc.tabs) { if (!(await clickText(page, t))) note += `tab "${t}" not found; `; await settle(page, 3000) }
    if (small) for (const t of loc.click) { if (!(await clickText(page, t, true))) note += `tap "${t}" not found; `; await sleep(1500) }
    text = await page.evaluate(() => document.body.innerText)
  } catch (e) { note += String(e.message).slice(0, 80) }
  await ctx.close()
  return { text, note }
}

const key = (k, l) => `${k}|${l.route}|${l.tabs.join('>')}|${l.click.join('>')}`
const specs = SPECS.filter(s => (!ONLY || ONLY.split(',').includes(s.g)) && (!MATCH || new RegExp(MATCH, 'i').test(`${s.page} ${s.metric}`)))
const jobs = new Map()
for (const s of specs) for (const [k, l] of [['desktop', s.d], ['phone', s.p]]) { const kk = key(k, l); if (!jobs.has(kk)) jobs.set(kk, { k, l, res: null }) }
const list = [...jobs.values()]
let qi = 0
await Promise.all(Array.from({ length: WORKERS }, async () => {
  while (qi < list.length) { const j = list[qi++]; j.res = await read(j.k, j.l); process.stderr.write(`read ${j.k} ${j.l.route} ${j.l.tabs.join('>')} ${j.l.click.join('>')}\n`) }
}))
await browser.close()

const rows = []
for (const s of specs) {
  const D = jobs.get(key('desktop', s.d)).res, P = jobs.get(key('phone', s.p)).res
  let dv = null, pv = null
  try { dv = s.dr(D.text) } catch { /* reader failed */ }
  try { pv = s.pr(P.text) } catch { /* reader failed */ }
  const dn = parse(dv), pn = parse(pv)
  let result
  if (dv == null) result = 'desktop not read'
  else if (pv == null) result = 'not shown on phone'
  else if (dn == null && pn == null) result = 'match'
  else if (dn == null || pn == null) result = 'MISMATCH'
  else result = same(dn, pn) ? 'match' : 'MISMATCH'
  rows.push({ section: s.g, page: s.page, metric: s.metric, desktop: dv ?? '(not found)', phone: pv ?? '(not shown)', result, note: [D.note, P.note].filter(Boolean).join(' ') })
}
const md = ['| # | Page | Metric | Desktop | Phone | Result |', '|---|---|---|---|---|---|', ...rows.map((r, i) => `| ${i + 1} | ${r.page} | ${r.metric} | ${r.desktop} | ${r.phone} | ${r.result} |`)].join('\n')
console.log(md)
console.log(`\n${rows.filter(r => r.result === 'match').length} match, ${rows.filter(r => r.result === 'MISMATCH').length} mismatch, ${rows.filter(r => /not shown/.test(r.result)).length} not shown on phone, ${rows.filter(r => r.result === 'desktop not read').length} reader failed on desktop (fix the reader)`)
if (OUT) fs.writeFileSync(OUT, md + '\n')
if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify(rows, null, 1))
