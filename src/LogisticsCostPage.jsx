import { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback, Children } from 'react'
import { rsTotalCol } from './shell/rupees.js'
import CapView from './shell/CapView.jsx'
import { C as BASE_C, fmt, fmtUnit, fmtRate, fmtN, fmtBig, exportCSV, COURIER_COLORS, COURIER_LOGOS } from './utils.js'
import LoadingOverlay from './LoadingOverlay.jsx'
import { MSkeletonStack } from './shell/Skeleton.jsx'
import { Seg } from './shell/Seg.jsx'
import { useBreakpoint } from './responsive/useBreakpoint.js'
import MonthRangePicker from './responsive/MonthRangePicker.jsx'
import BottomSheet from './responsive/BottomSheet.jsx'
import CostFilterSheet from './logistics/mobile/CostFilters.jsx'
import { costFilterCount, costHasFilters, costStripItems, costRemove, costClear } from './logistics/mobile/costFilterState.js'
import { monthsLabel } from './responsive/monthRange.js'
import CostOverviewMobile from './logistics/mobile/CostOverviewMobile.jsx'
import { overviewHeadDelta, ftlMonthRows, ftlHeadDelta, tplHeadDelta } from './logistics/mobile/costMobileData.js'
import CostB2CMobile from './logistics/mobile/CostB2CMobile.jsx'
import CostFtlMobile from './logistics/mobile/CostFtlMobile.jsx'
import Cost3plMobile from './logistics/mobile/Cost3plMobile.jsx'
import { SERIES, TOTAL_NEUTRAL, BAR_ONE, BAR_ONE_HOVER, LINE_ONE, LINE_TWO, LINE_MORE, isDesktopNL } from './shell/seriesPalette.js'
import SectionHeading from './shell/SectionHeading.jsx'
import { plainTitle } from './shell/plainTitle.js'
import FilterDrawer from './shell/FilterDrawer.jsx'
import { useInlineFlyout } from './shell/filterKit.js'
import { COST_V2_CSS, COST_COLORS, V2_SER, V2_MODE, V2_OVS, V2_DRIFT } from './logistics/costV2/costV2Css.js'
import { PNL_V2_CSS } from './pnl/desktop/PnLFrameV2.jsx'
import { COST_RULES } from './logistics/costV2/costInsightRules.js'
import { normalizeLocation } from '../scripts/b2b-locations.mjs'
import { ovB2cLines, ovFtlLines, ftlTrendLines, ftlTransTrendLines, ftlRateLines, ftlVehicleLines, ftlLaneLines, ftlTypeLines, ftlSpreadLines, ftlInvoiceLines, makeDedupe, percentile, upTo, ovChange, driftOf, trendLines, slabDetailLines, recoverLines, tplPartnerLines, tplSiteLines, tplTrendLines, tplRateLines, tplVolumeLines, tplWhTrendLines, courierLines, slabLines, zoneLines, legLines, driftLines, lflLines, overviewLines, freightLines, tplLines } from './logistics/costV2/costInsights.js'
import { niceTicks } from './logistics/costV2/costTicks.js'
import { vehicleDisplayLabel, mergeOtherVehicles } from './logistics/costV2/vehicleType.js'
import { VehicleName, VehicleBars } from './logistics/costV2/VehicleBits.jsx'
import { chartRowsTopN } from './shell/topNOther.js'
import { lastFullMonth, isPartialMonth, fullMonthsOnly } from './logistics/costV2/costPartial.js'
import { buildCostActions } from './logistics/costV2/costActionRules.js'
import { ACTION_LOGISTICS_COST } from './config/metricTargets.js'
import ActionList from './actions/ActionCard.jsx'
import { usePublishActions } from './actions/useActions.js'
import { partialMonthAreas } from './logistics/costV2/costHatch.js'
import { FlatBar, CostHeadline, CostSay, CostCallout, CostPartnerTable, CostSkeleton, CostError, CostStrip } from './logistics/costV2/CostV2Bits.jsx'
import { authFetch } from './authFetch.js'
import { CnEntryCard } from './cn/CnReceivedMobile.jsx'
import {
  Card, Badge, DataTable, ChartTooltip,
  BarChart, Bar, Line, LineChart, ComposedChart, AreaChart, Area, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, LabelList, PieChart, Pie, ResponsiveContainer, Cell, chartLegendProps, BarGradient } from './components.jsx'

// Page-local palette. Identical to the shared one except for `t3`, the secondary grey used
// by card titles, sub-lines, section notes and slicer labels.
//
// The shared #94939F measures 3.03:1 on a white card, which fails WCAG AA for normal-size
// text — at the 9.5-11px these labels run at, they were genuinely hard to read. #75747F is
// 4.60:1, so it passes AA while staying clearly secondary to t2 (7.90:1): a step darker,
// not a promotion to body text. Same cool, slightly blue-leaning hue family, so it still
// reads as part of the palette.
//
// Shadowed here rather than changed in utils.js because that token has ~383 uses across
// every tab, and this change was scoped to the three Logistics Cost tabs.
const C = { ...BASE_C, t3: '#75747F' }

// ── Logistics Cost Analytics ──────────────────────────────────
// Reads the manually-dumped invoice ledgers (logistics_invoices_b2c / _b2b).
// Read-only: this page never writes to Supabase.

const B2C = 'logistics_invoices_b2c'
const ZONES = ['A', 'B', 'C', 'D', 'E']

// ── Palette ───────────────────────────────────────────────────
// Validated with the dataviz validator against this app's white card surface
// (#ffffff), light mode only — the app ships no dark theme.
//
// Zones and weight slabs are ORDERED categories, so they take a single-hue ordinal
// blue ramp (light→dark) rather than categorical hues: colouring an ordered scale
// with unrelated hues throws away the ordering the reader needs. Validated with
// --ordinal: monotone lightness, all adjacent ΔL ≥ 0.06, light end clears the surface.
// Ordinal weight bands: the theme's sequential ramp, reversed so the light end leads
// (light = low band). Read through a getter so it follows a theme switch.
const ORD = { get BLUE(){ return [...C.ramp].reverse() } }

// Shipment mode — categorical, drawn from the theme's series palette. The lead hue is
// the theme accent; the rest are fixed so they stay distinguishable beside either accent.
const SERIES_BASE = { orange: '#F2724F', aqua: '#2BB3A3', yellow: '#F0B429' }
const SER = {
  get blue(){ return C.acc },
  get orange(){ return SERIES_BASE.orange },
  get aqua(){ return SERIES_BASE.aqua },
  get yellow(){ return SERIES_BASE.yellow },
}
// Overview trend: one shade per spend stream, stepped far enough apart in LIGHTNESS to be
// told apart at 2px on a white card.
//
// The three accent tokens alone cannot do this. Forest ships acc #1F6F5C, acm #175A4A and
// acd #0E3F34 — all mid-to-dark greens within a narrow lightness band, so three lines drawn
// from them read as one colour repeated. (The chart was worse still: B2C and FTL/PTL were
// literally both C.acm.)
//
// So the ramp keeps the two theme tokens at the dark end and adds a genuinely light green
// at the top. #4FA88E is the theme's own hue, lightened: 2.9:1 on white, which is thin for
// text but correct for a 2px stroke, and a clear step above acc. Fixed rather than
// tokenised because only this chart needs a four-step green ramp; the shared tokens stay
// the source of truth for everything else.
const OV_SERIES = {
  get b2c(){ return '#4FA88E' },   // lightest — the largest stream, so it reads first
  get b2b(){ return C.acc },      // mid
  get tpl(){ return C.acd },      // deepest
}

// Forward / Reverse / RTO — distinct states drawn from the theme's green family so all
// three read as on-theme. acm (mid accent) and acd (deep accent) step darker than acc;
// acl is reserved for fills, not lines, so only the two deeper tokens are used here.
const MODE = {
  get Forward(){ return C.acc },
  get Reverse(){ return C.acm },
  get RTO(){ return C.acd },
}

// Courier trend lines — all greens/teals so the chart reads as one family.
// Steps spaced across light→dark so lines stay apart even on greyscale/CVD.
//
// Ten, not six: this array is also what CAPS the number of couriers drawn, and at six the
// chart silently dropped the four smallest. Urbanbolt and Safexpress were missing while the
// table right beneath showed Safexpress at +29% drift — a real rate movement with no line.
// The ledger carries ten couriers, so the palette covers ten.
const DRIFT = {
  get colors(){
    return [
      C.acc, '#2BB3A3', C.acm, '#57C4A8', C.acd, '#A8D5C8',
      // Four more steps, alternating dark/light like the six above rather than appended as
      // a run of pale tints, so the tail couriers stay distinguishable from each other.
      '#1E7A6F', '#7FCBB8', '#14594F', '#C2E2D8',
    ]
  },
}

// Chart chrome — recessive hairlines, muted axis ink.
// Per-unit rates, to one decimal. fmt() compacts to lakhs/crores, which is right for spend
// but wrong for a 45-rupee-per-parcel figure — it would render as "₹45" and lose the
// precision the whole comparison turns on.
const money1 = v => (v == null || !isFinite(v) ? '—' : fmtUnit(v))  // per-unit: whole rupees

const VIZ = {
  grid: '#e1e0d9',
  axis: '#c3c2b7',
  muted: '#898781',
  surface: '#ffffff',
}

const zoneColor = (zone, ordered) => {
  const i = ordered.indexOf(zone)
  return i === -1 ? VIZ.muted : ORD.BLUE[Math.min(i, ORD.BLUE.length - 1)]
}

// Weight slabs mirror how courier rate cards actually step, so a slab filter answers
// "which slab is bleeding money" rather than an arbitrary cut.
//
// The old top band was "10 kg +", which buried everything heavy in one bucket worth ₹174 L.
// Split on where the volume and the money actually sit (B2C, all months):
//   10-15 kg  16,910 shp  ₹42.01 L      15-20 kg   3,134 shp  ₹10.34 L
//   20-30 kg  10,900 shp  ₹50.58 L      30-50 kg   1,295 shp  ₹ 9.72 L
//   50 kg +    4,303 shp  ₹61.48 L
//
// 50 kg + is the reason for the change: 0.64% of shipments but 8.79% of cost. As part of a
// 10+ bucket it was invisible; on its own it is the most expensive slab in the book.
const WEIGHT_BANDS = [
  { key: '0-1', label: '0 – 1 kg', min: 0, max: 1 },
  { key: '1-2', label: '1 – 2 kg', min: 1, max: 2 },
  { key: '2-5', label: '2 – 5 kg', min: 2, max: 5 },
  { key: '5-10', label: '5 – 10 kg', min: 5, max: 10 },
  { key: '10-15', label: '10 – 15 kg', min: 10, max: 15 },
  { key: '15-20', label: '15 – 20 kg', min: 15, max: 20 },
  { key: '20-30', label: '20 – 30 kg', min: 20, max: 30 },
  { key: '30-50', label: '30 – 50 kg', min: 30, max: 50 },
  { key: '50+', label: '50 kg +', min: 50, max: null },
]

// The three reporting scopes. B2C is the default because it is where the detail
// (and the recoverable money) lives.
// Courier name with its mark. The logo is decorative — alt is empty so a screen reader
// reads the name once, not twice — and a broken file hides the img rather than showing a
// torn-image glyph, so an unmapped courier degrades to plain text instead of visible damage.
// `size` — the logo/badge edge in px. At the default 18 the logo is taller than the text
// line box, so it, not the padding, sets the row height: a table with logos runs 29px a row
// against 25.4px for a text-only one. The rate-drift table passes 14, which brings its rows
// to exactly the height of the weight-slab table beside it.
function CourierCell({ name, size = 18 }) {
  const [bad, setBad] = useState(false)
  const logo = COURIER_LOGOS[name]
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, whiteSpace: 'nowrap' }}>
      {logo && !bad
        ? <img src={logo} alt="" onError={() => setBad(true)}
            style={{ width: size, height: size, objectFit: 'contain', borderRadius: 3,
                     flexShrink: 0, background: '#fff' }} />
        // No logo: the initials badge, matching the sidebar so a carrier looks identical
        // wherever it appears. Fixed width either way, so names stay aligned down the column.
        : <span style={{
            width: size, height: size, borderRadius: 5, flexShrink: 0,
            background: COURIER_COLORS[name] || '#94a3b8',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 8, fontWeight: 800, letterSpacing: '-.02em', color: '#fff',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,.22)',
          }}>{initials(name)}</span>}
      {name}
    </span>
  )
}

// Cube rows carry the short band key; this maps them to the display label. Derived from
// WEIGHT_BANDS rather than restated, so a new band cannot be added in one place and forgotten
// here — an unmapped key falls through to the raw string and reads as a bug.
// Vehicle type as the charts key it: "20 FT", "20FT" and "20 Ft" are one vehicle, not three.
// Mirrors vehicleKey() in scripts/b2b-rate-card.mjs — duplicated rather than imported because
// that module pulls in xlsx and pg, which have no business in a browser bundle. If the rule
// changes, change it in both places.
// Whole-rupee amount in one style (₹10,500) for columns that must not mix 10.5 K / 1.04 L / 10,500.
// Totals in Cr / L / K with ONE unit for the whole column (cached per rows array + key); per-unit values use fmtUnit (whole rupees).
const colTot = (() => { const m = new WeakMap(); return (rows, key) => { let o = m.get(rows); if (!o) { o = {}; m.set(rows, o) } return o[key] || (o[key] = rsTotalCol((rows || []).map(r => r[key]))) } })()

function vehicleKeyOf(vt) {
  const s = String(vt || '').toUpperCase().replace(/\s+/g, '')
  // Pickup BEFORE the footage pattern: "Pickup/10 Ft" is a pickup, and the digits inside it
  // would otherwise capture it as a 10FT truck — a much dearer vehicle.
  if (/ACE/.test(s)) return 'TATA ACE'
  if (/PICK/.test(s)) return 'PICKUP'
  if (/7\.?5T?/.test(s)) return '7.5T'
  if (/10MT|10T\b/.test(s)) return '10MT'
  const m = s.match(/(\d+)\s*FT/)
  return m ? m[1] + 'FT' : (vt || '—')
}

const BAND_LABEL = Object.fromEntries(WEIGHT_BANDS.map(b => [b.key, b.label]))

const SCOPES = [
  { id: 'all', label: 'Overview', hint: 'FTL/PTL + B2C combined summary' },
  { id: 'b2c', label: 'B2C', hint: 'Courier / parcel shipments' },
  { id: 'b2b', label: 'FTL/PTL', hint: 'Full / part truckload freight, lane-wise' },
  { id: 'tpl', label: '3PL', hint: 'Warehousing — storage and handling, per site' },
]

const EMPTY_FILTERS = {
  months: [], zones: [], modes: [], payments: [], couriers: [], transporters: [], vehicleTypes: [], freightTypes: [],
  accountTypes: [], band: null, destCity: null, originCity: null, exactSlab: null, billing: 'all',
  // 3PL warehousing. Its own keys rather than reusing `couriers`: the 3PL aggregates come
  // from the server's filter-independent refCache and are narrowed on the client, so these
  // must never reach the API's filter key or they would trigger a needless full rebuild.
  tplPartners: [], tplSites: [], tplLocations: [],
}

const num = v => { const n = parseFloat(v); return isNaN(n) ? 0 : n }

// Weight units are inconsistent between uploads: some couriers bill in kilograms,
// others in grams. The API detects this per courier and normalises to kg before
// aggregating; the list of affected couriers comes back in the response so the UI
// can disclose it. The stored data is never modified.
// Currency uses the app-wide fmt() (₹x.xx Cr / L / K) so this tab matches Sales.
// Per-shipment figures deliberately stay exact below — "₹0.00 K" would be useless.

// Weight totals stay in kilograms, compacted with the same Cr/L/K scale as currency.
// An earlier version rendered tonnes ("169 t"), but a bare "t" beside rupee and percent
// tiles reads as cryptic rather than as a unit — the ledger is denominated in kg, so the
// tiles say kg.
const fmtKg = v => `${fmtBig(num(v))} kg`

// Cost-per-kg is meaningless when the weight denominator is ~0, so guard it.
const perKg = (cost, wt) => (num(wt) > 0.001 ? num(cost) / num(wt) : null)

// Billable slab (implemented in SQL, api/logistics-cost.js): 0.5 kg minimum, else
// round up to the next whole kg. The spec arrived as IF(wt > 0.5, 0.5, CEILING(wt,1)),
// which inverts — it would bill a 3 kg parcel at 0.5 kg while rounding 0.4 kg UP to 1.
// Tested against what Bluedart actually charged, the flipped "< 0.5" form matches
// 26.7% of rows vs 4.7% for the literal reading, so that is the real rate card.

function cubeToByCourierMonth(cube) {
  if (!cube?.length) return []
  const map = {}
  for (const r of cube) {
    if (!r.courier_name || !r.month) continue
    const key = `${r.courier_name}|${r.month}`
    // courier and month are kept as their own fields, not just fused into `key`: the
    // Monthly Trend re-aggregates this by month while honouring the courier slicer, and
    // splitting a composite key back apart would break on any courier name containing "|".
    if (!map[key]) map[key] = { key, courier: r.courier_name, month: r.month, n: 0, cost: 0, wt: 0, value: 0 }
    map[key].n += Number(r.n) || 0
    map[key].cost += Number(r.cost) || 0
    map[key].wt += Number(r.wt) || 0
    // Goods value, for the trend's "% of GMV" column.
    map[key].value += Number(r.value) || 0
  }
  return Object.values(map)
}

// Maps the API's row-per-group payload into the keyed shape the rest of this page
// already renders from, so the aggregation move stayed confined to data loading.
function shapeResponse(j) {
  const t = j.totals || {}
  const toMap = rows => {
    const out = {}
    for (const r of rows || []) {
      out[r.key] = {
        n: Number(r.n) || 0,
        cost: Number(r.cost) || 0,
        wt: Number(r.wt) || 0,
        declWt: Number(r.decl_wt) || 0,
        value: Number(r.value) || 0,
        overN: Number(r.over_n) || 0,
        underN: Number(r.under_n) || 0,
        overKg: Number(r.over_kg) || 0,
        recInfl: Number(r.rec_infl) || 0,
        recAdmit: Number(r.rec_admit) || 0,
        recAdmitN: Number(r.rec_admit_n) || 0,
        recUnexp: Number(r.rec_unexp) || 0,
        reverseN: Number(r.reverse_n) || 0,
        claimableRs: Number(r.claimable_rs) || 0,
        claimableN: Number(r.claimable_n) || 0,
      }
    }
    return out
  }
  return {
    n: Number(t.n) || 0,
    cost: Number(t.cost) || 0,
    chargedWt: Number(t.charged_wt) || 0,
    declaredWt: Number(t.declared_wt) || 0,
    shipValue: Number(t.ship_value) || 0,
    surcharge: Number(t.surcharge) || 0,
    overbilledRows: Number(t.overbilled_rows) || 0,
    overbilledKg: Number(t.overbilled_kg) || 0,
    overbilledCostEst: Number(t.overbilled_cost) || 0,
    // Rate-card pricing (see api/logistics-cost.js).
    rcEntitled: Number(t.rc_entitled) || 0,
    rcCarrier: Number(t.rc_carrier) || 0,
    // All-in: card rate grossed up by each courier's own monthly surcharge + other-charge
    // rate, so the entitlement is comparable with the full invoice rather than with base
    // freight alone. Base-only figures are kept for the claim tiers, which are argued on
    // freight.
    rcEntitledAllin: Number(t.rc_entitled_allin) || 0,
    rcCarrierAllin: Number(t.rc_carrier_allin) || 0,
    rcEntitledSurcharge: Number(t.rc_entitled_surcharge) || 0,
    invAddons: Number(t.inv_addons) || 0,
    rcTotal: Number(t.rc_total) || 0,
    invFreight: Number(t.inv_freight) || 0,
    rcPriced: Number(t.rc_priced) || 0,
    rcOverN: Number(t.rc_over_n) || 0,
    rcOverCost: Number(t.rc_over_cost) || 0,
    rcInflN: Number(t.rc_infl_n) || 0,
    rcInflCost: Number(t.rc_infl_cost) || 0,
    rcAdmitN: Number(t.rc_admit_n) || 0,
    rcAdmitCost: Number(t.rc_admit_cost) || 0,
    claimableN: Number(t.claimable_n) || 0,
    claimableRs: Number(t.claimable_rs) || 0,
    marginKillerN: Number(t.margin_killer_n) || 0,
    marginKillerCost: Number(t.margin_killer_cost) || 0,
    // Derived-card pricing at their weight vs ours, on the identical population.
    dcOurs: Number(t.dc_ours) || 0,
    dcTheirs: Number(t.dc_theirs) || 0,
    dcInvoiced: Number(t.dc_invoiced) || 0,
    dcN: Number(t.dc_n) || 0,
    dcWeightN: Number(t.dc_weight_n) || 0,
    dcRateN: Number(t.dc_rate_n) || 0,
    // TOTAL-cost basis (freight + that cell's own surcharge), used by Billing Accuracy.
    // The ledger has no Frido total cost, so it is derived from the rate card.
    dtOurs: Number(t.dt_ours) || 0,
    dtTheirs: Number(t.dt_theirs) || 0,
    dtInvoiced: Number(t.dt_invoiced) || 0,
    dtN: Number(t.dc_n) || 0,
    // Per-ROW clamped claim figures. The netted dt_theirs/dt_ours difference is the net
    // commercial position; these are what can actually be invoiced back.
    dtWeightClaim: Number(t.dt_weight_claim) || 0,
    dtRateClaim: Number(t.dt_rate_claim) || 0,
    dtWeightN: Number(t.dt_weight_n) || 0,
    dtRateN: Number(t.dt_rate_n) || 0,
    skipped: Number(j.skipped) || 0,
    asOf: j.asOf || null,
    health: j.health || null,
    claims: j.claims || [],
    byZone: toMap(j.byZone),
    byMode: toMap(j.byMode),
    byMonth: toMap(j.byMonth),
    byCourier: toMap(j.byCourier),
    byPay: toMap(j.byPay),
    byAcct: toMap(j.byAcct),
    byBand: toMap(j.byBand),
    byLane: toMap(j.byLane),
    likeForLike: j.likeForLike || [],
    rateDrift: j.rateDrift || [],
    byProduct: j.byProduct || [],
    rateGrid: j.rateGrid || [],
    slabCosts: j.slabCosts || [],
    // Zone x sub-category cube. Sliced client-side so changing sub-category costs no
    // round trip — see the zone slicer below.
    subCube: j.subCube || [],
    trendAll: j.trendAll || [],
    byCourierMonth: j.byCourierMonth || cubeToByCourierMonth(j.cube),
  }
}

// Which billing month the cost tabs should open on, given today's date.
//
// Courier and 3PL invoices for a month arrive through the first half of the NEXT month, so
// the previous month is still filling up until roughly mid-month. Opening on it before then
// shows a part-billed period as if it were a closed one — the figure looks like a saving
// and is really just paperwork that has not arrived.
//
// So: on or after the 15th, the previous month is complete enough to report. Before the
// 15th, fall back a further month to the last one that is genuinely closed.
//
//   10 Sep -> 2026-07   (August still being invoiced)
//   30 Sep -> 2026-08   (August now complete)
//
// `today` is injectable so this is deterministic to reason about rather than depending on
// when it happens to run.
const defaultBillingMonth = lastFullMonth   // the rule lives in costV2/costPartial.js (also drives the part-invoiced hatch)

function monthLabel(my) {
  if (!my) return '—'
  const [y, m] = String(my).split('-')
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const i = parseInt(m, 10) - 1
  return names[i] ? `${names[i]} ${y}` : my
}

// ── Small presentational helpers ──────────────────────────────
// Compact KPI tile for the hero grid — matches the Sales page's "hero + rows of 4"
// layout so the two tabs read as one product.
function Tile({ label, value, sub, badge, accent }) {
  return (
    // Fixed three-band layout so every tile in a grid reads identically.
    //
    // Was `justifyContent: center` with no reserved space for the sub, which meant a tile
    // whose sub wrapped to two lines pushed its label and value up relative to its
    // neighbours — the label row, value row and sub row all sat at different heights across
    // the grid. Now the label pins to the top, the value sits directly under it, and the sub
    // is pushed to the bottom by `marginTop: auto`, so the three bands line up across every
    // card regardless of how long any one sub is.
    <div className="kpi-card" style={{ padding: '10px 16px', display: 'flex', flexDirection: 'column', gap: 3 }}>
      <div className="kpi-label">{label}</div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
        <div className="kpi-value" style={{ fontSize: 17, marginBottom: 0, ...(accent ? { color: accent } : {}) }}>{value}</div>
        {badge}
      </div>
      {/* minHeight reserves two lines, so a one-line sub does not make its card shorter
          than a two-line neighbour and shift the value row. */}
      {/* Single line always: subs are kept short enough to fit, and ellipsis catches any
        that a long formatted value pushes over. A wrapping sub was what made card heights
        and label positions differ across the grid. */}
      <div className="kpi-sub" style={{
        marginTop: 'auto', paddingTop: 4,
        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
      }} title={typeof sub === 'string' ? sub : undefined}>{sub}</div>
    </div>
  )
}

// The one number this tab exists to report, at display size. Proportional figures
// (no tabular-nums) — equal-width digits read loose at this scale.
function Hero({ label, value, sub, deltas, children, sparkMin }) {
  return (
    <div className="kpi-card" style={{ display: 'flex', flexDirection: 'column', gap: 5, padding: '12px 20px', background: `linear-gradient(135deg, ${C.acl}66 0%, ${C.card} 60%)` }}>
      <div className="kpi-label" style={{ fontSize: 13 }}>{label}</div>
      {/* Value left, change badges pinned RIGHT — same arrangement as the Tile badges, so
          the eye finds every MoM figure in the same place down the row. space-between rather
          than a gap, so the badge tracks the card edge instead of the value's width. */}
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div className="kpi-value" style={{ fontSize: 38, fontWeight: 800, letterSpacing: '-.02em' }}>{value}</div>
        {deltas?.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
            {deltas.map(d => (
              <span key={d.note} style={{
                fontSize: 11.5, fontWeight: 700, padding: '3px 8px', borderRadius: 5,
                background: d.good ? C.green.bg : C.red.bg,
                color: d.good ? C.green.tx : C.red.tx, whiteSpace: 'nowrap',
              }}>
                {d.up ? '▲' : '▼'} {Math.abs(d.pct).toFixed(1)}%
                <span style={{ fontWeight: 400, opacity: 0.7 }}> {d.note}</span>
              </span>
            ))}
          </div>
        )}
      </div>
      {sub && <div className="kpi-sub" style={{ fontSize: 12.5, marginTop: 2, lineHeight: 1.5 }}>{sub}</div>}
      {children && <div style={{ flex: 1, minHeight: sparkMin ?? 30, paddingTop: 4 }}>{children}</div>}
    </div>
  )
}

// Section header. Collapsible when given onToggle — the caret and whole-row click match
// the Logistics Performance tab, so the two tabs behave the same way.
// "8 of 10 partners": how many partners billed in the selected period out of every partner
// on record, with the absent ones named in the tooltip. Just "8 partners" when none is absent.
function partnersNote(shownKeys, allKeys) {
  const shown = new Set(shownKeys)
  const missing = [...new Set(allKeys || [])].filter(k => k && !shown.has(k)).sort()
  const total = shown.size + missing.length
  return {
    text: missing.length ? `${fmtN(shown.size)} of ${fmtN(total)} partners` : `${fmtN(shown.size)} partners`,
    title: missing.length ? `Not billed in this period: ${missing.join(', ')}` : undefined,
  }
}

function SectionHdr({ title, note, noteTitle, collapsed, onToggle }) {
  const clickable = typeof onToggle === 'function'
  if (isDesktopNL()) return <SectionHeading title={plainTitle(title)} note={note || undefined} collapsed={collapsed} onToggle={clickable ? onToggle : undefined} />   // new layout: the one shared heading
  return (
    <div onClick={clickable ? onToggle : undefined} className="xgc-sechdr"
      style={{ display: 'flex', alignItems: 'baseline', gap: 10, margin: '22px 0 11px',
               cursor: clickable ? 'pointer' : 'default', userSelect: clickable ? 'none' : undefined }}>
      {clickable && (
        <span style={{ fontSize: 9, color: C.t3, display: 'inline-block', flexShrink: 0,
                       transform: collapsed ? 'rotate(-90deg)' : 'rotate(0deg)', transition: 'transform .2s' }}>▼</span>
      )}
      <span className="xgc-sht" style={{ fontSize: 12, fontWeight: 700, color: C.t2, letterSpacing: '.06em', textTransform: 'uppercase' }}>{title}</span>
      {note && <span className="xgc-shn" title={noteTitle} style={{ fontSize: 11.5, color: C.t3, cursor: noteTitle ? 'help' : undefined }}>{note}</span>}
      <div className="xgc-shl" style={{ flex: 1, height: 1, background: C.border }} />
    </div>
  )
}

// Courier row with its logo — the same treatment as the Logistics Performance
// sidebar, so a courier looks identical on both tabs. Falls back to a coloured
// initial when the logo asset is missing or fails to load.
// Initials for a carrier with no logo. TWO letters, not one: the FTL/PTL transporters gave
// A / J / K / R / V, which carry almost no identity and would collide the moment a second
// carrier shares a first letter. First letters of the first two words where there are two,
// otherwise the first two characters — ARB Logistic -> AL, Jopadevi -> JO.
function initials(name) {
  const words = String(name || '').replace(/[^A-Za-z ]/g, ' ').split(/s+/).filter(Boolean)
  const s = words.length > 1
    ? words[0][0] + words[1][0]
    : String(name || '').replace(/[^A-Za-z]/g, '').slice(0, 2)
  return s.toUpperCase()
}

function CourierRow({ label, active, onClick }) {
  const [imgErr, setImgErr] = useState(false)
  const logo = COURIER_LOGOS[label]
  return (
    <button onClick={onClick} style={{
      display: 'flex', alignItems: 'center', gap: 8,
      padding: '6px 8px', borderRadius: 7, border: 'none',
      background: active ? '#EFEFEF' : 'transparent',
      color: active ? '#1a1a1a' : C.t2,
      fontSize: 12, fontWeight: active ? 700 : 500,
      cursor: 'pointer', fontFamily: 'var(--font)',
      width: '100%', textAlign: 'left', transition: 'all .15s',
      borderLeft: active ? '3px solid #888' : '3px solid transparent',
    }}>
      {logo && !imgErr
        ? <img src={logo} alt="" onError={() => setImgErr(true)}
            style={{ width: 22, height: 22, objectFit: 'contain', borderRadius: 4, flexShrink: 0, background: '#fff', padding: 1 }} />
        : <span style={{
            width: 22, height: 22, borderRadius: 6, flexShrink: 0,
            background: COURIER_COLORS[label] || '#64748b',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 9.5, fontWeight: 800, letterSpacing: '-.02em', color: '#fff',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,.22), 0 0 0 1px rgba(0,0,0,.06)',
          }}>{initials(label)}</span>
      }
      {label}
    </button>
  )
}

// Two-up segmented control in the boxed style the Performance sidebar uses for
// Courier Direction. Clicking the active option clears it back to "all".
// Multi-select pill row, for dimensions with 3+ options that don't fit a SegPair.
function ChipRow({ options, selected, onToggle, small }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: small ? 3 : 5 }}>
      {(options || []).map(o => {
        const on = (selected || []).includes(o)
        return (
          <button key={o} onClick={() => onToggle(o)}
            style={{
              border: `1.5px solid ${on ? C.acm : C.border2}`, cursor: 'pointer',
              background: on ? C.acl : C.card, color: C.t1,
              fontSize: small ? 12 : 11, fontWeight: on ? 700 : 500, padding: small ? '4px 9px' : '5px 11px',
              borderRadius: small ? 6 : 7, fontFamily: 'var(--font)', whiteSpace: 'nowrap',
            }}>
            {o}
          </button>
        )
      })}
    </div>
  )
}

// The billing-period chip, which doubles as its own month slicer.
//
// It began as a read-only label. Making it clickable means the number a reader is looking
// at is also the control that changes it — on the Overview scope especially, where the eye
// lands on this chip long before the sidebar.
//
// Deliberately NOT a SearchSelect: that renders a full-width labelled control sized for the
// 220px sidebar, and this has to stay a compact chip in a horizontal bar. It also has to
// keep its two-part closed appearance (range | qualifier), which SearchSelect has no notion
// of. The month list is short enough that a search box would be noise.
// Export the tables on screen to CSV.
//
// Sits beside the period chip because what it exports is exactly what the chip and the
// slicers have narrowed to — the two controls belong together. Golden so it reads as the
// one action on a bar that is otherwise all state.
//
// Charts are NOT exported as images: a CSV of the chart's own series is more useful than a
// PNG, and every chart here is backed by a table or row array, so the data is the export.
function ExportMenu({ items, suffix, raw, v2 = false }) {
  const [open, setOpen] = useState(false)
  // Raw export is a live query, not a slice of what is already loaded, so it needs its own
  // pending/error state — the aggregate items download instantly and have neither.
  const [rawBusy, setRawBusy] = useState(false)
  const [rawErr, setRawErr] = useState(null)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const h = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', h)
    document.addEventListener('touchstart', h)
    return () => {
      document.removeEventListener('mousedown', h)
      document.removeEventListener('touchstart', h)
    }
  }, [open])

  // Only offer what actually has rows: a menu entry that downloads an empty file is worse
  // than no entry.
  const ready = (items || []).filter(it => (it.rows?.length || 0) > 0)
  // `raw` alone is enough to show the menu: it fetches its own rows, so it is offerable even
  // before any aggregate table has loaded.
  if (!ready.length && !raw) return null

  const run = it => {
    // suffix carries the active period and scope, so a file on disk still says what it
    // was filtered to. Without it, three exports of the same table are indistinguishable.
    exportCSV(it.rows, `frido_${it.file}${suffix ? `_${suffix}` : ''}.csv`)
    setOpen(false)
  }

  return (
    <div ref={ref} style={{ position: 'relative', flexShrink: 0 }}>
      {v2 ? (
        <button type="button" className="pv2-btn" aria-haspopup="menu" aria-expanded={open} title="Download the tables on screen as CSV" onClick={() => setOpen(o => !o)}>Export ▾</button>
      ) : (
      <button onClick={() => setOpen(o => !o)}
        title="Download the tables on screen as CSV"
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 6,
          fontSize: 11.5, fontWeight: 600, fontFamily: 'var(--font)',
          padding: '5px 11px', borderRadius: 8, cursor: 'pointer',
          background: C.acc, color: C.onAcc,
          border: `1px solid ${C.acm}`,
          boxShadow: open ? `0 0 0 3px ${C.acl}` : 'none',
          transition: 'box-shadow .15s',
        }}>
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke={C.onAcc} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3v12M7 12l5 5 5-5M4 21h16" />
        </svg>
        Export
        <span style={{ fontSize: 7, opacity: .7, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .18s' }}>▼</span>
      </button>
      )}

      {open && (
        <div style={{
          position: 'absolute', top: 'calc(100% + 5px)', right: 0, zIndex: 500,
          background: C.card, border: `1px solid ${C.border2}`, borderRadius: 10,
          boxShadow: '0 10px 30px rgba(0,0,0,.16)', minWidth: 232, overflow: 'hidden',
        }}>
          <div style={{ padding: '7px 11px', borderBottom: `1px solid ${C.border}`, fontSize: 10, fontWeight: 800, color: C.t3, letterSpacing: '.05em', textTransform: 'uppercase' }}>
            Export as CSV
          </div>
          <div style={{ maxHeight: 300, overflowY: 'auto', padding: '4px 0' }}>
            {ready.map(it => (
              <div key={it.file} onClick={() => run(it)}
                style={{
                  display: 'flex', alignItems: 'baseline', justifyContent: 'space-between',
                  gap: 10, padding: '7px 11px', fontSize: 11.5, cursor: 'pointer', color: C.t1,
                }}
                onMouseEnter={e => { e.currentTarget.style.background = C.bg }}
                onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}>
                <span>{it.label}</span>
                {/* Row count up front: it sets the expectation before the file lands. */}
                <span style={{ fontSize: 10, color: C.t3, fontFamily: 'var(--mono)', whiteSpace: 'nowrap' }}>
                  {fmtN(it.rows.length)}
                </span>
              </div>
            ))}
          </div>
          {raw && (
            <div style={{ borderTop: `1px solid ${C.border}` }}>
              <div onClick={async () => {
                if (rawBusy) return
                setRawBusy(true); setRawErr(null)
                try { await raw.run(); setOpen(false) }
                catch (e) { setRawErr(e.message || 'Export failed') }
                finally { setRawBusy(false) }
              }}
                style={{
                  display: 'flex', alignItems: 'baseline', justifyContent: 'space-between',
                  gap: 10, padding: '8px 11px', fontSize: 11.5,
                  cursor: rawBusy ? 'wait' : 'pointer', color: C.t1, background: C.bg,
                }}>
                <span style={{ fontWeight: 700 }}>
                  {rawBusy ? 'Preparing…' : raw.label}
                </span>
                <span style={{ fontSize: 10, color: C.t3, whiteSpace: 'nowrap' }}>
                  {rawBusy ? '' : 'AWB level'}
                </span>
              </div>
              {/* The month requirement and the row cap are both enforced server-side, so the
                  message shown here is the server's own — repeating the rule in the client
                  would let the two drift apart. */}
              {rawErr && (
                <div style={{ padding: '0 11px 8px', fontSize: 10.5, color: C.red.tx, lineHeight: 1.45 }}>
                  {rawErr}
                </div>
              )}
            </div>
          )}
          {ready.length > 1 && (
            <div onClick={() => { ready.forEach(run); setOpen(false) }}
              style={{
                padding: '8px 11px', borderTop: `1px solid ${C.border}`, cursor: 'pointer',
                fontSize: 11.5, fontWeight: 700, color: C.t1, background: C.bg,
              }}>
              Export all {ready.length} tables
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// What the data behind the numbers COVERS, on hover.
//
// Deliberately descriptive, not diagnostic: months held, volume, and how much carries a
// product category or a priced rate card. Exclusion and error counts (bad zones, zero-cost
// rows, unpriced trips) are intentionally NOT here — a reader opening this wants to know
// the scope of what they are looking at, and a defect list buried in a hover panel is both
// alarming and the wrong place to act on it.
//
// Sits to the LEFT of the period chip because it qualifies everything to its right. Hover,
// not click: this is reference material, not an action. The panel carries pointerEvents
// none so it can never swallow a click meant for the chip beside it.
function DataInfo({ scope, health, months, b2bMonths, b2bTotals, couriers, transporters, tplMonths, tplTotals, sheet = false }) {
  const [open, setOpen] = useState(false)
  const h = health || {}
  const scoped = Number(h.scoped) || 0

  const monthRange = list => {
    // DISTINCT months, not rows. The sources are row sets, not month lists: varMonths is
    // (month, transporter, vehicle, freight_type) and tplWhMonths is (site, month), so
    // counting entries reported "95 months" and "36 months" for ledgers holding five.
    const s = [...new Set((list || []).filter(Boolean).map(String))].sort()
    if (!s.length) return null
    const lab = m => {
      const [y, mo] = String(m).split('-')
      const d = new Date(Number(y), Number(mo) - 1, 1)
      return Number.isFinite(d.getTime()) ? d.toLocaleString('en-IN', { month: 'short', year: 'numeric' }) : String(m)
    }
    return { n: s.length, text: s.length === 1 ? lab(s[0]) : `${lab(s[0])} – ${lab(s[s.length - 1])}` }
  }

  const b2cRange = monthRange(months)
  // `month` is included: varMonths keys its period that way, where b2bMonths used `key`.
  // Without it the mapper returned nothing and the section vanished rather than showing a
  // wrong range — which is the quieter failure of the two.
  const monthKey = r => r.key || r.month_year || r.month
  const b2bRange = monthRange((b2bMonths || []).map(monthKey).filter(Boolean))
  const tplRange = monthRange((tplMonths || []).map(monthKey).filter(Boolean))

  // Rows are built per scope: Overview covers both ledgers, the other two describe their own.
  const sections = []

  // Each section names the scopes it belongs to rather than excluding the ones it does
  // not. The old form was `scope !== 'b2b'` / `scope !== 'b2c'`, which was exhaustive when
  // the tabs were Overview, B2C and FTL/PTL — and then silently admitted every section on
  // the 3PL tab once that scope was added, so it listed all three ledgers.
  const onOverview = scope !== 'b2c' && scope !== 'b2b' && scope !== 'tpl'

  if (onOverview || scope === 'b2c') {
    sections.push({
      title: 'B2C courier ledger',
      rows: [
        b2cRange && ['Months of data', `${b2cRange.n} · ${b2cRange.text}`],
        (couriers || []).length > 0 && ['Couriers', fmtN((couriers || []).length)],
        ['Shipments', fmtN(scoped)],
      ].filter(Boolean),
    })
  }

  if (onOverview || scope === 'b2b') {
    const bt = b2bTotals || {}
    sections.push({
      title: 'FTL/PTL freight ledger',
      rows: [
        b2bRange && ['Months of data', `${b2bRange.n} · ${b2bRange.text}`],
        // This ledger counts transporters, not couriers — the label differs from B2C
        // because the underlying unit does.
        // Counted from the same unfiltered rows as the month range above, for the same
        // reason the 3PL counts are: bt.transporters is narrowed to the selected period,
        // so it would state the carriers used in August beside a range covering Apr-Aug.
        // Falls back to the slicer option list, then to the period figure.
        (() => {
          const n = new Set((b2bMonths || []).map(r => r.transporter).filter(Boolean)).size
            || (transporters || []).length || Number(bt.transporters) || 0
          return n > 0 && ['Transporters', fmtN(n)]
        })(),
      ].filter(Boolean),
    })
  }

  // Warehousing. Shown on Overview and on the 3PL tab itself, matching how the other two
  // ledgers are gated. It was missing entirely: the component predates this scope, so the
  // Overview info panel described two of the three books it totals.
  //
  // Sites and partners rather than shipments: this ledger bills per site per month, so a
  // shipment count is not a figure it carries — the parcels it handles are counted by the
  // B2C ledger above, and reporting them here would double-count them.
  if (onOverview || scope === 'tpl') {
    // Counted from the SAME unfiltered rows the month range is taken from. tplTotals is
    // narrowed to the selected period, so beside a ledger-wide "5 · Apr – Aug" it reported
    // August's 7 sites where the ledger has 8 — two rows of one panel disagreeing about
    // what they describe.
    const rows3pl = tplMonths || []
    const nPartners = new Set(rows3pl.map(r => r.partner).filter(Boolean)).size
    const nSites = new Set(rows3pl.map(r => r.warehouse).filter(Boolean)).size
    sections.push({
      title: '3PL warehousing ledger',
      rows: [
        tplRange && ['Months of data', `${tplRange.n} · ${tplRange.text}`],
        nPartners > 0 && ['Partners', fmtN(nPartners)],
        nSites > 0 && ['Sites', fmtN(nSites)],
        rows3pl.length > 0 && ['Site-months billed', fmtN(rows3pl.length)],
      ].filter(Boolean),
    })
  }

  if (!sections.length) return null

  // Phones: the same sections inside the "⋯" → Data information bottom sheet.
  if (sheet) {
    const M = BASE_C.m
    return (
      <div style={{ fontVariantNumeric: 'tabular-nums' }}>
        {sections.map(sec => (
          <div key={sec.title} style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: '.04em', textTransform: 'uppercase', color: M.muted, padding: '4px 0 6px', borderBottom: `1px solid ${M.line}` }}>{sec.title}</div>
            {sec.rows.map(([label, value, kind]) => (
              <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 0', fontSize: 13, borderBottom: `1px solid ${M.line}` }}>
                <span style={{ color: M.muted }}>{label}</span>
                <span style={{ color: kind === 'warn' ? M.amber : M.ink, fontWeight: kind === 'warn' ? 700 : 600, textAlign: 'right' }}>{value}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    )
  }

  return (
    <span style={{ position: 'relative', display: 'inline-flex', flexShrink: 0 }}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}>
      <span
        role="img"
        aria-label="Data information"
        style={{
          width: 16, height: 16, borderRadius: '50%', cursor: 'help',
          border: `1px solid ${open ? C.acm : C.border2}`,
          background: open ? C.acl : C.card,
          color: open ? C.t1 : C.t3, fontSize: 10, fontWeight: 800,
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          fontFamily: 'var(--font)', transition: 'background .15s, border-color .15s, color .15s',
        }}>i</span>

      {open && (
        <div style={{
          position: 'absolute', top: 'calc(100% + 7px)', left: 0, zIndex: 600,
          background: C.card, border: `1px solid ${C.border2}`, borderRadius: 10,
          boxShadow: '0 10px 30px rgba(0,0,0,.17)', padding: '10px 12px',
          width: 330, pointerEvents: 'none', textAlign: 'left',
        }}>
          {sections.map((sec, si) => (
            <div key={sec.title} style={{ marginTop: si ? 10 : 0 }}>
              <div style={{
                fontSize: 9.5, fontWeight: 800, letterSpacing: '.05em',
                textTransform: 'uppercase', color: C.t3, marginBottom: 5,
                paddingBottom: 4, borderBottom: `1px solid ${C.border}`,
              }}>{sec.title}</div>
              {sec.rows.map(([label, value, kind]) => (
                <div key={label} style={{
                  display: 'flex', alignItems: 'baseline', justifyContent: 'space-between',
                  gap: 10, padding: '2px 0', fontSize: 11,
                }}>
                  <span style={{ color: C.t2 }}>{label}</span>
                  <span style={{
                    color: kind === 'warn' ? C.amber.tx : C.t1,
                    fontWeight: kind === 'warn' ? 700 : 600,
                    fontFamily: 'var(--mono)', fontSize: 10.5, textAlign: 'right',
                  }}>{value}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </span>
  )
}


function SlabDropdown({ value, onChange, slabs }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const handler = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    document.addEventListener('touchstart', handler)
    return () => { document.removeEventListener('mousedown', handler); document.removeEventListener('touchstart', handler) }
  }, [open])
  const label = value === '' ? 'All' : `${value} kg`
  const active = value !== ''
  return (
    <div ref={ref} style={{ position: 'relative', flexShrink: 0 }}>
      <button onClick={() => setOpen(o => !o)}
        style={{ fontFamily: 'var(--font)', fontSize: 12, fontWeight: 500, padding: '4px 9px', borderRadius: 6, border: `1.5px solid ${active ? C.acm : C.border2}`, background: active ? C.acl : C.card, color: C.t1, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
        {label} <span style={{ fontSize: 9, color: C.t3 }}>▼</span>
      </button>
      {open && (
        <div style={{ position: 'absolute', top: '100%', left: 0, zIndex: 999, background: C.card, border: `1.5px solid ${C.border2}`, borderRadius: 8, marginTop: 4, minWidth: 90, maxHeight: 160, overflowY: 'auto', boxShadow: '0 4px 16px rgba(0,0,0,0.18)' }}>
          {[{ label: 'All slabs', value: '' }, ...slabs.map(sv => ({ label: `${sv} kg`, value: sv }))].map(opt => (
            <div key={opt.value} onClick={() => { onChange(opt.value); setOpen(false) }}
              style={{ padding: '5px 12px', fontSize: 12, fontWeight: opt.value === value ? 700 : 400, color: C.t1, background: opt.value === value ? '#e5e7eb' : 'transparent', cursor: 'pointer', whiteSpace: 'nowrap' }}>
              {opt.label}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// Zone / Leg switch (new layout): the two "Where the money goes" views share one card.
function ZoneLegSwitch({ value, onChange }) {
  return (
    <Seg className="xgc-seg" as="div" label="Cost by" options={[['zone', 'Zone'], ['leg', 'Leg']]} value={value} onChange={onChange} />
  )
}
// Wrapper that only exists in the new layout (a Fragment elsewhere, so phone / tablet markup is unchanged).
const ZW = ({ children, ...p }) => (p.className ? <div {...p}>{children}</div> : <>{children}</>)

function SegPair({ options, value, onChange }) {
  return (
    // flexShrink: 0 — the sidebar is a flex column, so without it this control gets
    // squeezed to a hairline when the column runs short of space (which is exactly what
    // happened to Billing Status: the heading showed but the buttons collapsed).
    <div style={{ display: 'flex', flexShrink: 0, minHeight: 34, border: `1.5px solid ${C.border2}`, borderRadius: 8, overflow: 'hidden', background: C.card }}>
      {options.map((o, i) => {
        const on = value === o.value
        return (
          <button key={o.value} onClick={() => onChange(on ? null : o.value)}
            style={{
              flex: 1, padding: '7px 0', border: 'none',
              borderLeft: i > 0 ? `1.5px solid ${C.border2}` : 'none',
              background: on ? C.t1 : 'transparent',
              color: on ? '#fff' : C.t2,
              fontSize: 11.5, fontWeight: on ? 700 : 500,
              cursor: 'pointer', fontFamily: 'var(--font)', textAlign: 'center',
              transition: 'all .15s',
            }}>
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

// Searchable single-select for high-cardinality dimensions (415 destination cities).
// New layout: the segmented toggle the Performance Filters drawer uses (active segment = accent fill, thin dividers). multi = any number of
// segments can be on (Shipment leg); otherwise a second click clears it (Billing status).
function NlSeg({ options, value, onChange, multi }) {
  const isOn = v => (multi ? (value || []).includes(v) : value === v)
  return (
    <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
      {options.map((o, i) => {
        const on = isOn(o.value)
        return (
          <div key={o.value} style={{ display: 'flex', alignItems: 'center' }}>
            {i > 0 && <div style={{ width: 1, height: 14, background: C.border2, margin: '0 4px' }} />}
            <button type="button" aria-pressed={on} onClick={() => onChange(o.value)}
              style={{ fontSize: 11.5, fontWeight: on ? 700 : 500, padding: '4px 12px', borderRadius: 6, border: 'none', outline: 'none', background: on ? C.acs : 'transparent', color: on ? C.acd : C.t2, cursor: 'pointer', fontFamily: 'var(--font)', textAlign: 'center' }}>
              {o.label}
            </button>
          </div>
        )
      })}
    </div>
  )
}

// Full-width labelled dropdown, styled like the Performance sidebar's FILTERS block.
// Handles both single-select (destination city) and multi-select (zone, mode, payment)
// so every filter in that block looks the same regardless of arity.
// `anchored` — panel positioned absolutely against the trigger instead of fixed to the
// viewport. The two call sites have genuinely different constraints:
//
//   sidebar (default)  the rail is overflow:hidden for its collapse animation and
//                      overflowY:auto inside, so an absolute panel is clipped to a 220px
//                      column. It must be position:fixed to escape, and it accepts the
//                      scroll-tracking cost that comes with that.
//   card header        nothing clips it, so absolute positioning lets the browser keep the
//                      panel glued to the button — no JS tracking, so no lag while the
//                      page scrolls underneath.
function SearchSelect({ label, options, value, onChange, multi, selected, anchored, display }) {
  const show = display || (x => x)
  const inline = useInlineFlyout()   // inside the Filters drawer the list expands in place (same as Logistics Performance), never floating over it
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [staged, setStaged] = useState([])
  const ref = useRef(null)
  // The trigger itself. Anchoring the panel to the wrapper div is wrong: the wrapper is
  // position:relative with no width of its own, so inside a flex card header it can be
  // wider than the button, and the panel then opens offset from the control that was
  // actually clicked — which is what put this dropdown over the neighbouring chart.
  const btnRef = useRef(null)
  useEffect(() => {
    const h = e => { if (ref.current && !ref.current.contains(e.target)) { setOpen(false); setSearch('') } }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])

  // Whether the panel opens upward. Measured once at open, for both modes. Held in state
  // rather than read inline during render so a keystroke in the search box cannot
  // re-measure and make the panel jump mid-search.
  const [flip, setFlip] = useState(false)
  // Viewport coordinates, for the fixed (sidebar) mode only.
  const [pos, setPos] = useState(null)

  useLayoutEffect(() => {
    if (!open) { setPos(null); return }
    const place = () => {
      const el = btnRef.current || ref.current
      if (!el) return
      const r = el.getBoundingClientRect()
      const up = window.innerHeight - r.bottom < 300 && r.top > 300
      setFlip(up)
      if (anchored) return
      // Right edge of the panel aligned to the right edge of the trigger, then clamped so
      // it cannot leave the viewport on either side. One `left` drives both the below and
      // flipped cases, so they cannot disagree horizontally.
      const W = 240, M = 8
      const left = Math.min(Math.max(M, r.right - W), window.innerWidth - W - M)
      setPos(up
        ? { bottom: (window.innerHeight - r.top + 4) + 'px', left: left + 'px' }
        : { top: (r.bottom + 4) + 'px', left: left + 'px' })
    }
    place()
    if (anchored) return
    // Fixed panels are pinned to the viewport, so they have to be re-placed as the page
    // moves. capture: true because the page scrolls inside .page-scroll, not the window,
    // and scroll events from inner containers do not bubble.
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [open, anchored])

  const list = options || []
  const sel = multi ? (selected || []) : []
  const active = multi ? sel.length > 0 : !!value
  const searchable = list.length > 8
  const filtered = list.filter(o => (o.toLowerCase() + ' ' + String(show(o)).toLowerCase()).includes(search.toLowerCase())).slice(0, 200)
  const allSelected = filtered.length > 0 && filtered.every(o => staged.includes(o))

  const summary = multi
    ? (sel.length === 0 ? label : sel.length === 1 ? show(sel[0]) : `${label} · ${sel.length}`)
    : (value ? show(value) : label)

  const handleOpen = () => { setStaged([...sel]); setSearch(''); setOpen(true) }
  const handleApply = () => { onChange(staged.length ? staged : null); setOpen(false); setSearch('') }
  const handleClear = () => setStaged([])
  const toggleStaged = o => setStaged(s => s.includes(o) ? s.filter(x => x !== o) : [...s, o])
  const toggleAll = () => setStaged(s => allSelected ? s.filter(x => !filtered.includes(x)) : [...new Set([...s, ...filtered])])

  const isOn = o => multi ? staged.includes(o) : o === value

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button ref={btnRef} onClick={handleOpen}
        style={{
          display: 'flex', alignItems: 'center', gap: 6, padding: '7px 12px',
          border: `1.5px solid ${active ? C.acm : C.border2}`, borderRadius: 8,
          background: active ? C.acl : C.card, cursor: 'pointer', fontFamily: 'var(--font)',
          fontSize: 11.5, color: active ? C.t1 : C.t2, fontWeight: active ? 600 : 400,
          width: '100%', whiteSpace: 'nowrap', boxSizing: 'border-box',
        }}>
        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', textAlign: 'left' }}>{summary}</span>
        <span style={{ fontSize: 8, color: C.t3, flexShrink: 0 }}>{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        // anchored: absolute against the wrapper's RIGHT edge, which is the button's right
        // edge (the button is width:100% of the wrapper). Right-aligned because the trigger
        // sits at the right end of a card header, so opening leftward keeps the panel inside
        // the card rather than over the neighbouring chart. Layout moves it with the button,
        // so there is nothing to track and nothing to lag.
        //
        // otherwise: fixed, at coordinates measured from the button, which is the only way
        // out of the sidebar's overflow:hidden. Hidden until the first measurement lands so
        // it never paints for a frame in the corner.
        <div className={inline ? 'fd-fly' : undefined} style={{ zIndex: 9999, background: C.card, border: `1px solid ${C.border2}`, borderRadius: 10, boxShadow: '0 8px 28px rgba(0,0,0,.18)', width: 240, maxWidth: '85vw', maxHeight: 340, display: 'flex', flexDirection: 'column',
          ...(inline ? { position: 'static', visibility: 'visible' } : anchored
            ? { position: 'absolute', right: 0, ...(flip ? { bottom: 'calc(100% + 4px)' } : { top: 'calc(100% + 4px)' }) }
            : { position: 'fixed', visibility: pos ? 'visible' : 'hidden', ...(pos || { top: 0, left: 0 }) }),
        }}>
          {searchable && (
            <div style={{ padding: '7px 8px', borderBottom: `1px solid ${C.border}` }}>
              <input autoFocus value={search} onChange={e => setSearch(e.target.value)} placeholder="Search…"
                style={{ width: '100%', fontSize: 11.5, padding: '4px 8px', border: `1px solid ${C.border2}`, borderRadius: 6, outline: 'none', fontFamily: 'var(--font)', background: C.bg, boxSizing: 'border-box' }} />
            </div>
          )}
          {multi && filtered.length > 0 && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 12px 7px', cursor: 'pointer', fontSize: 12, fontWeight: 700, color: C.t1, borderBottom: `1px solid ${C.border}` }}>
              <input type="checkbox" checked={allSelected} onChange={toggleAll} style={{ accentColor: C.acm }} />
              <span>Select all</span>
            </label>
          )}
          <div style={{ overflowY: 'auto', flex: 1 }}>
            {!multi && (
              <div onClick={() => { onChange(null); setOpen(false); setSearch('') }}
                style={{ padding: '8px 12px', fontSize: 11.5, cursor: 'pointer', color: C.t3, borderBottom: `1px solid ${C.border}` }}>
                {/* The label is sometimes already a summary ("All sub-categories"), in
                    which case prefixing "All" reads as "All All sub-categories". */}
                {/^all\b/i.test(String(label)) ? label : `All ${label}`}
              </div>
            )}
            {filtered.map(o => {
              const on = isOn(o)
              return (
                <div key={o} onClick={() => { if (multi) toggleStaged(o); else { onChange(o); setOpen(false); setSearch('') } }}
                  style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '8px 12px', fontSize: 11.5, cursor: 'pointer', color: on ? C.t1 : C.t2, fontWeight: on ? 700 : 400, background: on ? C.acl : 'transparent' }}
                  onMouseEnter={e => { if (!on) e.currentTarget.style.background = C.bg }}
                  onMouseLeave={e => { if (!on) e.currentTarget.style.background = 'transparent' }}>
                  {multi && (
                    <span style={{ width: 13, height: 13, borderRadius: 3, flexShrink: 0, border: `1.5px solid ${on ? C.acm : C.border2}`, background: on ? C.acm : C.card, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, color: C.onAcc, fontWeight: 900 }}>
                      {on ? '✓' : ''}
                    </span>
                  )}
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{show(o)}</span>
                </div>
              )
            })}
            {!filtered.length && <div style={{ padding: '10px 12px', fontSize: 11.5, color: C.t3 }}>No match</div>}
          </div>
          {multi && (
            <div style={{ display: 'flex', gap: 6, padding: '8px', borderTop: `1px solid ${C.border}`, flexShrink: 0 }}>
              <button onClick={handleClear} style={{ flex: 1, padding: '5px 0', fontSize: 11.5, borderRadius: 6, border: `1px solid ${C.border2}`, background: C.card, color: C.t2, cursor: 'pointer', fontFamily: 'var(--font)', fontWeight: 500 }}>Clear</button>
              <button data-fd-apply={inline ? '' : undefined} onClick={handleApply} style={{ flex: 1, padding: '5px 0', fontSize: 11.5, borderRadius: 6, border: 'none', background: C.acm, color: '#1a1400', cursor: 'pointer', fontFamily: 'var(--font)', fontWeight: 700 }}>Apply</button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// Inline magnitude bar for a table cell — gives share-of-total a visual shape
// without spending a whole chart on it. Single hue: one series, one colour.
function ShareBar({ pct, children }) {
  const w = Math.max(0, Math.min(100, num(pct)))
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 7, justifyContent: 'center' }}>
      <span style={{ fontVariantNumeric: 'tabular-nums' }}>{children}</span>
      <span aria-hidden="true" style={{ width: 46, height: 5, borderRadius: 3, background: C.bg, flexShrink: 0, overflow: 'hidden' }}>
        <span style={{ display: 'block', width: w + '%', height: '100%', borderRadius: 3, background: SER.blue }} />
      </span>
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────
// Sum a set of cube rows into a totals object matching the API's `totals` shape.
function sumCube(rows) {
  const t = {}
  const add = (k, v) => { t[k] = (t[k] || 0) + (Number(v) || 0) }
  for (const r of rows) {
    add('n', r.n); add('cost', r.cost); add('charged_wt', r.wt); add('declared_wt', r.decl_wt)
    add('ship_value', r.value); add('surcharge', r.surcharge)
    add('overbilled_rows', r.over_n); add('overbilled_kg', r.over_kg); add('overbilled_cost', r.over_cost)
    add('rec_infl', r.rec_infl); add('rec_unexp', r.rec_unexp); add('reverse_n', r.reverse_n)
    add('rec_admit', r.rec_admit); add('rec_admit_n', r.rec_admit_n)
    add('rc_entitled', r.rc_entitled); add('rc_carrier', r.rc_carrier); add('rc_total', r.rc_total)
    add('rc_entitled_allin', r.rc_entitled_allin); add('rc_carrier_allin', r.rc_carrier_allin)
    add('rc_entitled_surcharge', r.rc_entitled_surcharge); add('inv_addons', r.inv_addons)
    add('inv_freight', r.inv_freight); add('rc_priced', r.rc_priced)
    add('rc_over_n', r.rc_over_n); add('rc_over_cost', r.rc_over_cost)
    add('rc_infl_n', r.rc_infl_n); add('rc_infl_cost', r.rc_infl_cost)
    add('claimable_n', r.claimable_n); add('claimable_rs', r.claimable_rs)
    add('margin_killer_n', r.margin_killer_n); add('margin_killer_cost', r.margin_killer_cost)
  }
  return t
}

// Re-derive the byZone / byMode / byMonth / byCourier / byPay breakdown arrays
// from the cube rows, so charts still work after a client-side filter.
// Rebuild the Cost by product tree from subCube for the selected billing period.
//
// byProduct is produced by productQ, which only runs on a live API request. On the cached
// path the static JSON carries the ALL-TIME table, so the month slicer used to leave this
// one table showing every month while its neighbours filtered — the tab header would read
// "Aug 2026" above an 8-month figure.
//
// subCube has the month and leg dimensions, so the same shape can be regrouped client-side
// at the selected period. `master` carries the per-sub-category weights forward from the
// unfiltered payload: product_master_weight is a 287-row lookup keyed on sub_category
// alone, so those two columns do not vary by month and need not be in the cube.
// `f` is the full filter object, not just the months: the cube path is taken whenever
// courier, zone, mode, payment or billing-status filters are active, and every other table
// on the tab narrows for those. subCube only carries zone and month as filterable
// dimensions, so zone is applied here and the rest cannot be — see the caller, which falls
// back to a live API request rather than showing a figure that ignores the slicer.
function cubeToByProduct(subCube, f, master) {
  if (!subCube?.length) return null
  const monthSet = f?.months?.length ? new Set(f.months) : null
  const zoneSet = f?.zones?.length ? new Set(f.zones) : null
  // subCube's `leg` is the same collapsed Forward/Reverse/RTO grouping the mode slicer
  // sends, so that filter can be honoured here too.
  const legSet = f?.modes?.length ? new Set(f.modes) : null
  const cats = new Map()
  const blank = () => ({
    n: 0, cost: 0, wt: 0, slabSum: 0, vwSum: 0, vwN: 0,
    fwdN: 0, fwdCost: 0, revN: 0, revCost: 0, rtoN: 0, rtoCost: 0,
    overSlabN: 0, underSlabN: 0, cmpN: 0,
  })
  const addTo = (a, r) => {
    const n = Number(r.n) || 0, cost = Number(r.cost) || 0
    a.n += n; a.cost += cost
    a.wt += Number(r.wt) || 0
    a.slabSum += Number(r.slab_sum) || 0
    a.vwSum += Number(r.vw_sum) || 0
    a.vwN += Number(r.vw_n) || 0
    // Counts, so they sum across the cube exactly like n does.
    a.overSlabN += Number(r.over_slab_n) || 0
    a.underSlabN += Number(r.under_slab_n) || 0
    a.cmpN += Number(r.cmp_n) || 0
    // Per-leg count and cost kept separately: the table shows an AVERAGE per leg, and an
    // average cannot be recovered from another average — only from its own sum and count.
    if (r.leg === 'Forward') { a.fwdN += n; a.fwdCost += cost }
    else if (r.leg === 'RTO') { a.rtoN += n; a.rtoCost += cost }
    else { a.revN += n; a.revCost += cost }
  }

  for (const r of subCube) {
    if (monthSet && !monthSet.has(r.month)) continue
    if (zoneSet && !zoneSet.has(r.zone)) continue
    if (legSet && !legSet.has(r.leg)) continue
    // productQ requires d.category IS NOT NULL, so its table has no '(unknown)' row.
    // subCube buckets those shipments instead of dropping them (it feeds the zone slicer,
    // which must still sum to the headline total). Excluding them here is what makes the
    // rebuild agree with the server to the rupee — carrying them through would add a
    // phantom Rs 82 L category that appears only when a month is selected.
    if (r.cat === '(unknown)') continue
    let c = cats.get(r.cat)
    if (!c) { c = { agg: blank(), subs: new Map() }; cats.set(r.cat, c) }
    addTo(c.agg, r)
    let s = c.subs.get(r.sub)
    if (!s) { s = blank(); c.subs.set(r.sub, s) }
    addTo(s, r)
  }

  const avg = (sum, n) => (n > 0 ? sum / n : null)
  const shape = (a, cat, sub) => {
    const m = master?.get(sub ?? `__CAT__:${cat}`) || {}
    return {
      cat, sub,
      n: a.n, cost: a.cost, avg_cost: avg(a.cost, a.n),
      fwd_n: a.fwdN, fwd_avg: avg(a.fwdCost, a.fwdN),
      rev_n: a.revN, rev_avg: avg(a.revCost, a.revN),
      rto_n: a.rtoN, rto_avg: avg(a.rtoCost, a.rtoN),
      cw_avg: avg(a.wt, a.n),
      cw_slab_avg: avg(a.slabSum, a.n),
      over_slab_n: a.overSlabN, under_slab_n: a.underSlabN, cmp_n: a.cmpN,
      vw_avg: avg(a.vwSum, a.vwN),
      // Not derivable from this cube — the modal slab and the distinct-slab count need the
      // per-shipment grain, which is aggregated away here. Carried from the all-time row so
      // the columns that use them stay populated rather than blanking out when a month is
      // selected; they describe the product, not the period.
      cw_slab_mode: m.cw_slab_mode ?? null,
      cw_slab_variants: m.cw_slab_variants ?? null,
      master_kg: m.master_kg ?? null,
      master_slab: m.master_slab ?? null,
    }
  }

  return [...cats.entries()]
    .map(([cat, c]) => ({
      ...shape(c.agg, cat, null),
      children: [...c.subs.entries()]
        .map(([sub, a]) => shape(a, cat, sub))
        .sort((x, y) => y.cost - x.cost),
    }))
    .sort((a, b) => b.cost - a.cost)
}

// Can Cost by product be rebuilt from subCube for this filter set?
//
// subCube carries only zone and month as filterable dimensions — no courier, payment,
// service type or billing status. The main cube has those, so every OTHER table on the tab
// narrows correctly for them; rebuilding byProduct while ignoring them would leave this one
// table reporting every courier under a single-courier header, which is the same class of
// bug as the all-time figures it replaced.
//
// When one of those is active the caller keeps the server's byProduct instead, which was
// computed with the full WHERE clause.
// Month, zone and leg ARE in subCube and are applied. These four are not, so the rebuilt
// table cannot narrow for them — the note under the card says so rather than presenting an
// unfiltered figure as a filtered one.
function productFiltersNotApplied(f) {
  const out = []
  if (f?.couriers?.length) out.push('courier')
  if (f?.payments?.length) out.push('payment')
  if (f?.accountTypes?.length) out.push('service type')
  if (f?.billing && f.billing !== 'all') out.push('billing status')
  return out
}

// Per-sub-category attributes that do not vary by month, indexed from the unfiltered
// payload so cubeToByProduct can carry them into a filtered rebuild.
function masterIndexFromByProduct(byProduct) {
  const m = new Map()
  for (const c of byProduct || []) {
    m.set(`__CAT__:${c.cat}`, c)
    for (const s of c.children || []) m.set(s.sub, s)
  }
  return m
}

function cubeToBreakdowns(rows) {
  const acc = (map, key, r) => {
    if (!map[key]) map[key] = {}
    const add = (k, v) => { map[key][k] = (map[key][k] || 0) + (Number(v) || 0) }
    add('n', r.n); add('cost', r.cost); add('wt', r.wt); add('decl_wt', r.decl_wt)
    add('value', r.value); add('surcharge', r.surcharge)
    add('over_n', r.over_n); add('over_kg', r.over_kg); add('over_cost', r.over_cost)
    // under_n is the courier table's Under Wt column. Leaving it out of this rebuild made
    // every courier read 0 under-weight as soon as a month was selected.
    add('under_n', r.under_n)
    add('rec_infl', r.rec_infl); add('rec_unexp', r.rec_unexp); add('rec_admit', r.rec_admit)
    add('rec_admit_n', r.rec_admit_n); add('reverse_n', r.reverse_n)
    add('claimable_n', r.claimable_n); add('claimable_rs', r.claimable_rs)
    add('rc_entitled', r.rc_entitled); add('rc_carrier', r.rc_carrier)
  }
  const byZone = {}, byMode = {}, byMonth = {}, byCourier = {}, byPay = {}, byCourierMonth = {}
  const bySlab = {}, byBand = {}
  for (const r of rows) {
    if (r.zone)    acc(byZone,    r.zone,    r)
    if (r.mode)    acc(byMode,    r.mode,    r)
    if (r.month)   acc(byMonth,   r.month,   r)
    if (r.courier_name) acc(byCourier, r.courier_name, r)
    if (r.payment) acc(byPay,     r.payment, r)
    if (r.courier_name && r.month) acc(byCourierMonth, `${r.courier_name}|${r.month}`, r)
    if (r.slab != null) {
      const sk = String(r.slab)
      acc(bySlab, sk, r)
      // track per-mode cost/n for fwd/rev/rto averages
      if (!bySlab[sk]._mode) bySlab[sk]._mode = {}
      const md = bySlab[sk]._mode
      md[r.mode] = md[r.mode] || { n: 0, cost: 0 }
      md[r.mode].n += Number(r.n) || 0
      md[r.mode].cost += Number(r.cost) || 0
    }
    if (r.band) {
      acc(byBand, r.band, r)
      if (!byBand[r.band].dim) byBand[r.band].dim = 'band'
    }
  }
  const toArr = (map) => Object.entries(map).map(([key, v]) => ({ key, ...v }))
  // Shape slabCosts to match the format slabRows expects
  const slabCosts = Object.entries(bySlab).map(([slab, v]) => {
    const md = v._mode || {}
    const fwd = md['Forward'] || { n: 0, cost: 0 }
    const rev = md['Reverse'] || { n: 0, cost: 0 }
    const rto = md['RTO'] || { n: 0, cost: 0 }
    return {
      slab: Number(slab),
      n: v.n,
      cost: v.cost,
      avg_cost: v.n ? v.cost / v.n : 0,
      cpk: v.wt ? v.cost / v.wt : 0,
      fwd_avg: fwd.n ? fwd.cost / fwd.n : 0,
      rev_avg: rev.n ? rev.cost / rev.n : 0,
      rto_avg: rto.n ? rto.cost / rto.n : 0,
      // Leg COUNTS, not just the averages. _mode already tracked these to compute the
      // averages above and then threw them away, so slabRows — and the CSV export that
      // reads it — saw zeros for every leg count on the cube path, which is the path taken
      // whenever a billing period is selected (i.e. nearly always).
      fwd_n: fwd.n, rev_n: rev.n, rto_n: rto.n,
      // Charged minus declared weight, averaged per shipment. Positive means the courier
      // billed heavier than we declared, which is what the claim columns price.
      // decl_wt is 0 for rows with no declared weight, so guard on it rather than on n to
      // avoid reporting a spurious gap equal to the full charged weight.
      avg_gap_kg: (v.n && v.decl_wt) ? (v.wt - v.decl_wt) / v.n : null,
      claim_rs: v.claimable_rs || 0,
      claim_n: v.claimable_n || 0,
    }
  }).sort((a, b) => a.slab - b.slab)
  const byBandArr = toArr(byBand).map(r => ({ ...r, key: BAND_LABEL[r.key] || r.key }))
  return { byZone: toArr(byZone), byMode: toArr(byMode), byMonth: toArr(byMonth), byCourier: toArr(byCourier), byPay: toArr(byPay), byCourierMonth: toArr(byCourierMonth), slabCosts, byBand: byBandArr }
}

// Filters that can be satisfied purely from the cube (no API needed).
function isCubeFilter(f, scope) {
  // originCity and exactSlab are NOT in the cube (it carries no origin_city column and is
  // pre-aggregated by band, not by exact slab), so either one must force an API request.
  // Omitting them here would serve stale cube rows and the filter would silently no-op.
  //
  // The FTL/PTL slicers are the same case: the cube is built from the B2C ledger and has
  // no freight_type or vehicle column, and its courier_name never matches a freight
  // transporter, so slicing it for those filtered the wrong rows by the wrong column.
  // The freight tab never uses the cube: every figure on it comes from the two B2B
  // tables, and `couriers` means transporter_name there rather than courier_name.
  if (scope === 'b2b') return false
  return !f.band && !f.destCity && !f.originCity && f.exactSlab == null
    && !f.freightTypes?.length && !f.vehicleTypes?.length
}

// Apply cube-compatible filters to cube rows.
function filterCube(cube, f) {
  return cube.filter(r => {
    if (f.couriers?.length && !f.couriers.includes(r.courier_name)) return false
    if (f.zones?.length && !f.zones.includes(r.zone)) return false
    if (f.modes?.length && !f.modes.includes(r.mode)) return false
    if (f.months?.length && !f.months.includes(r.month)) return false
    if (f.payments?.length && !f.payments.includes(r.payment)) return false
    // 'over' / 'ok' are the values the SegPair control actually sets and the API's WHERE
    // clause matches. This read 'overbilled' / 'clean', which nothing ever sends, so the
    // Billing Status filter was a silent no-op on the cube path: the tab returned the
    // unfiltered total and looked like it had simply found nothing to exclude.
    if (f.billing === 'over' && !r.is_overbilled) return false
    if (f.billing === 'ok' && r.is_overbilled) return false
    return true
  })
}

// Mobile-only swipe carousel for hero KPI tiles — hidden on desktop via CSS class.
function CostKpiCarousel({ children }) {
  const count = Children.count(children)
  const scrollRef = useRef(null)
  const [activeIdx, setActiveIdx] = useState(0)
  const onScroll = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    setActiveIdx(Math.min(count - 1, Math.round(el.scrollLeft / (el.offsetWidth * 0.72 + 10))))
  }, [count])
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [onScroll])
  return (
    <>
      {/* Mobile carousel */}
      <div className="cost-kpi-carousel-wrap" style={{ display: 'none' }}>
        <div ref={scrollRef} style={{ display: 'flex', gap: 10, overflowX: 'auto', scrollSnapType: 'x mandatory', WebkitOverflowScrolling: 'touch', paddingBottom: 4 }}
          className="cost-kpi-carousel-inner">
          {children}
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 5, marginTop: 8 }}>
          {Array.from({ length: count }).map((_, i) => (
            <div key={i} style={{ width: i === activeIdx ? 16 : 6, height: 6, borderRadius: 3, background: i === activeIdx ? C.acc : C.border2, transition: 'all .2s' }} />
          ))}
        </div>
      </div>
      {/* Desktop grid — hidden on mobile */}
      <div className="cost-kpi-desktop-grid">
        {children}
      </div>
    </>
  )
}

// Master switch for the Recoverable section — see the render guard below.
const RECOVERABLE_VISIBLE = false

// Shared width for the Cost by Product measure columns, so all ten size identically
// rather than each stretching to fit its own header text.
const W = 104

// Why the RTO column is not comparable with Forward/Reverse. Shown on hover.
const RTO_NOTE = "Return-to-origin leg. Six couriers (Delhivery, Ekart, ElasticRun, Shadowfax, SkyAir, Swift) bundle the original forward leg into the RTO invoice, so that portion is subtracted here: this is the return's own incremental cost, not the full invoice. Bluedart and Urbanbolt bill the return separately, so theirs passes through as-is. Not comparable with Forward and Reverse, which are full per-leg costs."

export default function LogisticsCostPage({ externalFilters, setExternalFilters, allowedTabs, onOpenAllocation, onOpenCreditNotes, onMobileCtrl, v2 = false, onDeskCtrl } = {}) {
  const isMobile = typeof window !== 'undefined' && window.innerWidth <= 768
  const [agg, setAgg] = useState(null)
  const [b2bRows, setB2bRows] = useState(null)
  // B2B aggregates (lanes, transporters, months, freight types) for the B2B tab.
  const [b2b, setB2b] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const API = import.meta.env.VITE_API_URL || ''
  const [internalFilters, setInternalFilters] = useState(EMPTY_FILTERS)
  // The SHARED filter object (courier, zone, payment, ...). Months are layered per scope
  // below — see the note there.
  const sharedFilters = externalFilters || internalFilters
  const setSharedFilters = setExternalFilters || setInternalFilters
  // Month selection is PER SCOPE. Without this, a month picked on B2C also applied to
  // Overview and FTL/PTL because all three read this same object — which also made the
  // period chip look stuck when switching tabs. The three tabs report on different ledgers
  // with different uploaded months, so each keeps its own period.
  // Pre-seed the default billing month so the very first fetch already has months set
  // and never shows the all-time total even for one frame.
  const [monthsByScope, setMonthsByScope] = useState(() => {
    const dm = defaultBillingMonth()
    return { all: [dm], b2c: [dm], b2b: [dm], tpl: [dm] }
  })
  const [opts, setOpts] = useState({ months: [], zones: [], modes: [], payments: [], couriers: [], transporters: [], vehicleTypes: [], freightTypes: [], accountTypes: [], cities: [], originCities: [], slabs: [] })
  const [sidebarOpen, setSidebarOpen] = useState(false)
  // 'all' = B2B + B2C summary · 'b2c' = courier detail · 'b2b' = lane-wise freight
  const [scope, setScope] = useState(() => {
    if (!allowedTabs || allowedTabs.includes('logistics:cost') || allowedTabs.includes('logistics:cost:all')) return 'all'
    if (allowedTabs.includes('logistics:cost:b2c')) return 'b2c'
    if (allowedTabs.includes('logistics:cost:b2b')) return 'b2b'
    if (allowedTabs.includes('logistics:cost:tpl')) return 'tpl'
    return 'all'
  })
  // Scroll to top when switching scope tabs so content doesn't jump
  useEffect(() => {
    document.querySelector('.page-scroll')?.scrollTo({ top: 0, behavior: 'instant' })
  }, [scope])
  // Phones (≤768px, phone landscape): the app header carries the sub-tabs, month pill, filters and
  // "⋯" (LOGISTICS_MOBILE_REDESIGN_PROMPT.md §1), so this page's toolbar is hidden and the sheets
  // they open live here. Below 1024px the month picker is a bottom sheet instead of the popover.
  const bp = useBreakpoint()
  const costMobile = bp.width < 1024 || bp.isPhoneLandscape
  // New desktop layout only: a bill with no vehicle type reads "Not specified" rather than a bare dash.
  const NOVEH = v2 && !costMobile ? 'Not specified' : '—'
  const phoneHeader = bp.width <= 768 || bp.isPhoneLandscape
  const [monthsOpen, setMonthsOpen] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)

  // Effective filters: the shared object with THIS scope's months layered on. Everything
  // downstream (the API body, monthWindow, the cubes) keeps reading filters.months.
  const filters = useMemo(
    () => ({ ...sharedFilters, months: monthsByScope[scope] ?? sharedFilters.months ?? [] }),
    [sharedFilters, monthsByScope, scope],
  )
  // Trend callouts describe this month against the one before it (the last selected month; the newest when none is selected).
  const selMonth = useMemo(() => [...(filters.months || [])].sort().pop() || null, [filters.months])

  // A write touching `months` lands in this scope's slot; anything else goes to the shared
  // object, so courier/zone/payment keep applying across tabs as they did before.
  const setFilters = useCallback(next => {
    const applied = typeof next === 'function' ? next(filters) : next
    if (applied && Object.prototype.hasOwnProperty.call(applied, 'months')) {
      const { months, ...rest } = applied
      setMonthsByScope(m => ({ ...m, [scope]: months }))
      if (Object.keys(rest).length) setSharedFilters(f => ({ ...f, ...rest }))
      return
    }
    setSharedFilters(next)
  }, [filters, scope, setSharedFilters])

  const [reloadKey, setReloadKey] = useState(0)

  // Raw full-dataset JSON — loaded once from CDN, never re-fetched for cube-compatible filters.
  const [baseData, setBaseData] = useState(null)
  // b2b never uses the cube so we can't store its data in baseData (that would re-trigger the
  // effect on every load). Track "already served from static" with a ref instead.
  const b2bStaticServed = useRef(false)

  // The API request key. tplPartners/tplSites/tplLocations are stripped: 3PL aggregates
  // arrive from the server's filter-independent refCache and are narrowed on the client, so
  // including them here would refetch the entire cost ledger every time a warehousing chip
  // is clicked and come back with identical data.
  const filterKey = useMemo(() => {
    const { tplPartners: _tp, tplSites: _ts, tplLocations: _tl, ...apiFilters } = filters
    // scope rides along so the API can skip the heavy B2C detail queries when a tab does not
    // display them. It is part of the key on purpose: two scopes return different payloads,
    // so they must not share a cache entry.
    return JSON.stringify({ ...apiFilters, scope })
  }, [filters, scope])

  // The three 3PL slicers, as their own key. They are deliberately absent from filterKey so
  // they never trigger a refetch — but the effect below ALSO does the client-side narrowing,
  // and it only re-runs when its dependencies change. Keyed on filterKey alone, clicking a
  // 3PL partner changed `filters` without changing anything the effect watched, so the
  // narrowing never ran and the slicer did nothing at all.
  const tplFilterKey = useMemo(
    () => JSON.stringify([filters.tplPartners || [], filters.tplSites || [], filters.tplLocations || []]),
    [filters.tplPartners, filters.tplSites, filters.tplLocations],
  )
  const scanRef = useRef(0)
  // The filter key the payload in `agg` answers. While a server filter (or the scope) has changed and the new answer is on its way, the page
  // shows the skeleton instead of the previous numbers (stale-number rule); page-level selections (filters, tabs, drill) are not touched,
  // so every selection stays and only the numbers wait.
  const [aggKey, setAggKey] = useState(null)

  useEffect(() => {
    const ctl = new AbortController()
    const myRun = ++scanRef.current
    const setAggK = v => { setAgg(v); setAggKey(filterKey) }
    // filterKey has the 3PL slicers stripped out, so they are added back here. Everything
    // downstream reads `f`, including the client-side 3PL narrowing — without this it would
    // see tplPartners as undefined and filter nothing even when the effect does re-run.
    const [tplPartnersSel, tplSitesSel, tplLocationsSel] = JSON.parse(tplFilterKey)
    const f = { ...JSON.parse(filterKey), tplPartners: tplPartnersSel, tplSites: tplSitesSel, tplLocations: tplLocationsSel }

    // If the base data is loaded AND the filter can be handled by the cube, skip the API.
    if (baseData?.cube && isCubeFilter(f, scope)) {
      const filtered = filterCube(baseData.cube, f)
      const totals = sumCube(filtered)
      // dt_*/dc_* come from refCache and are filter-independent — they are not in the cube
      // rows, so they must be carried over from the unfiltered base or they read as zero.
      const BASE_TOTALS = baseData.totals || {}
      const FILTER_INDEPENDENT_KEYS = ['dc_n', 'dc_ours', 'dc_theirs', 'dc_invoiced',
        'dc_weight_n', 'dc_rate_n', 'dt_ours', 'dt_theirs', 'dt_invoiced', 'dt_weight_n',
        'dt_rate_n', 'dt_weight_claim', 'dt_rate_claim']
      FILTER_INDEPENDENT_KEYS.forEach(k => { if (BASE_TOTALS[k] != null) totals[k] = BASE_TOTALS[k] })
      const breakdowns = cubeToBreakdowns(filtered)
      // Merge totals + breakdowns into the base response shape, preserving filter-independent fields.
      const merged = {
        ...baseData,
        totals,
        byZone: breakdowns.byZone,
        byMode: breakdowns.byMode,
        byMonth: breakdowns.byMonth,
        byCourier: breakdowns.byCourier,
        byPay: breakdowns.byPay,
        byCourierMonth: breakdowns.byCourierMonth,
        slabCosts: breakdowns.slabCosts,
        byBand: breakdowns.byBand,
        // Cost by product, rebuilt for the selected period. Without this the table kept
        // the all-time figures from the static payload while every other table on the tab
        // honoured the month slicer. Falls back to the unfiltered tree if subCube is
        // missing, which is better than an empty table.
        byProduct: cubeToByProduct(
          baseData.subCube, f, masterIndexFromByProduct(baseData.byProduct),
        ) || baseData.byProduct,
      }
      setAggK(shapeResponse(merged))
      // Recalculate b2b / tpl totals from the month rows for the current selection so the
      // Overview tiles stay consistent with what FTL/PTL and 3PL tabs show. Also for "All"
      // (months = []): skipping that case left the previous selection's cost in place, e.g.
      // FTL/PTL 60.48L instead of 4.23Cr and 3PL 57.77L instead of 2.85Cr.
      {
        const mSet = f.months?.length ? new Set(f.months) : null
        const inSel = k => !mSet || mSet.has(k)
        setB2b(prev => {
          if (!prev) return prev
          const next = { ...prev }
          if (baseData.b2bMonths?.length) {
            const selMonths = baseData.b2bMonths.filter(r => inSel(r.key || r.month_year || r.month))
            const b2bAgg = selMonths.reduce((acc, r) => ({ trips: acc.trips + (r.trips || 0), cost: acc.cost + (r.cost || 0) }), { trips: 0, cost: 0 })
            next.totals = { ...prev.totals, trips: b2bAgg.trips, cost: b2bAgg.cost, avg_cost: b2bAgg.trips ? b2bAgg.cost / b2bAgg.trips : 0 }
          }
          if (baseData.tplWhMonths?.length) {
            const tplRows = baseData.tplWhMonths.filter(r => inSel(r.month_year))
            const tplCost = tplRows.reduce((a, r) => a + (Number(r.cost) || 0), 0)
            next.tplTotals = prev.tplTotals ? { ...prev.tplTotals, cost: tplCost } : { cost: tplCost }
          }
          return next
        })
      }
      setLoading(false)
      return
    }

    // FTL/PTL and 3PL: filter b2b/tpl arrays client-side from baseData — no API call needed.
    if (baseData && (scope === 'b2b' || scope === 'tpl')) {
      const months = f.months?.length ? new Set(f.months) : null
      const transporters = f.transporters?.length ? new Set(f.transporters) : null
      const vehicleTypes = f.vehicleTypes?.length ? new Set(f.vehicleTypes) : null
      const freightTypes = f.freightTypes?.length ? new Set(f.freightTypes) : null
      const tplPartners = f.tplPartners?.length ? new Set(f.tplPartners) : null
      const tplSites = f.tplSites?.length ? new Set(f.tplSites) : null

      // baseData.b2b holds raw invoice rows, which DO use transporter_name / vehicle_type.
      // The aggregated arrays below use shorter names and are filtered separately.
      const b2bFilter = r =>
        (!months || months.has(r.month_year || r.key || r.month)) &&
        (!transporters || transporters.has(r.transporter_name)) &&
        (!vehicleTypes || vehicleTypes.has(r.vehicle_type)) &&
        (!freightTypes || freightTypes.has(r.freight_type))

      // Field names follow the API payload: tplWhMonths carries `partner` and `warehouse`
      // (not logistics_partner / warehouse_name), and rows are keyed by `month_year`.
      const tplFilter = r =>
        (!months || months.has(r.month_year || r.key || r.month)) &&
        (!tplPartners || tplPartners.has(r.partner)) &&
        (!tplSites || tplSites.has(r.warehouse))
      const filteredB2b = (baseData.b2b || []).filter(b2bFilter)
      // b2bLanes is aggregated ACROSS transporters — it carries a `transporters` COUNT, not
      // a name — so there is nothing on it to filter by, and testing a name dropped all 51
      // lanes to zero. b2bLaneVeh is the finer grain that does carry `transporter`, so the
      // lane table is rebuilt from it whenever a carrier-level slicer is active.
      const laneNarrowed = transporters || vehicleTypes || freightTypes || months
      const filteredB2bLanes = !laneNarrowed
        ? (baseData.b2bLanes || [])
        : Object.values((baseData.b2bLaneVeh || [])
            .filter(r =>
              (!months || months.has(r.month_year)) &&
              (!transporters || transporters.has(r.transporter)) &&
              (!vehicleTypes || vehicleTypes.has(r.vehicle)) &&
              (!freightTypes || freightTypes.has(r.freight_type)))
            .reduce((acc, r) => {
              const a = acc[r.lane] || (acc[r.lane] = {
                lane: r.lane, origin_location: r.origin, destination_location: r.dest,
                trips: 0, cost: 0, min_cost: Infinity, max_cost: 0,
                _carriers: new Set(), card_cost: 0, variance: 0, priced_trips: 0,
              })
              a.trips += r.trips || 0
              a.cost += r.cost || 0
              // Extremes across the surviving rows, so min/max still answer "cheapest and
              // dearest this lane was billed at" for the current selection.
              if (r.min_cost != null) a.min_cost = Math.min(a.min_cost, r.min_cost)
              if (r.max_cost != null) a.max_cost = Math.max(a.max_cost, r.max_cost)
              a._carriers.add(r.transporter)
              a.card_cost += r.card_cost || 0
              a.variance += r.variance || 0
              a.priced_trips += r.priced_trips || 0
              return acc
            }, {}))
            .map(a => ({
              ...a,
              avg_cost: a.trips ? a.cost / a.trips : 0,
              min_cost: a.min_cost === Infinity ? 0 : a.min_cost,
              transporters: a._carriers.size,
              _carriers: undefined,
            }))
            .sort((x, y) => y.cost - x.cost)
      const filteredB2bTrans = (baseData.b2bTrans || []).filter(r =>
        (!transporters || transporters.has(r.key || r.transporter_name))
      )
      // b2bMonths is aggregated ACROSS transporters, vehicles and freight types, so filtering
      // it by month alone left the monthly series — and b2bTotals, which is summed from it —
      // reporting every carrier no matter what was selected: picking Jopadevi still showed
      // 3,62,55,450 rather than its own 2,63,35,600.
      //
      // b2bTransMonths carries the same measure at (month, transporter, vehicle,
      // freight_type) grain, so the series is rebuilt from it whenever one of those slicers
      // is active. Note the column is `billed` there and `cost` here.
      const monthsNarrowed = transporters || vehicleTypes || freightTypes
      const filteredB2bMonths = !monthsNarrowed
        ? (baseData.b2bMonths || []).filter(r => !months || months.has(r.key || r.month_year))
        : Object.values((baseData.b2bTransMonths || [])
            .filter(r =>
              (!months || months.has(r.month)) &&
              (!transporters || transporters.has(r.transporter)) &&
              (!vehicleTypes || vehicleTypes.has(r.vehicle)) &&
              (!freightTypes || freightTypes.has(r.freight_type)))
            .reduce((acc, r) => {
              const a = acc[r.month] || (acc[r.month] = { key: r.month, trips: 0, cost: 0 })
              a.trips += r.trips || 0
              a.cost += r.billed || 0
              return acc
            }, {}))
            .sort((x, y) => String(x.key).localeCompare(String(y.key)))
      // Transporter Trend source — month clause omitted for the same reason as varMonths.
      const filteredB2bTransMonths = (baseData.b2bTransMonths || []).filter(r =>
        (!transporters || transporters.has(r.transporter)) &&
        (!vehicleTypes || vehicleTypes.has(r.vehicle)) &&
        (!freightTypes || freightTypes.has(r.freight_type))
      )
      // tplMonths is pre-aggregated ACROSS partners and warehouses — it has no partner or
      // warehouse column to test, so a partner filter applied to it matched nothing and
      // zeroed the tab. When either of those slicers is active the month series has to be
      // rebuilt from tplWhMonths, which is the finest grain that still carries them.
      const tplMonthsSrc = (baseData.tplWhMonths || []).filter(tplFilter)
      const filteredTplMonths = (tplPartners || tplSites)
        ? Object.values(tplMonthsSrc.reduce((acc, r) => {
            const k = r.month_year
            const a = acc[k] || (acc[k] = { key: k, cost: 0, operation_fee: 0, rental_fee: 0, other_fee: 0, shipments: 0, weight_kg: 0 })
            a.cost += r.cost || 0
            a.operation_fee += r.operation_fee || 0
            a.rental_fee += r.rental_fee || 0
            a.other_fee += r.other_fee || 0
            a.shipments += r.shipments || 0
            a.weight_kg += r.weight_kg || 0
            return acc
          }, {})).sort((x, y) => String(x.key).localeCompare(String(y.key)))
        : (baseData.tplMonths || []).filter(r => !months || months.has(r.key || r.month_year))
      // tplWarehouses and tplWhMonths are deliberately NOT narrowed here. They are passed
      // through whole so the 3PL slicers keep their full option lists, and the `tpl` memo
      // applies the live filters to them when it derives the tab's figures.

      // Recompute b2bTotals from filtered b2bMonths (pre-aggregated, accurate)
      const b2bTotalsAgg = filteredB2bMonths.reduce((acc, r) => ({
        trips: acc.trips + (r.trips || 0),
        cost: acc.cost + (r.cost || 0),
      }), { trips: 0, cost: 0 })
      const b2bTotals = {
        ...baseData.b2bTotals,
        trips: b2bTotalsAgg.trips,
        cost: b2bTotalsAgg.cost,
        avg_cost: b2bTotalsAgg.trips > 0 ? b2bTotalsAgg.cost / b2bTotalsAgg.trips : 0,
        transporters: filteredB2bTrans.length,
        lanes: filteredB2bLanes.length,
      }

      // Recompute tplTotals from filtered tplMonths
      const tplTotals = filteredTplMonths.reduce((acc, r) => ({
        rows: (acc.rows || 0) + (r.rows || 1),
        partners: acc.partners,
        warehouses: acc.warehouses,
        months: acc.months,
        cost: (acc.cost || 0) + (r.cost || 0),
        operation_fee: (acc.operation_fee || 0) + (r.operation_fee || 0),
        rental_fee: (acc.rental_fee || 0) + (r.rental_fee || 0),
        other_fee: (acc.other_fee || 0) + (r.other_fee || 0),
      }), { rows: 0, partners: baseData.tplTotals?.partners || 0, warehouses: baseData.tplTotals?.warehouses || 0, months: filteredTplMonths.length, cost: 0, operation_fee: 0, rental_fee: 0, other_fee: 0 })

      setAggK(shapeResponse(baseData))
      setB2bRows(filteredB2b)
      setB2b({
        lanes: filteredB2bLanes,
        totals: b2bTotals,
        transporters: filteredB2bTrans,
        months: filteredB2bMonths,
        // The full ledger months, for the trend series and month-on-month: `months` is cut to the selection.
        allMonths: baseData.b2bMonths || [],
        types: (baseData.b2bTypes || []).filter(r => (!freightTypes || freightTypes.has(r.key))),
        variance: baseData.b2bVar || null,
        // NO month clause: this is the month-grain series the trend charts and every
        // month-over-month figure read, and narrowing it to the selected billing period
        // leaves one point — a flat chart and a null MoM. The other three slicers apply
        // as normal, so picking a transporter still redraws the trend for that carrier.
        varMonths: (baseData.b2bVarMonths || []).filter(r =>
          (!transporters || transporters.has(r.transporter)) &&
          (!vehicleTypes || vehicleTypes.has(r.vehicle)) &&
          (!freightTypes || freightTypes.has(r.freight_type))
        ),
        transMonths: filteredB2bTransMonths,
        vehicles: (baseData.b2bVehicles || []).filter(r => (!months || months.has(r.month_year)) && (!vehicleTypes || vehicleTypes.has(r.vehicle))),
        laneVeh: baseData.b2bLaneVeh || [],
        rateCmp: baseData.b2bRateCmp || [],
        sole: baseData.b2bSole || null,
        fixedVeh: baseData.fixedVeh || null,
        // NOT narrowed to the selection: the fixedVeh memo carries the last uploaded month
        // forward into months with no upload, so it needs the earlier months to be present.
        fixedVehMonths: baseData.fixedVehMonths || [],
        tplTotals,
        // NOT narrowed to the selection. These three arrays are what the 3PL slicers build
        // their option lists from, so filtering them here made each slicer delete its own
        // alternatives: picking Hexalog left Hexalog as the only chip, with no way to add
        // a second partner or see what else existed. Same self-narrowing the month slicer
        // had.
        //
        // Passing them whole is also correct for the numbers: the `tpl` memo re-derives
        // every figure from tplWhMonths against the live filters, so narrowing here was
        // doing the same work twice rather than contributing anything.
        tplPartners: baseData.tplPartners || [],
        tplMonths: filteredTplMonths,
        tplWarehouses: baseData.tplWarehouses || [],
        tplWhMonths: baseData.tplWhMonths || [],
      })
      setLoading(false)
      return
    }

    ;(async () => {
      setLoading(true); setError(null)
      try {
        let j
        // Try CDN static file on first load. months is excluded from this check because the
        // static JSON carries ALL months and b2b/tpl data is filtered client-side — the
        // auto-selected last-N months should never force a live BQ call.
        const isDefaultFilters = !f.zones?.length && !f.modes?.length &&
          !f.payments?.length && !f.couriers?.length && !f.accountTypes?.length &&
          !f.band && !f.destCity && !f.originCity && f.exactSlab == null &&
          (!f.billing || f.billing === 'all') &&
          !f.transporters?.length && !f.vehicleTypes?.length && !f.freightTypes?.length

        const wantsStatic = isDefaultFilters && !baseData
        if (wantsStatic) {
          const staticRes = await authFetch('/logistics-cost-data.json', { signal: ctl.signal, cache: 'no-cache' }).catch(() => null)
          if (staticRes?.ok) {
            const data = await staticRes.json()
            const age = data.asOf ? (Date.now() - new Date(data.asOf).getTime()) : Infinity
            if (age < 48 * 60 * 60 * 1000) { j = data }
          }
        }

        if (!j) {
          const res = await authFetch(`${API}/api/logistics-cost`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: filterKey,
            signal: ctl.signal,
          })
          if (!res.ok) {
            const body = await res.json().catch(() => ({}))
            throw new Error(body.error || `Server returned ${res.status}`)
          }
          j = await res.json()
        }

        if (scanRef.current !== myRun) return

        // Cache the full base response so future filters (cube for B2C, raw arrays for b2b/tpl) are instant.
        if (isDefaultFilters && j.cube) setBaseData(j)

        // When months are pre-selected (always, since monthsByScope is seeded at init),
        // filter the cube immediately so B2C agg shows the correct month from frame 1.
        const initMonths = f.months?.length ? new Set(f.months) : null
        if (initMonths && j.cube) {
          const filtered = filterCube(j.cube, f)
          const totals = sumCube(filtered)
          const BASE_TOTALS = j.totals || {}
          const FILTER_INDEPENDENT_KEYS = ['dc_n', 'dc_ours', 'dc_theirs', 'dc_invoiced',
            'dc_weight_n', 'dc_rate_n', 'dt_ours', 'dt_theirs', 'dt_invoiced', 'dt_weight_n',
            'dt_rate_n', 'dt_weight_claim', 'dt_rate_claim']
          FILTER_INDEPENDENT_KEYS.forEach(k => { if (BASE_TOTALS[k] != null) totals[k] = BASE_TOTALS[k] })
          // Cost by product for the pre-selected period. This is the path a FIRST load
          // takes — months are always seeded at init — so without it the table opened on
          // all-time figures under an "Aug 2026" header, which is what made the mismatch
          // visible before any slicer had been touched.
          const byProduct = cubeToByProduct(
            j.subCube, f, masterIndexFromByProduct(j.byProduct),
          ) || j.byProduct
          setAggK(shapeResponse({ ...j, totals, byProduct }))
        } else {
          setAggK(shapeResponse(j))
        }
        setB2bRows(j.b2b || [])
        const initB2bTotals = (() => {
          if (!initMonths || !(j.b2bMonths?.length)) return j.b2bTotals || { trips: 0, cost: 0 }
          const sel = j.b2bMonths.filter(r => initMonths.has(r.key || r.month_year || r.month))
          const agg = sel.reduce((a, r) => ({ trips: a.trips + (r.trips||0), cost: a.cost + (r.cost||0) }), { trips: 0, cost: 0 })
          return { ...j.b2bTotals, trips: agg.trips, cost: agg.cost, avg_cost: agg.trips ? agg.cost/agg.trips : 0 }
        })()
        setB2b({
          lanes: j.b2bLanes || [],
          totals: initB2bTotals,
          transporters: j.b2bTrans || [],
          months: j.b2bMonths || [],
          types: j.b2bTypes || [],
          // Contract variance against the signed rate card, plus the coverage gap that
          // bounds it. Kept on the b2b object so every FTL/PTL view reads one source.
          variance: j.b2bVar || null,
          varMonths: j.b2bVarMonths || [],
          transMonths: j.b2bTransMonths || [],
          vehicles: j.b2bVehicles || [],
          laneVeh: j.b2bLaneVeh || [],
          rateCmp: j.b2bRateCmp || [],
          sole: j.b2bSole || null,
          // Vehicles on a standing monthly charge. Separate from totals on purpose —
          // these have no trips or lanes, so they must not reach any per-trip figure.
          fixedVeh: j.fixedVeh || null,
          fixedVehMonths: j.fixedVehMonths || [],
          // 3PL warehousing. Carried here so one fetch serves every scope, but kept as
          // its own block: warehousing bills per site per month, not per shipment, so it
          // shares no denominator with the freight or parcel figures.
          // Pre-filter tplTotals to the default billing month so Total Logistics Cost
          // never flashes the all-months 3PL total on initial load (same pattern as b2bTotals above).
          tplTotals: (() => {
            if (!initMonths || !(j.tplWhMonths?.length)) return j.tplTotals || null
            const rows = j.tplWhMonths.filter(r => initMonths.has(r.month_year))
            const cost = rows.reduce((a, r) => a + (Number(r.cost) || 0), 0)
            return j.tplTotals ? { ...j.tplTotals, cost } : { cost }
          })(),
          tplPartners: j.tplPartners || [],
          tplMonths: j.tplMonths || [],
          tplWarehouses: j.tplWarehouses || [],
          // Per-site, per-month rates for the Warehouse Trend chart. Easy to miss: this
          // object is an explicit field list, so a key added to the API response but not
          // here arrives as undefined and the chart renders its axes and legend with no
          // lines — which is exactly how this one failed.
          tplWhMonths: j.tplWhMonths || [],
        })
        if (j.options) {
          setOpts({
            months: j.options.months || [],
            zones: j.options.zones || [],
            modes: j.options.modes || [],
            payments: j.options.payments || [],
            couriers: j.options.couriers || [],
            transporters: j.options.transporters || [],
            vehicleTypes: j.options.vehicle_types || [],
            freightTypes: j.options.freight_types || [],
            accountTypes: j.options.account_types || [],
            cities: j.options.cities || [],
            // Pickup cities and exact slabs. This object is rebuilt from scratch on every
            // response, so a key omitted here is dropped even when the API sends it.
            originCities: j.options.originCities || [],
            slabs: j.options.slabs || [],
          })
        }
      } catch (e) {
        if (e.name === 'AbortError') return
        if (scanRef.current === myRun) setError(e.message || String(e))
      } finally {
        if (scanRef.current === myRun) setLoading(false)
      }
    })()

    return () => ctl.abort()
  }, [filterKey, tplFilterKey, API, reloadKey, baseData, scope])

  // ── Derived views ──
  const kpis = useMemo(() => {
    if (!agg || !agg.n) return null
    const avgCost = agg.cost / agg.n
    const cpk = perKg(agg.cost, agg.chargedWt)
    const costPctValue = agg.shipValue > 0 ? (agg.cost / agg.shipValue) * 100 : null
    return {
      total: agg.cost,
      shipments: agg.n,
      avgCost,
      cpk,
      costPctValue,
      chargedWt: agg.chargedWt,
      weightGap: agg.chargedWt - agg.declaredWt,
      overbilledPct: (agg.overbilledRows / agg.n) * 100,
      overbilledCost: agg.overbilledCostEst,
      // slabPct / slabExcessKg / slabExcessCost / slabBillable removed (Oct 2026): assigned
      // here and never read by any JSX, export or other tab. They came from the deleted
      // slab_n/kg/cost columns, which double-counted over_n/over_kg/over_cost on a mixed
      // raw-vs-slab basis. slabBillable was worse — shapeResponse never set agg.slabBillable
      // at all, so it was permanently undefined.
      // NOTE: the `slabRows` const below is a DIFFERENT thing — the Weight slab detail table,
      // built from agg.slabCosts. It shadows the agg field that used to live here and is very
      // much alive; do not fold the two together.
      // No separate RTO figure: RTO now reports inside the Reverse bucket, so the
      // "Wasted Freight (Returns)" tile covers it via reverseBurden.
      surchargePct: agg.cost > 0 ? (agg.surcharge / agg.cost) * 100 : 0,
    }
  }, [agg])

  const monthSeries = useMemo(() => {
    if (!agg) return []
    const rows = Object.entries(agg.byMonth)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([m, b]) => ({
        month: monthLabel(m),
        raw: m,
        cost: b.cost,
        shipments: b.n,
        avgCost: b.n ? b.cost / b.n : 0,
        cpk: perKg(b.cost, b.wt) ?? 0,
        wt: b.wt,
        pctGmv: b.value > 0 ? (b.cost / b.value) * 100 : null,
        claim: b.claimableRs || 0,
        surchargePct: b.cost > 0 ? (b.surcharge / b.cost) * 100 : 0,
      }))
    // No indexing: the trend chart plots native ₹, so there is nothing to normalise.
    return rows
  }, [agg])

  // Window for the Monthly Trend chart: 1, 3 or 6 months back, or everything.
  const [trendMonths, setTrendMonths] = useState(6)

  // The trend series is built from the CUBE, not from monthSeries.
  //
  // monthSeries reads agg.byMonth, which the server has already narrowed to the selected
  // billing period. With the page defaulting to a single month that would collapse this
  // chart to one bar — and "is our freight bill rising" is precisely the question a
  // one-month window cannot answer.
  //
  // byCourierMonth is derived from the cube at (courier, month) grain and arrives
  // unfiltered, so re-aggregating it here keeps every month while still honouring the
  // courier slicer: narrowing to Bluedart redraws the trend for Bluedart rather than
  // ignoring the selection. Zone and mode are deliberately not applied — they are
  // rewritten before the cube is grouped, so filtering them on raw values returns zero.
  //
  // Falls back to monthSeries when the cube is absent (the b2b/tpl scopes never load one),
  // so those tabs keep working rather than rendering an empty chart.
  const trendRows = useMemo(() => {
    // trendAll, NOT byCourierMonth: the cube is filtered server-side by the selected
    // billing period, so byCourierMonth genuinely only contains the chosen month — no
    // client-side re-aggregation can recover history the server never sent. trendAll
    // lives in the filter-independent refCache and now carries courier_name, so it has
    // every month AND can still honour the courier slicer.
    const src = agg?.trendAll || []
    if (!src.length) return monthSeries
    const sel = filters.couriers || []
    const C = sel.length ? new Set(sel) : null
    const by = new Map()
    for (const r of src) {
      if (C && !C.has(r.courier_name)) continue
      const m = r.month_year
      if (!m) continue
      if (!by.has(m)) by.set(m, { raw: m, cost: 0, shipments: 0, wt: 0, value: 0 })
      const a = by.get(m)
      a.cost += num(r.cost)
      a.shipments += num(r.n)
      a.wt += num(r.wt)
      a.value += num(r.value)
    }
    return [...by.values()]
      .sort((a, b) => String(a.raw).localeCompare(String(b.raw)))
      .map(a => ({
        month: monthLabel(a.raw),
        raw: a.raw,
        cost: a.cost,
        shipments: a.shipments,
        avgCost: a.shipments ? a.cost / a.shipments : 0,
        cpk: perKg(a.cost, a.wt) ?? 0,
        wt: a.wt,
        // Goods value carried through as well as consumed by pctGmv below, so a caller
        // that needs the raw figure does not have to re-derive it from the percentage.
        value: a.value,
        pctGmv: a.value > 0 ? (a.cost / a.value) * 100 : null,
      }))
  }, [agg, monthSeries, filters.couriers])

  // The chart and its table both read this — the last N periods of the filtered series.
  //
  // New layout: N means the last N CALENDAR months of the ledger, not the last N months this courier happens to have rows for.
  // With a courier filter on, the old rule took that courier's last six billing months (Jan-Apr, Oct-Nov) and drew them side by side,
  // so Apr sat next to Oct and the lines ran straight across five missing months. Now every ledger month in the window is a slot;
  // a slot with no invoice for the filter has no bar and no point, and the lines bridge it (connectNulls).
  const nlTrend = v2 && !costMobile
  const trendCal = useMemo(() => {
    const set = new Set((agg?.trendAll || []).map(r => r.month_year).filter(Boolean))
    return set.size ? [...set].sort() : trendRows.map(r => r.raw)
  }, [agg, trendRows])
  const trendWindowKeys = useMemo(() => (trendMonths >= 999 ? trendCal : trendCal.slice(-trendMonths)), [trendCal, trendMonths])
  const trendWindow = useMemo(() => {
    if (!nlTrend) return trendMonths >= 999 ? trendRows : trendRows.slice(-trendMonths)
    const keep = new Set(trendWindowKeys)
    return trendRows.filter(r => keep.has(r.raw))
  }, [trendRows, trendMonths, nlTrend, trendWindowKeys])
  // Chart-only copy: a month with no shipments / no billed weight has NO rate, not a rate
  // of 0 — null lets connectNulls bridge it so the lines run through every period that
  // has a value instead of dropping to the axis or stopping.
  const trendChartRows = useMemo(() => {
    const clean = r => ({
      ...r,
      avgCost: r.shipments > 0 && Number.isFinite(r.avgCost) ? r.avgCost : null,
      cpk: r.wt > 0.001 && Number.isFinite(r.cpk) ? r.cpk : null,
    })
    if (!nlTrend) return trendWindow.map(clean)
    const by = new Map(trendRows.map(r => [r.raw, r]))
    return trendWindowKeys.map(k => (by.has(k) ? clean(by.get(k)) : { month: monthLabel(k), raw: k, cost: null, shipments: 0, wt: 0, value: 0, avgCost: null, cpk: null, pctGmv: null }))
  }, [trendWindow, trendRows, trendWindowKeys, nlTrend])

  // Ordered zone axis, so the ordinal ramp maps light→dark onto A→E consistently.
  const zoneOrder = useMemo(() => {
    if (!agg) return []
    return Object.keys(agg.byZone).sort((a, b) => {
      const ia = ZONES.indexOf(a), ib = ZONES.indexOf(b)
      if (ia === -1 && ib === -1) return a.localeCompare(b)
      if (ia === -1) return 1
      if (ib === -1) return -1
      return ia - ib
    })
  }, [agg])

  // ── Zone slicer: sub-category ──
  // Answers "zone costs for Cushions, now for Orthotics" instantly. The cube is already in
  // memory, so this is a client-side re-aggregate rather than a refetch — the whole reason
  // it is a separate lean cube (5,400 rows) instead of a dimension on the main one.
  const [zoneSub, setZoneSub] = useState('')

  // Options ordered by spend, not alphabetically: with 225 sub-categories the ones worth
  // slicing are the expensive ones, and they should not be buried under an alphabetical A.
  const zoneSubOptions = useMemo(() => {
    const cube = agg?.subCube || []
    if (!cube.length) return []
    const spend = new Map()
    for (const r of cube) {
      // Respect the Billing Period selection so the list never offers a sub-category that
      // has no rows in the months on screen.
      if (filters.months?.length && !filters.months.includes(r.month)) continue
      spend.set(r.sub, (spend.get(r.sub) || 0) + Number(r.cost || 0))
    }
    // '(unknown)' is dropped from the PICKER only — it is the COALESCE bucket for
    // shipments whose sub_category is missing from awb_shipment_dims, and at ~5.34 Cr it
    // is about 30% of B2C spend. Those rows still sit in every total on this page; they
    // are simply not offered as a slice, since "show me the unclassified ones" is not a
    // sub-category the way Cushions or Orthotics are.
    return [...spend.entries()]
      .filter(([sub]) => sub !== '(unknown)')
      .sort((a, b) => b[1] - a[1])
      .map(([s]) => s)
  }, [agg, filters.months])

  // Zone rows for the selected sub-category, or null when nothing is selected so the
  // section falls back to the full byZone breakdown (which carries overbilled counts the
  // cube does not).
  const zoneSubRows = useMemo(() => {
    if (!zoneSub) return null
    const cube = agg?.subCube || []
    const byZone = new Map()
    let total = 0
    for (const r of cube) {
      if (r.sub !== zoneSub) continue
      if (filters.months?.length && !filters.months.includes(r.month)) continue
      const z2 = byZone.get(r.zone) || { n: 0, cost: 0, wt: 0 }
      z2.n += Number(r.n || 0)
      z2.cost += Number(r.cost || 0)
      z2.wt += Number(r.wt || 0)
      byZone.set(r.zone, z2)
      total += Number(r.cost || 0)
    }
    return [...byZone.entries()]
      .map(([zone, b]) => ({
        zone,
        shipments: b.n,
        cost: b.cost,
        avgCost: b.n ? b.cost / b.n : 0,
        cpk: perKg(b.cost, b.wt),
        avgWt: b.n ? b.wt / b.n : 0,
        // The cube has no overbilled flag, so this column is not meaningful when sliced.
        // null renders as an em-dash rather than a fabricated 0%.
        overPct: null,
        share: total ? (b.cost / total) * 100 : 0,
      }))
      .sort((a, b) => {
        const ia = ZONES.indexOf(a.zone), ib = ZONES.indexOf(b.zone)
        if (ia === -1 && ib === -1) return 0
        if (ia === -1) return 1
        if (ib === -1) return -1
        return ia - ib
      })
  }, [agg, zoneSub, filters.months])

  const zoneRows = useMemo(() => {
    if (!agg) return []
    return Object.entries(agg.byZone)
      .map(([zone, b]) => ({
        zone,
        shipments: b.n,
        cost: b.cost,
        avgCost: b.n ? b.cost / b.n : 0,
        cpk: perKg(b.cost, b.wt),
        avgWt: b.n ? b.wt / b.n : 0,
        overPct: b.n ? (b.overN / b.n) * 100 : 0,
        share: agg.cost ? (b.cost / agg.cost) * 100 : 0,
      }))
      .sort((a, b) => {
        const ia = ZONES.indexOf(a.zone), ib = ZONES.indexOf(b.zone)
        if (ia === -1 && ib === -1) return 0
        if (ia === -1) return 1
        if (ib === -1) return -1
        return ia - ib
      })
  }, [agg])

  // What the zone chart and table actually render: the sliced rows when a sub-category is
  // chosen, otherwise the full breakdown. Declared AFTER zoneRows — referencing a const
  // before its initialiser is a temporal dead zone ReferenceError that the build does not
  // catch, only the browser.
  const zoneRowsShown = zoneSubRows || zoneRows

  const modeRows = useMemo(() => {
    if (!agg) return []
    return Object.entries(agg.byMode)
      .map(([mode, b]) => ({
        mode, shipments: b.n, cost: b.cost,
        avgCost: b.n ? b.cost / b.n : 0,
        share: agg.cost ? (b.cost / agg.cost) * 100 : 0,
      }))
      .sort((a, b) => b.cost - a.cost)
  }, [agg])

  const courierRows = useMemo(() => {
    if (!agg) return []

    return Object.entries(agg.byCourier)
      .map(([courier, b]) => ({
        courier, shipments: b.n, cost: b.cost,
        avgCost: b.n ? b.cost / b.n : 0,
        cpk: perKg(b.cost, b.wt),
        // Over/under the slab our DECLARED weight earns — the same comparison the old
        // '% Wrong Weight' made, split by direction. Slab-to-slab, so only a crossed
        // billing bracket counts; a sub-bracket difference costs nothing to dispute.
        overN: b.overN, underN: b.underN,
        overPct: b.n ? (b.overN / b.n) * 100 : 0,
        underPct: b.n ? (b.underN / b.n) * 100 : 0,
        // Recoverable split by cause — the two need different remedies.
        recInfl: b.recInfl, recUnexp: b.recUnexp,
        // Subset of recInfl the courier has conceded in writing — never added on top.
        recAdmit: b.recAdmit, recAdmitN: b.recAdmitN,
        recTotal: b.recInfl + b.recUnexp,
        // Reverse-leg share: an operational-quality signal, not a cost one.
        reversePct: b.n ? (b.reverseN / b.n) * 100 : 0,
        // Weight-only claim. Was read from lc_courier_disputes, a pre-computed table whose
        // query could not finish — it joined the rate card twice across 14.6 lakh rows on
        // `weight_slab IS NOT DISTINCT FROM`, which the planner cannot hash, and failed at
        // 901s even on a direct connection. So it had been stale since 24 Sep and this
        // column was showing 44.08 L against a true 59.20 L.
        //
        // b.recInfl is the same measure — GREATEST(courier's weight cost - ours, 0) — but
        // computed inside the cube, which rebuilds hourly. One source, always fresh, and
        // it reconciles with the Recoverable table below rather than quietly disagreeing.
        claimRs: b.recInfl,
      }))
      .sort((a, b) => b.cost - a.cost)
  }, [agg])

  // ── Rate drift ──
  // Pivot (month, courier, cpk) into one row per month with a column per courier, which
  // is the shape a multi-line chart needs. Couriers are ordered by spend so the biggest
  // ones take the leading colour slots.
  // Rate drift is derived from trendAll, which is filter-INDEPENDENT: it compares a
  // courier's first billed month against its latest, so it needs the full history
  // regardless of the billing period on screen. The trade-off is that the page's other
  // slicers (zone, mode, payment, weight band) do not reach this chart — trendAll is
  // aggregated at (month, courier) only. That is the right call here: "has this carrier's
  // rate moved" is a question about the carrier, not about a slice of its parcels.
  const [hoverDrift, setHoverDrift] = useState(null)   // courier name under the pointer in the legend (new layout): its line is drawn on top, the rest fade
  const driftCouriers = useMemo(() => {
    // trendAll, not byCourierMonth: see driftSeries below.
    const rows = agg?.trendAll || []
    if (!rows.length) return []
    const spend = {}
    for (const r of rows) {
      const courier = r.courier_name
      if (!courier) continue
      spend[courier] = (spend[courier] || 0) + (Number(r.n) || 0)
    }
    return Object.keys(spend).sort((a, b) => spend[b] - spend[a]).slice(0, DRIFT.colors.length)
  }, [agg])

  const driftSeries = useMemo(() => {
    // trendAll, not byCourierMonth. Drift is a comparison BETWEEN months, so it needs the
    // filter-independent series — byCourierMonth is cube-derived and the server has
    // already narrowed it to the selected billing period, which left every line a dot.
    const rows = agg?.trendAll || []
    if (!rows.length) return []
    const byMonth = {}
    for (const r of rows) {
      const courier = r.courier_name, month = r.month_year
      if (!courier || !month) continue
      if (!driftCouriers.includes(courier)) continue
      const cpk = r.wt ? r.cost / r.wt : 0
      byMonth[month] ??= { month: monthLabel(month), raw: month }
      byMonth[month][courier] = cpk
    }
    return Object.values(byMonth).sort((a, b) => a.raw.localeCompare(b.raw))
  }, [agg, driftCouriers])

  const driftRows = useMemo(() => {
    // Same source as driftSeries — first-vs-latest needs every month, not the selected one.
    const rows = agg?.trendAll || []
    if (!rows.length) return []
    const by = {}
    for (const r of rows) {
      const courier = r.courier_name, month = r.month_year
      if (!courier || !month) continue
      const cpk = r.wt ? r.cost / r.wt : 0;
      (by[courier] ??= []).push({ m: month, cpk })
    }
    return Object.entries(by)
      .map(([courier, pts]) => {
        pts.sort((a, b) => a.m.localeCompare(b.m))
        const first = pts[0].cpk, last = pts[pts.length - 1].cpk
        return {
          courier, first, last, months: pts.length,
          drift: first ? ((last - first) / first) * 100 : 0,
        }
      })
      .sort((a, b) => b.drift - a.drift)
  }, [agg])

  // Callout-only drift: up to the selected month, starting at the first month with enough shipments (a tiny first month makes
  // any later figure look like a collapse or a surge).
  const driftRowsCk = useMemo(() => {
    const rows = agg?.trendAll || []
    if (!rows.length) return []
    const by = {}
    for (const r of rows) {
      const courier = r.courier_name, month = r.month_year
      if (!courier || !month || (selMonth && month > selMonth) || (nlTrend && isPartialMonth(month))) continue
      ;(by[courier] ??= []).push({ m: month, n: num(r.n), cpk: r.wt ? r.cost / r.wt : 0 })
    }
    return Object.entries(by).map(([courier, pts]) => driftOf(courier, pts)).filter(Boolean).sort((a, b) => b.drift - a.drift)
  }, [agg, selMonth, nlTrend])

  // Couriers ranked by what is recoverable from them, for the cause-split chart.
  // Pre-computed per-slab costs. Filter-independent, like the trend and the rate grid, so it
  // reads straight from the payload rather than re-aggregating on every render.
  // share is computed against the slab table's OWN total, not agg.cost: this table lists
  // every slab including reverse and RTO legs, so its sum is the right denominator for
  // "share of the spend shown here". Using the page total would make the column sum to
  // less than 100% with no visible reason.
  const slabRows = useMemo(() => {
    const rows = (agg?.slabCosts || []).map(r => ({
      slab: Number(r.slab),
      n: num(r.n),
      cost: num(r.cost),
      avgCost: num(r.avg_cost),
      cpk: num(r.cpk),
      fwdAvg: num(r.fwd_avg),
      revAvg: num(r.rev_avg),
      rtoAvg: num(r.rto_avg),
      claimRs: num(r.claim_rs),
      claimN: num(r.claim_n),
      // Carried for the CSV export rather than the table: the card has no room for leg
      // counts or the weight gap, but a spreadsheet reading "₹61 reverse" cannot tell
      // whether that is 30,000 legs or three without them.
      fwdN: num(r.fwd_n),
      revN: num(r.rev_n),
      rtoN: num(r.rto_n),
      avgGapKg: num(r.avg_gap_kg),
    }))
    const total = rows.reduce((a, r) => a + r.cost, 0)
    return rows.map(r => ({ ...r, share: total ? (r.cost / total) * 100 : 0 }))
  },
  // Every slab, no threshold. A cost table should account for all the spend: an n>=1000
  // filter hid 120 of 139 slabs and 13% of it, including a 104 kg slab worth ₹10.45 L. The
  // card scrolls, so extra rows are cheap; a silently missing row is not.
  [agg])

  // Courier spend with claim intensity — derived from byCourier (filter-responsive).
  const courierSpendRows = useMemo(() => {
    return Object.entries(agg?.byCourier || {})
      .map(([courier, b]) => {
        const spend = num(b.cost)
        // camelCase: shapeResponse puts byCourier through toMap(), which renames every
        // field (recInfl, not rec_infl). Reading the snake_case name yielded undefined ->
        // 0, so this chart drew a flat 0% claim line against correct spend bars.
        const cl = num(b.recInfl)
        return { courier, spend, claim: cl, claimPct: spend ? (cl / spend) * 100 : 0 }
      })
      .sort((a, b) => b.spend - a.spend)
  }, [agg])

  // Escalation priority derived from byCourier (filter-responsive).
  const recoverRows = useMemo(
    () => Object.entries(agg?.byCourier || {})
      .map(([courier, b]) => {
        // camelCase, per toMap() — see courierSpendRows above. These five read undefined
        // before, so every row scored 0, the .filter() below emptied the list, and the
        // whole Recoverable section was hidden by its own length guard.
        const recInfl = num(b.recInfl)
        const recUnexp = num(b.recUnexp)
        const recAdmit = num(b.recAdmit)
        const recTotal = recInfl + recUnexp
        const shipments = num(b.n)
        const disputedN = num(b.claimableN)
        return {
          courier,
          recInfl, recUnexp, recAdmit, recTotal,
          shipments, disputedN,
          recPerShipment: disputedN ? recInfl / disputedN : 0,
          recPctFreight: num(b.cost) ? (recInfl / num(b.cost)) * 100 : 0,
        }
      })
      .filter(r => r.recInfl > 0 || r.recUnexp > 0)
      .sort((a, b) => b.recInfl - a.recInfl),
    [agg]
  )

  // Section totals, so the header states the prize before the reader parses eight rows.
  const recoverTotals = useMemo(() => {
    const s = recoverRows.reduce((a, r) => ({
      infl: a.infl + r.recInfl, unexp: a.unexp + r.recUnexp,
      admit: a.admit + r.recAdmit, total: a.total + r.recTotal,
    }), { infl: 0, unexp: 0, admit: 0, total: 0 })
    // Concentration: how much of the claim sits with the top two partners. Two
    // conversations recovering most of the money is the practical plan.
    const top2 = recoverRows.slice(0, 2).reduce((a, r) => a + r.recTotal, 0)
    return { ...s, top2, top2Pct: s.total ? (top2 / s.total) * 100 : 0 }
  }, [recoverRows])

  // Like-for-like: pick one (zone, slab) cell and compare couriers inside it. Holding
  // both constant is the only fair basis for a switching decision — a raw per-shipment
  // average just reflects whose parcels are heavier.
  // ── Like-for-like: three independent multi-select filters ──
  // Replaces a single dropdown over pre-joined (zone · band) cells. That forced the
  // comparison into exactly one zone and one slab, so questions like "cheapest across all
  // metro zones for parcels under 2 kg" were unanswerable.
  const lflOptions = useMemo(() => {
    const z = new Set(), b = new Set(), l = new Set(), sl = new Set()
    for (const r of agg?.likeForLike || []) {
      z.add(r.zone); b.add(r.band); l.add(r.leg)
      if (r.slab != null) sl.add(Number(r.slab))
    }
    // Bands are weight ranges, so they must sort by weight and not as text.
    const bandOrder = WEIGHT_BANDS.map(b => b.label)
    // Legs follow the shipment's lifecycle, not the alphabet — alphabetical would read
    // Forward, RTO, Reverse and put the undelivered return before the customer return.
    const legOrder = ['Forward', 'Reverse', 'RTO']
    return {
      zones: [...z].sort(),
      bands: [...b].sort((x, y) => bandOrder.indexOf(x) - bandOrder.indexOf(y)),
      legs: [...l].sort((x, y) => {
        const ix = legOrder.indexOf(x), iy = legOrder.indexOf(y)
        return (ix < 0 ? 99 : ix) - (iy < 0 ? 99 : iy)
      }),
      // Exact billable slabs, numeric-sorted. Far too many to expose as chips, which is
      // why this one is a dropdown while the coarse bands stay as chips.
      slabs: [...sl].sort((x, y) => x - y),
    }
  }, [agg])

  const [lflZones, setLflZones] = useState([])
  const [lflBands, setLflBands] = useState([])
  const [lflLegs, setLflLegs] = useState([])
  const [lflSlab, setLflSlab] = useState('')
  const [zlView, setZlView] = useState('zone') // new layout: Cost by zone / Cost by leg share one card
  const [subQuery, setSubQuery] = useState('')
  // Collapsed sections, persisted so the layout a user settles on survives a reload.
  const [slabSearch, setSlabSearch] = useState('')
  const [catTooltip, setCatTooltip] = useState('')
  const [secHid, setSecHid] = useState(() => {
    try { return JSON.parse(localStorage.getItem('lc-sections') || '{}') } catch { return {} }
  })
  const toggleSec = key => setSecHid(prev => {
    const next = { ...prev, [key]: !prev[key] }
    try { localStorage.setItem('lc-sections', JSON.stringify(next)) } catch { /* private mode */ }
    return next
  })

  // Empty selection means "all", so the card renders something on first paint instead of
  // an empty state that looks broken.
  const pick = (sel, all) => (sel.length ? sel : all)

  const activeCell = useMemo(() => {
    const rows = agg?.likeForLike || []
    if (!rows.length) return { rows: [], comparable: false, n: 0, zones: [], bands: [], legs: [] }
    const zs = pick(lflZones, lflOptions.zones)
    const bs = pick(lflBands, lflOptions.bands)
    const ls = pick(lflLegs, lflOptions.legs)

    // Re-aggregate across every selected cell rather than reading one pre-built cell.
    // Weighted by shipment count: a straight mean of cell averages would let a 60-shipment
    // cell pull the number as hard as a 60,000-shipment one.
    const byCourier = new Map()
    for (const r of rows) {
      if (!zs.includes(r.zone) || !bs.includes(r.band) || !ls.includes(r.leg)) continue
      // An exact slab overrides the coarse band when one is picked. '' means unset, so
      // the band chips keep working on their own.
      if (lflSlab !== '' && Number(r.slab) !== Number(lflSlab)) continue
      const n = Number(r.n) || 0
      const c = byCourier.get(r.courier_name)
        || { courier: r.courier_name, n: 0, cost: 0, kg: 0 }
      c.n += n
      c.cost += (Number(r.avg_cost) || 0) * n
      // cpk is cost/kg, so cost/cpk recovers the kilograms behind it — needed to re-derive
      // a weighted ₹/kg across cells without the API returning raw weight.
      const cpk = Number(r.cpk) || 0
      if (cpk > 0) c.kg += ((Number(r.avg_cost) || 0) * n) / cpk
      byCourier.set(r.courier_name, c)
    }

    const out = [...byCourier.values()]
      .filter(c => c.n > 0)
      .map(c => ({ courier: c.courier, n: c.n, avgCost: c.cost / c.n, cpk: c.kg > 0 ? c.cost / c.kg : 0 }))
      .sort((a, b) => a.avgCost - b.avgCost)

    // A single courier is still worth showing — it just is not a comparison.
    const comparable = out.length >= 2
    return {
      rows: out,
      comparable,
      n: out.reduce((s, c) => s + c.n, 0),
      zones: zs, bands: bs, legs: ls,
      slab: lflSlab,
      allZones: zs.length === lflOptions.zones.length,
      allBands: bs.length === lflOptions.bands.length,
      allLegs: ls.length === lflOptions.legs.length,
    }
  }, [agg, lflZones, lflBands, lflLegs, lflSlab, lflOptions])

  // ── Cost by product ──
  // Categories are collapsed by default: 15 categories expand to ~200 sub-category rows,
  // which buries the signal. Expanding is per-category and additive.
  const [openCats, setOpenCats] = useState(() => new Set())
  const toggleCat = useCallback(name => setOpenCats(prev => {
    const next = new Set(prev)
    next.has(name) ? next.delete(name) : next.add(name)
    return next
  }), [])

  // Cost to serve one product: forward + reverse + RTO, each scaled by how often it happens
  // (return count ÷ forward count). Forward is the denominator because every order has one;
  // returns are the exception at 3-21% depending on the category.
  // A missing leg contributes 0 rather than nulling the whole figure — a category with no
  // RTO history genuinely costs nothing in RTO.
  // useCallback so productRows' useMemo has a stable dependency — a fresh function each
  // render would defeat the memo and rebuild ~200 rows on every keystroke elsewhere.
  const costToServe = useCallback(c => {
    const f = num(c.fwd_avg), r = num(c.rev_avg), t = num(c.rto_avg)
    const fn = num(c.fwd_n), rn = num(c.rev_n), tn = num(c.rto_n)
    if (!(f > 0)) return { ctsReal: null }
    return { ctsReal: fn > 0 ? f + r * (rn / fn) + t * (tn / fn) : null }
  }, [])

  // Slicers that are active but cannot reach Cost by product. Empty on the live-API path,
  // where the server applies the full WHERE clause; non-empty only when the table was
  // rebuilt client-side from subCube, which lacks those dimensions.
  const productUnfiltered = useMemo(
    () => (baseData?.cube ? productFiltersNotApplied(filters) : []),
    [baseData, filters],
  )

  // Flat row list with the open sub-categories spliced in beneath their parent, so one
  // DataTable renders the whole tree.
  const productRows = useMemo(() => {
    // A matching sub-category must surface even when its parent is collapsed, so the
    // search expands the parent rather than filtering rows after the fact.
    const sq = subQuery.trim().toLowerCase()
    const hit = s => String(s?.sub ?? '').toLowerCase().includes(sq)
    const out = []
    for (const c of agg?.byProduct || []) {
      const fwd = num(c.fwd_avg)
      const kids = c.children || []
      // Resolve the search first: the parent header must not be emitted for a category
      // with no matching child, or the filtered list still shows all ~30 categories.
      const kidHits = sq ? kids.filter(hit) : null
      const catHit = sq ? String(c.cat).toLowerCase().includes(sq) : false
      if (sq && !catHit && !kidHits.length) continue
      out.push({
        label: c.cat, isSub: false, hasKids: kids.length > 0, open: openCats.has(c.cat),
        n: num(c.n), fwd, rev: num(c.rev_avg), rto: num(c.rto_avg),
        ...costToServe(c),
        cw: num(c.cw_slab_avg), masterKg: num(c.master_kg), masterSlab: num(c.master_slab),
        overSlabN: num(c.over_slab_n), underSlabN: num(c.under_slab_n), cmpN: num(c.cmp_n),
        vw: num(c.vw_avg), cost: num(c.cost),
      })
      // A category matched by name shows all its children; otherwise only the matching
      // ones. With no search active, honour the manual open/closed state.
      if (!sq && !openCats.has(c.cat)) continue
      for (const s of [...(catHit ? kids : (kidHits || kids))].sort((a, b) => num(b.cost) - num(a.cost))) {
        const sf = num(s.fwd_avg)
        out.push({
          label: s.sub, isSub: true, hasKids: false,
          n: num(s.n), fwd: sf, rev: num(s.rev_avg), rto: num(s.rto_avg),
          ...costToServe(s),
          cw: num(s.cw_slab_avg), masterKg: num(s.master_kg), masterSlab: num(s.master_slab),
          overSlabN: num(s.over_slab_n), underSlabN: num(s.under_slab_n), cmpN: num(s.cmp_n),
          vw: num(s.vw_avg), cost: num(s.cost),
        })
      }
    }
    return out
  }, [agg, openCats, costToServe, subQuery])

  // New layout: the category table plus an "Uncategorised" row so its Total equals the headline (shipments without a product category).
  const productRowsV2 = useMemo(() => {
    if (!agg || subQuery.trim()) return productRows
    const cats = (agg.byProduct || []).reduce((t, c) => ({ n: t.n + num(c.n), cost: t.cost + num(c.cost) }), { n: 0, cost: 0 })
    const gapN = Math.max(0, num(agg.n) - cats.n), gapC = Math.max(0, num(agg.cost) - cats.cost)
    if (!(gapN > 0 || gapC >= 1)) return productRows
    return [...productRows, { label: 'Uncategorised', isSub: false, hasKids: false, uncat: true, open: false, n: gapN, fwd: 0, rev: 0, rto: 0, ctsReal: null, cw: 0, masterKg: 0, masterSlab: 0, overSlabN: 0, underSlabN: 0, cmpN: 0, vw: 0, cost: gapC }]
  }, [agg, productRows, subQuery])

  // Weight slab is where rate-card leakage usually hides — a slab whose ₹/kg is
  // out of line with its neighbours is a rounding or slab-boundary problem.
  const bandRows = useMemo(() => {
    if (!agg) return []
    const order = WEIGHT_BANDS.map(b => b.label)
    return Object.entries(agg.byBand)
      .map(([band, b]) => ({
        band,
        shipments: b.n,
        cost: b.cost,
        avgCost: b.n ? b.cost / b.n : 0,
        cpk: perKg(b.cost, b.wt),
        overPct: b.n ? (b.overN / b.n) * 100 : 0,
        share: agg.cost ? (b.cost / agg.cost) * 100 : 0,
      }))
      .sort((a, b) => order.indexOf(a.band) - order.indexOf(b.band))
  }, [agg])

  // Reads trendRows, NOT monthSeries: a month-over-month delta needs two consecutive
  // months, and monthSeries carries only the selected billing period — one month by
  // default, which made `mom` null and silently removed the MoM/YoY badges from the hero.
  // trendRows spans every month while still honouring the courier slicer, so the badges
  // stay correct and stay scoped to whatever carrier is selected.
  const mom = useMemo(() => {
    // New layout: only fully invoiced months are compared (a part-invoiced month would read as a saving).
    const rows = nlTrend || costMobile ? fullMonthsOnly(trendRows, 'raw') : trendRows   // phone / tablet: same rule as the desktop headline
    if (rows.length < 2) return null
    return { curr: rows[rows.length - 1], prev: rows[rows.length - 2] }
  }, [trendRows, nlTrend, costMobile])

  // Stacked deltas on the hero, like the Sales page's WoW/MoM/YoY badges. Freight cost
  // is a cost, so DOWN is good — the colour follows that, not the arrow direction.
  const heroDeltas = useMemo(() => {
    const out = []
    const push = (curr, prev, note) => {
      if (prev == null || !prev || curr == null) return
      const pct = ((curr - prev) / Math.abs(prev)) * 100
      if (!isFinite(pct)) return
      out.push({ pct, up: pct > 0, good: pct < 0, note })
    }
    if (mom) push(mom.curr.cost, mom.prev.cost, 'MoM')
    // Same month a year earlier, when the ledger reaches back that far.
    if (mom) {
      const [y, m] = String(mom.curr.raw).split('-')
      const yoyKey = `${Number(y) - 1}-${m}`
      // Same series as `mom` for the same reason: the year-ago month is almost never
      // inside the selected window.
      const yoy = trendRows.find(s => s.raw === yoyKey)
      if (yoy) push(mom.curr.cost, yoy.cost, 'YoY')
    }
    return out
  }, [mom, trendRows])

  // Reverse legs (RTO + Reverse/RVP/DTO) carry cost with no revenue against them, so
  // management reads them as one burden rather than two separate modes.
  const reverseBurden = useMemo(() => {
    if (!agg) return { cost: 0, pct: 0, n: 0 }
    let cost = 0, n = 0
    for (const [mode, b] of Object.entries(agg.byMode)) {
      if (mode === 'Forward') continue
      cost += b.cost; n += b.n
    }
    return { cost, n, pct: agg.cost ? (cost / agg.cost) * 100 : 0 }
  }, [agg])

  // Billing Accuracy runs on TOTAL COST. The ledger has the courier's total_cost but no
  // Frido equivalent, so the entitlement comes from the derived rate card: each cell's
  // freight grossed up by that cell's own measured surcharge rate.
  // GREATEST(...,0) on each leg — a courier billing BELOW its own card is not an overcharge,
  // and letting it go negative would net off real overbilling elsewhere.
  const billingGap = useMemo(() => {
    // WEIGHT ONLY is the claim. The rate component — the courier billing above its own
    // card — is measured against a card DERIVED from those same invoices, so it detects
    // inconsistency with their own average behaviour rather than a breach of the signed
    // contract. It is not invoiceable, so it is reported separately as a diagnostic and
    // never summed into the claimable figure.
    //
    // Per-ROW clamped: clamping the grand total would let shipments billed BELOW card
    // cancel those billed above it, a netting no courier would accept since the
    // under-billed parcels cannot be claimed back.
    const weight = agg?.dtWeightClaim || 0
    const rate = agg?.dtRateClaim || 0
    const billed = agg?.dtInvoiced || 0
    return {
      weight,
      rate,
      total: weight,
      pctOfBilled: billed ? (weight / billed) * 100 : 0,
    }
  }, [agg])

  // ── B2B derived views ──

  // The FTL/PTL slicers, as ONE predicate. The aggregates come from the server's shared
  // refCache, which is filter-independent by design (filtering there would leak one
  // request's selection into the next), so narrowing happens on the client. Returning a
  // single function keeps the rule in one place rather than repeated in six memos.
  // Rebuilt from the per-month rows so it follows the billing-period selection like every
  // other tile. b2b.fixedVeh is an all-time aggregate from the server — it reported
  // 11.73L across five months while the rest of the page showed one, so the tile read as a
  // single month's rent five times too high.
  //
  // distinct_vehicles cannot be recovered from a monthly sum (the same four vehicles bill
  // every month, so adding the per-month counts would give 20), and fixedVehMonths carries
  // only a per-month `vehicles` count. Taking the max across the selected months is right
  // for the usual case of a stable fleet, and never overstates it the way a sum would.
  const fixedVeh = useMemo(() => {
    const all = b2b?.fixedVehMonths || []
    if (!all.length) return b2b?.fixedVeh || null
    // The month filter is applied HERE, not upstream. The cached client path narrows
    // fixedVehMonths but the live API path returns every month, so relying on the shape
    // that arrives would give a five-month total on one route and a one-month total on the
    // other for the same selection.
    //
    // Carry-forward: the rental is a fixed monthly charge, so a month with no upload is
    // billed the same as the latest uploaded month before it. An upload for that month
    // (amount changed, vehicle added or dropped) replaces the carried figure.
    const uploaded = new Map(all.map(r => [r.month_year, r]))
    const upMonths = [...uploaded.keys()].sort()
    const sel = filters.months || []
    let targets = sel
    if (!sel.length) {
      // "All": every month from the first rental upload to the latest month with either a
      // rental upload or a freight bill, so a freight month with no rental sheet still
      // gets its carried rent.
      const freight = (b2b?.varMonths || []).map(r => r.month || r.month_year || r.key).filter(Boolean)
      targets = [...new Set([...upMonths, ...freight])].filter(m => m >= upMonths[0]).sort()
    }
    const rows = []
    const carried = []
    for (const m of targets) {
      if (uploaded.has(m)) { rows.push(uploaded.get(m)); continue }
      const src = upMonths.filter(u => u < m).at(-1)
      if (!src) continue
      rows.push({ ...uploaded.get(src), month_year: m })
      carried.push({ month: m, from: src })
    }
    if (!rows.length) return null
    const cost = rows.reduce((s, r) => s + num(r.cost), 0)
    const vehicles = rows.reduce((s, r) => s + num(r.vehicles), 0)
    return {
      ...(b2b?.fixedVeh || {}),
      cost,
      vehicles,
      months: rows.length,
      distinct_vehicles: rows.reduce((m, r) => Math.max(m, num(r.vehicles)), 0),
      carried,
    }
  }, [b2b, filters.months])
  // 3PL, narrowed on the client. The server sends these aggregates unfiltered (they come
  // from refCache, which is shared across requests by design), so partner, site and month
  // selections are applied here instead.
  //
  // Everything is rebuilt from tplWhMonths — the one table at full (site, month) grain —
  // rather than filtering the pre-rolled partner and warehouse rows. Those carry totals
  // that are already summed across months, so a month filter could not narrow them and
  // would leave the cards contradicting the charts beside them.
  const tpl = useMemo(() => {
    if (!b2b) return null
    const allWh = b2b.tplWarehouses || []
    const allPartners = b2b.tplPartners || []
    const selP = filters.tplPartners || [], selS = filters.tplSites || [], selM = filters.months || []
    const selL = filters.tplLocations || []
    // tplWhMonths carries pincode, not location, so the city filter resolves through the
    // warehouse list.
    const locByPin = new Map(allWh.map(w => [String(w.pincode ?? ''), w.location]))
    const anyFilter = selP.length || selS.length || selM.length || selL.length
    if (!anyFilter) {
      return {
        totals: b2b.tplTotals, partners: allPartners,
        months: b2b.tplMonths || [], warehouses: allWh,
        whMonths: b2b.tplWhMonths || [],
      }
    }

    // Matched on each row's OWN partner, not on the site's partner list. Hyderabad is
    // billed by Losung and WareIQ together, so a site-level test would hand all of that
    // site's spend to whichever of the two was selected — 33.94L instead of WareIQ's real
    // 25.43L. The row-level partner keeps the two contracts separate.
    const rowOk = r => (!selS.length || selS.includes(r.warehouse))
      && (!selP.length || selP.includes(r.partner))
      && (!selM.length || selM.includes(r.month_year))
      && (!selL.length || selL.includes(locByPin.get(String(r.pincode ?? ''))))


    const rows = (b2b.tplWhMonths || []).filter(rowOk)
    const add = (map, k, r) => {
      const e = map.get(k) || {
        cost: 0, operation_fee: 0, rental_fee: 0, other_fee: 0,
        shipments: 0, weight_kg: 0, months: new Set(), sites: new Set(),
      }
      e.cost += Number(r.cost) || 0
      // The fee split has to be summed here too, or the monthly trend's stacked areas get
      // undefined for every series the moment a slicer is active and draw nothing.
      e.operation_fee += Number(r.operation_fee) || 0
      e.rental_fee += Number(r.rental_fee) || 0
      e.other_fee += Number(r.other_fee) || 0
      // Volume stays null-safe: a month with no matched parcels contributes cost but not a
      // denominator, which is what keeps a filtered rate honest rather than inflated.
      if (r.shipments > 0) { e.shipments += Number(r.shipments); e.weight_kg += Number(r.weight_kg) || 0 }
      e.months.add(r.month_year); e.sites.add(r.warehouse)
      map.set(k, e)
      return e
    }

    const byMonth = new Map(), bySite = new Map()
    for (const r of rows) { add(byMonth, r.month_year, r); add(bySite, r.warehouse, r) }

    const fin = (k, e, extra = {}) => ({
      key: k, cost: e.cost,
      operation_fee: e.operation_fee, rental_fee: e.rental_fee, other_fee: e.other_fee,
      shipments: e.shipments || null,
      weight_kg: e.weight_kg || null, months: e.months.size, ...extra,
    })
    const warehouses = [...bySite.entries()].map(([k, e]) => {
      const src = allWh.find(w => w.key === k) || {}
      // Spread the source row rather than naming fields: the measures below are recomputed
      // from the filtered rows, but the descriptive ones (pincode, location, partner) are
      // properties of the facility and do not change with a filter. Listing them by hand is
      // what left Pincode and Location blank whenever any slicer was active — a field added
      // to the API but not to that list silently became a dash.
      return { ...src, ...fin(k, e) }
    }).sort((a, c) => c.cost - a.cost)

    // Partner rows are recomputed from the sites each partner bills, so a site filter
    // narrows a partner's cost rather than dropping the partner entirely.
    const byPartner = new Map()
    for (const r of rows) add(byPartner, r.partner, r)
    const partners = [...byPartner.entries()].map(([k, e]) => {
      const src = allPartners.find(pp => pp.key === k) || {}
      return {
        ...src, key: k, cost: e.cost,
        operation_fee: e.operation_fee, rental_fee: e.rental_fee, other_fee: e.other_fee,
        shipments: e.shipments || null, weight_kg: e.weight_kg || null,
        warehouses: e.sites.size, months: e.months.size,
      }
    }).sort((a, c) => c.cost - a.cost)

    const months = [...byMonth.entries()].map(([k, e]) => fin(k, e))
      .sort((a, c) => String(a.key).localeCompare(String(c.key)))

    const totalCost = rows.reduce((a, r) => a + (Number(r.cost) || 0), 0)
    return {
      totals: {
        rows: rows.length, cost: totalCost,
        partners: partners.length, warehouses: warehouses.length, months: byMonth.size,
        // The actual month keys behind `months`, not just the count. The warehouse-cost
        // ratio needs a shipment-value denominator covering EXACTLY these months — the B2C
        // ledger runs from Jan while 3PL starts in Apr, so summing all of byMonth would
        // divide five months of warehouse cost by eight months of value.
        monthKeys: [...byMonth.keys()],
        // Summed from the filtered rows now that the fee split is carried at (site, month)
        // grain. This replaces apportioning the unfiltered totals by share of spend, which
        // was an estimate that could not reflect a filter selecting months whose mix
        // differed from the average.
        operation_fee: rows.reduce((a, r) => a + (Number(r.operation_fee) || 0), 0),
        rental_fee: rows.reduce((a, r) => a + (Number(r.rental_fee) || 0), 0),
        other_fee: rows.reduce((a, r) => a + (Number(r.other_fee) || 0), 0),
      },
      partners, months, warehouses, whMonths: rows,
    }
  }, [b2b, filters.tplPartners, filters.tplSites, filters.tplLocations, filters.months])

  // Monthly spend with the cost-per-shipment rate alongside it. per_ship is null, not 0,
  // in a month with no shipment data so the line breaks instead of diving to the axis.
  // Month series for the 3PL trends, rebuilt from the UNFILTERED warehouse-month rows.
  //
  // tpl.months is narrowed by the page's billing-period selection, so with the one-month
  // default it carried a single point and both 3PL trend charts flattened to one bar.
  // Re-aggregating b2b.tplWhMonths here keeps every month while still honouring the
  // partner, site and location slicers — the same split the other two scopes make between
  // "what am I looking at" and "how is it moving".
  const tplTrendMonths = useMemo(() => {
    const rows = b2b?.tplWhMonths || []
    if (!rows.length) return []
    const selP = filters.tplPartners || [], selS = filters.tplSites || []
    const selL = filters.tplLocations || []
    const locByPin = new Map((b2b?.tplWarehouses || []).map(w => [String(w.pincode ?? ''), w.location]))
    // Deliberately no month clause — that is the whole point of this series.
    const ok = r => (!selS.length || selS.includes(r.warehouse))
      && (!selP.length || selP.includes(r.partner))
      && (!selL.length || selL.includes(locByPin.get(String(r.pincode ?? ''))))
    const by = new Map()
    for (const r of rows) {
      if (!ok(r)) continue
      const k = r.month_year
      if (!k) continue
      const a = by.get(k) || { key: k, cost: 0, operation_fee: 0, rental_fee: 0, other_fee: 0, shipments: 0, weight_kg: 0, ratedCost: 0 }
      a.cost += num(r.cost)
      a.operation_fee += num(r.operation_fee)
      a.rental_fee += num(r.rental_fee)
      a.other_fee += num(r.other_fee)
      a.shipments += num(r.shipments)
      a.weight_kg += num(r.weight_kg)
      // Cost from sites that actually reported volume this month, tracked separately so the
      // per-unit rate below matches the Cost/Parcel tile. Charging a site's spend against
      // volume it did not handle inflates the rate for every other site at once — in August
      // the two WareIQ sites billed 2.20L with no shipment data, which is the whole gap
      // between 32.05 and 30.66 per parcel.
      if (num(r.shipments) > 0) a.ratedCost += num(r.cost)
      by.set(k, a)
    }
    return [...by.values()].sort((x, y) => String(x.key).localeCompare(String(y.key)))
  }, [b2b, filters.tplPartners, filters.tplSites, filters.tplLocations])

  const tplTrend = useMemo(() => tplTrendMonths.map(m => ({
    ...m,
    // Display label alongside the raw key, the same way b2bTrendRows carries `month`. The
    // axis and the tooltip both read this; `key` stays as it is because the slicers and the
    // month filter match on the raw YYYY-MM.
    month: monthLabel(m.key),
    // null rather than 0 in a month with no shipment data, so the rate line breaks
    // instead of diving to the axis and implying the cost collapsed.
    //
    // ratedCost, not cost: the same rated-sites-only basis the Cost/Parcel tile uses. The
    // MoM badge beside that tile reads this series, so using the full cost here made the
    // badge describe a different rate from the number it sits next to — -38.9% against a
    // tile showing a figure that had really moved -41.6%.
    per_ship: m.shipments > 0 ? m.ratedCost / m.shipments : null,
    per_kg: m.weight_kg > 0 ? m.ratedCost / m.weight_kg : null,
  })), [tplTrendMonths])

  // Per-site rate over time, pivoted to one column per warehouse for a multi-line chart.
  // Sites are ordered by total spend so the biggest site keeps the first colour as months
  // come and go.
  const tplWhNames = useMemo(() =>
    (tpl?.warehouses || []).map(w => w.key).filter(Boolean), [tpl?.warehouses])
  const tplWhTrend = useMemo(() => {
    // Unfiltered warehouse-month rows, narrowed by everything EXCEPT the month slicer —
    // same reasoning as tplTrendMonths above. Built by re-running the site/partner/location
    // test rather than reusing tpl.whMonths, which the billing period has already cut down.
    const selP = filters.tplPartners || [], selS = filters.tplSites || []
    const selL = filters.tplLocations || []
    const locByPin = new Map((b2b?.tplWarehouses || []).map(w => [String(w.pincode ?? ''), w.location]))
    const rows = (b2b?.tplWhMonths || []).filter(r =>
      (!selS.length || selS.includes(r.warehouse))
      && (!selP.length || selP.includes(r.partner))
      && (!selL.length || selL.includes(locByPin.get(String(r.pincode ?? '')))))
    if (!rows.length) return []
    const byMonth = new Map()
    for (const r of rows) {
      // `month` is the display label, `key` the raw YYYY-MM the sort relies on — the same
      // split tplTrend and b2bTrendRows use.
      if (!byMonth.has(r.month_year)) byMonth.set(r.month_year, { key: r.month_year, month: monthLabel(r.month_year) })
      // Left undefined where the month has no volume, which is what makes the gap appear.
      if (r.shipments > 0) byMonth.get(r.month_year)[r.warehouse] = r.cost / r.shipments
    }
    return [...byMonth.values()].sort((a, b) => String(a.key).localeCompare(String(b.key)))
  }, [b2b, filters.tplPartners, filters.tplSites, filters.tplLocations])

  // Sites ranked by cost per parcel. Sites with no matched volume are dropped rather than
  // plotted at zero, which would read as "free" instead of "unknown".
  // Both rate charts are keyed by PARTNER, not facility. The partner is who the contract is
  // with and who a rate is renegotiated against; a partner running several sites is judged
  // on its blended rate across them. Facility-level detail stays in the table and the
  // Warehouse Trend chart below.
  const tplRateBySite = useMemo(() => (tpl?.partners || [])
    .filter(p => p.shipments > 0)
    .map(p => ({ key: p.key, per_ship: p.cost / p.shipments }))
    .sort((a, b) => b.per_ship - a.per_ship), [tpl?.partners])

  // Share of spend against share of parcels, per partner. Equal shares mean a partner costs
  // what its volume implies; a spend bar taller than its parcel bar is a partner charging
  // above the blended rate. Both are percentages of the MATCHED totals, so the two sets are
  // comparable — using total spend (which includes unmatched months) against matched
  // parcels would bias every partner's cost share upward.
  const tplShareBySite = useMemo(() => {
    const rated = (tpl?.partners || []).filter(p => p.shipments > 0)
    const tc = rated.reduce((a, p) => a + Number(p.cost || 0), 0)
    const ts = rated.reduce((a, p) => a + Number(p.shipments || 0), 0)
    if (!tc || !ts) return []
    return rated
      .map(p => ({ key: p.key, cost_pct: (p.cost / tc) * 100, ship_pct: (p.shipments / ts) * 100 }))
      .sort((a, b) => b.cost_pct - a.cost_pct)
  }, [tpl?.partners])
  // Same row filter as b2bPick but WITHOUT the month clause.
  //
  // The trend charts answer "how is our freight bill moving", which must stay answerable
  // while the rest of the page is scoped to a single billing period. They still respect
  // transporter, vehicle and freight-type: narrowing to one carrier should redraw the
  // trend for that carrier rather than ignoring the selection.
  //
  // Each trend chart carries its own range control (1M/3M/6M/All), so the month dimension
  // is not lost — it simply belongs to the chart instead of to the page.
  const b2bTrendPick = useMemo(() => {
    const tr = filters.couriers || [], vh = filters.vehicleTypes || [], ft = filters.freightTypes || []
    if (!tr.length && !vh.length && !ft.length) return null
    const T = tr.length ? new Set(tr) : null
    const V = vh.length ? new Set(vh) : null
    const F = ft.length ? new Set(ft) : null
    return r => (!T || T.has(r.transporter))
      && (!V || V.has(r.vehicle))
      && (!F || F.has(r.freight_type))
  }, [filters.couriers, filters.vehicleTypes, filters.freightTypes])

  const b2bPick = useMemo(() => {
    const tr = filters.couriers || [], vh = filters.vehicleTypes || [], ft = filters.freightTypes || []
    const mo = filters.months || []
    if (!tr.length && !vh.length && !ft.length && !mo.length) return null
    const T = tr.length ? new Set(tr) : null
    const V = vh.length ? new Set(vh) : null
    const F = ft.length ? new Set(ft) : null
    const M = mo.length ? new Set(mo) : null
    // An empty selection in a row means ALL of that row, matching every other slicer here.
    return r => (!T || T.has(r.transporter))
      && (!V || V.has(r.vehicle))
      && (!F || F.has(r.freight_type))
      && (!M || M.has(r.month_year || r.month))
  }, [filters.couriers, filters.vehicleTypes, filters.freightTypes, filters.months])

  const b2bTransRows = useMemo(() => {
    if (!b2b) return []
    // Built from b2b.vehicles rather than b2b.transporters: that row set carries transporter,
    // vehicle AND freight_type, so all three slicers apply. Using the transporter-only
    // aggregate meant a vehicle selection emptied this table rather than narrowing it.
    const by = new Map()
    for (const v of b2b.vehicles || []) {
      if (b2bPick && !b2bPick(v)) continue
      const k = v.transporter
      // vehTrips/freight: the partner cards show WHAT each transporter is used for, not
      // just how much it cost. Accumulated here rather than from b2b.vehicles directly so
      // the mix honours b2bPick like every other figure on these cards.
      if (!by.has(k)) by.set(k, { key: k, trips: 0, cost: 0, vehTrips: new Map(), freight: new Set() })
      const a = by.get(k)
      a.trips += num(v.trips); a.cost += num(v.billed)
      if (v.vehicle) a.vehTrips.set(v.vehicle, (a.vehTrips.get(v.vehicle) || 0) + num(v.trips))
      if (v.freight_type) a.freight.add(v.freight_type)
    }
    const rows = [...by.values()]
    const total = rows.reduce((s2, r) => s2 + r.cost, 0)
    return rows.map(r => ({
      key: r.key, trips: r.trips, cost: r.cost,
      avgCost: r.trips ? r.cost / r.trips : 0,
      share: total ? (r.cost / total) * 100 : 0,
      vehicleCount: r.vehTrips.size,
      // Busiest vehicle by TRIPS, not spend: this answers "what does this partner run for
      // us", and a single expensive 32FT would otherwise outrank a hundred pickups.
      topVehicle: r.vehTrips.size ? [...r.vehTrips.entries()].sort((x, y) => y[1] - x[1])[0][0] : null,
      // Sorted so FTL/PTL reads the same way on every card rather than in Set order.
      freightTypes: [...r.freight].sort().join('/'),
    })).sort((a, b3) => b3.cost - a.cost)
  }, [b2b, b2bPick])

  const b2bTypeRows = useMemo(() => {
    if (!b2b) return []
    // Re-aggregate from varMonths so transporter/vehicle/month slicers apply.
    // Falls back to the static b2b.types when no filters are active (b2bPick === null).
    if (!b2bPick) {
      const total = Number(b2b.totals?.cost) || 0
      return (b2b.types || []).map(t => ({
        key: t.key, trips: Number(t.trips) || 0, cost: Number(t.cost) || 0,
        avgCost: Number(t.avg_cost) || 0,
        share: total ? (Number(t.cost) / total) * 100 : 0,
      })).sort((a, b2) => b2.cost - a.cost)
    }
    const by = new Map()
    for (const m of b2b.varMonths || []) {
      if (!b2bPick(m)) continue
      const k = m.freight_type || 'Unknown'
      if (!by.has(k)) by.set(k, { key: k, trips: 0, cost: 0 })
      const a = by.get(k)
      a.trips += num(m.trips); a.cost += num(m.billed)
    }
    const rows = [...by.values()]
    const total = rows.reduce((s, r) => s + r.cost, 0)
    return rows.map(r => ({
      key: r.key, trips: r.trips, cost: r.cost,
      avgCost: r.trips ? r.cost / r.trips : 0,
      share: total ? (r.cost / total) * 100 : 0,
    })).sort((a, b2) => b2.cost - a.cost)
  }, [b2b, b2bPick])

  const b2bMonthRows = useMemo(() => {
    if (!b2b) return []
    // Re-aggregate from varMonths so transporter/vehicle/freight slicers apply.
    if (!b2bPick) {
      return (b2b.months || []).map(m => ({
        month: monthLabel(m.key), raw: m.key,
        trips: Number(m.trips) || 0, cost: Number(m.cost) || 0,
      }))
    }
    const by = new Map()
    for (const m of b2b.varMonths || []) {
      if (!b2bPick(m)) continue
      const k = m.month
      if (!by.has(k)) by.set(k, { month: monthLabel(k), raw: k, trips: 0, cost: 0 })
      const a = by.get(k)
      a.trips += num(m.trips); a.cost += num(m.billed)
    }
    return [...by.values()].sort((a, b2) => String(a.raw).localeCompare(String(b2.raw)))
  }, [b2b, b2bPick])

  // Freight as a share of goods value — the only figure this tab still takes from the
  // priced table. Rate-card variance is deliberately not shown on FTL/PTL.
  const b2bVariance = useMemo(() => {
    const v = b2b?.variance
    if (!v) return null
    const billedAll = num(v.billed_all)
    const value = v.value_total == null ? null : num(v.value_total)
    return { freightPctValue: value ? (billedAll / value) * 100 : null }
  }, [b2b, b2bPick])

  // Monthly spend. The server now returns one row per month PER TRANSPORTER so the sidebar
  // filter can bite, which means the client re-aggregates. Sums, not averages — a weighted
  // mean of per-transporter medians would not be the month's real cost.
  // Month-grain series: uses b2bTrendPick so the month slicer does not reach it. This
  // feeds the variance sparkline (hidden entirely at one point) and b2bHead's MoM figures,
  // both of which need consecutive months to mean anything. Transporter, vehicle and
  // freight-type still apply.
  const b2bVarMonthRows = useMemo(() => {
    if (!b2b) return []
    const by = new Map()
    for (const m of b2b.varMonths || []) {
      if (b2bTrendPick && !b2bTrendPick(m)) continue
      const k = m.month
      if (!by.has(k)) by.set(k, { month: monthLabel(k), raw: k, trips: 0, billed: 0, billedPriced: 0, card: 0, variance: 0 })
      const a = by.get(k)
      a.trips += num(m.trips); a.billed += num(m.billed)
      a.billedPriced += num(m.billed_priced); a.card += num(m.card_total)
      a.variance += num(m.variance)
    }
    // New layout, no transporter / vehicle / freight-type slicer: use the invoice-ledger month totals (the Overview figure). The trips
    // invoiced after the last priced-trip build are in the ledger but not in this series (Oct 2026: 17 trips, ₹9,18,700).
    if (v2 && !costMobile && !b2bTrendPick) {
      for (const m of b2b.allMonths || b2b.months || []) {
        if (!by.has(m.key)) by.set(m.key, { month: monthLabel(m.key), raw: m.key, trips: 0, billed: 0, billedPriced: 0, card: 0, variance: 0 })
        const a = by.get(m.key)
        a.trips = Number(m.trips) || 0; a.billed = Number(m.cost) || 0
      }
    }
    return [...by.values()]
      .map(a => ({ ...a, variancePct: a.card ? (a.billedPriced / a.card - 1) * 100 : 0 }))
      .sort((x, y) => String(x.raw).localeCompare(String(y.raw)))
  }, [b2b, b2bTrendPick, v2, costMobile])

  // ── FTL/PTL monthly trend ──
  //
  // Mirrors the B2C "Freight spend and unit cost" chart: bars carry total spend on the left
  // axis, lines carry unit cost on the right. Two axes because spend is in crores and unit
  // cost in hundreds — on one scale the unit-cost line would sit flat on the floor.
  //
  // There is no weight column on this ledger: freight is billed per TRIP, not per kg, so
  // the B2C cost-per-kg line has no equivalent here. The second line is FTL share of spend
  // instead, which is what actually moves the blended rate — a month that shifts toward
  // part-load shows a falling cost per trip that is a mix change, not a rate win.
  const b2bTrendRows = useMemo(() => {
    if (!b2b) return []
    const by = new Map()
    for (const m of b2b.varMonths || []) {
      // b2bTrendPick, not b2bPick: the month slicer must not reach this chart.
      if (b2bTrendPick && !b2bTrendPick(m)) continue
      const k = m.month
      if (!by.has(k)) by.set(k, { month: monthLabel(k), raw: k, trips: 0, billed: 0, ftlBilled: 0 })
      const a = by.get(k)
      a.trips += num(m.trips)
      a.billed += num(m.billed)
      // FTL only — PT/FTL is a part-load sharing a full-truck vehicle, so folding it in
      // would report a full-truck share the book does not have.
      if (String(m.freight_type || '').toUpperCase() === 'FTL') a.ftlBilled += num(m.billed)
    }
    // New layout, no slicer: spend and trips come from the invoice ledger (the Overview
    // figure). FTL share stays measured on the priced trips only.
    if (v2 && !costMobile && !b2bTrendPick) {
      for (const m of b2b.allMonths || b2b.months || []) {
        if (!by.has(m.key)) by.set(m.key, { month: monthLabel(m.key), raw: m.key, trips: 0, billed: 0, ftlBilled: 0 })
      }
    }
    const rows = [...by.values()].sort((x, y) => String(x.raw).localeCompare(String(y.raw)))
    const ledger = v2 && !costMobile && !b2bTrendPick ? new Map((b2b.allMonths || b2b.months || []).map(m => [m.key, m])) : null
    const pricedBilled = new Map(rows.map(r => [r.raw, r.billed]))
    if (ledger) for (const r of rows) { const l = ledger.get(r.raw); if (l) { r.billed = Number(l.cost) || 0; r.trips = Number(l.trips) || 0 } }
    const grand = rows.reduce((t, r) => t + r.billed, 0)
    return rows.map(r => ({
      ...r,
      perTrip: r.trips ? r.billed / r.trips : 0,
      ftlShare: pricedBilled.get(r.raw) ? (r.ftlBilled / pricedBilled.get(r.raw)) * 100 : 0,
      shareOfSpend: grand ? (r.billed / grand) * 100 : 0,
    }))
  }, [b2b, b2bTrendPick, v2, costMobile])

  // Range applies to this chart only, same as the B2C trend. Six months by default:
  // long enough to show direction, short enough that the recent months stay legible.
  // This is independent of the page's one-month default on purpose.
  const [b2bTrendMonths, setB2bTrendMonths] = useState(6)
  const b2bTrendWindow = useMemo(
    () => (b2bTrendMonths >= 999 ? b2bTrendRows : b2bTrendRows.slice(-b2bTrendMonths)),
    [b2bTrendRows, b2bTrendMonths]
  )

  // Vehicle type analysis, re-aggregated across the selected transporters. `lanes` and
  // `transporters` are counted from the surviving rows rather than summed — summing distinct
  // counts across transporters would double-count a lane both of them serve.
  const b2bVehicleRows = useMemo(() => {
    if (!b2b) return []
    // New desktop layout: registration numbers / "0" / blank typed in the vehicle-type field are ONE group (see vehicleType.js).
    const vk = v2 && !costMobile ? vehicleDisplayLabel : x => x
    const by = new Map()
    for (const v of b2b.vehicles || []) {
      if (b2bPick && !b2bPick(v)) continue
      const k = vk(v.vehicle || NOVEH)
      if (!by.has(k)) by.set(k, { vehicle: k, trips: 0, cost: 0, lanes: new Set(), carriers: new Set(), priced: 0, variance: 0 })
      const a = by.get(k)
      a.trips += num(v.trips); a.cost += num(v.billed)
      a.carriers.add(v.transporter)
      a.priced += num(v.priced_trips); a.variance += num(v.variance)
    }
    // Count distinct lanes per vehicle from the lane-detail rows (same filter applied).
    for (const r of b2b.laneVeh || []) {
      if (b2bPick && !b2bPick(r)) continue
      const a = by.get(vk(r.vehicle || NOVEH))
      if (a) a.lanes.add(r.lane)
    }
    const rows = [...by.values()]
    const total = rows.reduce((s, r) => s + r.cost, 0)
    return rows.map(r => ({
      vehicle: r.vehicle, trips: r.trips, cost: r.cost,
      avgCost: r.trips ? r.cost / r.trips : 0,
      lanes: r.lanes.size, transporters: r.carriers.size,
      variance: r.priced ? r.variance : null,
      share: total ? (r.cost / total) * 100 : 0,
    })).sort((a, b2) => b2.cost - a.cost)
  }, [b2b, b2bPick, NOVEH, v2, costMobile])

  // Charts: the 10 vehicle types with the most trips, everything else as one "Other" bar (last), the bars sorted by the plotted value.
  const b2bVehChartSpend = useMemo(() => chartRowsTopN(b2bVehicleRows, 10, { by: r => r.trips, merge: mergeOtherVehicles, sortBy: r => r.cost }), [b2bVehicleRows])
  const b2bVehChartRate = useMemo(() => chartRowsTopN(b2bVehicleRows, 10, { by: r => r.trips, merge: mergeOtherVehicles, sortBy: r => r.avgCost }), [b2bVehicleRows])

  // Lane x vehicle, re-aggregated. min/max are true extremes across the selected carriers,
  // so they still answer "what is the cheapest and dearest this lane was billed at".
  const b2bLaneVehRows = useMemo(() => {
    if (!b2b) return []
    const vk = v2 && !costMobile ? vehicleDisplayLabel : x => x
    const by = new Map()
    for (const r of b2b.laneVeh || []) {
      if (b2bPick && !b2bPick(r)) continue
      const k = r.lane + '|' + vk(r.vehicle || NOVEH)
      if (!by.has(k)) by.set(k, {
        lane: r.lane, origin: r.origin, dest: r.dest, vehicle: vk(r.vehicle || NOVEH),
        trips: 0, cost: 0, minCost: Infinity, maxCost: 0,
        carriers: new Set(), priced: 0, card: 0, variance: 0,
      })
      const a = by.get(k)
      a.trips += num(r.trips); a.cost += num(r.cost)
      a.minCost = Math.min(a.minCost, num(r.min_cost))
      a.maxCost = Math.max(a.maxCost, num(r.max_cost))
      a.carriers.add(r.transporter)
      a.priced += num(r.priced_trips); a.card += num(r.card_cost); a.variance += num(r.variance)
    }
    return [...by.values()].map(a => ({
      lane: a.lane, origin: a.origin, dest: a.dest, vehicle: a.vehicle,
      trips: a.trips, cost: a.cost,
      avgCost: a.trips ? a.cost / a.trips : 0,
      minCost: a.minCost === Infinity ? 0 : a.minCost,
      maxCost: a.maxCost,
      transporters: a.carriers.size,
      card: a.priced ? a.card : null,
      variance: a.priced ? a.variance : null,
    })).sort((a, b2) => b2.cost - a.cost)
  }, [b2b, b2bPick, NOVEH, v2, costMobile])

  // Single-sourcing: share of spend on lanes served by exactly one transporter. A commercial
  // risk rather than a cost — there is no fallback and no competitive reference price.
  // Recomputed from the lane x vehicle rows rather than read from b2b.sole.
  //
  // That server aggregate lives in the filter-independent refCache, so it reported 34 of 51
  // lanes and 28.7% of spend whatever was selected — an all-time figure sitting beside a
  // single month's cost. For August the real numbers are 20 of 26 lanes and 44.6%, so the
  // tile was understating the dependency by a third.
  //
  // b2bLaneVehRows already carries the selected period and every FTL/PTL slicer, and a
  // lane counts as single-sourced when exactly one carrier billed it in that window.
  const b2bSole = useMemo(() => {
    const src = b2b?.laneVeh || []
    if (!src.length) return null
    const byLane = new Map()
    for (const r of src) {
      if (b2bPick && !b2bPick(r)) continue
      const e = byLane.get(r.lane) || { cost: 0, carriers: new Set() }
      e.cost += num(r.cost)
      // Distinct carrier NAMES across the whole lane. Counting from b2bLaneVehRows'
      // per-(lane, vehicle) `transporters` figure and taking the max was wrong: a lane
      // served by two carriers on different vehicle sizes has 1 on each row, so every
      // lane looked single-sourced — the tile read 100%.
      if (r.transporter) e.carriers.add(r.transporter)
      byLane.set(r.lane, e)
    }
    const all = [...byLane.values()].map(e => ({ cost: e.cost, carriers: e.carriers.size }))
    const total = all.reduce((s2, e) => s2 + e.cost, 0)
    const sole = all.filter(e => e.carriers <= 1)
    const spend = sole.reduce((s2, e) => s2 + e.cost, 0)
    return {
      lanes: sole.length, totalLanes: all.length,
      spend,
      pct: total ? (spend / total) * 100 : 0,
    }
  }, [b2b, b2bPick])
  // Rate comparison: the same vehicle priced by different carriers. The only view on this
  // tab that names a cheaper alternative rather than describing what was spent.
  //
  // Grouped by VEHICLE, not lane+vehicle: only 3 lane cells have a comparable second carrier
  // where 4 vehicles do, so the finer grain would render as almost no data. That does mean a
  // cheaper carrier here might be running easier lanes — the note on the card says so.
  // ── Rate consistency: what the SAME lane and vehicle actually cost, trip to trip ──
  // Replaces a carrier-vs-carrier comparison that almost never had data: it needed one
  // vehicle with two carriers at 8+ trips each, which no vehicle met, so the card sat empty.
  //
  // This asks a question the ledger can always answer — the same route, the same vehicle
  // size, how far apart is the cheapest trip from the dearest. Holding vehicle constant
  // matters: a lane's spread is otherwise just its vehicle mix, not a pricing problem.
  // Nashik-Pune on a 7.5T runs 250 to 14,100 across 105 trips, which is a rate question
  // rather than a mix artefact.
  //
  // Ranked by rupees at stake (spread x trips), not by percentage: a 300% gap on two trips
  // matters less than a smaller gap repeated two hundred times.
  const b2bSpreadRows = useMemo(() => {
    if (!b2b) return []
    const by = new Map()
    for (const r of b2b.laneVeh || []) {
      // b2bTrendPick, not b2bPick: a min-to-max range is a consistency measure, and
      // consistency needs volume. Scoped to one billing month most lanes fell under the
      // 8-trip guard below, so the chart ranked whichever handful survived — Nashik-Pune
      // 7.5T showed +2175% off 20 trips where the full book has 137. Transporter, vehicle
      // and freight-type still apply.
      if (b2bTrendPick && !b2bTrendPick(r)) continue
      const trips = num(r.trips)
      const lo = num(r.min_cost), hi = num(r.max_cost)
      if (!trips || !(lo > 0) || !(hi > lo)) continue
      const k = `${r.lane} · ${r.vehicle}`
      const e = by.get(k) || { key: k, lane: r.lane, vehicle: r.vehicle, trips: 0, lo: Infinity, hi: 0, cost: 0 }
      e.trips += trips
      e.lo = Math.min(e.lo, lo)
      e.hi = Math.max(e.hi, hi)
      e.cost += num(r.cost)
      by.set(k, e)
    }
    return [...by.values()]
      // Below ~8 trips a min/max range is two outliers, not a rate pattern.
      .filter(e => e.trips >= 8 && e.hi > e.lo)
      .map(e => ({
        ...e,
        spread: e.hi - e.lo,
        spreadPct: e.lo > 0 ? ((e.hi - e.lo) / e.lo) * 100 : 0,
        avg: e.trips > 0 ? e.cost / e.trips : 0,
        // Bar base and height, so a stacked bar draws as a floating lo-to-hi range.
        band: e.hi - e.lo,
      }))
      .sort((a, b) => (b.spread * b.trips) - (a.spread * a.trips))
      .slice(0, 8)
  }, [b2b, b2bTrendPick])

  // Carrier x vehicle type (trips, cost) for the like-for-like rate line: two transporters are only
  // compared on the SAME vehicle type.
  const b2bVehCarrierRows = useMemo(() => {
    if (!b2b) return []
    const by = new Map()
    for (const v of b2b.vehicles || []) {
      if (b2bPick && !b2bPick(v)) continue
      const veh = v.vehicle || NOVEH, k = veh + '|' + v.transporter
      if (!by.has(k)) by.set(k, { vehicle: veh, transporter: v.transporter, trips: 0, cost: 0 })
      const a = by.get(k)
      a.trips += num(v.trips); a.cost += num(v.billed)
    }
    return [...by.values()]
  }, [b2b, b2bPick, NOVEH])

  // New layout: rate consistency for ONE month (the last selected month, or the newest), lanes with 5+ trips, the middle 80% of trips
  // (P10 to P90 per trip) so one stray bill cannot set the range. Primary source: the per-month P10/P90 the lane query now returns
  // (any month). Fallback when a payload predates that (static file) or a transporter / freight-type slicer is on: the bill list
  // the page holds (latest 500 bills). Lanes use the grouped names (Delhi NCR → Bangalore) everywhere.
  const b2bSpreadV2 = useMemo(() => {
    const none = { rows: [], label: null, source: null }
    if (!v2 || costMobile) return none
    const MIN = COST_RULES.ftlSpread.minTrips
    const sliced = (filters.couriers || []).length || (filters.freightTypes || []).length
    const lv = (b2b?.laneVeh || []).filter(r => r.p10 != null && r.p90 != null)
    if (lv.length && !sliced) {
      const months = [...new Set(lv.map(r => r.month_year))].sort()
      const want = (filters.months || []).length ? [...filters.months].sort().pop() : months[months.length - 1]
      const V = (filters.vehicleTypes || []).length ? new Set(filters.vehicleTypes) : null
      const by = new Map()
      for (const r of lv) {
        if (r.month_year !== want || (V && !V.has(r.vehicle))) continue
        const vehicle = r.vehicle || 'Not specified', k = r.lane + '|' + vehicle
        if (by.has(k)) continue   // p10/p90/lv_trips are per lane + vehicle + month, repeated on every carrier row
        by.set(k, { r, vehicle })
      }
      const k1 = n => '₹' + (n >= 100000 ? (n / 100000).toFixed(2) + 'L' : (n / 1000).toFixed(1) + 'k')
      const rows = [...by.values()].filter(({ r }) => num(r.lv_trips) >= MIN && num(r.p90) > num(r.p10) && num(r.p10) > 0).map(({ r, vehicle }) => {
        const p10 = num(r.p10), p90 = num(r.p90), trips = num(r.lv_trips)
        return { key: r.lane + ' · ' + vehicle, lane: r.lane, vehicle, trips, p10, p90, lo: p10, hi: p90, band: p90 - p10, spread: p90 - p10, avg: (p10 + p90) / 2, rangeLabel: k1(p10) + ' to ' + k1(p90) }
      }).sort((a, b) => (b.spread * b.trips) - (a.spread * a.trips))
      return { rows, label: monthLabel(want), source: 'query' }
    }
    if (!b2bRows?.length) return none
    const M = (filters.months || []).length ? new Set(filters.months) : null
    const T = (filters.couriers || []).length ? new Set(filters.couriers) : null
    const V = (filters.vehicleTypes || []).length ? new Set(filters.vehicleTypes) : null
    const F = (filters.freightTypes || []).length ? new Set(filters.freightTypes) : null
    const by = new Map()
    for (const r of b2bRows) {
      const cost = num(r.total_cost)
      if (!(cost > 0)) continue
      if (M && !M.has(r.month_year)) continue
      if (T && !T.has(r.transporter_name)) continue
      const veh = vehicleKeyOf(r.vehicle_type)
      if (V && !V.has(veh)) continue
      if (F && !F.has(r.freight_type)) continue
      const o = normalizeLocation(r.origin_location), d = normalizeLocation(r.destination_location)
      if (!o || !d) continue
      const vehicle = veh === '—' ? 'Not specified' : veh, lane = o + ' → ' + d, k = lane + '|' + vehicle
      if (!by.has(k)) by.set(k, { key: lane + ' · ' + vehicle, lane, vehicle, costs: [] })
      by.get(k).costs.push(cost)
    }
    const k1 = n => '₹' + (n >= 100000 ? (n / 100000).toFixed(2) + 'L' : (n / 1000).toFixed(1) + 'k')
    const rows = [...by.values()].filter(e => e.costs.length >= MIN).map(e => {
      const p10 = percentile(e.costs, COST_RULES.ftlSpread.lo), p90 = percentile(e.costs, COST_RULES.ftlSpread.hi)
      const sum = e.costs.reduce((a, b) => a + b, 0)
      return { key: e.key, lane: e.lane, vehicle: e.vehicle, trips: e.costs.length, p10, p90, lo: p10, hi: p90, band: p90 - p10, spread: p90 - p10, avg: sum / e.costs.length, rangeLabel: k1(p10) + ' to ' + k1(p90) }
    }).filter(e => e.p90 > e.p10 && e.p10 > 0).sort((a, b) => (b.spread * b.trips) - (a.spread * a.trips))
    return { rows, label: null, source: 'bills' }
  }, [v2, costMobile, b2b, b2bRows, filters.months, filters.couriers, filters.vehicleTypes, filters.freightTypes])

  // Invoice rows with the grouped lane name (same grouping as the lane query: satellites folded into their metro).
  const b2bRowsLane = useMemo(() => (v2 && !costMobile && b2bRows ? b2bRows.map(r => { const o = normalizeLocation(r.origin_location), d = normalizeLocation(r.destination_location); return { ...r, lane: o && d ? o + ' → ' + d : null } }) : b2bRows), [v2, costMobile, b2bRows])

  // Callout-only warehouse trend: a site-month enters the per-unit series only with 1,000+ units (otherwise the rate is a data gap).
  const tplWhTrendCk = useMemo(() => {
    const selP = filters.tplPartners || [], selS = filters.tplSites || [], selL = filters.tplLocations || []
    const locByPin = new Map((b2b?.tplWarehouses || []).map(w => [String(w.pincode ?? ''), w.location]))
    const rows = (b2b?.tplWhMonths || []).filter(r =>
      (!selS.length || selS.includes(r.warehouse)) && (!selP.length || selP.includes(r.partner))
      && (!selL.length || selL.includes(locByPin.get(String(r.pincode ?? '')))))
    const byMonth = new Map()
    for (const r of rows) {
      if (!r.month_year) continue
      if (!byMonth.has(r.month_year)) byMonth.set(r.month_year, { key: r.month_year, month: monthLabel(r.month_year) })
      if (num(r.shipments) >= COST_RULES.data.minSiteUnits) byMonth.get(r.month_year)[r.warehouse] = r.cost / r.shipments
    }
    return [...byMonth.values()].sort((a, b) => String(a.key).localeCompare(String(b.key)))
  }, [b2b, filters.tplPartners, filters.tplSites, filters.tplLocations])



  // Headline figures for the Cost Overview tiles. Derived from the per-transporter rows so
  // the whole block responds to the sidebar selection, not just the charts below it.
  const b2bHead = useMemo(() => {
    if (!b2b) return null
    // Two series, deliberately.
    //
    // b2bVarMonthRows spans every month (it feeds the trend charts), so summing it gave a
    // five-month total on a page scoped to one — the hero read 3.63 Cr across 2,422 trips
    // where August alone is 64.03 L across 461.
    //
    // The headline figures therefore come from the SELECTED months, while the
    // month-over-month deltas keep reading the full series: a change between periods
    // cannot be computed from a window holding only one of them.
    const allMonths = b2bVarMonthRows
    const sel = filters.months || []
    const M = sel.length ? new Set(sel) : null
    const months = M ? allMonths.filter(m => M.has(m.raw)) : allMonths
    // MoM compares the last selected month against the one before it in the FULL series,
    // so it stays meaningful when a single period is selected.
    const lastRaw = months.length ? months[months.length - 1].raw : null
    const idx = lastRaw ? allMonths.findIndex(m => m.raw === lastRaw) : -1
    const last = idx >= 0 ? allMonths[idx] : null
    const prev = idx > 0 ? allMonths[idx - 1] : null
    const spend = months.reduce((s, m) => s + m.billed, 0)
    const trips = months.reduce((s, m) => s + m.trips, 0)
    // Lane concentration: how much of the book rides on its three busiest lanes. A high
    // figure is an operational dependency, not an error — but it is worth knowing.
    const byLane = new Map()
    for (const r of b2bLaneVehRows) byLane.set(r.lane, (byLane.get(r.lane) || 0) + r.cost)
    const top3 = [...byLane.values()].sort((a, b3) => b3 - a).slice(0, 3).reduce((s, v) => s + v, 0)
    return {
      spend, trips,
      lanes: byLane.size,
      avgTrip: trips ? spend / trips : 0,
      tripsPerMonth: months.length ? Math.round(trips / months.length) : 0,
      // MoM on the latest complete period. null with one period — a change needs two points.
      momPct: last && prev && prev.billed ? (last.billed / prev.billed - 1) * 100 : null,
      momTrips: last && prev && prev.trips ? (last.trips / prev.trips - 1) * 100 : null,
      top3Pct: spend ? (top3 / spend) * 100 : 0,
    }
  }, [b2b, b2bVarMonthRows, b2bLaneVehRows, filters.months])

  // Transporter spend by month, pivoted for a multi-series line. Each transporter becomes a
  // key on every row so Recharts can draw one line per carrier.
  //
  // A month a transporter did not bill is left UNDEFINED, not zero: VS Transport and
  // KM-Logistic have no July trips, and a zero would draw a line collapsing to the axis —
  // reading as "spend fell to nothing" when the truth is "no invoice was raised". Undefined
  // leaves a gap, which is the honest mark.
  // A trend chart, so the month slicer must not reach it — see b2bTrendPick.
  const b2bTransTrendRows = useMemo(() => {
    if (!b2b) return []
    const byMonth = new Map()
    for (const r of b2b.transMonths || []) {
      if (b2bTrendPick && !b2bTrendPick(r)) continue
      const k = r.month
      if (!byMonth.has(k)) byMonth.set(k, { month: monthLabel(k), raw: k })
      const row = byMonth.get(k)
      row[r.transporter] = (row[r.transporter] || 0) + num(r.billed)
    }
    return [...byMonth.values()].sort((a, b2) => String(a.raw).localeCompare(String(b2.raw)))
  }, [b2b, b2bTrendPick])

  // Which transporters to draw, biggest first, so colour assignment is stable as the filter
  // changes and the legend order matches the visual order.
  const b2bTransKeys = useMemo(() => {
    if (!b2b) return []
    const tot = new Map()
    for (const r of b2b.transMonths || []) {
      // b2bTrendPick: this picks which lines the Transporter Trend draws, and that chart
      // now spans every month. Filtering the key list by month would drop any carrier that
      // did not bill in the selected one — VS Transport and KM-Logistic stopped billing in
      // July — leaving their earlier spend in the data with no line to show it.
      if (b2bTrendPick && !b2bTrendPick(r)) continue
      tot.set(r.transporter, (tot.get(r.transporter) || 0) + num(r.billed))
    }
    return [...tot.entries()].sort((a, b2) => b2[1] - a[1]).map(([k]) => k)
  }, [b2b, b2bTrendPick])

  // ── Overall: B2C + B2B side by side ──
  // Deliberately additive only. The two ledgers bill on different units (parcels vs
  // trips), so a blended "cost per shipment" across both would be meaningless — the
  // summary reports each stream and their sum, never a fake combined unit rate.
  const overall = useMemo(() => {
    if (!agg || !b2b) return null
    const b2cCost = agg.cost
    const b2bCost = Number(b2b.totals.cost) || 0
    // Warehousing. Part of the cost of moving the same goods, so it counts toward the total
    // logistics spend rather than sitting outside it — the hero would otherwise understate
    // what logistics actually costs by the whole 3PL book.
    //
    // Reads tpl.totals, NOT b2b.tplTotals. The latter is the server's aggregate, which is
    // never month-filtered — it reported 2,27,31,402 across five months beside a B2C figure
    // for one, so the card overstated warehousing roughly fourfold and dragged every
    // share-of-spend percentage with it. The tpl memo applies the billing period (and the
    // partner/site/location slicers) and gives 50,75,646 for August.
    const tplCost = Number(tpl?.totals?.cost) || 0
    const total = b2cCost + b2bCost + tplCost
    return {
      total,
      b2cCost, b2bCost, tplCost,
      // Counts come from the narrowed tpl memo too, so "5 3PL · 8 sites" describes the
      // same period as the cost beside it rather than the whole ledger.
      tplSites: Number(tpl?.totals?.warehouses) || 0,
      tplPartners: Number(tpl?.totals?.partners) || 0,
      b2cUnits: agg.n,
      b2bUnits: Number(b2b.totals.trips) || 0,
      b2bLanes: Number(b2b.totals.lanes) || 0,
      b2bTransporters: Number(b2b.totals.transporters) || 0,
      // Carriers across BOTH ledgers. Counted as a union of names rather than summed, so a
      // carrier appearing in both books is one partner, not two.
      carriers: new Set([
        ...(agg.byCourier ? Object.keys(agg.byCourier) : []),
        ...b2bTransRows.map(t => t.key),
      ]).size,
      b2cCarriers: agg.byCourier ? Object.keys(agg.byCourier).length : 0,
      b2bCarriers: b2bTransRows.length,
      // Goods value. B2C carries shipment_value; the FTL/PTL column is mid-rollout, so the
      // total is B2C-only until it lands and the ratio below is labelled accordingly.
      shipValue: num(agg.shipValue),
      b2bValue: b2bVariance?.value_total == null ? null : num(b2bVariance.value_total),
      // Logistics cost as a share of the goods it moved. Uses TOTAL logistics cost over the
      // value we can measure — stated on the tile, since mixing an all-streams numerator
      // with a B2C-only denominator would otherwise read as a like-for-like ratio.
      logisticsPct: num(agg.shipValue) ? (total / num(agg.shipValue)) * 100 : null,
      b2cLogisticsPct: num(agg.shipValue) ? (b2cCost / num(agg.shipValue)) * 100 : null,
    }
  }, [agg, b2b, tpl, b2bTransRows, b2bVariance])

  // Monthly cost for both streams on one ₹ axis — same unit, so this is a fair overlay.
  // Overview trend: every month, whatever the billing-period selection.
  //
  // All three of its former inputs — monthSeries, b2bMonthRows and tpl.months — are
  // narrowed by the month slicer, so with the page defaulting to one month this chart
  // rendered a single bar. It reads the month-free equivalents instead: trendRows,
  // b2bTrendRows and tplTrendMonths, each of which still honours its own scope's
  // courier/transporter/partner slicers.
  const overallMonths = useMemo(() => {
    const tplRows = tplTrendMonths
    if (!trendRows.length && !b2bTrendRows.length && !tplRows.length) return []
    const keys = [...new Set([
      ...trendRows.map(m => m.raw),
      ...b2bTrendRows.map(m => m.raw),
      ...tplRows.map(m => m.key),
    ])].sort()
    const b2cBy = Object.fromEntries(trendRows.map(m => [m.raw, m.cost]))
    // b2bTrendRows names the money column `billed`, not `cost`.
    const b2bBy = Object.fromEntries(b2bTrendRows.map(m => [m.raw, m.billed]))
    // 3PL keys its months as `key` (YYYY-MM) rather than `raw`, matching the other two.
    const tplBy = Object.fromEntries(tplRows.map(m => [m.key, Number(m.cost) || 0]))
    return keys.map(k => ({
      month: monthLabel(k), raw: k,
      b2c: b2cBy[k] || 0,
      b2b: b2bBy[k] || 0,
      tpl: tplBy[k] || 0,
      // Warehousing is a third cost of moving the same goods, so it belongs in the total
      // rather than beside it: a month's true logistics spend is freight plus storage.
      total: (b2cBy[k] || 0) + (b2bBy[k] || 0) + (tplBy[k] || 0),
    }))
  }, [trendRows, b2bTrendRows, tplTrendMonths])

  // ── Overview: carrier cards ──
  // One card per partner, both ledgers, with the few figures that actually differentiate a
  // carrier: what we spend, how much of the book that is, the unit rate, and — for B2C —
  // logistics cost as a share of the goods it moved. Sorted by spend so the cards read in
  // order of how much they matter.
  const overviewB2cCards = useMemo(() => {
    if (!agg) return []
    const total = agg.cost || 0
    return Object.entries(agg.byCourier || {}).map(([key, b]) => ({
      key,
      cost: num(b.cost),
      shipments: num(b.n),
      share: total ? (num(b.cost) / total) * 100 : 0,
      avgCost: num(b.n) ? num(b.cost) / num(b.n) : 0,
      // Freight as a share of the goods value this carrier moved. Per-carrier rather than
      // blended, because a courier used for high-value parcels looks cheap on this measure
      // even at a poor rate — and the reverse.
      pctValue: num(b.value) ? (num(b.cost) / num(b.value)) * 100 : null,
      cpk: num(b.wt) ? num(b.cost) / num(b.wt) : null,
      // Weight-overbilling already established elsewhere on the page; carried here so a card
      // shows whether this partner has an open claim against it.
      claimable: num(b.claimableRs),
    })).sort((a, b2) => b2.cost - a.cost)
  }, [agg])

  // FTL/PTL partner cards. No shipment value or weight in that ledger, so the comparable
  // figures are spend, share, trips and cost per trip — stating less rather than padding the
  // card with metrics the data cannot support.
  // The invoice ledger (Overview) and the priced-trip table (this tab's per-transporter rows) can differ: trips invoiced after the
  // last scripts/build-b2b-variance.mjs run are in the ledger but not yet in b2b_trip_priced (Oct 2026: 17 trips, ₹9,18,700). The
  // new layout shows the ledger total everywhere and names that difference as its own line. Only when no transporter / vehicle /
  // freight-type slicer is on: the ledger cannot be sliced by those.
  const b2bUnpriced = useMemo(() => {
    const none = { cost: 0, trips: 0 }
    if (!b2b || (filters.couriers || []).length || (filters.vehicleTypes || []).length || (filters.freightTypes || []).length) return none
    const mo = filters.months || [], M = mo.length ? new Set(mo) : null
    const led = (b2b.months || []).filter(m => !M || M.has(m.key))
    const ledCost = led.reduce((s, m) => s + (Number(m.cost) || 0), 0), ledTrips = led.reduce((s, m) => s + (Number(m.trips) || 0), 0)
    const pr = (b2b.varMonths || []).filter(m => !M || M.has(m.month))
    const prCost = pr.reduce((s, m) => s + num(m.billed), 0), prTrips = pr.reduce((s, m) => s + num(m.trips), 0)
    return { cost: Math.max(0, ledCost - prCost), trips: Math.max(0, ledTrips - prTrips) }
  }, [b2b, filters.couriers, filters.vehicleTypes, filters.freightTypes, filters.months])

  // Transporter rows + the named "Not yet priced" line, shares against the full total.
  const b2bPartnerRows = useMemo(() => {
    const priced = b2bTransRows.reduce((s, t) => s + t.cost, 0), full = priced + b2bUnpriced.cost
    const rows = b2bTransRows.map(t => ({ ...t, share: full ? (t.cost / full) * 100 : 0 }))
    if (b2bUnpriced.cost > 0) rows.push({ key: 'Not yet priced', unpriced: true, cost: b2bUnpriced.cost, trips: b2bUnpriced.trips, avgCost: b2bUnpriced.trips ? b2bUnpriced.cost / b2bUnpriced.trips : 0, share: full ? (b2bUnpriced.cost / full) * 100 : 0, topVehicle: '—', vehicleCount: 0 })
    return rows
  }, [b2bTransRows, b2bUnpriced])

  const overviewB2bCards = useMemo(() => {
    if (!b2b) return []
    const total = b2bTransRows.reduce((s, t) => s + t.cost, 0)
    return b2bTransRows.map(t => ({
      key: t.key,
      cost: t.cost,
      trips: t.trips,
      share: total ? (t.cost / total) * 100 : 0,
      avgCost: t.avgCost,
      vehicleCount: t.vehicleCount,
      topVehicle: t.topVehicle,
      freightTypes: t.freightTypes,
    })).sort((a, b2) => b2.cost - a.cost)
  }, [b2b, b2bTransRows])

  // Combined monthly trend, windowed. Six periods by default: long enough to show a
  // direction, short enough that a year of history does not compress the recent months into
  // illegibility. Clamped to what exists so a 4-month ledger is not padded with empty slots.
  const [ovTrendMonths, setOvTrendMonths] = useState(6)
  const ovTrendWindow = useMemo(
    () => (ovTrendMonths >= 999 ? overallMonths : overallMonths.slice(-ovTrendMonths)),
    [overallMonths, ovTrendMonths]
  )

  const toggleIn = (key, val) => {
    if (Array.isArray(val)) { setOne(key, val); return }
    setFilters(f => ({ ...f, [key]: f[key].includes(val) ? f[key].filter(x => x !== val) : [...f[key], val] }))
  }
  const setOne = (key, val) => setFilters(f => ({ ...f, [key]: val }))

  // ── Default billing period: the most recent 6 months ──
  //
  // Applied once, when the month list first arrives from the API — not on every render,
  // or a user clearing the filter would have it immediately reimposed and the control
  // would look broken.
  //
  // The ledger holds FEWER than 6 months today (Apr-Jul 2026, so 4). slice(-6) takes
  // whatever exists rather than padding, and `monthWindow` below reports what was
  // actually selected so the page never implies six months of data it does not have.
  // The page opens on the LATEST BILLED MONTH. Cost review is a monthly cycle — the
  // question on opening the tab is "what did last month cost", not "what did the last
  // half-year cost" — and a six-month default made every KPI a six-month sum that read
  // as a monthly figure at a glance.
  //
  // The Monthly Trend charts deliberately ignore this: see trendPick below. Direction
  // over time is the one question a one-month window cannot answer, so those charts keep
  // their own independent range.
  const DEFAULT_MONTH_COUNT = 1
  // Months that actually exist in the ledger THIS SCOPE reports on.
  //
  // opts.months comes from the B2C invoice ledger (Jan-Jul). The freight ledger holds only
  // Apr-Jul, so on FTL/PTL the chip was claiming "last 6 months" and offering Jan-Mar in
  // the picker — months with no freight rows at all. Overview spans both ledgers, so it
  // keeps the full B2C-derived list.
  // 3PL slicer options. Read from the raw b2b response, never from the filtered `tpl`
  // object — deriving them from filtered data would make each selection delete the other
  // options and strand the user with no way back.
  const tplPartnerOpts = useMemo(
    () => (b2b?.tplPartners || []).map(p => p.key).filter(Boolean),
    [b2b?.tplPartners])
  const tplSiteOpts = useMemo(
    () => (b2b?.tplWarehouses || []).map(w => w.key).filter(Boolean).sort(),
    [b2b?.tplWarehouses])
  // City the facility sits in. Several partners run more than one site and several cities
  // host more than one partner, so this is a genuinely independent cut rather than a
  // rename of either existing slicer.
  const tplLocationOpts = useMemo(
    () => [...new Set((b2b?.tplWarehouses || []).map(w => w.location).filter(Boolean))].sort(),
    [b2b?.tplWarehouses])

  const scopeMonths = useMemo(() => {
    // A slicer's OPTIONS must come from month-unfiltered data, or the control narrows
    // itself: b2b.months and b2b.tplMonths are cut down to the selected period, so once
    // August was picked the dropdown offered only August and there was no way back to
    // July without clearing the filter entirely.
    //
    // varMonths and tplWhMonths carry every period by design — they feed the trend charts,
    // which must span the full history — so they are the right source for the list of
    // months a scope *could* show.
    //
    // 3PL and freight still get their OWN lists rather than the shared one: those ledgers
    // start later than the parcel ledger, and offering Jan-Mar on a tab with no rows for
    // them filters to an empty page.
    if (scope === 'tpl') {
      const tm = [...new Set((b2b?.tplWhMonths || []).map(r => r.month_year).filter(Boolean))].sort()
      return tm.length ? tm : (opts.months || [])
    }
    if (scope !== 'b2b') return opts.months || []
    const bm = [...new Set((b2b?.varMonths || [])
      .map(r => r.month || r.month_year || r.key)
      .filter(Boolean))].sort()
    // Fall back to the shared list rather than rendering nothing if the freight month
    // query has not landed yet.
    return bm.length ? bm : (opts.months || [])
  }, [scope, opts.months, b2b])

  // Per SCOPE, not once globally: months are now scope-specific, so a single flag would
  // have defaulted only the first tab visited and left the other two showing nothing.
  const monthsDefaulted = useRef({})
  useEffect(() => {
    if (monthsDefaulted.current[scope]) return
    const all = scopeMonths
    if (!all.length) return
    monthsDefaulted.current[scope] = true
    // Respect a selection already in place for this scope (a shared URL, or an external
    // filter object supplied by the parent).
    if ((filters.months || []).length) return
    // The billing-cycle rule, not simply the newest month in the ledger: a ledger can
    // carry a partially-invoiced current month, and opening on that understates the
    // period. See defaultBillingMonth().
    //
    // Falls back to the latest month this scope actually holds when the target is absent —
    // the freight and 3PL ledgers start later than the parcel one, so the target can be a
    // month a given scope has never billed. The period chip names the month on screen, so
    // the fallback is visible rather than silent.
    const target = defaultBillingMonth()
    setOne('months', all.includes(target) ? [target] : all.slice(-DEFAULT_MONTH_COUNT))
    // filters.months is deliberately NOT a dependency: this must fire when the options
    // arrive or the scope changes, never in response to the user editing the selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeMonths, scope])

  // What the period note renders. Derived from the SELECTED months, not from the default,
  // so it stays truthful when the user narrows or widens the range.
  // What the Export button offers, per scope.
  //
  // Reuses the row arrays the tables already render, so an export is exactly what is on
  // screen — same filters, same period, same slicers. Deriving a separate query would let
  // the file drift from the view.
  //
  // Numbers are exported RAW, not formatted: "₹1.74 Cr" is useless in a spreadsheet, and
  // exportCSV JSON-stringifies each value so a raw number survives as a number.
  // Raw AWB-level export. Unlike exportItems — which slice data already in memory — this
  // queries the ledger directly, because per-shipment rows are never shipped to the browser
  // (B2C alone is 14.7 lakh of them).
  //
  // The month requirement and the row cap live on the SERVER; this only surfaces whatever it
  // says. Duplicating the rule here would let the two drift apart, and the server is the one
  // that actually knows how many rows the selection hits.
  const rawExport = useMemo(() => ({
    label: 'Raw invoice rows',
    run: async () => {
      const res = await authFetch(`${API}/api/logistics-cost`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'rawExport', scope, months: filters.months || [] }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || `Server returned ${res.status}`)
      if (!j.rows?.length) throw new Error('No rows for the selected months.')
      const period = (filters.months || []).length
        ? [...filters.months].sort().join('_')
        : 'all'
      exportCSV(j.rows, `frido_${scope}_raw_awb_${period}.csv`)
    },
  }), [API, scope, filters.months])

  const exportItems = useMemo(() => {
    const round = (v, d = 2) => (v == null || Number.isNaN(Number(v)) ? '' : Number(Number(v).toFixed(d)))

    if (scope === 'b2b') {
      return [
        {
          label: 'Lane detail', file: 'ftl_ptl_lanes',
          rows: (b2b?.lanes || []).map(r => ({
            lane: r.lane, origin: r.origin_location, destination: r.destination_location,
            trips: r.trips, spend: round(r.spend), avg_per_trip: round(r.avg_cost),
            transporters: r.transporters, vehicle: r.vehicle,
          })),
        },
        {
          label: 'Transporters', file: 'ftl_ptl_transporters',
          rows: (b2b?.transporters || []).map(r => ({
            transporter: r.transporter_name, trips: r.trips,
            spend: round(r.spend), avg_per_trip: round(r.avg_cost),
          })),
        },
        {
          label: 'Freight type', file: 'ftl_ptl_freight_type',
          rows: (b2b?.types || []).map(r => ({
            freight_type: r.freight_type, trips: r.trips, spend: round(r.spend),
          })),
        },
        {
          label: 'Vehicle size', file: 'ftl_ptl_vehicles',
          rows: (b2b?.vehicles || []).map(r => ({
            vehicle: r.vehicle_type, trips: r.trips, spend: round(r.spend),
          })),
        },
        {
          // b2bTrendRows, not b2bMonthRows: this export is labelled "Monthly trend" and
          // should carry the same periods the chart draws, not just the selected month.
          label: 'Monthly trend', file: 'ftl_ptl_monthly',
          rows: (b2bTrendRows || []).map(r => ({
            month: r.month, trips: r.trips, spend: round(r.billed),
          })),
        },
      ]
    }

    if (scope === 'all') {
      return [
        {
          label: 'Monthly trend (all ledgers)', file: 'overview_monthly',
          // tpl included so the exported columns still sum to `total`; without it the
          // spreadsheet would show a total that does not reconcile with its parts.
          rows: (ovTrendWindow || []).map(r => ({
            month: r.month, total: round(r.total), b2c: round(r.b2c), b2b: round(r.b2b),
            tpl: round(r.tpl),
          })),
        },
        {
          label: '3PL warehousing partners', file: 'overview_3pl_partners',
          rows: (tpl?.partners || []).map(r => ({
            partner: r.key, sites: r.warehouses, months: r.months, cost: round(r.cost),
            operations: round(r.operation_fee), rental: round(r.rental_fee),
            per_month: r.months > 0 ? round(r.cost / r.months) : null,
          })),
        },
        {
          label: 'B2C courier partners', file: 'overview_b2c_couriers',
          rows: (overviewB2cCards || []).map(r => ({
            courier: r.key, shipments: r.shipments, cost: round(r.cost),
            share_pct: round(r.share, 1), avg_per_shipment: round(r.avgCost),
            cost_per_kg: round(r.cpk, 1), claimable: round(r.claimable),
          })),
        },
        {
          label: 'FTL/PTL transport partners', file: 'overview_ftl_ptl_partners',
          rows: (overviewB2bCards || []).map(r => ({
            transporter: r.key, trips: r.trips, cost: round(r.cost),
            share_pct: round(r.share, 1), avg_per_trip: round(r.avgCost),
          })),
        },
      ]
    }

    // B2C
    return [
      {
        label: 'By courier', file: 'b2c_couriers',
        rows: (courierRows || []).map(r => {
          const tot = (courierRows || []).reduce((a, x) => a + (Number(x.cost) || 0), 0)
          return {
            courier: r.courier, shipments: r.shipments, cost: round(r.cost),
            avg_per_shipment: round(r.avgCost), cost_per_kg: round(r.cpk, 2),
            avg_weight_kg: round(r.avgWt, 3), pct_wrong_weight: round(r.overPct, 1),
            // Recoverable split by cause: the two need different remedies, so a single
            // total would not be actionable in a spreadsheet either.
            recoverable_total: round(r.recTotal),
            recoverable_inflated_weight: round(r.recInfl),
            recoverable_unexpected_charge: round(r.recUnexp),
            // Subset of the inflated-weight figure the courier has conceded in writing.
            recoverable_admitted: round(r.recAdmit),
            recoverable_admitted_shipments: num(r.recAdmitN),
            reverse_leg_pct: round(r.reversePct, 1),
            // Matches the on-screen column, so an exported sheet reconciles with the tab.
            share_of_spend_pct: tot > 0 ? round((Number(r.cost) || 0) / tot * 100, 1) : null,
          }
        }),
      },
      {
        label: zoneSub ? `Cost by zone (${zoneSub})` : 'Cost by zone', file: 'b2c_zones',
        rows: (zoneRowsShown || []).map(r => ({
          zone: r.zone, shipments: r.shipments, cost: round(r.cost),
          avg_per_shipment: round(r.avgCost), cost_per_kg: round(r.cpk, 2),
          share_pct: round(r.share, 1),
        })),
      },
      {
        label: 'Weight slab detail', file: 'b2c_weight_slabs',
        rows: (slabRows || []).map(r => ({
          slab_kg: r.slab, shipments: r.n, cost: round(r.cost),
          avg_per_shipment: round(r.avgCost), cost_per_kg: round(r.cpk, 2),
          forward_avg: round(r.fwdAvg), reverse_avg: round(r.revAvg), rto_avg: round(r.rtoAvg),
          forward_shipments: num(r.fwdN), reverse_shipments: num(r.revN),
          rto_shipments: num(r.rtoN),
          share_pct: round(r.share, 1),
          claimable: round(r.claimRs), claimable_shipments: num(r.claimN),
          // Charged minus declared weight. Negative means the courier billed LESS than we
          // declared; positive is the overbilling the claim column prices.
          avg_weight_gap_kg: round(r.avgGapKg, 3),
        })),
      },
      {
        label: 'Shipment leg', file: 'b2c_legs',
        rows: (modeRows || []).map(r => ({
          leg: r.mode, shipments: r.shipments, cost: round(r.cost),
          avg_per_shipment: round(r.avgCost), share_pct: round(r.share, 1),
        })),
      },
      {
        // The chart plots one line per courier; this is the table behind it, at the grain
        // the chart actually draws (courier × month) rather than the first-vs-latest
        // summary the on-screen table collapses it to.
        label: 'Monthly trend', file: 'b2c_monthly',
        rows: (trendRows || []).map(r => ({
          month: r.raw ?? r.month, shipments: num(r.shipments), cost: round(r.cost),
          avg_per_shipment: num(r.shipments) > 0 ? round(num(r.cost) / num(r.shipments)) : null,
          billed_weight_kg: round(r.wt, 3),
          cost_per_kg: num(r.wt) > 0 ? round(num(r.cost) / num(r.wt), 2) : null,
          shipment_value: round(r.value),
          freight_pct_of_value: num(r.value) > 0 ? round(num(r.cost) / num(r.value) * 100, 2) : null,
        })),
      },
      {
        label: 'Effective rate drift by courier', file: 'b2c_rate_drift',
        rows: (driftRows || []).map(r => ({
          courier: r.courier, first_month_cost_per_kg: round(r.first, 2),
          latest_month_cost_per_kg: round(r.last, 2),
          drift_pct: round(r.drift, 1), months_observed: num(r.months),
        })),
      },
      {
        // Courier × zone × slab, the grain the comparison grid is built on. The card can
        // only show one slice at a time, so the full matrix is export-only.
        label: 'Courier rate grid (courier × zone × slab)', file: 'b2c_rate_grid',
        rows: (agg?.rateGrid || []).map(r => ({
          courier: r.courier, zone: r.zone, slab_kg: r.slab,
          shipments: num(r.n), cost: round(r.cost),
          avg_per_shipment: num(r.n) > 0 ? round(num(r.cost) / num(r.n)) : null,
        })),
      },
      {
        // Like-for-like: same zone, band, slab and leg, so courier costs are comparable.
        // This is the evidence behind any "move volume to courier X" decision.
        label: 'Like-for-like courier comparison', file: 'b2c_like_for_like',
        rows: (agg?.likeForLike || []).map(r => ({
          zone: r.zone, weight_band: r.band, slab_kg: r.slab, leg: r.leg,
          courier: r.courier_name, shipments: num(r.n),
          avg_per_shipment: round(r.avg_cost), cost_per_kg: round(r.cpk, 2),
        })),
      },
      {
        label: 'Lane detail', file: 'b2c_lanes',
        // byLane is an OBJECT here, not an array: shapeResponse puts it through toMap(),
        // which keys rows by `key` and camelCases the fields (overKg, not over_kg).
        // likeForLike, rateGrid and subCube are passed through untouched, so only this one
        // needs the entries() treatment.
        rows: Object.entries(agg?.byLane || {}).map(([lane, r]) => ({
          lane, shipments: num(r.n), cost: round(r.cost),
          avg_per_shipment: num(r.n) > 0 ? round(num(r.cost) / num(r.n)) : null,
          billed_weight_kg: round(r.wt, 3),
          cost_per_kg: num(r.wt) > 0 ? round(num(r.cost) / num(r.wt), 2) : null,
          excess_weight_kg: round(r.overKg, 3),
        })),
      },
      {
        label: 'Cost by product', file: 'b2c_products',
        // Sourced from agg.byProduct, NOT productRows. productRows is the flat display
        // list: it contains a category's children only while that category is expanded on
        // screen, and it drops rows entirely when the search box is in use. Exporting it
        // meant the file silently depended on what the reader happened to have open — and
        // since those rows carry `label`/`isSub` rather than `cat`/`children`/`sub`, the
        // category column came out blank and no sub-category row was ever written at all.
        //
        // Flattened with a level marker, since a CSV has no notion of the tree. Every
        // category is followed by all of its sub-categories, whatever the screen shows.
        rows: (agg?.byProduct || []).flatMap(c => {
          // Same derivation the table uses, so an exported figure matches the cell.
          const line = (r, level, cat, sub) => ({
            level, category: cat, sub_category: sub,
            shipments: num(r.n), cost: round(r.cost),
            avg_cost_per_shipment: round(r.avg_cost),
            // Forward + reverse + RTO, each scaled by how often it happens. The headline
            // "cost to serve" column on the tab.
            avg_logistics_cost: round(costToServe(r).ctsReal),
            forward_shipments: num(r.fwd_n), forward_avg: round(r.fwd_avg),
            reverse_shipments: num(r.rev_n), reverse_avg: round(r.rev_avg),
            rto_shipments: num(r.rto_n), rto_avg: round(r.rto_avg),
            billable_slab_kg: round(r.master_slab ?? r.cw_slab_avg, 2),
            actual_weight_kg: round(r.master_kg, 3),
            charged_weight_avg_kg: round(r.cw_avg, 3),
            // Slabbed-then-averaged, matching the Avg Courier Weight column on screen.
            // Kept alongside the raw average above rather than replacing it: the gap
            // between the two IS the slab rounding, which is worth seeing in a sheet.
            courier_slab_avg_kg: round(r.cw_slab_avg, 2),
            charged_overweight_shipments: num(r.over_slab_n),
            charged_underweight_shipments: num(r.under_slab_n),
            // Denominator for the two above — shipments where a master weight exists to
            // compare against. Without it the counts cannot be turned back into rates.
            weight_comparable_shipments: num(r.cmp_n),
            volumetric_weight_avg_kg: round(r.vw_avg, 3),
            // How many distinct slabs this product has been billed in. A high count on a
            // single SKU is the packaging-inconsistency signal, and it is the one column
            // that explains an out-of-line cost without opening another tab.
            slab_variants: num(r.cw_slab_variants),
            most_common_slab_kg: round(r.cw_slab_mode, 2),
          })
          return [
            line(c, 'category', c.cat, ''),
            ...[...(c.children || [])]
              .sort((a, b) => num(b.cost) - num(a.cost))
              .map(s => line(s, 'sub_category', c.cat, s.sub)),
          ]
        }),
      },
      {
        // Zone x sub-category x month, the grain behind "Cost by product" and "Cost by
        // zone". Neither on-screen table can show it (one collapses zones, the other
        // collapses products), so without this export the detail is unreachable.
        label: 'Product × zone × month detail', file: 'b2c_product_zone_month',
        // subCube carries every uploaded month regardless of the slicer, so the Billing
        // Period selection is applied here explicitly — without it this one file would
        // disagree with every other sheet in the same export.
        // The PRODUCT's own weight and slab come from the item master, which subCube does
        // not carry — it is a property of the sub-category, not of the zone or month, so it
        // is looked up per row rather than aggregated. Same index Cost by Product uses, so
        // the sheet and the table agree.
        rows: (() => { const master = masterIndexFromByProduct(agg?.byProduct); return (agg?.subCube || [])
          .filter(r => !filters.months?.length || filters.months.includes(r.month))
          .map(r => ({
          month: r.month, category: r.cat, sub_category: r.sub, zone: r.zone,
          shipments: num(r.n), cost: round(r.cost),
          avg_per_shipment: num(r.n) > 0 ? round(num(r.cost) / num(r.n)) : null,
          billed_weight_kg: round(r.wt, 3),
          cost_per_kg: num(r.wt) > 0 ? round(num(r.cost) / num(r.wt), 2) : null,
          // Average BILLABLE slab: each shipment is slabbed first (0.5 kg floor, then CEIL
          // to the next whole kg) and the slabs are summed server-side as slab_sum, so this
          // divides a sum of slabs — not the mean weight rounded, which would round the
          // average instead of reflecting what was actually billed.
          avg_billed_slab_kg: num(r.n) > 0 ? round(num(r.slab_sum) / num(r.n), 2) : null,
          // Shipments whose charged slab sits above / below the slab the product's master
          // weight earns. Slab-to-slab, so only a crossed billing bracket counts.
          over_weight_shipments: num(r.over_slab_n),
          under_weight_shipments: num(r.under_slab_n),
          // Denominator for the two above: shipments with a master weight to compare
          // against. Without it the counts cannot be turned back into rates.
          weight_comparable_shipments: num(r.cmp_n),
          // PRODUCT weight slab: the bracket this product's true catalogue weight earns —
          // what we SHOULD be billed at. Set against avg_billed_slab_kg above (what the
          // courier actually charged), the pair is the whole weight-dispute case on one row.
          // Blank where the item master has no entry for the sub-category (~12% of them).
          product_weight_kg: round(master.get(r.sub)?.master_kg, 3),
          product_weight_slab_kg: round(master.get(r.sub)?.master_slab, 2),
        })) })(),
      },
    ]
  }, [scope, b2b, b2bTrendRows, ovTrendWindow, overviewB2cCards, overviewB2bCards,
      tpl?.partners, agg, filters.months, costToServe,
      courierRows, zoneRowsShown, zoneSub, slabRows, modeRows, trendRows, driftRows])

  // Filename suffix so a file on disk still says what it was filtered to.
  const exportSuffix = useMemo(() => {
    const sel = [...(filters.months || [])].sort()
    const period = sel.length ? (sel.length === 1 ? sel[0] : `${sel[0]}_to_${sel[sel.length - 1]}`) : 'all_months'
    return `${scope}_${period}`
  }, [scope, filters.months])


  // Options for the exact-slab dropdown, ordered by slab ascending (the API returns them
  // that way). SearchSelect matches on the label string and echoes it into the closed
  // button, so the label stays just the weight — appending the shipment count would make
  // the button read "2 kg - 127,312 shipments" once selected.
  //
  // slabLabelOf is shared by the option list and the selected-value lookup so both always
  // produce the same string; two separate format calls would drift and the dropdown would
  // show nothing as selected.
  const slabLabelOf = s => `${s} kg`
  const slabOptions = useMemo(
    () => (opts.slabs || []).map(s => slabLabelOf(s.slab)),
    [opts.slabs]
  )

  const activeCount =
    filters.months.length + filters.zones.length + filters.modes.length +
    filters.payments.length + filters.couriers.length + filters.accountTypes.length +
    (filters.band ? 1 : 0) + (filters.destCity ? 1 : 0) + (filters.billing !== 'all' ? 1 : 0) +
    (filters.originCity ? 1 : 0) + (filters.exactSlab != null ? 1 : 0) +
    (filters.transporters?.length || 0) + (filters.vehicleTypes?.length || 0) +
    (filters.freightTypes?.length || 0) +
    (filters.tplPartners?.length || 0) + (filters.tplSites?.length || 0) + (filters.tplLocations?.length || 0)

  // ── Render ──
  // Hero sub-line: volume, weight, and freight as a share of GMV. The GMV percentage had
  // its own tile, but it is a property of total cost — reading it beside the rupee figure
  // it divides is clearer than as a standalone number.
  // Two lines, GMV share first: it is the ratio that judges the rupee figure above it, so it
  // earns its own line. Volume and weight are supporting counts and sit together below.
  const heroSub = !kpis ? null : (
    <>
      {kpis.costPctValue != null && <div>{kpis.costPctValue.toFixed(2)}% of GMV</div>}
      <div>{fmtBig(kpis.shipments)} invoices · {fmtKg(kpis.chargedWt)} billed</div>
    </>
  )

  // Phone header control (App → Topnav → MobilePageHeader). Built from memoised values only, so
  // handing it up does not re-render this page into a loop.
  const mobileMenu = useMemo(() => {
    if (!phoneHeader) return []
    const ready = (exportItems || []).filter(it => (it.rows?.length || 0) > 0)
    return [
      ...(scope === 'b2c' && onOpenAllocation ? [{ id: 'alloc', label: 'Courier allocation simulator', group: 'Views', onSelect: onOpenAllocation }] : []),
      ...ready.map(it => ({ id: `x-${it.file}`, label: it.label, group: 'Export as CSV', onSelect: () => exportCSV(it.rows, `frido_${it.file}${exportSuffix ? `_${exportSuffix}` : ''}.csv`) })),
      ...(rawExport ? [{ id: 'raw', label: rawExport.label, group: 'Export as CSV', onSelect: () => { rawExport.run().catch(e => window.alert(e.message)) } }] : []),
      { id: 'info', label: 'Data information', group: 'About', onSelect: () => setInfoOpen(true) },
    ]
  }, [phoneHeader, scope, onOpenAllocation, exportItems, exportSuffix, rawExport])
  // What the header shows, as plain values. It is handed up only when this text changes (allowedTabs
  // and other props are rebuilt on every App render, so depending on them looped); the actions read
  // the latest closures through ctrlLive.
  const scopes = SCOPES.filter(sc => !allowedTabs || allowedTabs.includes(`logistics:cost:${sc.id}`) || allowedTabs.includes('logistics:cost')).map(sc => ({ id: sc.id, label: sc.label }))
  const stripItems = costStripItems(scope, filters, { bands: WEIGHT_BANDS, slabLabelOf: s => `${s} kg` })
  const ctrlView = {
    scope, scopes,
    pill: monthsLabel(filters.months, scopeMonths, { short: true }),
    hasFilters: costHasFilters(scope),
    filterCount: costFilterCount(scope, filters),
    stripItems,
    menu: mobileMenu.map(m => ({ id: m.id, label: m.label, group: m.group })),
  }
  const ctrlKey = phoneHeader ? JSON.stringify(ctrlView) : ''
  const ctrlLive = useRef(null)
  useEffect(() => { ctrlLive.current = { setFilters, scope, mobileMenu } })
  useEffect(() => {
    if (!onMobileCtrl) return
    if (!ctrlKey) { onMobileCtrl(null); return }
    const v = JSON.parse(ctrlKey)
    onMobileCtrl({
      ...v,
      setScope,
      openMonths: () => setMonthsOpen(true),
      openFilters: v.hasFilters ? () => setFiltersOpen(true) : null,
      strip: { items: v.stripItems, onRemove: key => ctrlLive.current.setFilters(costRemove(key)), onClear: () => ctrlLive.current.setFilters(costClear(ctrlLive.current.scope)) },
      menu: v.menu.map(m => ({ ...m, onSelect: () => ctrlLive.current.mobileMenu.find(x => x.id === m.id)?.onSelect() })),
    })
  }, [onMobileCtrl, ctrlKey])
  useEffect(() => () => onMobileCtrl?.(null), [onMobileCtrl])

  // New layout: the month control and the "Invoices to … · calculated …" line live in the page header, so they are handed up as plain values
  // (only when the text changes; the apply action reads the latest closure through deskLive).
  const deskOn = v2 && !costMobile
  const deskLive = useRef(null)
  useEffect(() => { deskLive.current = { setMonths: v => setOne('months', v) } })
  const deskKey = (() => {
    if (!deskOn || !onDeskCtrl) return ''
    const ms = [...scopeMonths].sort()
    const sel = [...(filters.months || [])].sort()
    const cur = sel.length ? sel[sel.length - 1] : ms[ms.length - 1]
    const pi = ms.indexOf(cur) - 1
    return JSON.stringify({
      scope, months: scopeMonths, value: filters.months || [],
      invoicesTo: ms.length ? monthLabel(ms[ms.length - 1]) : null,
      asOf: agg?.asOf || null,
      prev: sel.length <= 1 && pi >= 0 ? monthLabel(ms[pi]) : (sel.length > 1 ? 'the same months earlier' : null),
    })
  })()
  useEffect(() => {
    if (!onDeskCtrl) return
    if (!deskKey) { onDeskCtrl(null); return }
    onDeskCtrl({ ...JSON.parse(deskKey), loading, onApply: v => deskLive.current.setMonths(v), onReload: () => { setError(null); setReloadKey(k => k + 1) } })
  }, [onDeskCtrl, deskKey, loading])
  useEffect(() => () => onDeskCtrl?.(null), [onDeskCtrl])

  const nlOn = v2 && !costMobile   // new layout: these slicers live in the shared right-hand Filters drawer
  const SEC_HD = nlOn ? { fontSize: 13, fontWeight: 700, color: C.t1, letterSpacing: 0 } : { fontSize: 10, fontWeight: 800, color: C.t3, letterSpacing: '.06em', textTransform: 'uppercase' }
  const slicerPanel = (
      <div style={{ width: 220, padding: '14px 12px', display: 'flex', flexDirection: 'column', gap: 9, overflowY: 'auto', height: '100%', boxSizing: 'border-box' }}
        className="lc-slicers">

        {/* Carrier list follows the ACTIVE LEDGER: B2C couriers on the parcel tabs,
            FTL/PTL transporters on the freight tab. Showing Bluedart and Delhivery while
            the freight ledger is on screen invited a filter that could only ever return
            nothing, because those carriers do not appear in it. */}
        {/* 3PL has no carriers at all — it bills warehousing partners, and the B2C courier
            list shown here previously offered filters that could only ever return nothing.
            Plain rows rather than CourierRow: these partners have no logo assets. */}
        {scope === 'tpl' ? (<>
        <div style={SEC_HD}>3PL Partner</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {tplPartnerOpts.map(c => {
            const on = (filters.tplPartners || []).includes(c)
            return (
              <button key={c} onClick={() => toggleIn('tplPartners', c)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8, padding: '5px 8px',
                  fontSize: 11.5, fontWeight: on ? 700 : 500, textAlign: 'left',
                  borderRadius: 7, cursor: 'pointer', fontFamily: 'var(--font)',
                  border: `1px solid ${on ? C.acm : 'transparent'}`,
                  background: on ? C.acl : 'transparent', color: C.t1,
                }}>
                <span style={{ width: 7, height: 7, borderRadius: 2, flexShrink: 0,
                  background: on ? C.acm : C.border2 }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c}</span>
              </button>
            )
          })}
          {(filters.tplPartners || []).length > 0 && (
            <button onClick={() => setOne('tplPartners', [])}
              style={{ fontSize: 11, color: C.t3, background: 'none', border: `1px solid ${C.border}`, borderRadius: 6, padding: '4px 10px', cursor: 'pointer', fontFamily: 'var(--font)', marginTop: 4 }}>
              ✕ Clear
            </button>
          )}
        </div>
        </>) : (<>
        <div style={SEC_HD}>{scope === 'b2b' ? 'Transporter' : 'Courier Partner'}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {(scope === 'b2b' ? opts.transporters : opts.couriers).map(c => (
            <CourierRow key={c} label={c} active={filters.couriers.includes(c)} onClick={() => toggleIn('couriers', c)} />
          ))}
          {filters.couriers.length > 0 && (
            <button onClick={() => setOne('couriers', [])}
              style={{ fontSize: 11, color: C.t3, background: 'none', border: `1px solid ${C.border}`, borderRadius: 6, padding: '4px 10px', cursor: 'pointer', fontFamily: 'var(--font)', marginTop: 4 }}>
              ✕ Clear
            </button>
          )}
        </div>
        </>)}

        <div style={{ height: 1, background: C.border, margin: '4px 0' }} />

        {/* FTL/PTL-only slicers, in the same slot the parcel tabs use for Shipment Leg and
            Billing Status. Freight Type is a chip row (3 options, visible without opening);
            Vehicle Size is a dropdown (11 options would wrap to three rows of chips). */}
        {scope === 'b2b' && (<>
        <div style={SEC_HD}>Freight Type</div>
        <ChipRow options={opts.freightTypes} selected={filters.freightTypes}
          onToggle={v => toggleIn('freightTypes', v)} />

        {/* Dropdown rather than chips: 11 vehicle sizes wrapped to three rows and took more
            sidebar height than every other slicer combined. Same multi-select behaviour, and
            SearchSelect adds a search box which earns its place at this many options.
            Freight Type above stays as chips — 3 options fit one line and read at a glance. */}
        <SearchSelect label="Vehicle Size" options={opts.vehicleTypes} multi
          selected={filters.vehicleTypes}
          onChange={v => (v === null ? setOne('vehicleTypes', []) : toggleIn('vehicleTypes', v))} />

        <div style={{ height: 1, background: C.border, margin: '4px 0' }} />
        </>)}

        {scope !== 'b2b' && scope !== 'tpl' && (<>
        {/* Two-up segmented pairs, the same treatment as Courier Direction. */}
        {/* Two separate filters, so two separate headings — one block labelled
            "Shipment Direction" was covering both direction AND billing status.
            The mode pair also offered only Forward/RTO, which silently excluded the
            40,284 Reverse shipments; it now uses the same three collapsed legs the
            chart shows, as a chip row since there are three options rather than two. */}
        <div style={SEC_HD}>Shipment Leg</div>
        {nlOn ? <NlSeg multi options={(opts.modes || []).map(m => ({ value: m, label: m }))} value={filters.modes} onChange={v => toggleIn('modes', v)} /> : <ChipRow options={opts.modes} selected={filters.modes} onToggle={v => toggleIn('modes', v)} />}

        <div style={{ ...SEC_HD, marginTop: 4 }}>Billing Status</div>
        {nlOn
          ? <NlSeg value={filters.billing === 'all' ? null : filters.billing} onChange={v => setOne('billing', filters.billing === v ? 'all' : v)} options={[{ value: 'over', label: 'Overbilled' }, { value: 'ok', label: 'Clean' }]} />
          : <SegPair
          value={filters.billing === 'all' ? null : filters.billing}
          onChange={v => setOne('billing', v || 'all')}
          options={[{ value: 'over', label: 'Overbilled' }, { value: 'ok', label: 'Clean' }]} />}
        </>)}

        <div style={{ height: 1, background: C.border, margin: '4px 0' }} />

        {/* Everything else as full-width labelled dropdowns under one FILTERS heading. */}
        <div style={SEC_HD}>Filters</div>

        <SearchSelect label={nlOn ? 'Month' : 'Billing Period'} options={scopeMonths} multi display={v2 ? monthLabel : undefined}
          selected={filters.months}
          onChange={v => (v === null ? setOne('months', []) : toggleIn('months', v))} />

        {scope === 'tpl' && (<>
          <SearchSelect label="Warehouse" options={tplSiteOpts} multi
            selected={filters.tplSites || []}
            onChange={v => (v === null ? setOne('tplSites', []) : toggleIn('tplSites', v))} />

          {/* City, independent of both slicers above: a partner can run several cities and
              a city can host several partners, so neither one implies this. */}
          <SearchSelect label="Location" options={tplLocationOpts} multi
            selected={filters.tplLocations || []}
            onChange={v => (v === null ? setOne('tplLocations', []) : toggleIn('tplLocations', v))} />

        </>)}

        {scope !== 'b2b' && scope !== 'tpl' && (<>
        <SearchSelect label="Zone" options={opts.zones} multi
          selected={filters.zones}
          onChange={v => (v === null ? setOne('zones', []) : toggleIn('zones', v))} />

        <SearchSelect label="Payment" options={opts.payments} multi
          selected={filters.payments}
          onChange={v => (v === null ? setOne('payments', []) : toggleIn('payments', v))} />

        <SearchSelect label="Service Type" options={opts.accountTypes} multi
          selected={filters.accountTypes}
          onChange={v => (v === null ? setOne('accountTypes', []) : toggleIn('accountTypes', v))} />

        {/* No "Shipment Mode" dropdown here — the Shipment Leg chips above are the same
            filter, and two controls writing one piece of state is a bug waiting to
            confuse someone. */}
        <SearchSelect label="Weight Slab" options={WEIGHT_BANDS.map(b => b.label)}
          value={filters.band ? WEIGHT_BANDS.find(b => b.key === filters.band)?.label : null}
          onChange={label => {
            if (label === null) return setOne('band', null)
            const b = WEIGHT_BANDS.find(x => x.label === label)
            setOne('band', b ? b.key : null)
          }} />

        {/* Exact billable slab, distinct from the Weight Slab band above: that one covers a
            range (2-5 kg), this one isolates a single billed step (exactly 2 kg). Both can be
            set; the API ANDs them, which is how you ask "the 2 kg slab within 2-5 kg".

            Only slabs that actually occur are listed, so the dropdown never offers an empty
            one. 119 exist (0.5 to 500 kg) and 95% of volume sits at or below 10 kg, so the
            long tail is real but rarely wanted — hence the search box. */}
        <SearchSelect label="Exact Weight Slab" options={slabOptions}
          value={filters.exactSlab != null ? slabLabelOf(filters.exactSlab) : null}
          onChange={label => {
            if (label === null) return setOne('exactSlab', null)
            const hit = (opts.slabs || []).find(s => slabLabelOf(s.slab) === label)
            setOne('exactSlab', hit ? hit.slab : null)
          }} />

        {/* Origin before destination, so the two city filters read as a lane. */}
        <SearchSelect label="Pickup City" options={opts.originCities}
          value={filters.originCity} onChange={v => setOne('originCity', v)} />

        <SearchSelect label="Drop City" options={opts.cities}
          value={filters.destCity} onChange={v => setOne('destCity', v)} />
        </>)}

        {activeCount > 0 && (
          <button onClick={() => setFilters(EMPTY_FILTERS)}
            style={{ fontSize: 11, color: C.t3, background: 'none', border: `1px solid ${C.border}`, borderRadius: 6, padding: '5px 10px', cursor: 'pointer', fontFamily: 'var(--font)', marginTop: 2 }}>
            ✕ Clear All ({activeCount})
          </button>
        )}
      </div>
  )
  const sidebar = (
    <div style={{ width: sidebarOpen ? 220 : 0, minWidth: sidebarOpen ? 220 : 0, transition: 'width .25s ease, min-width .25s ease', overflow: 'hidden', borderRight: v2 && !costMobile && !sidebarOpen ? 'none' : `1px solid ${C.border}`, background: C.card, display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
      {/* The column scrolls, so nothing inside it should ever be compressed to fit —
          `> * { flex-shrink: 0 }` keeps every control at its natural height instead of
          letting the last ones collapse into slivers. */}
      {slicerPanel}
    </div>
  )

  const v2on = v2 && !costMobile
  // One dedupe per render of the tab: a callout never repeats a line another card on the tab already shows.
  const dd = makeDedupe()
  const spreadShown = v2on ? b2bSpreadV2.rows.slice(0, 8) : b2bSpreadRows   // the chart shows the 8 widest; the callout counts every lane with 5+ trips
  // New layout: green only (single series #1f5a3d; multi-series shades of green; red only for bad values).
  const S2 = v2on ? V2_SER : SER
  const MD = v2on ? V2_MODE : MODE
  const OVS = v2on ? V2_OVS : OV_SERIES
  const DRc = v2on ? V2_DRIFT : DRIFT.colors
  const BG = v2on ? FlatBar : BarGradient
  const scopeAllowed = id => !allowedTabs || allowedTabs.includes(`logistics:cost:${id}`) || allowedTabs.includes('logistics:cost')
  // Drill from an Overview card to a partner's tab. On the desktop layout it also pushes a history entry (browser Back returns to
  // the Overview with the earlier filters) and remembers the drill so the page can show a removable chip and "← All partners".
  const [drill, setDrill] = useState(null)
  const drillStack = useRef([])
  useEffect(() => {
    const onPop = () => {
      const prev = drillStack.current.pop()
      if (!prev) return
      setScope(prev.scope); setFilters(prev.filters); setDrill(drillStack.current.length ? drillStack.current[drillStack.current.length - 1].d : null)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const openPartner = (sc, key, val) => {
    if (!scopeAllowed(sc)) return
    if (v2on) {
      const d = { key, val, scope: sc, noun: sc === 'tpl' ? 'partners' : sc === 'b2b' ? 'transporters' : 'couriers' }
      drillStack.current.push({ scope, filters, d })
      try { window.history.pushState({ ...(window.history.state || {}), costDrill: drillStack.current.length }, '') } catch { /* ignore */ }
      setDrill(d)
    }
    setScope(sc); setFilters(f => ({ ...f, [key]: [val] }))
  }
  const deskChips = (() => {
    if (!v2on || scope === 'all') return []
    const items = costStripItems(scope, filters, { bands: WEIGHT_BANDS, slabLabelOf: s => `${s} kg` })
    if (scope === 'b2b' && filters.transporters?.length) items.unshift({ key: 'transporters', label: `Transporter: ${filters.transporters.length > 1 ? `${filters.transporters[0]} +${filters.transporters.length - 1}` : filters.transporters[0]}` })
    return items
  })()
  const clearDeskFilters = () => setFilters(f => ({ ...costClear(scope)(f), ...(scope === 'b2b' ? { transporters: [] } : {}) }))
  const allDrilled = drill && drill.scope === scope && deskChips.some(c => c.key === drill.key) ? () => { setFilters(f => ({ ...f, [drill.key]: [] })); setDrill(null) } : null
  // refetching = a different server filter / scope than the one `agg` answers is loading; a plain reload keeps the numbers dimmed
  const refetching = loading && !!agg && aggKey !== filterKey
  // Action cards (Logistics Cost): built from the aggregates already loaded; also published for the Overview "Top actions".
  const costActions = useMemo(() => buildCostActions({
    couriers: Object.entries(agg?.byCourier || {}).map(([courier, b]) => ({ courier, n: b.n, cost: b.cost, wt: b.wt, declWt: b.declWt, overN: b.overN, overKg: b.overKg })),
    lfl: agg?.likeForLike, trendAll: agg?.trendAll, selMonth, laneVeh: b2bLaneVehRows, transRows: b2bTransRows, vehCarrier: b2bVehCarrierRows,
    tplPartners: tpl?.partners, tplMonths: tpl?.totals?.months, health: agg?.health, b2bTotals: b2b?.totals,
    lflMonths: (opts.months || []).length, spend: { b2c: (agg?.trendAll || []).reduce((t, r) => t + (Number(r.cost) || 0), 0) || agg?.cost, b2b: b2b?.totals?.cost }, monthsInView: filters.months?.length ? filters.months : (scopeMonths || []),
  }), [agg, selMonth, b2bLaneVehRows, b2bTransRows, b2bVehCarrierRows, tpl, b2b, filters.months, scopeMonths, opts.months])
  const scopeActions = costActions[scope] || []
  usePublishActions('logistics-cost', costActions.all, filters.months?.length ? filters.months.join(', ') : '')

  let content
  if (v2on && error) {
    content = <CostError message={error} onRetry={() => { setError(null); setReloadKey(k => k + 1) }} />
  } else if (v2on && loading && (!agg || refetching)) {
    content = <CostSkeleton />
  } else if (error) {
    content = (
      <Card title="Could not load cost ledger">
        <div style={{ fontSize: 12.5, color: C.red.tx, marginBottom: 8 }}>{error}</div>
        <div style={{ fontSize: 12, color: C.t3 }}>
          This tab reads <code>{B2C}</code> from Supabase. Check that the table exists and is readable.
        </div>
      </Card>
    )
  } else if (loading && !agg) {
    content = (
      <Card title="Loading cost ledger…" note="aggregating on the server">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(180px,1fr))', gap: 12 }}>
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} style={{ height: 74, borderRadius: 11, background: C.bg }} />
          ))}
        </div>
      </Card>
    )
  } else if ((!agg || !agg.n) && scope !== 'b2b') {
    // The B2B tab reads a different table, so an empty B2C result must not blank it.
    content = (
      <Card title="No matching invoices">
        <div style={{ fontSize: 12.5, color: C.t2 }}>
          {activeCount > 0
            ? 'No rows match the current slicers. Try clearing one or more filters.'
            : <>Nothing has been uploaded to <code>{B2C}</code> yet. Add bills from the <strong>Logistics Bill Ledger</strong> page and they will appear here.</>}
        </div>
        {activeCount > 0 && (
          <button onClick={() => setFilters(EMPTY_FILTERS)}
            style={{ marginTop: 10, fontSize: 11.5, background: C.acc, border: 'none', borderRadius: 7, padding: '6px 14px', cursor: 'pointer', fontFamily: 'var(--font)', fontWeight: 600 }}>
            Clear all filters
          </button>
        )}
      </Card>
    )
  } else if (scope === 'all') {
    // ── OVERALL: B2B + B2C combined ──
    content = !overall ? <Card title="Loading summary…" /> : (
      <>
        {/* No header here — the scope toggle above already says Overview. No spacer
            either: the scope bar's own marginBottom is the gap, and adding 12px on top of
            it made every tab but B2C sit lower than B2C does. */}
        {/* Hero plus a 3x2 tile grid, then the combined trend, then a card per carrier. Same
            hero + tile geometry as the other two tabs so the three read as one dashboard. */}
        {v2on && (() => {
          const ms = overallMonths
          const sel = [...(filters.months || [])].sort()
          const curRaw = sel.length ? sel[sel.length - 1] : ms[ms.length - 1]?.raw
          const ix = ms.findIndex(x => x.raw === curRaw)
          const prevM = ix > 0 ? ms[ix - 1] : null
          // ONE change figure for the headline badge, the callout and (below) the chart's selected bar: the selected month's total
          // (the headline value) against the month before it.
          const chg = sel.length <= 1 && !isPartialMonth(curRaw) && !isPartialMonth(prevM?.raw) ? ovChange(overall.total, prevM) : null
          const d = chg ? chg.pct : null
          const sh = v => (overall.total ? (v / overall.total) * 100 : 0)
          const series = [
            { key: 'b2c', label: 'B2C courier', color: COST_COLORS.b2c },
            { key: 'b2b', label: 'FTL/PTL freight', color: COST_COLORS.b2b },
            { key: 'tpl', label: '3PL warehousing', color: COST_COLORS.tpl },
          ]
          // The selected month's bar carries exactly the headline figures, so bar, headline and callout cannot disagree.
          const msPin = sel.length <= 1 ? ms.map(r => (r.raw === curRaw ? { ...r, b2c: overall.b2cCost, b2b: overall.b2bCost, tpl: overall.tplCost, total: overall.total } : r)) : ms
          const stack = { rows: msPin, series, mode: 'stack', fmtVal: v => fmt(v), caption: 'Spend by type, per month', legend: true }
          return (
            <>
              <CostHeadline
                eyebrow="Total logistics cost"
                value={fmt(overall.total)}
                delta={d == null ? null : { pct: d, up: d > 0, good: d <= 0, note: `vs ${prevM.month}` }}
                context={[
                  overall.logisticsPct != null ? `${overall.logisticsPct.toFixed(2)}% of shipment value` : null,
                  `${fmtN(overall.b2cUnits)} parcels`, `${fmtN(overall.b2bUnits)} freight trips`,
                  `${fmtN(overall.carriers + overall.tplPartners)} partners`,
                  prevM ? `${prevM.month} ${fmt(prevM.total)}` : null,
                ].filter(Boolean).join(' · ')}
                boxTitle="Spend split" boxTotal={fmt(overall.total)}
                parts={[
                  { label: 'B2C courier', value: overall.b2cCost, color: COST_COLORS.b2c, text: `${fmt(overall.b2cCost)} · ${sh(overall.b2cCost).toFixed(0)}%` },
                  { label: 'FTL/PTL freight', value: overall.b2bCost, color: COST_COLORS.b2b, text: `${fmt(overall.b2bCost)} · ${sh(overall.b2bCost).toFixed(0)}%` },
                  { label: '3PL warehousing', value: overall.tplCost, color: COST_COLORS.tpl, text: `${fmt(overall.tplCost)} · ${sh(overall.tplCost).toFixed(0)}%` },
                ]}
                chart={stack}
                kpis={[
                  { id: 'b2c', label: 'B2C courier cost', value: fmt(overall.b2cCost), sub: `${sh(overall.b2cCost).toFixed(1)}% of spend`, chart: stack, hi: 'b2c', info: 'Courier freight billed on B2C parcels, all legs.' },
                  { id: 'b2b', label: 'FTL/PTL freight', value: fmt(overall.b2bCost), sub: `${sh(overall.b2bCost).toFixed(1)}% of spend`, chart: stack, hi: 'b2b', info: 'Full-truck and part-load transport bills.' },
                  { id: 'tpl', label: '3PL warehousing', value: overall.tplCost > 0 ? fmt(overall.tplCost) : '—', sub: overall.tplCost > 0 ? `${sh(overall.tplCost).toFixed(1)}% of spend` : 'no warehousing bills', chart: stack, hi: 'tpl', info: 'Operations, rental and other fees billed by 3PL partners.' },
                  { id: 'sv', label: 'B2C shipment value', value: fmt(overall.shipValue), sub: 'goods moved by courier' },
                  { id: 'lp', label: 'Logistics % of value', value: overall.logisticsPct != null ? overall.logisticsPct.toFixed(2) + '%' : (overall.b2cLogisticsPct != null ? overall.b2cLogisticsPct.toFixed(2) + '%' : '—'), sub: overall.b2bValue == null ? 'B2C basis · freight value pending' : 'all cost ÷ all shipment value', info: 'Total logistics cost divided by the value of the goods it moved.' },
                ]}
              />
              <CostSay title="What stands out" lines={dd(overviewLines(overall, chg))} />
            </>
          )
        })()}
        <div className={`ov-hero cost-kpi-desktop-grid${v2on ? ' xgc-old' : ''}`} style={{ display: 'grid', gridTemplateColumns: '2.2fr 5fr', gap: 12, alignItems: 'stretch' }}>
          <Hero sparkMin={22}
            label="Total Logistics Cost"
            value={fmt(overall.total)}
            sub={(
              <>
                {overall.logisticsPct != null && (
                  <div>{overall.logisticsPct.toFixed(2)}% of shipment value</div>
                )}
                <div>{fmtBig(overall.b2cUnits)} parcels · {fmtN(overall.b2bUnits)} freight trips</div>
              </>
            )}
          >
            {ovTrendWindow.length > 1 && (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={ovTrendWindow} margin={{ top: 6, right: 0, bottom: 0, left: 0 }}>
                  <defs>
                    <linearGradient id="ovHero" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={C.acc} stopOpacity={0.34} />
                      <stop offset="95%" stopColor={C.acc} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  {/* Hidden axis bound to month, or Recharts labels the tooltip by array
                      index and the hover reads "1" instead of "Apr 2026". */}
                  <XAxis dataKey="month" hide />
                  <Tooltip content={<ChartTooltip formatter={v => fmt(v)} />} />
                  <Area type="monotone" dataKey="total" name="Total" stroke={(v2on ? SERIES[0] : C.acm)}
                    strokeWidth={2} fill="url(#ovHero)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </Hero>
          {/* 3x3 beside the hero. Three groups of three, read left to right: carrier counts,
              then cost by stream, then goods value by stream — so each row answers one
              question rather than mixing units across the row. Nine fills the height the hero
              sets, which is why the earlier three-across row left dead space below it. */}
          <div className="ov-kpis" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gridTemplateRows: 'repeat(2, 1fr)', gap: 8 }}>
            {/* Row 1 — cost, with the carrier count at the end. The two cost figures lead
                because they are what the row is about; the count is context, so it sits
                top-right rather than interrupting the pair. Share is on the sub-line rather
                than in its own tile: a percentage of a number shown beside it needs no card. */}
            <Tile label="B2C Courier Cost" value={fmt(overall.b2cCost)}
              sub={`${(overall.total ? (overall.b2cCost / overall.total) * 100 : 0).toFixed(1)}% of spend`} />
            <Tile label="FTL/PTL Freight Cost" value={fmt(overall.b2bCost)}
              sub={`${(overall.total ? (overall.b2bCost / overall.total) * 100 : 0).toFixed(1)}% of spend`} />
            {/* The third cost stream, sitting with the other two so the row reads as the
                full split of the hero's total rather than two streams and a stray count. */}
            <Tile label="3PL Warehousing Cost"
              value={overall.tplCost > 0 ? fmt(overall.tplCost) : '—'}
              sub={overall.tplCost > 0
                ? `${(overall.total ? (overall.tplCost / overall.total) * 100 : 0).toFixed(1)}% of spend`
                : 'no warehousing bills'} />

            {/* Row 2 — the partner estate, then goods value and the ratio it supports. */}
            {/* Carriers across both freight ledgers, plus the warehousing partners, so the
                tile covers every logistics relationship rather than only the moving ones. */}
            <Tile label="Partners"
              value={fmtN(overall.carriers + overall.tplPartners)}
              sub={`${fmtN(overall.carriers)} carriers · ${fmtN(overall.tplPartners)} 3PL · ${fmtN(overall.tplSites)} sites`} />
            <Tile label="B2C Shipment Value" value={fmt(overall.shipValue)}
              sub="goods moved by courier" />
            {overall.b2bValue == null
              ? (
                <Tile label="Logistics % of Value"
                  value={overall.b2cLogisticsPct != null ? overall.b2cLogisticsPct.toFixed(2) + '%' : '—'}
                  sub="B2C basis · freight value pending" />
              )
              : (
                <Tile label="Logistics % of Value"
                  value={overall.logisticsPct != null ? overall.logisticsPct.toFixed(2) + '%' : '—'}
                  sub="all cost ÷ all shipment value" />
              )}

          </div>
        </div>
        {/* Mobile carousel */}
        <div className="cost-kpi-carousel-wrap" style={{ display: 'none' }}>
          <CostKpiCarousel>
            {[
              { label: 'Total Logistics Cost', value: fmt(overall.total), sub: `${fmtBig(overall.b2cUnits)} parcels` },
              { label: 'B2C Courier Spend', value: fmt(overall.b2cCost), sub: overall.total > 0 ? `${(overall.b2cCost / overall.total * 100).toFixed(1)}% of total` : '' },
              { label: 'B2B Freight Spend', value: fmt(overall.b2bCost), sub: overall.total > 0 ? `${(overall.b2bCost / overall.total * 100).toFixed(1)}% of total` : '' },
              { label: '3PL Warehousing', value: fmt(overall.tplCost), sub: overall.total > 0 ? `${(overall.tplCost / overall.total * 100).toFixed(1)}% of total` : '' },
              { label: 'B2C Shipments', value: fmtBig(overall.b2cUnits), sub: 'avg ' + fmtUnit(overall.b2cCost / (overall.b2cUnits || 1)) + ' / parcel' },
              { label: 'B2B Trips', value: fmtN(overall.b2bUnits), sub: 'avg ' + fmtUnit(overall.b2bCost / (overall.b2bUnits || 1)) + ' / trip' },
              { label: 'Recoverable (B2C)', value: fmt(kpis.overbilledCost), sub: 'weight overbilling', accent: C.red.tx },
              { label: 'Freight as % of GMV', value: kpis.costPctValue != null ? kpis.costPctValue.toFixed(2) + '%' : '—', sub: 'B2C declared value' },
              { label: 'B2B Lanes', value: fmtN(overall.b2bLanes), sub: `${overall.b2bTransporters} transporters` },
            ].map(t => (
              <div key={t.label} style={{ minWidth: '70vw', maxWidth: '70vw', background: '#fff', border: `1px solid ${C.border}`, borderRadius: 12, padding: '12px 14px', boxSizing: 'border-box', scrollSnapAlign: 'start', flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: C.t3, letterSpacing: '.05em', textTransform: 'uppercase' }}>{t.label}</div>
                <div style={{ fontSize: 22, fontWeight: 800, color: t.accent || C.t1, lineHeight: 1.15 }}>{t.value}</div>
                {t.sub && <div style={{ fontSize: 11, color: C.t3 }}>{t.sub}</div>}
              </div>
            ))}
          </CostKpiCarousel>
        </div>

        {/* ── Combined monthly trend ── */}
        <SectionHdr title="Monthly Trend" collapsed={secHid['ov-trend']} onToggle={() => toggleSec('ov-trend')} />
        <Card style={secHid['ov-trend'] ? { display: 'none' } : undefined}
          action={(
            /* Range applies to this chart only. Options beyond the available history are
               disabled rather than hidden, so the reader can see how much data exists. */
            <div style={{ display: 'flex', gap: 4 }}>
              {[{ n: 3, label: '3M' }, { n: 6, label: '6M' }, { n: 12, label: '12M' }, { n: 999, label: 'All' }].map(o => {
                const on = ovTrendMonths === o.n
                const short = o.n !== 999 && !on && o.n > overallMonths.length
                  && overallMonths.length <= Math.max(...[3, 6, 12].filter(v => v < o.n), 0)
                return (
                  <button key={o.n} onClick={() => setOvTrendMonths(o.n)}
                    title={short ? `only ${overallMonths.length} periods uploaded` : undefined}
                    style={{
                      fontSize: 10.5, fontWeight: on ? 700 : 500, padding: '4px 9px',
                      borderRadius: 6, cursor: 'pointer', fontFamily: 'var(--font)',
                      border: `1px solid ${on ? C.acm : C.border2}`,
                      background: on ? C.acl : C.card,
                      color: short ? C.t3 : C.t1,
                    }}>{o.label}</button>
                )
              })}
            </div>
          )}>
          <div style={{ height: 240 }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart {...(v2on ? { barCategoryGap: 12 } : {})} data={ovTrendWindow} margin={{ top: 12, right: 18, left: 6, bottom: 4 }}>
                {/* Vertical accent ramp for the magnitude bars. Built from the theme's own
                    accent tokens (acc -> acm -> acd, light to dark) rather than a literal
                    colour, so the bars follow a palette switch like everything else — in the
                    forest theme that reads as a green gradient, in gold as a gold one.
                    Darker at the base gives the bar a defined foot against the axis; the
                    lighter top keeps the two trend lines in front of it. */}
                <BG id="ovTotalBar" />
                <CartesianGrid stroke={VIZ.grid} vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: VIZ.muted }}
                  axisLine={{ stroke: VIZ.axis }} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: VIZ.muted }} axisLine={false} tickLine={false}
                  tickFormatter={v => fmt(v)} />
                <Tooltip cursor={{ fill: 'rgba(11,11,11,0.04)' }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null
                    const r = payload[0].payload
                    return (
                      <div style={{ background: C.card, border: `1px solid ${C.border2}`, borderRadius: 9, padding: '9px 11px', boxShadow: '0 6px 20px rgba(0,0,0,.12)', minWidth: 160 }}>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: C.t1, marginBottom: 7 }}>{label}</div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, fontSize: 12, fontWeight: 700, color: C.t1, marginBottom: 5, borderBottom: `1px solid ${C.border2}`, paddingBottom: 5 }}>
                          <span><span style={{ color: (v2on ? TOTAL_NEUTRAL : C.acm), fontWeight: 700 }}>■</span> Total</span>
                          <span>{fmt(r.total)}</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, fontSize: 11, color: C.t2, marginBottom: 3 }}>
                          <span><span style={{ color: OVS.b2c, fontWeight: 700 }}>■</span> B2C</span>
                          <span>{fmt(r.b2c)}</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, fontSize: 11, color: C.t2, marginBottom: 3 }}>
                          <span><span style={{ color: OVS.b2b, fontWeight: 700 }}>■</span> FTL/PTL</span>
                          <span>{fmt(r.b2b)}</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, fontSize: 11, color: C.t2 }}>
                          <span><span style={{ color: OVS.tpl, fontWeight: 700 }}>■</span> 3PL</span>
                          <span>{fmt(r.tpl)}</span>
                        </div>
                      </div>
                    )
                  }} />
                <Legend {...chartLegendProps({ fontSize: 12 })} />
                {/* Total as a bar, the two streams as lines on top. The bar carries the
                    magnitude — how much was spent in the period — and the lines carry the
                    trends that compose it.
                    ONE axis throughout: all three series are rupees, so a second scale would
                    misrepresent them. The bar is deliberately pale so it reads as the ground
                    the lines sit on rather than competing with them for attention. */}
                {/* Frido brand yellow — the app accent (C.acc), so the chart uses the same
                    yellow as the rest of the UI rather than a second one.
                    Held pale so the two lines stay the foreground. At 1.38:1 against the white
                    card the fill alone is too faint to hold an edge, so it carries a stroke in
                    the deeper accent (C.acm) to define the bar. Hue clash is not a concern
                    here: yellow against blue and orange separates cleanly (CVD dE 24.7). */}
                <Bar dataKey="total" name="Total" fill={v2on ? TOTAL_NEUTRAL : 'url(#ovTotalBar)'}
                  radius={[4, 4, 0, 0]} maxBarSize={v2on ? 34 : 56} />
                {/* One shade per stream, stepped by lightness — see OVS. A white dot
                    ring lifts each marker off the bar behind it, which is the same green
                    family and would otherwise swallow the dots. */}
                <Line connectNulls type="monotone" dataKey="b2c" name="B2C courier" stroke={OVS.b2c}
                  strokeWidth={2.5} dot={{ r: 3.5, fill: OVS.b2c, stroke: VIZ.surface, strokeWidth: 1.5 }}
                  activeDot={{ r: 6, fill: OVS.b2c, stroke: VIZ.surface, strokeWidth: 2 }} />
                <Line connectNulls type="monotone" dataKey="b2b" name="FTL/PTL freight" stroke={OVS.b2b}
                  strokeWidth={2.5} dot={{ r: 3.5, fill: OVS.b2b, stroke: VIZ.surface, strokeWidth: 1.5 }}
                  activeDot={{ r: 6, fill: OVS.b2b, stroke: VIZ.surface, strokeWidth: 2 }} />
                <Line connectNulls type="monotone" dataKey="tpl" name="3PL warehousing" stroke={OVS.tpl}
                  strokeWidth={2.5} dot={{ r: 3.5, fill: OVS.tpl, stroke: VIZ.surface, strokeWidth: 1.5 }}
                  activeDot={{ r: 6, fill: OVS.tpl, stroke: VIZ.surface, strokeWidth: 2 }} />
                {v2on && partialMonthAreas(ovTrendWindow, { xKey: 'month', rawKey: 'raw' })}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* ── Carrier cards ──
            One card per partner. B2C carries weight and goods value so those cards can show
            ₹/kg and freight-as-%-of-value; the freight ledger has neither, so those cards
            state less rather than padding with metrics the data cannot support. */}
        {(() => {
          // Denominator = every courier in the uploaded ledger (opts.couriers is rebuilt from
          // the data on each load), so a newly uploaded courier joins the count by itself.
          const pn = partnersNote(overviewB2cCards.map(c => c.key), opts.couriers)
          return <SectionHdr title="B2C Courier Partners"
            note={`${pn.text} · ${fmt(overall.b2cCost)}`} noteTitle={pn.title}
            collapsed={secHid['ov-b2c-cards']} onToggle={() => toggleSec('ov-b2c-cards')} />
        })()}
        {v2on && !secHid['ov-b2c-cards'] && (
          <CostPartnerTable title="B2C courier partners" sub={`${overviewB2cCards.length} partners · ${fmt(overall.b2cCost)}`} callout={dd(ovB2cLines(overviewB2cCards))}
            rows={overviewB2cCards} onRow={r => openPartner('b2c', 'couriers', r.key)}
            cols={[
              { key: 'cost', group: 'Volume', label: 'Cost', render: r => fmt(r.cost) },
              { key: 'n', group: 'Volume', label: 'Shipments', render: r => fmtN(r.shipments) },
              { key: 'per', group: 'Rate', label: '₹ / shpmt', title: 'Cost per shipment', render: r => fmtUnit(r.avgCost) },
              { key: 'kg', group: 'Rate', label: '₹ / kg', title: 'Cost per billed kg', render: r => (r.cpk != null ? fmtRate(r.cpk, 2) : '—') },
              { key: 'val', group: 'Rate', label: '% value', title: 'Freight as a share of shipment value', render: r => (r.pctValue != null ? r.pctValue.toFixed(2) + '%' : '—') },
            ]}
            total={{ cost: fmt(overall.b2cCost), n: fmtN(overall.b2cUnits), per: fmtUnit((overall.b2cUnits ? overall.b2cCost / overall.b2cUnits : 0)), kg: kpis?.cpk != null ? fmtRate(kpis.cpk, 2) : '—', val: overall.b2cLogisticsPct != null ? overall.b2cLogisticsPct.toFixed(2) + '%' : '—' }} />
        )}
        <div className={v2on ? 'xgc-old' : undefined} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(232px,1fr))', gap: 12 , ...(secHid['ov-b2c-cards'] ? { display: 'none' } : {}) }}>
          {overviewB2cCards.map(c => (
            <div key={c.key} className="kpi-card channel-card-hover" style={{ padding: '11px 13px', display: 'flex', flexDirection: 'column', gap: 7 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <CourierCell name={c.key} />
                <span style={{ marginLeft: 'auto', fontSize: 10.5, fontWeight: 700, color: C.t3 }}>
                  {c.share.toFixed(1)}%
                </span>
              </div>
              <div style={{ fontSize: 17, fontWeight: 800, color: C.t1, letterSpacing: '-.01em' }}>{fmt(c.cost)}</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '3px 8px', fontSize: 10.5, color: C.t2 }}>
                <span>{fmtBig(c.shipments)} shipments</span>
                <span style={{ textAlign: 'right' }}>{fmtUnit(c.avgCost)} / shpmt</span>
                <span>{c.cpk != null ? fmtRate(c.cpk, 1) + ' / kg' : '—'}</span>
                <span style={{ textAlign: 'right' }}>
                  {c.pctValue != null ? c.pctValue.toFixed(2) + '% of value' : '—'}
                </span>
              </div>
              {/* Claimable line removed on request (Oct 2026), alongside the Recoverable
                  section. overviewB2cCards still carries `claimable`, so restoring this is
                  just un-commenting the block below.
              {c.claimable > 0 && (
                <div style={{ fontSize: 10.5, color: C.red.tx, fontWeight: 700 }}>
                  {fmt(c.claimable)} claimable
                </div>
              )} */}
            </div>
          ))}
        </div>

        {(() => {
          const pn = partnersNote(overviewB2bCards.map(c => c.key), opts.transporters)
          return <SectionHdr title="FTL/PTL Transport Partners"
            note={`${pn.text} · ${fmt(overall.b2bCost)}`} noteTitle={pn.title}
            collapsed={secHid['ov-b2b-cards']} onToggle={() => toggleSec('ov-b2b-cards')} />
        })()}
        {v2on && !secHid['ov-b2b-cards'] && (
          <CostPartnerTable title="FTL/PTL transport partners" callout={dd(ovFtlLines(b2bPartnerRows, b2bVehCarrierRows))} sub={`${overviewB2bCards.length} partners · ${fmt(overall.b2bCost)}${b2bUnpriced.cost > 0 ? ' · incl. not yet priced' : ''}`}
            rows={b2bPartnerRows} name={r => (r.unpriced ? `Not yet priced · ${fmtN(r.trips)} trips` : r.key)} onRow={r => (r.unpriced ? null : openPartner('b2b', 'transporters', r.key))}
            cols={[
              { key: 'cost', group: 'Volume', label: 'Cost', render: r => fmt(r.cost) },
              { key: 'n', group: 'Volume', label: 'Trips', render: r => fmtN(r.trips) },
              { key: 'per', group: 'Rate', label: '₹ / trip', title: 'Cost per trip', render: r => '₹' + Math.round(r.avgCost).toLocaleString('en-IN') },
              { key: 'mix', group: 'Mix', label: 'Mostly', title: 'Vehicle used for most trips', render: r => r.topVehicle || '—' },
            ]}
            total={{ cost: fmt(overall.b2bCost), n: fmtN(overall.b2bUnits), per: '₹' + Math.round(overall.b2bUnits ? overall.b2bCost / overall.b2bUnits : 0).toLocaleString('en-IN'), mix: '' }} />
        )}
        <div className={v2on ? 'xgc-old' : undefined} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(232px,1fr))', gap: 12 , ...(secHid['ov-b2b-cards'] ? { display: 'none' } : {}) }}>
          {overviewB2bCards.map(c => (
            <div key={c.key} className="kpi-card channel-card-hover" style={{ padding: '11px 13px', display: 'flex', flexDirection: 'column', gap: 7 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <CourierCell name={c.key} />
                <span style={{ marginLeft: 'auto', fontSize: 10.5, fontWeight: 700, color: C.t3 }}>
                  {c.share.toFixed(1)}%
                </span>
              </div>
              <div style={{ fontSize: 17, fontWeight: 800, color: C.t1, letterSpacing: '-.01em' }}>{fmt(c.cost)}</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '3px 8px', fontSize: 10.5, color: C.t2 }}>
                <span>{fmtN(c.trips)} trips</span>
                <span style={{ textAlign: 'right' }}>
                  ₹{Math.round(c.avgCost).toLocaleString('en-IN')} / trip
                </span>
              </div>
              {/* What the partner is actually used for. Rendered only when the vehicle mix
                  is known — a dash line would cost a row of height and say nothing. */}
              {c.vehicleCount > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '3px 8px', fontSize: 10.5, color: C.t3 }}>
                  <span>{c.vehicleCount} {c.vehicleCount === 1 ? 'vehicle' : 'vehicles'}{c.freightTypes ? ` · ${c.freightTypes}` : ''}</span>
                  {c.topVehicle && (
                    <span style={{ textAlign: 'right' }}>mostly {c.topVehicle}</span>
                  )}
                </div>
              )}
            </div>
          ))}
          {/* Fixed rentals sit with the partners because that is what they are — a
              transporter relationship — but they are billed monthly rather than per
              trip, so the card shows a monthly charge where the others show ₹/trip.
              Its cost is never added to the freight total above. */}
          {/* Shown whenever rentals exist at all. When the selected months have none (the
              rental sheet is uploaded separately and often lags the freight bills), the card
              says so instead of disappearing — a missing card read as "no rentals". */}
          {((fixedVeh && fixedVeh.cost > 0) || b2b?.fixedVehMonths?.length > 0) && (
            <div className="kpi-card channel-card-hover" style={{ padding: '11px 13px', display: 'flex', flexDirection: 'column', gap: 7 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: C.t1 }}>Rental Fixed Vehicle</span>
                <span style={{ marginLeft: 'auto', fontSize: 10.5, fontWeight: 700, color: C.t3 }}>fixed</span>
              </div>
              {fixedVeh && fixedVeh.cost > 0 ? (
                <>
                  <div style={{ fontSize: 17, fontWeight: 800, color: C.t1, letterSpacing: '-.01em' }}>{fmt(fixedVeh.cost)}</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '3px 8px', fontSize: 10.5, color: C.t2 }}>
                    <span>{fmtN(fixedVeh.distinct_vehicles)} vehicles</span>
                    <span style={{ textAlign: 'right' }}>
                      {fixedVeh.months > 0 ? `${fmt(fixedVeh.cost / fixedVeh.months)} / month` : '—'}
                    </span>
                  </div>
                  {fixedVeh.carried?.length > 0 && (
                    <div style={{ fontSize: 10, color: C.t3 }}
                      title="Fixed monthly charge carried from the last uploaded month. Upload the month in the Ledger if the amount changed.">
                      {fixedVeh.carried.map(c => `${c.month} = ${c.from}`).join(', ')} (carried)
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div style={{ fontSize: 17, fontWeight: 800, color: C.t3, letterSpacing: '-.01em' }}>—</div>
                  <div style={{ fontSize: 10.5, color: C.t3 }}>
                    not uploaded for this period · last uploaded {
                      [...b2b.fixedVehMonths].map(r => r.month_year).sort().at(-1)
                    }
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* ── 3PL warehousing partners ──
            A separate section from the carriers above, because these are not carriers: they
            store and handle goods rather than move them, and are billed per site per month.
            The card therefore shows sites and a monthly charge where a carrier card shows
            trips and a per-trip rate. Cost per unit appears where the site's volume could
            be matched to Uniware dispatched units — see the 3PL tab for the full detail. */}
        {tpl?.partners?.length > 0 && (
          <>
            {(() => {
              // baseData.tplPartners is the unfiltered partner list from the ledger.
              const pn = partnersNote(tpl.partners.map(p => p.key), (baseData?.tplPartners || []).map(p => p.key))
              return <SectionHdr title="3PL Warehousing Partners"
                note={`${pn.text} · ${fmtN(overall.tplSites)} sites · ${fmt(overall.tplCost)}`} noteTitle={pn.title}
                collapsed={secHid['ov-tpl-cards']} onToggle={() => toggleSec('ov-tpl-cards')} />
            })()}
            {v2on && !secHid['ov-tpl-cards'] && (() => {
              const rowsT = tpl.partners.map(pp => ({ ...pp, share: overall.tplCost > 0 ? (pp.cost / overall.tplCost) * 100 : 0 }))
              const ships = tpl.partners.reduce((s, p) => s + (p.shipments > 0 ? p.shipments : 0), 0)
              const costS = tpl.partners.reduce((s, p) => s + (p.shipments > 0 ? p.cost : 0), 0)
              const kgs = tpl.partners.reduce((s, p) => s + (p.weight_kg > 0 ? p.weight_kg : 0), 0)
              const costK = tpl.partners.reduce((s, p) => s + (p.weight_kg > 0 ? p.cost : 0), 0)
              const tm = tpl.totals?.months
              return (
                <CostPartnerTable title="3PL warehousing partners" callout={dd(tplPartnerLines({ cost: overall.tplCost }, tpl.partners))} sub={`${rowsT.length} partners · ${fmtN(overall.tplSites)} sites · ${fmt(overall.tplCost)}`}
                  rows={rowsT} onRow={r => openPartner('tpl', 'tplPartners', r.key)}
                  cols={[
                    { key: 'cost', group: 'Volume', label: 'Cost', render: r => fmt(r.cost) },
                    { key: 'sites', group: 'Volume', label: 'Sites', render: r => fmtN(r.warehouses) },
                    { key: 'mo', group: 'Rate', label: '₹ / month', title: 'Cost per month', render: r => (r.months > 0 ? fmt(r.cost / r.months) : '—') },
                    { key: 'unit', group: 'Rate', label: '₹ / unit', title: 'Cost per dispatched unit', render: r => (r.shipments > 0 ? money1(r.cost / r.shipments) : '—') },
                    { key: 'kg', group: 'Rate', label: '₹ / kg', title: 'Cost per kg handled', render: r => (r.weight_kg > 0 ? fmtRate(r.cost / r.weight_kg, 2) : '—') },
                  ]}
                  total={{ cost: fmt(overall.tplCost), sites: fmtN(overall.tplSites), mo: tm > 0 ? fmt(overall.tplCost / tm) : '—', unit: ships > 0 ? money1(costS / ships) : '—', kg: kgs > 0 ? fmtRate(costK / kgs, 2) : '—' }} />
              )
            })()}
            <div className={v2on ? 'xgc-old' : undefined} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(232px,1fr))', gap: 12,
              ...(secHid['ov-tpl-cards'] ? { display: 'none' } : {}) }}>
              {tpl.partners.map(pp => {
                const pct = overall.tplCost > 0 ? (pp.cost / overall.tplCost) * 100 : 0
                return (
                  <div key={pp.key} className="kpi-card channel-card-hover" style={{ padding: '11px 13px', display: 'flex', flexDirection: 'column', gap: 7 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: C.t1, overflow: 'hidden',
                        textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={pp.key}>{pp.key}</span>
                      <span style={{ marginLeft: 'auto', fontSize: 10.5, fontWeight: 700, color: C.t3 }}>
                        {pct.toFixed(1)}%
                      </span>
                    </div>
                    <div style={{ fontSize: 17, fontWeight: 800, color: C.t1, letterSpacing: '-.01em' }}>{fmt(pp.cost)}</div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '3px 8px', fontSize: 10.5, color: C.t2 }}>
                      <span>{fmtN(pp.warehouses)} site{pp.warehouses === 1 ? '' : 's'}</span>
                      <span style={{ textAlign: 'right' }}>
                        {pp.months > 0 ? `${fmt(pp.cost / pp.months)} / month` : '—'}
                      </span>
                      {/* Per-unit rates, on their own row so they line up across cards. A
                          dash where the partner's billed months have no matched units —
                          never a zero, which would read as "free" rather than "unknown". */}
                      <span>{pp.shipments > 0 ? `${money1(pp.cost / pp.shipments)} / unit` : '— / unit'}</span>
                      <span style={{ textAlign: 'right' }}>
                        {pp.weight_kg > 0 ? `${fmtRate(pp.cost / pp.weight_kg, 2)} / kg` : '— / kg'}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </>
    )
  } else if (scope === 'b2b') {
    // ── B2B: lane-wise cost analysis ──
    content = !b2b ? <Card title="Loading FTL/PTL freight…" /> : !b2b.totals.trips ? (
      <Card title="No FTL/PTL freight invoices yet">
        <div style={{ fontSize: 12.5, color: C.t2 }}>
          Add transporter bills from the <strong>Logistics Bill Ledger</strong> page (B2B · Freight format)
          and lane analysis will appear here.
        </div>
      </Card>
    ) : (
      <>
        {/* No header on this block — the cards are self-describing. No spacer either; the
            scope bar's marginBottom already provides the gap, and B2C sets the standard. */}
        {!v2on && b2b.totals?.unpriced_rows > 0 && (
          <div style={{
            display: 'flex', alignItems: 'flex-start', gap: 8, margin: '0 0 12px',
            padding: '10px 14px', borderRadius: 10,
            background: C.amber.bg, border: `1px solid ${C.amber.bd}`, color: C.amber.tx,
            fontSize: 12, lineHeight: 1.5,
          }}>
            <span style={{ fontWeight: 700 }}>⚠</span>
            <span>
              <strong>{fmtN(b2b.totals.unpriced_rows)} invoice lines ({fmt(b2b.totals.unpriced_cost)})</strong>
              {' '}are uploaded but not yet priced, so they are missing from every figure on this tab.
              {' '}Run <code style={{ fontSize: 11.5 }}>node -r dotenv/config scripts/build-b2b-variance.mjs</code>{' '}
              after a B2B upload to include them.
            </span>
          </div>
        )}
        {/* Hero plus a 4x2 tile grid, the same arrangement and gap as the B2C tab so the two
            tabs read as one dashboard. Every figure derives from b2bHead, which is built off
            the per-transporter rows — so the whole block responds to the sidebar selection
            rather than only the charts below it. */}
        {v2on && (() => {
          // One figure: the invoice-ledger total (same as Overview). The part not yet in the priced-trip table is its own named line.
          const spend = b2bHead ? b2bHead.spend : b2b.totals.cost
          const trips = b2bHead ? b2bHead.trips : b2b.totals.trips
          const pal = SERIES.slice(0, 4)
          const top = b2bTransRows.slice(0, 3)
          const rest = b2bTransRows.slice(3).reduce((s, r) => s + r.cost, 0) + b2bUnpriced.cost
          const parts = top.map((r, i) => ({ label: r.key, value: r.cost, color: pal[i], text: `${fmt(r.cost)} · ${spend ? ((r.cost / spend) * 100).toFixed(0) : 0}%` }))
          if (rest > 0) parts.push({ label: b2bUnpriced.cost > 0 && b2bTransRows.length <= 3 ? 'Not yet priced' : 'Others', value: rest, color: pal[3], text: fmt(rest) })
          const ledM = new Map((b2b.allMonths || b2b.months || []).map(m => [m.key, m]))
          const rowsM = b2bVarMonthRows.map(m => { const l = !(filters.couriers || []).length && !(filters.vehicleTypes || []).length && !(filters.freightTypes || []).length ? ledM.get(m.raw) : null; const billed = l ? Number(l.cost) || 0 : m.billed, tr = l ? Number(l.trips) || 0 : m.trips; return { ...m, billed, trips: tr, perTrip: tr ? billed / tr : 0 } })
          const selM = filters.months || [], lastM = (selM.length ? rowsM.filter(m => selM.includes(m.raw)) : fullMonthsOnly(rowsM, 'raw')).slice(-1)[0], prevM = lastM ? rowsM[rowsM.findIndex(m => m.raw === lastM.raw) - 1] : null
          const momPartial = (lastM && isPartialMonth(lastM.raw)) || (prevM && isPartialMonth(prevM.raw))   // a part-invoiced month is never compared
          const unpN = Number(b2b.totals?.unpriced_rows) || 0, unpCost = Number(b2b.totals?.unpriced_cost) || 0   // lines in the ledger with no priced trip yet
          const lanesN = b2bHead ? b2bHead.lanes : b2b.totals.lanes, transN = b2bTransRows.length
          const mom = momPartial ? null : lastM && prevM && prevM.billed ? (lastM.billed / prevM.billed - 1) * 100 : (b2bHead && b2bHead.momPct != null ? b2bHead.momPct : null)
          return (
            <>
              <CostHeadline
                eyebrow="FTL/PTL freight cost"
                value={fmt(spend)}
                delta={mom == null || unpN > 0 ? null : { pct: mom, up: mom > 0, good: mom < 0, note: 'vs previous month' }}
                note={unpN > 0 ? `${fmtN(unpN)} invoice lines (${fmt(unpCost)}) are uploaded but not priced yet. Figures update after pricing.` : null}
                context={[
                  b2bVariance?.freightPctValue != null ? `${b2bVariance.freightPctValue.toFixed(2)}% of shipment value` : null,
                  `${fmtN(trips)} trips`, `${lanesN > 0 ? fmtN(lanesN) : '—'} lanes`, `${transN > 0 ? fmtN(transN) : '—'} transporters`,
                ].filter(Boolean).join(' · ')}
                boxTitle="Spend by transporter" boxTotal={fmt(spend)}
                parts={parts}
                chart={{ rows: rowsM, series: [{ key: 'billed', label: 'Freight', color: COST_COLORS.b2c }], mode: 'bar', fmtVal: v => fmt(v), caption: 'Freight spend, per month' }}
                kpis={[
                  { id: 'trip', label: 'Avg cost / trip', value: '₹' + Math.round(trips ? spend / trips : 0).toLocaleString('en-IN'), sub: b2bHead && b2bHead.lanes > 0 ? `across ${fmtN(b2bHead.lanes)} lanes` : '', chart: { rows: rowsM, series: [{ key: 'perTrip', label: 'Cost per trip', color: COST_COLORS.b2c }], mode: 'line', fmtVal: v => '₹' + Math.round(v).toLocaleString('en-IN'), caption: 'Cost per trip, per month' } },
                  { id: 'rent', label: 'Rental fixed vehicle', value: fixedVeh && fixedVeh.months > 0 ? fmt(fixedVeh.cost / fixedVeh.months) : '—', sub: fixedVeh && fixedVeh.vehicles > 0 ? `${fmtN(fixedVeh.distinct_vehicles)} vehicles` : 'none uploaded for this period' },
                  { id: 'veh', label: 'Vehicle types', value: b2bVehicleRows.length > 0 ? fmtN(b2bVehicleRows.length) : '—', sub: b2bVehicleRows[0] ? `${b2bVehicleRows[0].vehicle} leads · ${fmt(b2bVehicleRows[0].cost)}` : '' },
                  { id: 'tt', label: 'Top transporter share', value: b2bTransRows[0] && spend && transN > 0 ? ((b2bTransRows[0].cost / spend) * 100).toFixed(1) + '%' : '—', sub: b2bTransRows[0] && transN > 0 ? b2bTransRows[0].key : '' },
                  { id: 't3', label: 'Top 3 lane share', value: b2bHead && b2bHead.lanes > 0 ? b2bHead.top3Pct.toFixed(1) + '%' : '—', sub: 'of total freight spend' },
                ]}
              />
              <CostSay title="What stands out" lines={dd(freightLines(b2bHead, b2bTransRows, b2bSole, b2bTransRows.reduce((s, x) => s + x.cost, 0) + b2bUnpriced.cost))} />
            </>
          )
        })()}
        <div className={v2on ? 'xgc-old' : undefined} style={{ display: 'grid', gridTemplateColumns: '2.2fr 5fr', gap: 14, alignItems: 'stretch' }}>
          <Hero
            label="Total Freight Cost"
            value={fmt(b2bHead ? b2bHead.spend : b2b.totals.cost)}
            deltas={b2bHead && b2bHead.momPct != null
              ? [{ pct: b2bHead.momPct, up: b2bHead.momPct > 0, good: b2bHead.momPct < 0, note: 'MoM' }]
              : []}
            sub={(
              <>
                {b2bVariance?.freightPctValue != null && (
                  <div>{b2bVariance.freightPctValue.toFixed(2)}% of shipment value</div>
                )}
                <div>{fmtN(b2bHead ? b2bHead.trips : b2b.totals.trips)} trips · {fmtN(b2bHead ? b2bHead.lanes : b2b.totals.lanes)} lanes</div>
              </>
            )}
          >
            {b2bVarMonthRows.length > 1 && (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={b2bVarMonthRows} margin={{ top: 6, right: 0, bottom: 0, left: 0 }}>
                  <defs>
                    <linearGradient id="ftlHero" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={S2.blue} stopOpacity={0.22} />
                      <stop offset="95%" stopColor={S2.blue} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  {/* Hidden axis bound to month: without it Recharts labels the tooltip by
                      array index and the hover reads "1" instead of "Apr 2026". */}
                  <XAxis dataKey="month" hide />
                  <Tooltip content={<ChartTooltip formatter={v => fmt(v)} />} />
                  <Area type="monotone" dataKey="billed" name="Freight" stroke={S2.blue}
                    strokeWidth={2} fill="url(#ftlHero)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </Hero>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gridTemplateRows: 'repeat(2, 1fr)', gap: 14 }}>
            {/* Row 1 — unit economics */}
            <Tile label="Avg Cost / Trip"
              value={'₹' + Math.round(b2bHead ? b2bHead.avgTrip : b2b.totals.avg_cost).toLocaleString('en-IN')}
              sub={b2bHead ? `across ${fmtN(b2bHead.lanes)} lanes` : null} />
            <Tile label="Rental Fixed Vehicle"
              value={fixedVeh && fixedVeh.months > 0
                ? fmt(fixedVeh.cost / fixedVeh.months)
                : '—'}
              sub={fixedVeh && fixedVeh.vehicles > 0
                ? `${fmtN(fixedVeh.distinct_vehicles)} vehicles · ${fmt(fixedVeh.cost)} total`
                  + (fixedVeh.carried?.length ? ` · ${fixedVeh.carried.length} mo carried` : '')
                : b2b?.fixedVehMonths?.length > 0
                  ? 'not uploaded for this period'
                  : 'no fixed rentals uploaded'} />
            <Tile label="Vehicle Types" value={fmtN(b2bVehicleRows.length)}
              sub={b2bVehicleRows[0] ? `${b2bVehicleRows[0].vehicle} leads · ${fmt(b2bVehicleRows[0].cost)}` : null} />
            <Tile label="Dearest Vehicle"
              value={b2bVehicleRows.length
                ? '₹' + Math.round(Math.max(...b2bVehicleRows.map(v => v.avgCost))).toLocaleString('en-IN')
                : '—'}
              sub={b2bVehicleRows.length
                ? `${b2bVehicleRows.reduce((a, v) => (v.avgCost > a.avgCost ? v : a)).vehicle} per trip`
                : null} />
            {/* Row 2 — concentration and dependency. These are risk figures rather than cost
                ones: none of them is wrong on its own, but each says how exposed the book is
                if one carrier or one lane stops working. */}
            <Tile label="Top Transporter Share"
              value={b2bTransRows[0] ? b2bTransRows[0].share.toFixed(1) + '%' : '—'}
              sub={b2bTransRows[0] ? `${b2bTransRows[0].key} · ${fmt(b2bTransRows[0].cost)}` : null}
              accent={b2bTransRows[0] && b2bTransRows[0].share > 60 ? C.red.tx : undefined} />
            <Tile label="Top 3 Lane Share"
              value={b2bHead ? b2bHead.top3Pct.toFixed(1) + '%' : '—'}
              sub="of total freight spend" />
            <Tile label="Single-Sourced Spend"
              value={b2bSole ? b2bSole.pct.toFixed(1) + '%' : '—'}
              sub={b2bSole ? `${fmtN(b2bSole.lanes)} of ${fmtN(b2bSole.totalLanes)} lanes, one carrier` : null} />
            <Tile label="Transporters" value={fmtN(b2bTransRows.length)}
              sub={b2bTransRows.length > 1
                ? `${fmt(b2bTransRows[b2bTransRows.length - 1].cost)} on the smallest`
                : 'single carrier'} />
          </div>
        </div>

        {/* ── Monthly trend, full width ──
            Matches the B2C "Freight spend and unit cost" chart: bars carry period spend on
            the left axis, lines carry unit cost on the right. Two axes because spend runs in
            crores while cost per trip runs in tens of thousands — on a single scale the
            rate lines would flatten onto the floor and read as no change at all.

            The second line is FTL SHARE, not a cost-per-kg twin: this ledger bills per trip
            and carries no weight column, so there is no per-kg figure to plot. Share matters
            because it explains the first line — a month tilting toward part-load shows a
            falling cost per trip that is a mix shift, not a negotiated win. */}
        <SectionHdr title="Monthly Trend" note="freight spend, cost per trip and full-truck share per billing period" collapsed={secHid['ftl-trend']} onToggle={() => toggleSec('ftl-trend')} />
        <Card style={secHid['ftl-trend'] ? { display: 'none' } : undefined}
          title={isMobile ? <span style={{ fontSize: 15 }}>Freight spend and cost per trip</span> : "Freight spend and cost per trip"}
          note={(isMobile || v2on) ? "" : "bars = total spend (left axis) · lines = cost per trip and FTL share (right axis)"}
          action={
            // Range applies to THIS chart only. Options beyond the available history are
            // dimmed rather than hidden, so the reader can see how much data exists.
            isMobile ? (
              <select value={b2bTrendMonths} onChange={e => setB2bTrendMonths(Number(e.target.value))}
                style={{ fontSize: 11, fontWeight: 600, padding: '3px 8px', borderRadius: 6, fontFamily: 'var(--font)', border: `1.5px solid ${C.acm}`, background: '#fff', color: C.t1, cursor: 'pointer' }}>
                {[{ n: 1, l: '1M' }, { n: 3, l: '3M' }, { n: 6, l: '6M' }, { n: 999, l: 'All' }].map(o => (
                  <option key={o.l} value={o.n}>{o.l}</option>
                ))}
              </select>
            ) : (
            <div style={{ display: 'flex', gap: 4 }}>
              {[{ n: 1, l: '1M' }, { n: 3, l: '3M' }, { n: 6, l: '6M' }, { n: 999, l: 'All' }].map(o => {
                const on = b2bTrendMonths === o.n
                const short = o.n !== 999 && !on && o.n > b2bTrendRows.length
                return (
                  <button key={o.l} onClick={() => !short && setB2bTrendMonths(o.n)} disabled={short}
                    style={{
                      fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 6,
                      fontFamily: 'var(--font)',
                      border: `1.5px solid ${on ? C.acm : C.border2}`,
                      background: on ? C.acl : C.card,
                      color: short ? C.t3 : C.t1,
                      cursor: short ? 'default' : 'pointer', opacity: short ? 0.45 : 1,
                    }}>
                    {o.l}
                  </button>
                )
              })}
            </div>
            )
          }>
        {v2on && <CostCallout lines={dd(ftlTrendLines(upTo(fullMonthsOnly(b2bTrendRows, 'raw'), 'raw', selMonth, b2bTrendWindow.length)))} />}
          <div style={{ height: 210, marginTop: isMobile ? 20 : 0 }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart {...(v2on ? { barCategoryGap: 12 } : {})} data={b2bTrendWindow} margin={{ top: 12, right: isMobile ? -28 : 14, left: isMobile ? -4 : 4, bottom: 4 }}>
                {/* Its own gradient id: two SVG gradients sharing one id resolve to whichever
                    mounted last, which silently blanks one chart's bars. */}
                <BG id="ftlTrendBar" />
                <CartesianGrid stroke={VIZ.grid} vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: VIZ.muted }}
                  axisLine={{ stroke: VIZ.axis }} tickLine={false} />
                <YAxis yAxisId="spend" tick={{ fontSize: 11, fill: VIZ.muted }}
                  axisLine={false} tickLine={false} tickFormatter={v => fmt(v)} />
                {/* Cost per trip and FTL share share this axis but not a unit, so it is
                    formatted bare. The tooltip prints both with their real units. */}
                <YAxis yAxisId="unit" orientation="right" tick={{ fontSize: 11, fill: VIZ.muted }}
                  axisLine={false} tickLine={false}
                  tickFormatter={v => (v2on ? '₹' : '') + (v >= 1000 ? (v / 1000).toFixed(0) + 'k' : String(Math.round(v)))} />
                {/* New layout: the share is a percentage, so it gets its own 0–100% axis instead of riding the rupee axis (where it sat at 0). */}
                {v2on && <YAxis yAxisId="pct" orientation="right" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={{ fontSize: 11, fill: VIZ.muted }}
                  axisLine={false} tickLine={false} width={40} tickFormatter={v => v + '%'} />}
                <Tooltip cursor={{ fill: 'rgba(0,0,0,.04)' }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null
                    const r = payload[0].payload
                    return (
                      <div style={{ background: C.card, border: `1px solid ${C.border2}`, borderRadius: 9, padding: '9px 11px', boxShadow: '0 6px 20px rgba(0,0,0,.12)' }}>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: C.t1, marginBottom: 5 }}>{label}</div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: C.t1 }}>{fmt(r.billed)}</div>
                        <div style={{ fontSize: 11, color: C.t3, marginTop: 3 }}>
                          {fmtN(r.trips)} trips
                        </div>
                        <div style={{ fontSize: 11.5, color: C.acm, marginTop: 5, fontWeight: 600 }}>
                          ₹{Math.round(r.perTrip).toLocaleString('en-IN')} / trip
                        </div>
                        <div style={{ fontSize: 11.5, color: v2on ? LINE_TWO : S2.aqua, fontWeight: 600 }}>
                          {r.ftlShare.toFixed(1)}% full-truck
                        </div>
                      </div>
                    )
                  }} />
                <Legend {...chartLegendProps({ fontSize: 12 })} />
                <Bar yAxisId="spend" dataKey="billed" name="Total freight spend"
                  fill={v2on ? TOTAL_NEUTRAL : 'url(#ftlTrendBar)'} radius={[4, 4, 0, 0]} maxBarSize={v2on ? 34 : 64} />
                <Line connectNulls yAxisId="unit" type="monotone" dataKey="perTrip" name="Cost / trip"
                  stroke={(v2on ? SERIES[0] : C.acm)} strokeWidth={2.5}
                  dot={{ r: 3.5, fill: (v2on ? SERIES[0] : C.acm), stroke: VIZ.surface, strokeWidth: 2 }}
                  activeDot={{ r: 6, fill: (v2on ? SERIES[0] : C.acm), stroke: VIZ.surface, strokeWidth: 2 }} />
                {/* Dashed so it reads as a share, not a second rupee series sharing the axis. */}
                <Line connectNulls yAxisId={v2on ? 'pct' : 'unit'} type="monotone" dataKey="ftlShare" name="FTL share %"
                  stroke={v2on ? LINE_TWO : S2.aqua} strokeWidth={2.5} strokeDasharray="4 3"
                  dot={{ r: 3.5, fill: v2on ? LINE_TWO : S2.aqua, stroke: VIZ.surface, strokeWidth: 2 }}
                  activeDot={{ r: 6, fill: v2on ? LINE_TWO : S2.aqua, stroke: VIZ.surface, strokeWidth: 2 }} />
                {v2on && partialMonthAreas(b2bTrendWindow, { xKey: 'month', rawKey: 'raw', yAxisId: 'spend' })}
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {/* Table twin — the real rupees and counts behind the chart. */}
          <div style={{ marginTop: 12 }}>
            <DataTable
              columns={[
                { key: 'month', label: 'Period' },
                { key: 'billed', label: 'Freight Cost', align: 'center', colTotal: v2on, render: (_, r) => fmt(r.billed) },
                { key: 'trips', label: 'Trips', align: 'center', render: (_, r) => fmtN(r.trips) },
                { key: 'perTrip', label: 'Avg Cost / Trip', align: 'center', render: (_, r) => '₹' + Math.round(r.perTrip).toLocaleString('en-IN') },
                { key: 'ftlShare', label: 'FTL Share', align: 'center', render: (_, r) => r.ftlShare.toFixed(1) + '%' },
                // Share of the VISIBLE window, not of all time: the range buttons change
                // what is on screen, and a share of a total the table does not show would
                // never sum to 100 and would quietly change meaning as the range changes.
                { key: 'shareOfSpend', label: 'Share of Spend', align: 'center', render: (_, r) => {
                  const tot = b2bTrendWindow.reduce((a, x) => a + (Number(x.billed) || 0), 0)
                  const pct = tot > 0 ? (Number(r.billed) || 0) / tot * 100 : 0
                  return <ShareBar pct={pct}>{pct.toFixed(1) + '%'}</ShareBar>
                } },
              ]}
              rows={b2bTrendWindow}
            />
          </div>
        </Card>

        {/* ── Transporter trend ──
            One line per carrier. A month a transporter did not bill is a GAP, not a zero:
            VS Transport and KM-Logistic stopped billing in July, and a line dropping to the
            axis would read as "spend collapsed" instead of "no invoice raised". */}
        <SectionHdr title="Transporter Trend" note="freight spend per carrier, per billing period" collapsed={secHid['ftl-transporters']} onToggle={() => toggleSec('ftl-transporters')} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(360px,1fr))', gap: 14 , ...(secHid['ftl-transporters'] ? { display: 'none' } : {}) }}>
          <Card style={{ display: 'flex', flexDirection: 'column' }} title="Spend by transporter"
            >
            {v2on && <CostCallout pair lines={dd(ftlTransTrendLines(upTo(fullMonthsOnly(b2bTransTrendRows, 'raw'), 'raw', selMonth), b2bTransKeys))} />}
            <div style={{ flex: 1, minHeight: 210 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={b2bTransTrendRows} margin={{ top: 10, right: 14, left: 4, bottom: 4 }}>
                  <CartesianGrid stroke={VIZ.grid} vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: VIZ.muted }}
                    axisLine={{ stroke: VIZ.axis }} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: VIZ.muted }} axisLine={false} tickLine={false}
                    tickFormatter={v => fmt(v)} />
                  <Tooltip content={<ChartTooltip formatter={v => fmt(v)} />} />
                  <Legend {...chartLegendProps({ fontSize: 12 })} />
                  {/* Colour follows the CARRIER, taken from a fixed order by total spend, so a
                      transporter keeps its colour even as the series count changes. */}
                  {b2bTransKeys.map((k, idx) => (
                    <Line connectNulls key={k} type="monotone" dataKey={k} name={k}
                      stroke={DRc[idx % DRc.length]} strokeDasharray={v2on && idx >= SERIES.length ? '5 3' : undefined} strokeWidth={2}
                      dot={{ r: 3 }} connectNulls={false} />
                  ))}
                  {v2on && partialMonthAreas(b2bTransTrendRows, { xKey: 'month', rawKey: 'raw' })}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card style={{ display: 'flex', flexDirection: 'column' }} title="Transporter share"
            note="spend, unit cost and share of the freight book">
            {v2on && <CostCallout pair lines={dd(ftlRateLines(b2bVehCarrierRows))} />}
            <DataTable
              columns={[
                { key: 'key', label: 'Transporter' },
                { key: 'trips', label: 'Trips', align: 'center', render: (_, r) => fmtN(r.trips) },
                { key: 'cost', label: 'Total Spend', align: 'center', colTotal: v2on, render: (_, r) => fmt(r.cost) },
                { key: 'avgCost', label: 'Avg Cost / Trip', align: 'center', render: (_, r) => '₹' + Math.round(r.avgCost).toLocaleString('en-IN') },
                { key: 'share', label: 'Share', align: 'center', render: (_, r) => <ShareBar pct={r.share}>{r.share.toFixed(1) + '%'}</ShareBar> },
              ]}
              rows={b2bPartnerRows}
              footer={v2on ? { trips: fmtN(b2bTransRows.reduce((s, t) => s + t.trips, 0) + b2bUnpriced.trips), cost: fmt(b2bTransRows.reduce((s, t) => s + t.cost, 0) + b2bUnpriced.cost), avgCost: '₹' + Math.round((() => { const c = b2bTransRows.reduce((s, t) => s + t.cost, 0) + b2bUnpriced.cost, t = b2bTransRows.reduce((s, t2) => s + t2.trips, 0) + b2bUnpriced.trips; return t ? c / t : 0 })()).toLocaleString('en-IN'), share: '100%' } : undefined}
            />
          </Card>
        </div>

        {/* ── Vehicle type ──
            Unit economics per vehicle. Total spend only says how often a vehicle was used;
            avg cost per trip is the comparable figure, so both are shown and the table
            carries lane reach — a vehicle used on 28 lanes is a different commercial
            proposition from one used on 2. */}
        <SectionHdr title="Vehicle Type Analysis"
          note={`${b2bVehicleRows.length} vehicle types across the freight book`} collapsed={secHid['ftl-vehicles']} onToggle={() => toggleSec('ftl-vehicles')} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(360px,1fr))', gap: 14 , ...(secHid['ftl-vehicles'] ? { display: 'none' } : {}) }}>
          <Card style={{ display: 'flex', flexDirection: 'column' }} title="Spend by vehicle type"
            note="total freight per vehicle">
            {v2on && <CostCallout pair lines={dd(ftlVehicleLines(b2bVehicleRows, 'spend'))} />}
            {v2on ? <VehicleBars rows={b2bVehChartSpend} dataKey="cost" /> : (
            <div style={{ flex: 1, minHeight: 210 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart {...(v2on ? { barCategoryGap: 12 } : {})} data={b2bVehicleRows} margin={{ top: 10, right: 14, left: 4, bottom: 4 }}>
                  <BG id="gVehSpend" />
                  <CartesianGrid stroke={VIZ.grid} vertical={false} />
                  <XAxis dataKey="vehicle" tick={{ fontSize: 10, fill: VIZ.muted }}
                    axisLine={{ stroke: VIZ.axis }} tickLine={false} interval={0}
                    angle={-30} textAnchor="end" height={52} />
                  <YAxis tick={{ fontSize: 11, fill: VIZ.muted }} axisLine={false} tickLine={false}
                    tickFormatter={v => fmt(v)} />
                  <Tooltip cursor={{ fill: 'rgba(11,11,11,0.04)' }}
                    content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null
                      const r = payload[0].payload
                      return (
                        <div style={{ background: C.card, border: `1px solid ${C.border2}`, borderRadius: 9, padding: '9px 11px', boxShadow: '0 6px 20px rgba(0,0,0,.12)' }}>
                          <div style={{ fontSize: 11.5, fontWeight: 700, color: C.t1, marginBottom: 5 }}>{label}</div>
                          <div style={{ fontSize: 15, fontWeight: 800, color: C.t1 }}>{fmt(r.cost)}</div>
                          <div style={{ fontSize: 11, color: C.t2, marginTop: 3 }}>
                            {fmtN(r.trips)} trips · ₹{Math.round(r.avgCost).toLocaleString('en-IN')} per trip
                          </div>
                          <div style={{ fontSize: 11, color: C.t3, marginTop: 2 }}>
                            {r.lanes} lanes · {r.transporters} transporter{r.transporters === 1 ? '' : 's'}
                          </div>
                        </div>
                      )
                    }} />
                  <Bar dataKey="cost" name="Freight spend" fill={v2on ? BAR_ONE : 'url(#gVehSpend)'} className={v2on ? 'bar-hv' : undefined}
                    radius={[4, 4, 0, 0]} maxBarSize={v2on ? 34 : 38} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            )}
          </Card>

          <Card style={{ display: 'flex', flexDirection: 'column' }} title="Cost per trip by vehicle"
            note="cost per trip, by vehicle type">
            {v2on && <CostCallout pair lines={dd(ftlVehicleLines(b2bVehicleRows, 'rate'))} />}
            {v2on ? <VehicleBars rows={b2bVehChartRate} dataKey="avgCost" /> : (
            <div style={{ flex: 1, minHeight: 210 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart {...(v2on ? { barCategoryGap: 12 } : {})} data={b2bVehicleRows} layout="vertical"
                  margin={{ top: 6, right: 62, left: 8, bottom: 4 }}>
                  {/* Horizontal bars, so the ramp runs left-to-right rather than top-down. */}
                  <BG id="gVehRate" horizontal />
                  <CartesianGrid stroke={VIZ.grid} horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: VIZ.muted }} axisLine={false}
                    tickLine={false} tickFormatter={v => fmt(v)} />
                  <YAxis type="category" dataKey="vehicle" width={72} interval={0}
                    tick={{ fontSize: 10, fill: VIZ.muted }} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: 'rgba(11,11,11,0.04)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null
                      const r = payload[0].payload
                      return (
                        <div style={{ background: C.card, border: `1px solid ${C.border2}`, borderRadius: 9, padding: '9px 11px', boxShadow: '0 6px 20px rgba(0,0,0,.12)' }}>
                          <div style={{ fontSize: 11.5, fontWeight: 700, color: C.t1, marginBottom: 4 }}>{r.vehicle}</div>
                          <div style={{ fontSize: 15, fontWeight: 800, color: C.t1 }}>₹{Math.round(r.avgCost).toLocaleString('en-IN')} per trip</div>
                          <div style={{ fontSize: 11, color: C.t2, marginTop: 3 }}>{fmtN(r.trips)} trips · {fmt(r.cost)} total</div>
                        </div>
                      )
                    }} />
                  <Bar dataKey="avgCost" name="Avg cost / trip" fill={v2on ? BAR_ONE : 'url(#gVehRate)'} className={v2on ? 'bar-hv' : undefined}
                    radius={[0, 4, 4, 0]} maxBarSize={16}>
                    <LabelList dataKey="avgCost" position="right" formatter={v => fmtUnit(v)}
                      style={{ fontSize: 9.5, fill: C.t2, fontWeight: 700 }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            )}
          </Card>
        </div>

        <div style={{ marginTop: 14 , ...(secHid['ftl-vehicles'] ? { display: 'none' } : {}) }}>
          <Card>
            {v2on && <CostCallout lines={dd(ftlVehicleLines(b2bVehicleRows))} />}
            <DataTable
              columns={[
                { key: 'vehicle', label: 'Vehicle', render: (_, r) => (v2on ? <VehicleName name={r.vehicle} /> : r.vehicle), exportText: (_, r) => r.vehicle },
                { key: 'trips', label: 'Trips', align: 'center', width: v2on ? 110 : undefined, render: (_, r) => fmtN(r.trips) },
                { key: 'cost', label: 'Total Spend', align: 'center', width: v2on ? 140 : undefined, render: (_, r) => (v2on ? colTot(b2bVehicleRows, 'cost')(r.cost) : fmt(r.cost)) },
                { key: 'avgCost', label: 'Avg Cost / Trip', align: 'center', width: v2on ? 140 : undefined, render: (_, r) => '₹' + Math.round(r.avgCost).toLocaleString('en-IN') },
                { key: 'lanes', label: 'Lanes', align: 'center', width: v2on ? 90 : undefined, render: (_, r) => fmtN(r.lanes) },
                { key: 'transporters', label: 'Transporters', align: 'center', width: v2on ? 130 : undefined, render: (_, r) => fmtN(r.transporters) },
                { key: 'share', label: 'Share', align: 'center', width: v2on ? 170 : undefined, render: (_, r) => <ShareBar pct={r.share}>{r.share.toFixed(1) + '%'}</ShareBar>, exportText: (_, r) => r.share.toFixed(1) + '%' },
              ]}
              rows={b2bVehicleRows}
              {...(v2on ? { topN: 10, viewAllTitle: 'Vehicle types', viewAllNoun: 'vehicle types', viewAllSub: 'FTL/PTL freight by vehicle type, sorted by spend', viewAllFile: 'ftl_ptl_vehicle_types' } : {})}
            />
          </Card>
        </div>

        <SectionHdr title="Lane Detail" note="one row per lane and vehicle size — the grain a freight rate is quoted at" collapsed={secHid['ftl-lanes']} onToggle={() => toggleSec('ftl-lanes')} />
        <div style={{ marginTop: 14 , ...(secHid['ftl-lanes'] ? { display: 'none' } : {}) }}>
          <Card>
            {v2on && <CostCallout lines={dd(ftlLaneLines(b2bLaneVehRows))} />}
            <DataTable
              columns={[
                { key: 'lane', label: 'Lane' },
                { key: 'vehicle', label: 'Vehicle', align: v2on ? undefined : 'center', render: (_, r) => (v2on ? <VehicleName name={r.vehicle} /> : r.vehicle), exportText: (_, r) => r.vehicle },
                { key: 'trips', label: 'Trips', align: 'center', render: (_, r) => fmtN(r.trips) },
                { key: 'cost', label: 'Total', align: 'center', render: (_, r) => (v2on ? colTot(b2bLaneVehRows, 'cost')(r.cost) : fmt(r.cost)) },
                { key: 'avgCost', label: 'Avg Cost / Trip', align: 'center', render: (_, r) => '₹' + Math.round(r.avgCost).toLocaleString('en-IN') },
                { key: 'minCost', label: 'Min', align: 'center', render: (_, r) => fmtUnit(r.minCost) },
                { key: 'maxCost', label: 'Max', align: 'center', render: (_, r) => fmtUnit(r.maxCost) },
                { key: 'transporters', label: 'Carriers', align: 'center', render: (_, r2) => fmtN(r2.transporters) },
              ]}
              rows={b2bLaneVehRows}
              {...(v2on
                ? { topN: 10, viewAllTitle: 'Lane detail', viewAllNoun: 'lanes', viewAllSub: 'One row per lane and vehicle size, sorted by total spend', viewAllFile: 'ftl_ptl_lanes' }
                : { search: true, searchKeys: ['lane', 'vehicle'], searchPlaceholder: 'Find a lane or vehicle…', maxRows: 120, maxHeight: 420 })}
            />
          </Card>
        </div>

        <SectionHdr title="Freight Type & Carrier Rates" note="FTL = full truck, PTL = part load" collapsed={secHid['ftl-types']} onToggle={() => toggleSec('ftl-types')} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(360px,1fr))', gap: 14 , ...(secHid['ftl-types'] ? { display: 'none' } : {}) }}>
          {/* Freight type is a genuine composition — the three types sum to total freight spend —
              so a donut reads it faster than a table. The table stays beneath it: FTL is 95.2%,
              which makes PT/FTL and PTL slivers too thin to read an angle from, and the numbers
              are what a reader actually needs for those two. */}
          <Card style={{ display: 'flex', flexDirection: 'column' }} title="Freight type mix"
            note="share of total freight spend">
            {v2on && <CostCallout pair lines={dd(ftlTypeLines(b2bTypeRows))} />}
            {/* flex:1, not a fixed 168px. This card shares an auto-fit grid row with Rate
                consistency by lane, which sizes to its row count — so the card grows but a
                fixed-height chart left the donut stranded at the top with dead space under
                the table. minHeight keeps it readable when the sibling is short. */}
            <div style={{ flex: 1, minHeight: 168 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart margin={{ top: 4, right: 4, left: 4, bottom: 4 }}>
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null
                      const r = payload[0].payload
                      return (
                        <div style={{ background: C.card, border: `1px solid ${C.border2}`, borderRadius: 9, padding: '9px 11px', boxShadow: '0 6px 20px rgba(0,0,0,.12)' }}>
                          <div style={{ fontSize: 11.5, fontWeight: 700, color: C.t1, marginBottom: 4 }}>{r.key}</div>
                          <div style={{ fontSize: 15, fontWeight: 800, color: C.t1 }}>{fmt(r.cost)}</div>
                          <div style={{ fontSize: 11, color: C.t2, marginTop: 3 }}>
                            {r.share.toFixed(1)}% of spend · {fmtN(r.trips)} trips
                          </div>
                          <div style={{ fontSize: 11, color: C.t3, marginTop: 2 }}>
                            ₹{Math.round(r.avgCost).toLocaleString('en-IN')} per trip
                          </div>
                        </div>
                      )
                    }} />
                  <Pie data={b2bTypeRows} dataKey="cost" nameKey="key" cx="50%" cy="50%"
                    innerRadius="52%" outerRadius="82%" paddingAngle={2}
                    stroke={VIZ.surface} strokeWidth={2} label={false} labelLine={false}>
                    {/* Fixed order by spend, so a type keeps its colour as the filter changes. */}
                    {b2bTypeRows.map((r, i) => (
                      <Cell key={r.key} fill={[S2.blue, S2.orange, S2.aqua][i % 3]} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
            </div>
            {/* Legend as text rather than Recharts': at 0.8% the PTL slice is a hairline, so its
                identity has to come from a labelled row, not from the wedge. */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', justifyContent: 'center', marginTop: 2, marginBottom: 8 }}>
              {b2bTypeRows.map((r, i) => (
                <span key={r.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: C.t2 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 2, background: [S2.blue, S2.orange, S2.aqua][i % 3], flexShrink: 0 }} />
                  {r.key} <strong style={{ color: C.t1 }}>{r.share.toFixed(1)}%</strong>
                </span>
              ))}
            </div>
            <DataTable
              columns={[
                { key: 'key', label: 'Type' },
                { key: 'trips', label: 'Trips', align: 'center', render: (_, r) => fmtN(r.trips) },
                { key: 'cost', label: 'Cost', align: 'center', colTotal: v2on, render: (_, r) => fmt(r.cost) },
                { key: 'avgCost', label: 'Avg Cost / Trip', align: 'center', render: (_, r) => '₹' + Math.round(r.avgCost).toLocaleString('en-IN') },
              ]}
              rows={b2bTypeRows}
            />
          </Card>

          {/* Same route, same vehicle size — how far apart the cheapest and dearest trip
              were. Holding vehicle constant is the point: a lane's raw spread is otherwise
              just its vehicle mix rather than a pricing inconsistency. Ranked by rupees at
              stake (spread x trips), so a wide gap on two trips does not outrank a smaller
              one repeated two hundred times. */}
          <Card style={{ display: 'flex', flexDirection: 'column' }} title="Rate consistency by lane"
            note={v2on ? `P10 to P90 per trip · ${b2bSpreadV2.label || 'selected period'} · 5+ trips` : 'cheapest to dearest trip on the same lane and vehicle · all periods · min 8 trips'}>
            {v2on && <CostCallout pair lines={dd(ftlSpreadLines(v2on ? b2bSpreadV2.rows : b2bSpreadRows))} />}
            {spreadShown.length ? (
              <>
                {/* Height follows the row count: 8 lanes in a fixed 200px left ~25px a
                    row, so a two-line label overlapped its neighbour's bar. 34px a row
                    plus the axis gives each label its own line and a clear gap. */}
                <div style={{ flex: 1, minHeight: Math.max(200, spreadShown.length * 34 + 40) }}>
                  <ResponsiveContainer width="100%" height="100%">
                    {/* A floating band: `lo` is stacked first with a transparent fill and the
                        visible bar sits on top of it, so each bar spans min to max. Recharts
                        has no native range bar. */}
                    <BarChart {...(v2on ? { barCategoryGap: 12 } : {})} data={spreadShown} layout="vertical"
                      margin={{ top: 6, right: 58, left: 4, bottom: 4 }}>
                      <CartesianGrid stroke={VIZ.grid} horizontal={false} />
                      <XAxis type="number" tick={{ fontSize: 11, fill: VIZ.muted }}
                        axisLine={false} tickLine={false}
                        tickFormatter={v => '₹' + Math.round(v / 1000) + 'k'} />
                      {/* 176px, not 158: the longest labels here run 23 characters
                          ("Pune → Hyderabad · 20FT") and wrapped to two lines at the old
                          width. The truncation point drops to 22 so anything longer is
                          shortened rather than wrapped — one line per lane either way. */}
                      <YAxis type="category" dataKey="key" width={176} interval={0}
                        tick={{ fontSize: 10, fill: C.t2 }} axisLine={false} tickLine={false}
                        interval={0}
                        tickFormatter={v => (String(v).length > 22 ? String(v).slice(0, 21) + '…' : v)} />
                      <Tooltip cursor={{ fill: 'rgba(11,11,11,0.04)' }}
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null
                          const r = payload[0].payload
                          return (
                            <div style={{ background: C.card, border: `1px solid ${C.border2}`, borderRadius: 9, padding: '9px 11px', boxShadow: '0 6px 20px rgba(0,0,0,.12)', minWidth: 190 }}>
                              <div style={{ fontSize: 11.5, fontWeight: 700, color: C.t1, marginBottom: 6 }}>{r.lane}</div>
                              <div style={{ fontSize: 10.5, color: C.t3, marginBottom: 6 }}>{r.vehicle} · {fmtN(r.trips)} trips</div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 14, fontSize: 11.5, color: C.t2 }}>
                                <span>{v2on ? 'P10 (cheaper trips)' : 'Cheapest'}</span><span>{fmt(r.lo)}</span>
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 14, fontSize: 11.5, color: C.t2 }}>
                                <span>Average</span><span>{fmtUnit(r.avg)}</span>
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 14, fontSize: 11.5, color: C.t2, marginBottom: 5 }}>
                                <span>{v2on ? 'P90 (dearer trips)' : 'Dearest'}</span><span>{fmt(r.hi)}</span>
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 14, fontSize: 11.5, fontWeight: 700, color: C.t1, borderTop: `1px solid ${C.border2}`, paddingTop: 5 }}>
                                <span>{v2on ? 'Range' : 'Spread'}</span><span>{fmt(r.spread)}{v2on ? '' : ` (${r.spreadPct.toFixed(0)}%)`}</span>
                              </div>
                            </div>
                          )
                        }} />
                      <Bar dataKey="lo" stackId="s" fill="transparent" isAnimationActive={false} {...(v2on ? { maxBarSize: 16 } : {})} />
                      {/* 16px against a 34px row: enough weight to read as a band without
                          closing the gap between neighbours. At the old 13px in a taller
                          row the bars looked stranded. */}
                      <Bar dataKey="band" stackId="s" fill={v2on ? BAR_ONE : S2.blue} className={v2on ? 'bar-hv' : undefined} radius={[3, 3, 3, 3]} barSize={16}>
                        <LabelList dataKey={v2on ? 'rangeLabel' : 'spreadPct'} position="right"
                          formatter={v => (v2on ? v : '+' + Math.round(v) + '%')}
                          style={{ fontSize: 10, fill: C.t2, fontWeight: 600 }} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                {v2on ? (
                  <div style={{ marginTop: 8, fontSize: 11, color: C.t3, lineHeight: 1.5 }}>
                    Each bar covers the middle 80% of trips (10th to 90th percentile of the bill per trip) on that lane and
                    vehicle in the selected period, so one stray bill cannot set the range. Only lanes with 5+ trips are shown, from the latest 500 bills.
                  </div>
                ) : (
                <div style={{ marginTop: 8, fontSize: 11, color: C.t3, lineHeight: 1.5 }}>
                  Each bar runs from the cheapest to the dearest trip billed on that lane and
                  vehicle, across every billing period rather than the one selected above —
                  a min-to-max range needs volume behind it to mean anything. A wide band
                  means the same journey is being priced inconsistently, though it can also
                  be a rate that legitimately changed mid-year; either way it is worth
                  checking against the rate card before assuming the average is the rate.
                </div>
                )}
              </>
            ) : (
              <div style={{ fontSize: 12.5, color: C.t2 }}>
                {v2on ? 'No lane has 5+ billed trips on one vehicle size in the selected period, so there is no rate pattern to read.' : 'No lane has 8+ trips on one vehicle size yet, so there is no rate pattern to read — only individual quotes.'}
              </div>
            )}
          </Card>
        </div>

        {/* The raw invoice table, moved here from the B2C tab where it didn't belong. */}
        <SectionHdr title="Transporter Invoices" note="most recent 500 bills" collapsed={secHid['ftl-invoices']} onToggle={() => toggleSec('ftl-invoices')} />
        <Card style={secHid['ftl-invoices'] ? { display: 'none' } : undefined}>
          {v2on && <CostCallout lines={dd(ftlInvoiceLines(b2bRowsLane))} />}
          {b2bRows && b2bRows.length ? (
            <div className="ftl-inv"><DataTable
              columns={[
                { key: 'month_year', label: 'Period', render: (_, r) => monthLabel(r.month_year) },
                { key: 'transporter_name', label: 'Transporter' },
                ...(v2on
                  ? [{ key: 'lane', label: 'Lane', render: (_, r) => <span title={`${r.origin_location || '—'} → ${r.destination_location || '—'}`}>{r.lane || '—'}</span> }]
                  : [{ key: 'origin_location', label: 'Origin' }, { key: 'destination_location', label: 'Destination' }]),
                { key: 'vehicle_type', label: 'Vehicle', align: v2on ? undefined : 'center',
                  // Normalised to the same key the charts group on, so "20 FT", "20FT" and
                  // "20 Ft" read as one vehicle here too rather than three.
                  render: (_, r) => { const v = vehicleKeyOf(r.vehicle_type); return v2on ? <VehicleName name={vehicleDisplayLabel(v === '—' ? '' : v)} /> : v },
                  exportText: (_, r) => vehicleDisplayLabel(vehicleKeyOf(r.vehicle_type) === '—' ? '' : vehicleKeyOf(r.vehicle_type)) },
                { key: 'vehicle_number', label: 'Vehicle No.', align: v2on ? undefined : 'center' },
                { key: 'freight_type', label: 'Type', align: v2on ? undefined : 'center' },
                { key: 'total_cost', label: 'Total', align: v2on ? 'right' : 'center', render: (_, r) => (v2on ? fmtUnit(r.total_cost) : fmt(r.total_cost)) },  // one bill: whole rupees (a column unit of L showed small bills as ₹0.0 L)
              ]}
              rows={v2on ? b2bRowsLane : b2bRows}
              {...(v2on
                ? { topN: 10, viewAllTitle: 'Transporter invoices', viewAllNoun: 'invoices', viewAllSub: 'Most recent 500 bills, newest first', viewAllFile: 'ftl_ptl_invoices' }
                : { maxRows: 500, maxHeight: 382 })}
            /></div>
          ) : (
            <div style={{ fontSize: 12.5, color: C.t2 }}>No transporter invoices to show.</div>
          )}
        </Card>
      </>
    )
  } else if (scope === 'tpl') {
    // ── 3PL warehousing ──
    // Storage and handling billed per site per month, against the shipment volume each site
    // actually moved. Volume is Uniware dispatched units x SKU weight per facility
    // (scripts/sync-3pl-shipments.mjs) — the ledger itself carries no unit count, so
    // without that join this tab could only report rupees.
    content = !tpl ? <Card title="Loading 3PL warehousing…" /> : !tpl.totals?.rows ? (
      <Card title="No 3PL invoices yet">
        <div style={{ fontSize: 12.5, color: C.t2 }}>
          Add warehousing bills from the <strong>Logistics Bill Ledger</strong> page (3PL · Warehousing format)
          and the site breakdown will appear here.
        </div>
      </Card>
    ) : (() => {
      const t = tpl.totals
      const perMonth = t.months > 0 ? t.cost / t.months : 0
      const share = v => (t.cost > 0 ? (v / t.cost) * 100 : 0)

      // Shipment value over the same months the warehouse cost covers.
      //
      // agg.byMonth arrives in TWO shapes: shapeResponse puts it through toMap() (an object
      // keyed by month) on the static-payload path, but cubeToBreakdowns returns toArr() (an
      // array of {key, ...}) whenever the cube is used — which is every filtered load, i.e.
      // nearly always. Reading only one shape returns undefined on the other and the tile
      // silently shows 0%, which is the same failure the Recoverable section had.
      const bm = agg?.byMonth
      const valueOf = m => {
        if (!bm) return 0
        if (Array.isArray(bm)) return Number(bm.find(r => r.key === m)?.value) || 0
        return Number(bm[m]?.value) || 0
      }
      const tplShipValue = (t.monthKeys || []).reduce((a, m) => a + valueOf(m), 0)
      const tplValuePct = tplShipValue > 0 ? (t.cost / tplShipValue) * 100 : null

      // Blended rate across every site that has volume. Costs from months with no shipment
      // data are EXCLUDED from the numerator as well as the denominator — counting Haryana's
      // unmatched May spend against April–August volume would overstate the rate for every
      // site at once.
      const rated = (tpl.warehouses || []).filter(w => w.shipments > 0)
      const ratedCost = rated.reduce((a, w) => a + Number(w.cost || 0), 0)
      const totalShip = rated.reduce((a, w) => a + Number(w.shipments || 0), 0)
      const totalKg = rated.reduce((a, w) => a + Number(w.weight_kg || 0), 0)
      const perShip = totalShip > 0 ? ratedCost / totalShip : null
      const perKg = totalKg > 0 ? ratedCost / totalKg : null
      const avgWt = totalShip > 0 ? totalKg / totalShip : null
      // Sites billed but with no shipment volume matched yet: their cost is in the totals but not in any per-unit figure.
      const unmSites = (tpl.warehouses || []).filter(w => !(w.shipments > 0))
      const unmCost = unmSites.reduce((a, w) => a + Number(w.cost || 0), 0)
      const noChg = v2on && unmSites.length > 0   // no vs-previous change while part of the bill is unmatched

      // Rate movement, last billed month against the one before. Only months with volume on
      // both sides can be compared, so months missing a denominator are skipped rather than
      // treated as a drop to zero.
      const mRates = (tplTrend || []).filter(m => m.per_ship != null && !(v2on && isPartialMonth(m.key)))
      const last = mRates[mRates.length - 1], prev = mRates[mRates.length - 2]
      const rateDelta = last && prev && prev.per_ship > 0
        ? ((last.per_ship - prev.per_ship) / prev.per_ship) * 100 : null
      // New layout headline: warehousing cost against the previous billed month (one month selected only),
      // green when cost falls. The ₹/unit move above stays, as a line under "What stands out".
      const mk1 = t.monthKeys || []
      const ci = mk1.length === 1 ? tplTrendMonths.findIndex(m => m.key === mk1[0]) : -1
      const pm = ci > 0 ? tplTrendMonths[ci - 1] : null
      const costDelta = pm && pm.cost > 0 && !(v2on && (isPartialMonth(mk1[0]) || isPartialMonth(pm.key))) ? ((t.cost - pm.cost) / pm.cost) * 100 : null
      // Cost per unit for the SELECTED month against the previous billed month (not the latest two months overall).
      const curM = mk1.length === 1 && ci >= 0 ? tplTrendMonths[ci] : null
      const selRate = !(v2on && (isPartialMonth(mk1[0]) || (pm && isPartialMonth(pm.key)))) && curM && pm && curM.shipments > 0 && pm.shipments > 0 && pm.cost > 0
        ? { pct: ((curM.cost / curM.shipments) / (pm.cost / pm.shipments) - 1) * 100, prev: monthLabel(pm.key), from: pm.cost / pm.shipments, to: curM.cost / curM.shipments } : null

      return (
      <>
        {/* No leading spacer — see the Overview block; B2C has none and sets the gap. */}
        {v2on && (() => {
          // v6: the split box is by charge (the partner split is the table below).
          const otherFee = Math.max(0, t.cost - (t.operation_fee || 0) - (t.rental_fee || 0))
          const parts = [
            { label: 'Operations', value: t.operation_fee || 0, color: COST_COLORS.b2c },
            { label: 'Rental', value: t.rental_fee || 0, color: COST_COLORS.b2b },
            { label: 'Other', value: otherFee, color: COST_COLORS.tpl },
          ].filter(x => x.value > 0.5).map(x => ({ ...x, text: `${fmt(x.value)} · ${share(x.value).toFixed(0)}%` }))
          const rowsM = tplTrendMonths.map(m => ({ ...m, label: monthLabel(m.key), raw: m.key, perUnit: m.shipments > 0 ? m.cost / m.shipments : 0 }))
          return (
            <>
              <CostHeadline
                eyebrow="3PL warehousing cost"
                value={fmt(t.cost)}
                note={unmSites.length > 0 ? `${fmtN(unmSites.length)} site${unmSites.length === 1 ? '' : 's'} (${fmt(unmCost)}) billed but not matched to shipment volume yet. Per-unit figures exclude ${unmSites.length === 1 ? 'it' : 'them'} and update after matching.` : null}
                delta={costDelta != null && !noChg ? { pct: costDelta, up: costDelta > 0, good: costDelta <= 0, note: `vs ${monthLabel(pm.key)}` } : null}
                context={`${fmt(perMonth)} per month · ${fmtN(t.partners)} partners · ${fmtN(t.warehouses)} sites${pm ? ` · ${monthLabel(pm.key)} ${fmt(pm.cost)}` : ''}`}
                boxTitle="Warehousing by charge" boxTotal={fmt(t.cost)}
                parts={parts}
                chart={{ rows: rowsM, series: [{ key: 'cost', label: 'Warehousing', color: COST_COLORS.b2c }], mode: 'bar', fmtVal: v => fmt(v), caption: 'Warehousing spend, per month' }}
                kpis={[
                  { id: 'unit', label: 'Cost / unit', value: perShip != null ? money1(perShip) : '—', sub: perShip != null ? `across ${fmtN(totalShip)} units` : 'no volume matched', chart: { rows: rowsM, series: [{ key: 'perUnit', label: 'Cost per unit', color: COST_COLORS.b2c }], mode: 'line', fmtVal: v => fmtUnit(v), caption: 'Cost per unit, per month' } },
                  { id: 'kg', label: 'Cost / kg', value: perKg != null ? fmtRate(perKg, 2) : '—', sub: perKg != null ? `${fmtN(Math.round(totalKg))} kg handled` : 'no weight matched' },
                  { id: 'site', label: 'Cost / site / month', value: t.warehouses > 0 && t.months > 0 ? fmt(t.cost / t.warehouses / t.months) : '—', sub: `${fmtN(t.warehouses)} sites · ${fmtN(t.months)} month${t.months === 1 ? '' : 's'}` },
                  { id: 'ops', label: 'Operations', value: fmt(t.operation_fee), sub: `${share(t.operation_fee).toFixed(1)}% of spend` },
                  { id: 'rent', label: 'Rental', value: t.rental_fee > 0 ? fmt(t.rental_fee) : '—', sub: t.rental_fee > 0 ? `${share(t.rental_fee).toFixed(1)}% · fixed, volume-blind` : 'nothing billed' },
                  { id: 'wt', label: 'Avg unit weight', value: avgWt != null ? `${avgWt.toFixed(2)} kg` : '—', sub: 'dispatched weight ÷ units' },
                  { id: 'wp', label: '% of value', info: 'Warehousing cost as a share of the shipment value in the same months.', value: tplValuePct != null ? tplValuePct.toFixed(2) + '%' : '—', sub: tplValuePct != null ? `${fmt(t.cost)} on ${fmt(tplShipValue)} shipped` : 'no matching months' },
                ]}
              />
              <CostSay title="What stands out" sub={pm ? `${monthLabel(mk1[0])} vs ${monthLabel(pm.key)}` : null} lines={dd(tplLines(t, tpl.partners, noChg ? null : selRate || (mk1.length === 1 ? null : (rateDelta != null ? { pct: rateDelta, prev: monthLabel(prev.key), from: prev.per_ship, to: last.per_ship } : null))))} />
            </>
          )
        })()}
        <div className={v2on ? 'xgc-old' : undefined} style={{ display: 'grid', gridTemplateColumns: '2.2fr 5fr', gap: 14, alignItems: 'stretch' }}>
          <Hero
            label="Total Warehousing Cost"
            value={fmt(t.cost)}
            // Falling cost per unit is good news, so `good` is the inverse of `up`.
            deltas={rateDelta != null ? [{
              pct: rateDelta, up: rateDelta > 0, good: rateDelta < 0, note: `₹/unit vs ${prev.key}`,
            }] : []}
            sub={<div>{fmt(perMonth)} per month · {fmtN(t.partners)} partners · {fmtN(t.warehouses)} sites</div>}
          >
            {/* tplTrendMonths, not tpl.months: the latter is narrowed to the selected
                billing period, which hid this chart at the one-month default. */}
            {tplTrendMonths.length > 1 && (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={tplTrendMonths} margin={{ top: 6, right: 0, bottom: 0, left: 0 }}>
                  <defs>
                    <linearGradient id="tplHero" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={S2.blue} stopOpacity={0.22} />
                      <stop offset="95%" stopColor={S2.blue} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <Area type="monotone" dataKey="cost" stroke={S2.blue}
                    strokeWidth={2} fill="url(#tplHero)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </Hero>
          {/* gridTemplateRows was 'repeat(2, 1fr)' for eight tiles. Two were removed above,
              so a fixed two-row track would stretch six tiles over the same height. Auto rows
              let them flow as 4 + 2. */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14 }}>
            {/* Row 1 — the unit economics. These are the figures a warehousing contract is
                actually judged on; the composition split moved to row 2. */}
            <Tile label="Cost / Unit" value={perShip != null ? money1(perShip) : '—'}
              accent={C.acc}
              sub={perShip != null ? `across ${fmtN(totalShip)} units` : 'no volume matched'} />
            <Tile label="Cost / kg" value={perKg != null ? fmtRate(perKg, 2) : '—'}
              sub={perKg != null ? `${fmtN(Math.round(totalKg))} kg handled` : 'no weight matched'} />
            <Tile label="Avg Unit Weight" value={avgWt != null ? `${avgWt.toFixed(2)} kg` : '—'}
              sub="dispatched weight ÷ units" />
            <Tile label="Cost / Site / Month"
              value={t.warehouses > 0 && t.months > 0 ? fmt(t.cost / t.warehouses / t.months) : '—'}
              sub={`${fmtN(t.warehouses)} sites · ${fmtN(t.months)} months`} />
            {/* Row 2 — what the bill is made of, and how concentrated it is. Operations and
                rental are negotiated separately, so they are never shown as one number. */}
            <Tile label="Operations" value={fmt(t.operation_fee)}
              sub={`${share(t.operation_fee).toFixed(1)}% of spend`} />
            <Tile label="Rental" value={t.rental_fee > 0 ? fmt(t.rental_fee) : '—'}
              sub={t.rental_fee > 0 ? `${share(t.rental_fee).toFixed(1)}% — fixed, volume-blind` : 'nothing billed'} />
            {/* Warehousing as a share of the goods value shipped in the SAME months. The
                denominator is summed over tpl.totals.monthKeys rather than agg totals: the
                B2C ledger starts in January and 3PL in April, so the all-time value would
                understate the ratio by covering months that carry no warehouse cost at all.
                Em-dash rather than a figure when no month overlaps, instead of a 0% that
                would read as free warehousing. */}
            <Tile label="Warehousing % of Value"
              value={tplValuePct != null ? tplValuePct.toFixed(2) + '%' : '—'}
              sub={tplValuePct != null ? `${fmt(t.cost)} on ${fmt(tplShipValue)} shipped` : 'no matching months'} />
            {/* Top Site Share / Top Partner Share removed on request (Oct 2026). Both were
                derived inline from tpl.warehouses / tpl.partners, which the sections below
                still use, so nothing else is affected and restoring them is a paste.
            <Tile label="Top Site Share"
              value={tpl.warehouses.length ? `${share(tpl.warehouses[0].cost).toFixed(1)}%` : '—'}
              sub={tpl.warehouses.length ? tpl.warehouses[0].key : null} />
            <Tile label="Top Partner Share"
              value={tpl.partners.length ? `${share(tpl.partners[0].cost).toFixed(1)}%` : '—'}
              sub={tpl.partners.length ? tpl.partners[0].key : null} /> */}
          </div>
        </div>

        <SectionHdr title={v2on ? 'Warehousing partners' : '3PL Partners'} note={`${fmtN(tpl.partners.length)} partners · ${fmt(t.cost)}`}
          collapsed={secHid['tpl-partners']} onToggle={() => toggleSec('tpl-partners')} />
        {v2on && !secHid['tpl-partners'] && (() => {
          const blend = perShip
          const rows = tpl.partners.map(pp => ({ key: pp.key, share: share(pp.cost), cost: pp.cost, sites: pp.warehouses, perMonth: pp.months > 0 ? pp.cost / pp.months : null, perUnit: pp.shipments > 0 ? pp.cost / pp.shipments : null, perKg: pp.weight_kg > 0 ? pp.cost / pp.weight_kg : null }))
          const unit = (v, bad) => (v == null ? '—' : <span style={bad ? { color: '#b5483b', fontWeight: 700 } : undefined}>{money1(v)}</span>)
          return (
            <CostPartnerTable
              title="3PL warehousing partners" sub={(t.monthKeys || []).length > 3 ? `${monthLabel(t.monthKeys[0])} – ${monthLabel(t.monthKeys[t.monthKeys.length - 1])}` : (t.monthKeys || []).map(monthLabel).join(', ')}
              callout={dd(tplPartnerLines(t, tpl.partners))}
              shareLabel="Share of spend" totalLabel={`Total · ${fmtN(tpl.partners.length)} partner${tpl.partners.length === 1 ? '' : 's'}`}
              cols={[
                { key: 'cost', label: 'Cost', title: 'Warehousing cost', render: r => <b>{fmt(r.cost)}</b> },
                { key: 'sites', label: 'Sites', title: 'Warehouses billed', render: r => fmtN(r.sites) },
                { key: 'perMonth', label: '₹ / month', title: 'Cost per billed month', render: r => (r.perMonth != null ? fmt(r.perMonth) : '—') },
                { key: 'perUnit', label: '₹ / unit', title: 'Cost per unit handled', render: r => unit(r.perUnit, blend > 0 && r.perUnit != null && r.perUnit >= blend * COST_RULES.tplPartner.gapMult) },
                { key: 'perKg', label: '₹ / kg', title: 'Cost per kg handled', render: r => (r.perKg != null ? fmtRate(r.perKg, 2) : '—') },
              ]}
              rows={rows}
              total={{ cost: fmt(t.cost), sites: fmtN(t.warehouses), perMonth: fmt(perMonth), perUnit: perShip != null ? money1(perShip) : '—', perKg: perKg != null ? fmtRate(perKg, 2) : '—' }}
            />
          )
        })()}
        <div className={v2on ? 'xgc-old' : undefined} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(232px,1fr))', gap: 12,
          ...(secHid['tpl-partners'] ? { display: 'none' } : {}) }}>
          {tpl.partners.map(pp => {
            const pct = share(pp.cost)
            return (
            <div key={pp.key} className="kpi-card channel-card-hover" style={{ padding: '11px 13px', display: 'flex', flexDirection: 'column', gap: 7 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: C.t1, overflow: 'hidden',
                  textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={pp.key}>{pp.key}</span>
                <span style={{ marginLeft: 'auto', fontSize: 10.5, fontWeight: 700, color: C.t3 }}>
                  {pct.toFixed(1)}%
                </span>
              </div>
              <div style={{ fontSize: 17, fontWeight: 800, color: C.t1, letterSpacing: '-.01em' }}>{fmt(pp.cost)}</div>
              {/* Share bar: the ranking is the point of this grid, and a bar reads faster
                  than comparing seven percentages. Width is share of the LARGEST partner,
                  not of total, so the biggest bar fills the card and the rest scale against
                  it — at 7 partners a share-of-total bar would leave every card nearly empty. */}
              <div style={{ height: 3, borderRadius: 2, background: C.border, overflow: 'hidden' }}>
                <div style={{
                  height: '100%', borderRadius: 2, background: S2.blue,
                  width: `${tpl.partners[0]?.cost > 0 ? (pp.cost / tpl.partners[0].cost) * 100 : 0}%`,
                }} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '3px 8px', fontSize: 10.5, color: C.t2 }}>
                <span>{fmtN(pp.warehouses)} site{pp.warehouses === 1 ? '' : 's'}</span>
                <span style={{ textAlign: 'right' }}>
                  {pp.months > 0 ? `${fmt(pp.cost / pp.months)} / mo` : '—'}
                </span>
                <span>{pp.shipments > 0 ? `${money1(pp.cost / pp.shipments)} / unit` : '— / unit'}</span>
                <span style={{ textAlign: 'right' }}>
                  {pp.weight_kg > 0 ? `${fmtRate(pp.cost / pp.weight_kg, 2)} / kg` : '— / kg'}
                </span>
              </div>
            </div>
          )})}
        </div>

        <SectionHdr title="Monthly Trend"
          note="cost per unit and spend, per month"
          collapsed={secHid['tpl-trend']} onToggle={() => toggleSec('tpl-trend')} />
        <div style={{ marginTop: 14, ...(secHid['tpl-trend'] ? { display: 'none' } : {}) }}><Card>
          {v2on && <CostCallout lines={dd(tplTrendLines(upTo(fullMonthsOnly(tplTrend, 'key'), 'key', selMonth)))} />}
          <div style={{ height: 300 }}>
            <ResponsiveContainer width="100%" height="100%">
              {/* Total spend as the bar, its components and the unit rate as lines.
                  Stacked areas were the wrong call here: with Rental billed in only two of
                  five months the bands crossed and overlapped, and the filled mass made the
                  total impossible to read off. A bar carries the total unambiguously and the
                  lines sit in front of it.

                  Two axes on purpose — rupees and a per-unit rate are different quantities,
                  and a month can bill MORE in total while getting cheaper per unit, which is
                  exactly what this data does and what the chart is for. */}
              <ComposedChart {...(v2on ? { barCategoryGap: 12 } : {})} data={tplTrend} margin={{ top: 12, right: 18, left: 6, bottom: 4 }}>
                <BG id="tplTotalBar" />
                <CartesianGrid stroke={VIZ.grid} vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: VIZ.muted }}
                  axisLine={{ stroke: VIZ.axis }} tickLine={false} />
                <YAxis yAxisId="l" tick={{ fontSize: 11, fill: VIZ.muted }} axisLine={false}
                  tickLine={false} tickFormatter={v => fmt(v)} width={64} />
                {/* From 0, not the data's own range. Recharts would otherwise start this axis
                    near the lowest rate and make an 18-to-58 rupee move look like a collapse. */}
                <YAxis yAxisId="r" orientation="right" domain={[0, 'auto']}
                  tick={{ fontSize: 11, fill: VIZ.muted }}
                  axisLine={false} tickLine={false} tickFormatter={v => '₹' + Math.round(v)} width={52} />
                {/* Written out rather than using ChartTooltip, to match the FTL/PTL trend
                    tooltip exactly: period, then the total on its own line as the subject,
                    then the components as plain coloured lines. The shared component leads
                    with a dot-and-row list, which is right where every series is a peer but
                    wrong here, where three of the four are parts of the first. */}
                <Tooltip cursor={{ fill: 'rgba(0,0,0,.04)' }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null
                    const r = payload[0].payload
                    return (
                      <div style={{ background: C.card, border: `1px solid ${C.border2}`, borderRadius: 9, padding: '9px 11px', boxShadow: '0 6px 20px rgba(0,0,0,.12)' }}>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: C.t1, marginBottom: 5 }}>{label}</div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: C.t1 }}>{fmt(r.cost)}</div>
                        <div style={{ fontSize: 11.5, color: S2.blue, marginTop: 5, fontWeight: 600 }}>
                          {fmt(r.operation_fee)} operations
                        </div>
                        <div style={{ fontSize: 11.5, color: S2.orange, fontWeight: 600 }}>
                          {fmt(r.rental_fee)} rental
                        </div>
                        {/* Other is usually zero; shown only when it is not, so the tooltip
                            does not carry a dead row on every hover. */}
                        {num(r.other_fee) > 0 && (
                          <div style={{ fontSize: 11.5, color: S2.yellow, fontWeight: 600 }}>
                            {fmt(r.other_fee)} other
                          </div>
                        )}
                        {r.per_ship != null && (
                          <div style={{ fontSize: 11, color: C.t3, marginTop: 4 }}>
                            ₹{Math.round(r.per_ship).toLocaleString('en-IN')} / unit
                          </div>
                        )}
                      </div>
                    )
                  }} />
                <Legend {...chartLegendProps({ fontSize: 12 })} />
                <Bar yAxisId="l" dataKey="cost" name="Total spend" fill={v2on ? TOTAL_NEUTRAL : 'url(#tplTotalBar)'}
                  radius={[4, 4, 0, 0]} maxBarSize={v2on ? 34 : 54} />
                {/* Components as lines over the bar. Not stacked — each is read against the
                    same rupee axis as the total, so Rental sitting near zero in three months
                    is visible as a fact rather than hidden inside a band. */}
                <Line connectNulls yAxisId="l" type="monotone" dataKey="operation_fee" name="Operations"
                  stroke={v2on ? LINE_ONE : S2.blue} strokeWidth={2} dot={{ r: 3, fill: v2on ? LINE_ONE : S2.blue }} />
                <Line connectNulls yAxisId="l" type="monotone" dataKey="rental_fee" name="Rental"
                  stroke={v2on ? LINE_TWO : S2.orange} strokeDasharray={v2on ? '5 3' : undefined} strokeWidth={2} dot={{ r: 3, fill: v2on ? LINE_TWO : S2.orange }} />
                <Line connectNulls yAxisId="l" type="monotone" dataKey="other_fee" name="Other"
                  stroke={v2on ? LINE_MORE[0] : S2.yellow} strokeDasharray={v2on ? '2 3' : undefined} strokeWidth={2} dot={{ r: 3, fill: v2on ? LINE_MORE[0] : S2.yellow }} />
                {/* Drawn last so the rate — the reason this chart exists — sits on top. */}
                <Line connectNulls yAxisId="r" type="monotone" dataKey="per_ship" name="₹ / unit"
                  stroke={v2on ? LINE_MORE[1] : S2.aqua} strokeWidth={2.5} connectNulls={false}
                  dot={{ r: 3.5, fill: v2on ? LINE_MORE[1] : S2.aqua, stroke: VIZ.surface, strokeWidth: 2 }}
                  activeDot={{ r: 5, fill: v2on ? LINE_MORE[1] : S2.aqua, stroke: VIZ.surface, strokeWidth: 2 }} />
                {v2on && partialMonthAreas(tplTrend, { xKey: 'month', rawKey: 'key', yAxisId: 'l' })}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card></div>

        <SectionHdr title="Warehouse Detail"
          note="cost per unit, by site"
          collapsed={secHid['tpl-sites']} onToggle={() => toggleSec('tpl-sites')} />
        <div style={{ marginTop: 14, ...(secHid['tpl-sites'] ? { display: 'none' } : {}) }}><Card>
          {v2on && <CostCallout lines={dd(tplSiteLines(tpl.warehouses))} />}
          <DataTable
            rows={tpl.warehouses}
            columns={[
              { key: 'key', label: 'Facility' },
              // The join key to shipment volume, shown so a facility with no units can be
              // traced to the pincode that failed to match rather than looking unexplained.
              { key: 'pincode', label: 'Pincode', align: 'center',
                render: (_, r) => r.pincode || '—' },
              { key: 'location', label: 'Location', render: (_, r) => r.location || '—' },
              { key: 'partner', label: 'Partner', render: (_, r) => (
                  r.partner_n > 1
                    ? <span title={r.partner}>{r.partner_n} contracts</span>
                    : r.partner
                ) },
              { key: 'shipments', label: 'Units', align: 'center',
                render: (_, r) => (r.shipments > 0 ? fmtN(r.shipments) : '—') },
              { key: 'weight_kg', label: 'Weight', align: 'center',
                render: (_, r) => (r.weight_kg > 0 ? fmtN(Math.round(r.weight_kg)) + ' kg' : '—') },
              { key: 'cost', label: 'Total', align: 'center', colTotal: v2on, render: (_, r) => fmt(r.cost) },
              // The two figures this tab exists to produce. Shown as a dash, never as zero
              // or infinity, where the site billed a month that has no shipment data.
              { key: 'per_ship', label: '₹ / Unit', align: 'center',
                render: (_, r) => (v2on && r.shipments > 0 && r.shipments < COST_RULES.data.minSiteUnits
                  ? <span title={`Under ${COST_RULES.data.minSiteUnits.toLocaleString('en-IN')} units in the period: the unit count is incomplete, so no per-unit rate is shown`} style={{ color: C.t3, fontStyle: 'italic' }}>units incomplete</span>
                  : (r.shipments > 0 ? money1(r.cost / r.shipments) : (v2on ? <span style={{ color: C.t3, fontStyle: 'italic' }}>units incomplete</span> : '—'))) },
              { key: 'per_kg', label: '₹ / kg', align: 'center',
                render: (_, r) => (v2on && !(r.shipments >= COST_RULES.data.minSiteUnits) ? <span style={{ color: C.t3, fontStyle: 'italic' }}>units incomplete</span> : (r.weight_kg > 0 ? fmtRate(r.cost / r.weight_kg, 2) : '—')) },
            ]}
            footer={v2on ? { key: `Total · ${fmtN(tpl.warehouses.length)} sites`, shipments: fmtN(totalShip), weight_kg: fmtN(Math.round(totalKg)) + ' kg', cost: fmt(t.cost), per_ship: perShip != null ? money1(perShip) : '—', per_kg: perKg != null ? fmtRate(perKg, 2) : '—' } : undefined}
            {...(v2on
              ? { topN: 10, viewAllTitle: '3PL facilities', viewAllNoun: 'facilities', viewAllSub: 'Warehousing spend per facility, sorted by spend', viewAllFile: '3pl_facilities' }
              : { search: true, searchKeys: ['key', 'pincode', 'location', 'partner'], searchPlaceholder: 'Find a facility, pincode or partner…', maxRows: 120, maxHeight: 420 })}
          />
          {tpl.warehouses.some(w => !(w.shipments > 0)) && (
            <div style={{ marginTop: 10, fontSize: 11, color: C.t3, lineHeight: 1.5 }}>
              A dash means the site billed a month with no matching shipment data in the
              tracking report, so there is no denominator to divide by. Those months still
              count in Total.
            </div>
          )}
        </Card></div>

        <SectionHdr title="Rate by Partner" note="₹ per unit, by partner"
          collapsed={secHid['tpl-rate']} onToggle={() => toggleSec('tpl-rate')} />
        <div style={{ marginTop: 14, display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(340px,1fr))',
          gap: 14, ...(secHid['tpl-rate'] ? { display: 'none' } : {}) }}>
          <Card title="Cost per unit by partner" note="partners with no matched volume are omitted">
            {v2on && <CostCallout pair lines={dd(tplRateLines(tplRateBySite))} />}
            <div style={{ height: 275 }}>
              <ResponsiveContainer width="100%" height="100%">
                {/* Horizontal bars: site names are words, not dates, and reading them along
                    a vertical axis beats rotating them under a column chart. */}
                <BarChart {...(v2on ? { barCategoryGap: 12 } : {})} data={tplRateBySite} layout="vertical"
                  margin={{ top: 4, right: 46, left: 4, bottom: 4 }}>
                  <BG id="gTplRate" horizontal />
                  <CartesianGrid stroke={VIZ.grid} horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: VIZ.muted }}
                    axisLine={false} tickLine={false} tickFormatter={v => '₹' + Math.round(v)} />
                  {/* 150px, not 84: partner names are long enough that the shorter track
                      clipped them mid-word ("areiq_HYD_item"). Truncation with an ellipsis
                      is deliberate over wrapping — a wrapped label pushes the bars apart
                      and the full name is in the tooltip. */}
                  <YAxis type="category" dataKey="key" width={150} interval={0}
                    tick={{ fontSize: 11, fill: C.t2 }} axisLine={false} tickLine={false}
                    tickFormatter={v => (String(v).length > 20 ? String(v).slice(0, 19) + '…' : v)} />
                  <Tooltip content={<ChartTooltip formatter={v => money1(v)} />} />
                  <Bar dataKey="per_ship" name="₹ / unit" fill={v2on ? BAR_ONE : 'url(#gTplRate)'} className={v2on ? 'bar-hv' : undefined} radius={[0, 4, 4, 0]} maxBarSize={26}>
                    <LabelList dataKey="per_ship" position="right"
                      formatter={v => money1(v)}
                      style={{ fontSize: 10.5, fill: C.t2, fontWeight: 600 }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card title="Spend vs volume" note="share of spend against share of units">
            {v2on && <CostCallout pair lines={dd(tplVolumeLines(tplShareBySite))} />}
            <div style={{ height: 275 }}>
              <ResponsiveContainer width="100%" height="100%">
                {/* Deliberately NOT a scatter plot: with six sites a labelled bar pair reads
                    faster and needs no legend-hunting to tell which dot is which site. Share
                    of spend against share of units — the gap between the two bars IS the
                    story, so they sit adjacent rather than stacked. */}
                <BarChart {...(v2on ? { barCategoryGap: 12 } : {})} data={tplShareBySite} margin={{ top: 8, right: 8, left: 4, bottom: 8 }}>
                  {/* Only the spend series takes the ramp. This chart is read by comparing
                      the two bars in each pair, so gradienting both would blur exactly the
                      distinction it exists to show. */}
                  <BG id="gTplSpend" />
                  <CartesianGrid stroke={VIZ.grid} vertical={false} />
                  {/* Angled ticks need room reserved once, via the axis `height`. Setting a
                      bottom margin as well double-counted it and left a dead band between
                      the bars and the legend. interval={0} stays: dropping labels would
                      leave bars no reader could identify. */}
                  <XAxis dataKey="key" tick={{ fontSize: 10, fill: VIZ.muted }}
                    axisLine={{ stroke: VIZ.axis }} tickLine={false} interval={0}
                    angle={-28} textAnchor="end" height={64}
                    tickFormatter={v => (String(v).length > 18 ? String(v).slice(0, 17) + '…' : v)} />
                  <YAxis tick={{ fontSize: 11, fill: VIZ.muted }} axisLine={false} tickLine={false}
                    tickFormatter={v => v + '%'} />
                  <Tooltip content={<ChartTooltip formatter={v => Number(v).toFixed(1) + '%'} />} />
                  <Legend {...chartLegendProps({ fontSize: 12 })} />
                  <Bar dataKey="cost_pct" name="% of spend" fill={v2on ? SERIES[0] : 'url(#gTplSpend)'} radius={[3, 3, 0, 0]} {...(v2on ? { maxBarSize: 34 } : {})} />
                  <Bar dataKey="ship_pct" name="% of units" fill={v2on ? SERIES[1] : S2.aqua} radius={[3, 3, 0, 0]} {...(v2on ? { maxBarSize: 34 } : {})} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>

        <SectionHdr title="Warehouse Trend" note="cost per unit by site, per billing month"
          collapsed={secHid['tpl-whtrend']} onToggle={() => toggleSec('tpl-whtrend')} />
        <div style={{ marginTop: 14, ...(secHid['tpl-whtrend'] ? { display: 'none' } : {}) }}><Card>
          {v2on && <CostCallout lines={dd(tplWhTrendLines(upTo(fullMonthsOnly(tplWhTrendCk, 'key'), 'key', selMonth), tplWhNames))} />}
          <div style={{ height: 300 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={tplWhTrend} margin={{ top: 12, right: 18, left: 6, bottom: 4 }}>
                <CartesianGrid stroke={VIZ.grid} vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: VIZ.muted }}
                  axisLine={{ stroke: VIZ.axis }} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: VIZ.muted }} axisLine={false} tickLine={false}
                  tickFormatter={v => '₹' + Math.round(v)} width={56} />
                <Tooltip content={<ChartTooltip formatter={v => money1(v)} />} />
                <Legend {...chartLegendProps({ fontSize: 12 })} />
                {/* connectNulls={false} so a month a site did not bill leaves a gap in its
                    line rather than drawing a straight segment across it, which would read
                    as a steady rate through a period with no data at all. */}
                {tplWhNames.map((w, i) => (
                  <Line key={w} type="monotone" dataKey={w} name={w} connectNulls
                    stroke={DRc[i % DRc.length]} strokeDasharray={v2on && i >= SERIES.length ? '5 3' : undefined} strokeWidth={2} dot={{ r: 2.5 }} />
                ))}
                {v2on && partialMonthAreas(tplWhTrend, { xKey: 'month', rawKey: 'key' })}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card></div>
      </>
      )
    })()
  } else {
    content = (
      <>

      {/* ── Cost overview: hero + 2 rows of 4 ── */}
      {v2on && (() => {
        const dl = heroDeltas.find(x => x.note === 'MoM')
        const legs = modeRows.filter(r => r.cost > 0)
        const legCol = m => COST_COLORS[m] || COST_COLORS.Reverse
        const cost = { rows: trendRows, series: [{ key: 'cost', label: 'Freight cost', color: COST_COLORS.b2c }], mode: 'bar', fmtVal: v => fmt(v), caption: 'B2C courier cost, per month' }
        // Invoice lines uploaded for a month the pricing run has not priced yet (api/logistics-cost.js health.unpriced_*): same note as FTL/PTL.
        const unpN = Number(agg.health?.unpriced_rows) || 0, unpCost = Number(agg.health?.unpriced_cost) || 0
        return (
          <>
            <CostHeadline
              eyebrow="B2C courier cost"
              value={fmt(agg.cost)}
              delta={dl && unpN === 0 ? { pct: dl.pct, up: dl.up, good: dl.good, note: 'vs previous month' } : null}
              note={unpN > 0 ? `${fmtN(unpN)} invoice lines (${fmt(unpCost)}) are uploaded but not priced yet. Figures update after pricing.` : null}
              context={[
                kpis.costPctValue != null ? `${kpis.costPctValue.toFixed(2)}% of GMV` : null,
                `${fmtN(kpis.shipments)} invoices`, `${fmtKg(kpis.chargedWt)} billed`, `${fmtN(reverseBurden.n)} return legs`,
              ].filter(Boolean).join(' · ')}
              boxTitle="Spend by leg" boxTotal={fmt(agg.cost)}
              parts={legs.map(r => ({ label: r.mode, value: r.cost, color: legCol(r.mode), text: `${fmt(r.cost)} · ${r.share.toFixed(0)}%` }))}
              chart={cost}
              kpis={[
                { id: 'avg', label: 'Cost per shipment', value: kpis.avgCost != null ? fmtUnit(kpis.avgCost) : '—', sub: 'freight ÷ invoices', chart: { rows: trendRows, series: [{ key: 'avgCost', label: 'Cost per shipment', color: COST_COLORS.b2c }], mode: 'line', fmtVal: v => fmtUnit(v), caption: 'Cost per shipment, per month' } },
                { id: 'cpk', label: 'Cost per kg', value: kpis.cpk != null ? fmtRate(kpis.cpk, 2) : '—', sub: `${fmtKg(kpis.chargedWt)} billed`, chart: { rows: trendRows, series: [{ key: 'cpk', label: 'Cost per kg', color: COST_COLORS.b2c }], mode: 'line', fmtVal: v => fmtUnit(v), caption: 'Cost per kg, per month' } },
                { id: 'sv', label: 'Shipment value', value: fmt(agg.shipValue), sub: 'goods shipped' },
                { id: 'sc', label: 'Surcharge % of freight', value: kpis.surchargePct != null ? kpis.surchargePct.toFixed(1) + '%' : '—', sub: `${fmt(agg.surcharge)} of ${fmt(agg.cost)} billed` },
                { id: 'wf', label: 'Wasted freight', value: fmt(reverseBurden.cost), sub: `${fmtN(reverseBurden.n)} legs · ${reverseBurden.pct.toFixed(1)}% of spend`, info: 'Reverse and RTO legs: cost with no sale against it.' },
              ]}
            />
            <CostSay title="What stands out" lines={dd([...legLines(modeRows, agg.cost), ...driftLines(driftRowsCk)].slice(0, COST_RULES.maxLines))} />
          </>
        )
      })()}
      {isMobile ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          {/* Sparklines read trendRows, not monthSeries. monthSeries carries only the
              selected billing period, so with the page defaulting to one month every
              sparkline had a single point and drew nothing — a 14-point trail is the whole
              purpose of the strip. trendRows spans every month and still honours the
              courier slicer. The VALUES beside them stay period-scoped: the number answers
              "this month", the line answers "and here is how it got there". */}
          {[
            { label: 'Total Logistics Cost', value: fmt(kpis.total), spark: trendRows.map(d => d.cost || 0) },
            { label: '% of Revenue', value: kpis.costPctValue != null ? kpis.costPctValue.toFixed(2) + '%' : '—', spark: trendRows.map(d => d.pctGmv || 0), invertColor: true },
            { label: 'Total Invoices', value: fmtBig(kpis.shipments), spark: trendRows.map(d => d.shipments || 0) },
            { label: 'Billed Weight', value: fmtKg(kpis.chargedWt), spark: trendRows.map(d => d.wt || 0), invertColor: true },
            { label: 'Total Shipment Value', value: fmt(agg.shipValue), spark: trendRows.map(d => d.cost || 0) },
            { label: 'Cost per Kg', value: kpis.cpk != null ? fmtRate(kpis.cpk, 2) : '—', spark: trendRows.map(d => d.cpk || 0), invertColor: true },
            { label: 'Avg Cost / Shipment', value: fmtUnit(kpis.avgCost), spark: trendRows.map(d => d.avgCost || 0), invertColor: true },
            { label: 'Surcharge %', value: kpis.surchargePct.toFixed(2) + '%', spark: trendRows.map(d => d.cpk || 0), invertColor: true },
            // All-time, unlike the rest of this strip — lc_billing_summary has no month
            // column. The label carries the caveat since these compact tiles have no sub-line.
            { label: 'Should Have Paid (all periods)', value: fmt(agg.dtOurs), spark: trendRows.map(d => d.cost || 0) },
            { label: 'Actually Billed (all periods)', value: fmt(agg.dtInvoiced), spark: trendRows.map(d => d.cost || 0), accent: C.red.tx },
            ...(!isMobile ? [{ label: 'Wasted Freight', value: fmt(reverseBurden.cost), spark: trendRows.map(d => d.cost || 0), accent: C.red.tx, invertColor: true }] : []),
          ].map(m => {
            const pts = m.spark.slice(-14)
            const min = Math.min(...pts), max = Math.max(...pts)
            const range = max - min || 1
            const W = 44, H = 22
            const points = pts.map((v, i) => {
              const x = pts.length === 1 ? W/2 : (i/(pts.length-1))*W
              const y = H - ((v-min)/range)*H
              return `${x.toFixed(1)},${y.toFixed(1)}`
            }).join(' ')
            const last2 = pts.slice(-2)
            const isUp = last2.length === 2 ? last2[1] >= last2[0] : null
            const lineColor = isUp === null ? C.acc : m.invertColor ? (isUp ? '#E53935' : C.acc) : (isUp ? C.acc : '#E53935')
            return (
              <div key={m.label} style={{ background: '#fff', border: `1px solid ${C.border}`, borderRadius: 12, padding: '0 14px', display: 'flex', alignItems: 'center', height: 45, gap: 0 }}>
                <div style={{ flex: 1, fontSize: 13, fontWeight: 700, color: C.t2, letterSpacing: '.03em', textTransform: 'uppercase' }}>{m.label}</div>
                {pts.length > 1
                  ? <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ overflow: 'visible', flexShrink: 0 }}>
                      <polyline points={points} fill="none" stroke={lineColor} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
                      <circle cx={points.split(' ').pop().split(',')[0]} cy={points.split(' ').pop().split(',')[1]} r="2.5" fill={lineColor} />
                    </svg>
                  : <div style={{ width: W, flexShrink: 0 }} />
                }
                <div style={{ width: 90, fontSize: 15, fontWeight: 800, color: m.accent || C.t1, lineHeight: 1.1, textAlign: 'right', paddingLeft: 8, whiteSpace: 'nowrap' }}>{m.value}</div>
              </div>
            )
          })}
        </div>
      ) : (
      <div className={v2on ? 'xgc-old' : undefined} style={{ display: 'grid', gridTemplateColumns: '2.2fr 5fr', gap: 18, alignItems: 'stretch' }}>
        <Hero
          label="Total Logistics Cost"
          value={fmt(kpis.total)}
          deltas={heroDeltas}
          sub={heroSub}
        >
          {/* trendRows, not monthSeries: monthSeries holds only the selected billing
              period, so at the one-month default this gate was false and the hero's trend
              vanished entirely rather than drawing flat. The big number stays scoped to the
              month; the shape behind it is the run-up to that month. */}
          {trendRows.length > 1 && (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendRows} margin={{ top: 6, right: 0, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="lcHero" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={S2.blue} stopOpacity={0.22} />
                    <stop offset="95%" stopColor={S2.blue} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="month" hide />
                <Area type="monotone" dataKey="cost" name="Freight cost" stroke={S2.blue}
                  strokeWidth={2} fill="url(#lcHero)" dot={false} />
                <Tooltip content={<ChartTooltip formatter={v => fmt(v)} />} />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </Hero>

        {/* gridTemplateRows was 'repeat(2, 1fr)' for exactly eight tiles. Three were
            removed above, so a fixed two-row track would stretch five tiles over a row and
            a half of dead space. Auto rows let the five flow as 4 + 1. */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14, alignItems: 'stretch' }}>
          <Tile label="Total Shipment Value" value={fmt(agg.shipValue)}
            sub="goods shipped" />
          <Tile label="Cost per Kg" value={kpis.cpk != null ? fmtRate(kpis.cpk, 2) : '—'}
            sub={`${fmtKg(kpis.chargedWt)} billed`} />
          <Tile label="Avg Cost / Shipment" value={kpis.avgCost != null ? fmtUnit(kpis.avgCost) : '—'}
            sub="freight ÷ invoices" />
          <Tile label="Surcharge % of Freight" value={kpis.surchargePct != null ? kpis.surchargePct.toFixed(1) + '%' : '—'}
            sub={`${fmt(agg.surcharge)} of ${fmt(agg.cost)} billed`} />
          {/* Should Have Paid / Actually Billed / Weight Disputes removed on request
              (Oct 2026), with the Recoverable section. agg.dtOurs, agg.dtInvoiced and
              kpis.overbilledPct are all still computed, so these are restorable as-is.
          <Tile label="Should Have Paid" value={fmt(agg.dtOurs)}
            sub="card × our weight · all periods" />
          <Tile label="Actually Billed" value={fmt(agg.dtInvoiced)}
            sub={`${fmt(Math.max(agg.dtInvoiced - agg.dtOurs, 0))} over card · all periods`}
            accent={C.red.tx} /> */}
          <Tile label="Wasted Freight (Returns)" value={fmt(reverseBurden.cost)}
            sub={`${fmtN(reverseBurden.n)} legs · ${reverseBurden.pct.toFixed(1)}% of spend`}
            accent={C.red.tx} />
          {/* <Tile label="Weight Disputes"
            value={kpis.overbilledPct != null ? kpis.overbilledPct.toFixed(1) + '%' : '—'}
            sub={`${fmtN(agg.overbilledRows)} of ${fmtN(kpis.shipments)} shipments`} /> */}
        </div>
      </div>
      )}

      {/* ── Trend ── */}
      {/* ONE chart carrying all four measures. Total spend is a BAR on the left axis
          (₹ Cr, a monthly stock); avg/shipment and ₹/kg are LINES on the right axis
          (₹ per unit). The two axes are unavoidable here — ₹1.6 Cr and ₹34 cannot share a
          scale — but they are legible because bar-vs-line already separates the encodings,
          so nothing has to be read against the wrong axis. Shipment count is not a fourth
          series: it lives in the tooltip and the table, since a count is not rupees.

          UNFILTERED BY DESIGN — reads trendAll, not the slicer-scoped monthSeries. "Is our
          freight bill rising" must not change when someone filters to one courier. */}
      <SectionHdr title="Monthly Trend"
        note={`${trendWindow.length} of ${trendRows.length} period${trendRows.length === 1 ? '' : 's'}`} collapsed={secHid['trend']} onToggle={() => toggleSec('trend')} />
      <Card style={{ ...(secHid['trend'] ? { display: 'none' } : {}), ...(isMobile ? { paddingLeft: 8 } : {}) }} title={isMobile ? <span style={{ fontSize: 15 }}>Freight spend and unit cost</span> : "Freight spend and unit cost"}
        note={(isMobile || v2on) ? "" : "bars = total spend (left axis) · lines = cost per unit (right axis)"}
        action={
          // Range applies to THIS chart only. Options above the available history are
          // disabled rather than hidden, so the reader can see how much data exists.
          isMobile ? (
            <select value={trendMonths} onChange={e => setTrendMonths(Number(e.target.value))}
              style={{ fontSize: 11, fontWeight: 600, padding: '3px 8px', borderRadius: 6, fontFamily: 'var(--font)', border: `1.5px solid ${C.acm}`, background: '#fff', color: C.t1, cursor: 'pointer' }}>
              {[{ n: 1, l: '1M' }, { n: 3, l: '3M' }, { n: 6, l: '6M' }, { n: 999, l: 'All' }].map(o => (
                <option key={o.l} value={o.n}>{o.l}</option>
              ))}
            </select>
          ) : (
          <div style={{ display: 'flex', gap: 4 }}>
            {[{ n: 1, l: '1M' }, { n: 3, l: '3M' }, { n: 6, l: '6M' }, { n: 999, l: 'All' }].map(o => {
              const on = trendMonths === o.n
              const short = o.n !== 999 && !on && o.n > trendRows.length
                && trendRows.length <= Math.max(...[1, 3, 6].filter(v => v < o.n))
              return (
                <button key={o.l} onClick={() => setTrendMonths(o.n)} disabled={short}
                  title={short ? `only ${trendRows.length} periods uploaded` : undefined}
                  style={{
                    fontSize: 11, fontWeight: on ? 700 : 500, padding: '4px 10px',
                    borderRadius: 6, fontFamily: 'var(--font)',
                    border: `1.5px solid ${on ? C.acm : C.border2}`,
                    background: on ? C.acl : C.card,
                    color: short ? C.t3 : C.t1,
                    cursor: short ? 'default' : 'pointer', opacity: short ? 0.45 : 1,
                  }}>
                  {o.l}
                </button>
              )
            })}
          </div>
          )
        }>
        {v2on && <CostCallout lines={dd(trendLines(upTo(fullMonthsOnly(trendRows, 'raw'), 'raw', selMonth, trendWindow.length)))} />}
        <div style={{ height: 200, marginTop: isMobile ? 20 : 0 }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart {...(v2on ? { barCategoryGap: 12 } : {})} data={trendChartRows} margin={{ top: 12, right: isMobile ? -28 : 14, left: isMobile ? -4 : 4, bottom: 4 }}>
              {/* Same accent ramp as the Overview trend — both bars carry period magnitude
                  with a rate line in front, so they get the same treatment. Its own id: two
                  SVG gradients sharing one id would resolve to whichever mounted last. */}
              <BG id="ftlTotalBar" />
              <CartesianGrid stroke={VIZ.grid} vertical={false} />
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: VIZ.muted }}
                axisLine={{ stroke: VIZ.axis }} tickLine={false} />
              <YAxis yAxisId="spend" tick={{ fontSize: 11, fill: VIZ.muted }}
                axisLine={false} tickLine={false} tickFormatter={v => fmt(v)} />
              <YAxis yAxisId="unit" orientation="right" tick={{ fontSize: 11, fill: VIZ.muted }}
                axisLine={false} tickLine={false} tickFormatter={v => fmtUnit(v)} />
              <Tooltip cursor={{ fill: 'rgba(0,0,0,.04)' }}
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null
                  const r = payload[0].payload
                  if (r.cost == null) return <div style={{ background: C.card, border: `1px solid ${C.border2}`, borderRadius: 9, padding: '9px 11px', boxShadow: '0 6px 20px rgba(0,0,0,.12)', fontSize: 11.5, color: C.t2 }}><b style={{ color: C.t1 }}>{label}</b> · no invoices for this selection</div>
                  return (
                    <div style={{ background: C.card, border: `1px solid ${C.border2}`, borderRadius: 9, padding: '9px 11px', boxShadow: '0 6px 20px rgba(0,0,0,.12)' }}>
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: C.t1, marginBottom: 5 }}>{label}</div>
                      <div style={{ fontSize: 15, fontWeight: 800, color: C.t1 }}>{fmt(r.cost)}</div>
                      <div style={{ fontSize: 11, color: C.t3, marginTop: 3 }}>
                        {fmtN(r.shipments)} shipments · {fmtKg(r.wt)} billed
                      </div>
                      <div style={{ fontSize: 11.5, color: C.acm, marginTop: 5, fontWeight: 600 }}>
                        {r.avgCost != null ? fmtUnit(r.avgCost) : '—'} / shipment
                      </div>
                      <div style={{ fontSize: 11.5, color: v2on ? LINE_TWO : S2.aqua, fontWeight: 600 }}>
                        {r.cpk != null ? fmtRate(r.cpk, 2) : '—'} / kg
                      </div>
                    </div>
                  )
                }} />
              <Legend {...chartLegendProps({ fontSize: 12 })} />
              <Bar yAxisId="spend" dataKey="cost" name="Total freight spend"
                fill={v2on ? TOTAL_NEUTRAL : 'url(#ftlTotalBar)'} radius={[4, 4, 0, 0]} maxBarSize={v2on ? 34 : 64} />
              <Line connectNulls yAxisId="unit" type="monotone" dataKey="avgCost" name="Avg / shipment"
                stroke={(v2on ? SERIES[0] : C.acm)} strokeWidth={2.5}
                dot={{ r: 3.5, fill: (v2on ? SERIES[0] : C.acm), stroke: VIZ.surface, strokeWidth: 2 }}
                activeDot={{ r: 6, fill: (v2on ? SERIES[0] : C.acm), stroke: VIZ.surface, strokeWidth: 2 }} />
              <Line connectNulls yAxisId="unit" type="monotone" dataKey="cpk" name="Cost per kg"
                stroke={v2on ? LINE_TWO : S2.aqua} strokeWidth={2.5}
                dot={{ r: 3.5, fill: v2on ? LINE_TWO : S2.aqua, stroke: VIZ.surface, strokeWidth: 2 }}
                activeDot={{ r: 6, fill: v2on ? LINE_TWO : S2.aqua, stroke: VIZ.surface, strokeWidth: 2 }} />
              {v2on && partialMonthAreas(trendChartRows.filter(r => r.cost != null), { xKey: 'month', rawKey: 'raw', yAxisId: 'spend' })}
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {/* Table twin — the real rupees, counts and weights behind the chart. */}
        <div style={{ marginTop: 12 }}>
          {isMobile ? (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse', tableLayout: 'fixed', width: 'max-content', minWidth: '100%', fontSize: 11 }}>
                <thead>
                  <tr style={{ background: C.acl, borderBottom: `1px solid ${C.border}` }}>
                    <th style={{ position: 'sticky', left: 0, background: C.acl, zIndex: 2, padding: '10px 12px', textAlign: 'left', fontWeight: 700, color: C.t2, whiteSpace: 'nowrap', fontSize: 10, minWidth: 72 }}>PERIOD</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, whiteSpace: 'nowrap', fontSize: 10, minWidth: 88 }}>FREIGHT COST</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, whiteSpace: 'nowrap', fontSize: 10, minWidth: 88 }}>SHIPMENTS</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, whiteSpace: 'nowrap', fontSize: 10, minWidth: 88 }}>AVG COST/SHIP</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, whiteSpace: 'nowrap', fontSize: 10, minWidth: 88 }}>COST/KG</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, whiteSpace: 'nowrap', fontSize: 10, minWidth: 88 }}>BILLED WT</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, whiteSpace: 'nowrap', fontSize: 10, minWidth: 88 }}>% GMV</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, whiteSpace: 'nowrap', fontSize: 10, minWidth: 88 }}>CLAIMABLE</th>
                  </tr>
                </thead>
                <tbody>
                  {trendWindow.map((r, i) => (
                    <tr key={r.month} style={{ borderBottom: `1px solid ${C.border}`, background: i % 2 === 0 ? C.card : C.bg }}>
                      <td style={{ position: 'sticky', left: 0, background: i % 2 === 0 ? C.card : C.bg, zIndex: 1, padding: '8px 12px', fontWeight: 600, color: C.t1, whiteSpace: 'nowrap' }}>{r.month}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmt(r.cost)}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmtN(r.shipments)}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmtUnit(r.avgCost)}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmtRate(r.cpk, 2)}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmtKg(r.wt)}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{r.pctGmv != null ? r.pctGmv.toFixed(2) + '%' : '—'}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center' }}>{r.claim > 0 ? <span style={{ color: C.red.tx, fontWeight: 700 }}>{fmt(r.claim)}</span> : <span style={{ color: C.t3 }}>—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
          <DataTable
            columns={[
              { key: 'month', label: 'Period' },
              { key: 'cost', label: 'Freight cost', align: 'center', colTotal: v2on, render: (_, r) => fmt(r.cost) },
              { key: 'shipments', label: 'Shipments', align: 'center', render: (_, r) => fmtN(r.shipments) },
              { key: 'avgCost', label: v2on ? 'Avg ₹ / shpmt' : 'Avg Cost / Shipment', title: 'Average cost per shipment', align: 'center', render: (_, r) => fmtUnit(r.avgCost) },
              { key: 'cpk', label: 'Cost / kg', align: 'center', render: (_, r) => fmtRate(r.cpk, 2) },
              { key: 'wt', label: 'Billed wt', align: 'center', render: (_, r) => fmtKg(r.wt) },
              { key: 'pctGmv', label: '% of GMV', align: 'center', render: (_, r) => (
                r.pctGmv != null ? r.pctGmv.toFixed(2) + '%' : '—'
              ) },
              // Share of the VISIBLE window, not of all time: the window is user-selectable
              // (3/6/12 months), and a share of a total the table does not show would never
              // sum to 100 and would silently change meaning with the range buttons.
              { key: 'shareSpend', label: 'Share of Spend', align: 'center', render: (_, r) => {
                const tot = trendWindow.reduce((a, x) => a + (Number(x.cost) || 0), 0)
                return tot > 0 ? ((Number(r.cost) || 0) / tot * 100).toFixed(1) + '%' : '—'
              } },
            ]}
            rows={trendWindow}
          />
          )}
        </div>
      </Card>
      {/* ── By courier ── */}
      {/* The overbilled-% column here is the per-partner breakdown of the headline figure
          in Billing Accuracy above. Prepaid vs COD follows it, since the COD premium is
          read per courier once the partner table has set the context. */}
      <SectionHdr title="By Courier Partner"
        note={courierRows.length === 1 ? 'one partner in the ledger so far' : `${courierRows.length} partners`} collapsed={secHid['courier']} onToggle={() => toggleSec('courier')} />
      <Card style={secHid['courier'] ? { display: 'none' } : undefined}>
        {v2on && <CostCallout lines={dd(courierLines(courierRows))} />}
        {isMobile ? (
          <div style={{ overflowX: 'auto', marginLeft: -8, marginRight: -8, WebkitOverflowScrolling: 'touch' }}>
            <table style={{ borderCollapse: 'collapse', tableLayout: 'fixed', width: 'max-content', minWidth: '100%', fontSize: 11.5 }}>
              <thead>
                <tr style={{ background: C.acl, borderBottom: `1px solid ${C.border2}` }}>
                  <th style={{ position: 'sticky', left: 0, background: C.acl, zIndex: 2, padding: '10px 12px', textAlign: 'left', fontWeight: 800, color: C.t1, width: 90, whiteSpace: 'nowrap', borderRight: `1px solid ${C.border}` }}>Courier</th>
                  <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 800, color: C.t1, width: 62, whiteSpace: 'nowrap' }}>Shipments</th>
                  <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 800, color: C.t1, width: 62, whiteSpace: 'nowrap' }}>Cost</th>
                  <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 800, color: C.t1, width: 62, whiteSpace: 'nowrap' }}>Avg/Ship</th>
                  <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 800, color: C.t1, width: 58, whiteSpace: 'nowrap' }}>Cost/kg</th>
                  <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 800, color: C.t1, width: 68, whiteSpace: 'nowrap' }}>% Wrong Wt</th>
                  <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 800, color: C.t1, width: 65, whiteSpace: 'nowrap' }}>Claimable</th>
                </tr>
              </thead>
              <tbody>
                {courierRows.map((r, i) => (
                  <tr key={r.courier} style={{ borderBottom: i < courierRows.length - 1 ? `1px solid ${C.border2}` : 'none', background: i % 2 === 0 ? 'transparent' : 'rgba(0,0,0,0.02)' }}>
                    <td style={{ position: 'sticky', left: 0, background: C.card, zIndex: 1, padding: '8px 12px', fontWeight: 700, color: C.t1, whiteSpace: 'nowrap', borderRight: `1px solid ${C.border}` }}><CourierCell name={r.courier} /></td>
                    <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmtBig(r.shipments)}</td>
                    <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmt(r.cost)}</td>
                    <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmtUnit(r.avgCost)}</td>
                    <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{r.cpk != null ? fmtRate(r.cpk, 2) : '—'}</td>
                    <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                      <span style={{ color: r.overPct > 40 ? C.red.tx : C.t1, fontWeight: r.overPct > 40 ? 700 : undefined }}>{r.overPct.toFixed(1)}%</span>
                    </td>
                    <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                      {r.claimRs > 0 ? <span style={{ color: C.red.tx, fontWeight: 700 }}>{fmt(r.claimRs)}</span> : <span style={{ color: C.t3 }}>—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
        <DataTable
          columns={[
            { key: 'courier', label: 'Courier', render: v => <CourierCell name={v} /> },
            { key: 'shipments', label: 'Shipments', align: 'center', render: (_, r) => fmtN(r.shipments) },
            { key: 'cost', label: 'Cost', align: 'center', colTotal: v2on, render: (_, r) => fmt(r.cost) },
            { key: 'avgCost', label: v2on ? 'Avg ₹ / shpmt' : 'Avg Cost / Shipment', title: 'Average cost per shipment', align: 'center', render: (_, r) => fmtUnit(r.avgCost) },
            { key: 'cpk', label: 'Cost / kg', align: 'center', render: (_, r) => (r.cpk != null ? fmtRate(r.cpk, 2) : '—') },
            // Replaces the old single '% Wrong Weight'. That column counted mis-weighed
            // shipments without saying which WAY, so a courier we under-declare to looked
            // identical to one over-billing us. Split by direction, Ekart (10.7% over /
            // 32.9% under) reads as a catalogue-data problem while Shadowfax (30.4% / 0.7%)
            // reads as a billing one — same headline number, two different conversations.
            { key: 'overPct', label: 'Over Wt', align: 'center', render: (_, r) => (
              <span style={{ color: r.overPct > 25 ? C.red.tx : undefined, fontWeight: r.overPct > 25 ? 700 : 400 }}>
                {fmtN(r.overN)} <span style={{ fontWeight: 400, color: C.t3 }}>({r.overPct.toFixed(1)}%)</span>
              </span>
            ) },
            { key: 'underPct', label: 'Under Wt', align: 'center', render: (_, r) => (
              <span style={{ color: C.t2 }}>
                {fmtN(r.underN)} <span style={{ color: C.t3 }}>({r.underPct.toFixed(1)}%)</span>
              </span>
            ) },
            // Share of spend across the partners listed here, so the column sums to 100%
            // and stays consistent when a sidebar filter narrows the set. ShareBar is the
            // same treatment the FTL/PTL transporter and vehicle tables use, so a share
            // reads identically wherever it appears.
            { key: 'shareSpend', label: 'Share of Spend', align: 'center', render: (_, r) => {
              const tot = courierRows.reduce((a, x) => a + (Number(x.cost) || 0), 0)
              if (!(tot > 0)) return '—'
              const pct = (Number(r.cost) || 0) / tot * 100
              return <ShareBar pct={pct}>{pct.toFixed(1) + '%'}</ShareBar>
            } },
          ]}
          rows={courierRows}
          footer={v2on ? { courier: `Total · ${courierRows.length} couriers`, shipments: fmtN(agg.n), cost: fmt(agg.cost), avgCost: fmtUnit((agg.n ? agg.cost / agg.n : 0)), cpk: kpis?.cpk != null ? fmtRate(kpis.cpk, 2) : '—', overPct: `${fmtN(courierRows.reduce((s, r) => s + (r.overN || 0), 0))} (${(agg.n ? courierRows.reduce((s, r) => s + (r.overN || 0), 0) / agg.n * 100 : 0).toFixed(1)}%)`, underPct: `${fmtN(courierRows.reduce((s, r) => s + (r.underN || 0), 0))} (${(agg.n ? courierRows.reduce((s, r) => s + (r.underN || 0), 0) / agg.n * 100 : 0).toFixed(1)}%)`, shareSpend: '100%' } : undefined}
        />
        )}
        {courierRows.length === 1 && (
          <div style={{ fontSize: 11.5, color: C.t3, marginTop: 8 }}>
            Courier-vs-courier comparison unlocks once bills from other partners are uploaded.
          </div>
        )}
      </Card>

      {/* ── Weight slab cost analysis ── */}
      {/* Replaces the Prepaid-vs-COD donuts, which restated a KPI tile. Cost per billable
          slab answers something nothing else on the page did: where the money sits by weight,
          and which slabs carry the overbilling. Slab is the courier's charged weight rounded
          how they bill it — 0.5 kg floor, then up to the next whole kg. */}
      <div style={{ marginTop: 14 , ...(secHid['courier'] ? { display: 'none' } : {}) }}>
        <Card title="Weight slab detail"
          note={isMobile ? "" : "spend, unit cost and leg split per billable slab"}
          action={v2on ? undefined :
            <input
              value={slabSearch} onChange={e => setSlabSearch(e.target.value)}
              placeholder="Find a weight slab…"
              style={{ fontSize: 11.5, padding: '4px 8px', borderRadius: 7, border: `1px solid ${C.border2}`, background: C.bg, color: C.t1, outline: 'none', width: isMobile ? 100 : 160 }}
            />
          }>
          {v2on && <CostCallout lines={dd(slabDetailLines(slabRows))} />}
          {isMobile ? (
            <>
              <div style={{ overflowX: 'auto', overflowY: 'auto', paddingRight: 10, maxHeight: 320, marginLeft: -8, marginRight: -8, WebkitOverflowScrolling: 'touch' }}>
                <table style={{ borderCollapse: 'collapse', tableLayout: 'fixed', width: 'max-content', minWidth: '100%', fontSize: 11.5 }}>
                  <thead>
                    <tr style={{ background: C.acl, borderBottom: `1px solid ${C.border2}` }}>
                      <th style={{ position: 'sticky', top: 0, left: 0, background: C.card, zIndex: 3, padding: '10px 12px', textAlign: 'left', fontWeight: 800, color: C.t1, width: 60, whiteSpace: 'nowrap', borderRight: `1px solid ${C.border}`, borderBottom: `1px solid ${C.border2}` }}>Wt Slab</th>
                      <th style={{ position: 'sticky', top: 0, background: C.card, padding: '10px 12px', textAlign: 'center', fontWeight: 800, color: C.t1, width: 72, whiteSpace: 'nowrap', borderBottom: `1px solid ${C.border2}` }}>Shipments</th>
                      <th style={{ position: 'sticky', top: 0, background: C.card, padding: '10px 12px', textAlign: 'center', fontWeight: 800, color: C.t1, width: 72, whiteSpace: 'nowrap', borderBottom: `1px solid ${C.border2}` }}>Cost</th>
                      <th style={{ position: 'sticky', top: 0, background: C.card, padding: '10px 12px', textAlign: 'center', fontWeight: 800, color: C.t1, width: 72, whiteSpace: 'nowrap', borderBottom: `1px solid ${C.border2}` }}>Avg/Ship</th>
                      <th style={{ position: 'sticky', top: 0, background: C.card, padding: '10px 12px', textAlign: 'center', fontWeight: 800, color: C.t1, width: 66, whiteSpace: 'nowrap', borderBottom: `1px solid ${C.border2}` }}>Cost/kg</th>
                      <th style={{ position: 'sticky', top: 0, background: C.card, padding: '10px 12px', textAlign: 'center', fontWeight: 800, color: C.t1, width: 66, whiteSpace: 'nowrap', borderBottom: `1px solid ${C.border2}` }}>Forward</th>
                      <th style={{ position: 'sticky', top: 0, background: C.card, padding: '10px 12px', textAlign: 'center', fontWeight: 800, color: C.t1, width: 66, whiteSpace: 'nowrap', borderBottom: `1px solid ${C.border2}` }}>Reverse</th>
                      <th style={{ position: 'sticky', top: 0, background: C.card, padding: '10px 12px', textAlign: 'center', fontWeight: 800, color: C.t1, width: 58, whiteSpace: 'nowrap', borderBottom: `1px solid ${C.border2}` }}>RTO</th>
                    </tr>
                  </thead>
                  <tbody>
                    {slabRows.filter(r => {
                      const q = slabSearch.trim().toLowerCase()
                      const label = `${r.slab} kg`.toLowerCase()
                      return q === '' || label === q || (label.startsWith(q) && !q.includes('kg'))
                    }).map((r, i, arr) => (
                      <tr key={r.slab} style={{ borderBottom: i < arr.length - 1 ? `1px solid ${C.border2}` : 'none', background: i % 2 === 0 ? 'transparent' : 'rgba(0,0,0,0.02)' }}>
                        <td style={{ position: 'sticky', left: 0, background: C.card, zIndex: 1, padding: '8px 12px', fontWeight: 700, color: C.t1, whiteSpace: 'nowrap', borderRight: `1px solid ${C.border}` }}>{r.slab} kg</td>
                        <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmtBig(r.n)}</td>
                        <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmt(r.cost)}</td>
                        <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmtUnit(r.avgCost)}</td>
                        <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmtRate(r.cpk, 1)}</td>
                        <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{r.fwdAvg ? fmtUnit(r.fwdAvg) : '—'}</td>
                        <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{r.revAvg ? fmtUnit(r.revAvg) : '—'}</td>
                        <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{r.rtoAvg ? fmtUnit(r.rtoAvg) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
          <DataTable
            columns={[
              { key: 'slab', label: 'Weight Slab', render: (_, r) => (
                <span style={{ fontWeight: 700 }}>{r.slab} kg</span>
              ) },
              { key: 'n', label: 'Shipments', align: 'center', render: (_, r) => fmtN(r.n) },
              { key: 'cost', label: 'Total Spend', align: 'center', colTotal: v2on, render: (_, r) => fmt(r.cost) },
              { key: 'avgCost', label: v2on ? 'Avg ₹ / shpmt' : 'Avg Cost / Shipment', title: 'Average cost per shipment', align: 'center', render: (_, r) => fmtUnit(r.avgCost) },
              { key: 'cpk', label: 'Cost / kg', align: 'center', render: (_, r) => fmtRate(r.cpk, 1) },
              { key: 'fwdAvg', label: 'Forward', align: 'center', render: (_, r) => (r.fwdAvg ? fmtUnit(r.fwdAvg) : '—') },
              { key: 'revAvg', label: 'Reverse', align: 'center', render: (_, r) => (r.revAvg ? fmtUnit(r.revAvg) : '—') },
              { key: 'rtoAvg', label: 'RTO', align: 'center', render: (_, r) => (r.rtoAvg ? fmtUnit(r.rtoAvg) : '—') },
              // Share of the spend this table accounts for. Fills the dead space the
              // numeric columns left, and answers a question the table could not: the
              // 0.5/1/2 kg slabs are together ~42% of all freight spend, which no
              // per-slab figure reveals.
              //
              // Chosen over Claimable (populated on only 28 of 142 slabs, so it would be
              // 80% em-dashes) and over the average weight gap (well populated, but
              // negative values invite "why?" and need a legend this table has no room
              // for). ShareBar is what the zone table below already uses for the same
              // idea, so the two read consistently.
              { key: 'share', label: 'Share of Spend', align: 'center', render: (_, r) => (
                <ShareBar pct={r.share}>{r.share.toFixed(1) + '%'}</ShareBar>
              ) },
            ]}
            rows={slabSearch.trim() ? slabRows.filter(r => String(r.slab ?? '').toLowerCase().includes(slabSearch.trim().toLowerCase())) : slabRows}
            {...(v2on ? { topN: 10, viewAllTitle: 'Weight slab detail', viewAllNoun: 'weight slabs', viewAllSub: 'Spend, unit cost and leg split per billable slab, sorted by spend', viewAllFile: 'b2c_weight_slabs' } : { maxRows: 200, maxHeight: 420 })}
            footer={v2on ? { slab: `Total · ${slabRows.length} slabs`, n: fmtN(slabRows.reduce((s, r) => s + r.n, 0)), cost: fmt(slabRows.reduce((s, r) => s + r.cost, 0)), avgCost: fmtUnit(slabRows.reduce((s, r) => s + r.n, 0) ? slabRows.reduce((s, r) => s + r.cost, 0) / slabRows.reduce((s, r) => s + r.n, 0) : 0), share: '100%' } : undefined}
          />
          )}
        </Card>

      {/* ── Recoverable, split by cause ── */}
      </div>

      {/* ── Zone + mode ── */}
      <SectionHdr title="Where The Money Goes" collapsed={secHid['money']} onToggle={() => toggleSec('money')} />
      <div style={{ display: 'grid', gridTemplateColumns: v2on ? 'minmax(0,1fr)' : 'repeat(auto-fit,minmax(330px,1fr))', gap: 14 , ...(secHid['money'] ? { display: 'none' } : {}) }}>
        <Card title="Cost by zone" style={v2on ? { gridArea: '1 / 1', ...(zlView !== 'zone' ? { visibility: 'hidden', pointerEvents: 'none' } : {}) } : undefined}
          note={zoneSub ? `${zoneSub} · ${zoneRowsShown.length} zones` : ''}
          action={(zoneSubOptions.length || v2on) ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {v2on && <ZoneLegSwitch value={zlView} onChange={setZlView} />}
              {zoneSubOptions.length ? <SearchSelect label="All sub-categories" options={zoneSubOptions}
                value={zoneSub || null} anchored
                onChange={v => setZoneSub(v || '')} /> : null}
            </div>
          ) : null}>
          <ZW {...(v2on ? { className: 'xgc-zl' } : {})}>
          {v2on && <CostCallout pair lines={dd(zoneLines(zoneRowsShown))} />}
          <ZW {...(v2on ? { className: 'xgc-zl-l' } : {})}>
          <div style={{ height: 200 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart {...(v2on ? { barCategoryGap: 12 } : {})} data={zoneRowsShown} margin={{ top: v2on ? 20 : 10, right: isMobile ? 10 : 12, left: isMobile ? -14 : 4, bottom: 4 }}>
                <CartesianGrid stroke={VIZ.grid} vertical={false} />
                <XAxis dataKey="zone" tickFormatter={z => `Zone ${z}`} tick={{ fontSize: 11, fill: VIZ.muted }} axisLine={{ stroke: VIZ.axis }} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: VIZ.muted }} axisLine={false} tickLine={false}
                  tickFormatter={v => fmt(v)}
                  {...(v2on ? (() => { const tk = niceTicks(Math.max(1, ...zoneRowsShown.map(z => z.cost))); return { ticks: tk, domain: [0, tk[tk.length - 1]] } })() : {})} />
                <Tooltip cursor={{ fill: 'rgba(11,11,11,0.04)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null
                    const r = payload[0].payload
                    return (
                      <div style={{ background: C.card, border: `1px solid ${C.border2}`, borderRadius: 9, padding: '9px 11px', boxShadow: '0 6px 20px rgba(0,0,0,.12)' }}>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: C.t1, marginBottom: 5 }}>Zone {r.zone}</div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: C.t1 }}>{fmt(r.cost)}</div>
                        <div style={{ fontSize: 11, color: C.t2, marginTop: 3 }}>
                          {r.share.toFixed(1)}% of total freight
                        </div>
                        <div style={{ fontSize: 11, color: C.t3, marginTop: 2 }}>
                          {fmtN(r.shipments)} shipments · {fmtUnit(r.avgCost)} per shipment
                        </div>
                      </div>
                    )
                  }} />
                <Bar dataKey="cost" name="Cost" className={v2on ? 'bar-hv' : undefined} radius={[4, 4, 0, 0]} maxBarSize={v2on ? 34 : 44}
                  onClick={d => d?.zone && ZONES.includes(d.zone) && toggleIn('zones', d.zone)}
                  style={{ cursor: 'pointer' }}>
                  {zoneRowsShown.map(r => (
                    <Cell key={r.zone} fill={v2on ? BAR_ONE : zoneColor(r.zone, zoneOrder)}
                      opacity={filters.zones.length && !filters.zones.includes(r.zone) ? 0.35 : 1} />
                  ))}
                  {v2on && <LabelList dataKey="cost" position="top" formatter={v => fmt(v)} style={{ fontSize: 10.5, fill: '#18221d', fontWeight: 600 }} />}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          {!isMobile && <div style={{ fontSize: 10.5, color: VIZ.muted, marginTop: -2, marginBottom: 6 }}>Click a bar to filter by zone</div>}
          </ZW>
          <ZW {...(v2on ? { className: 'xgc-zl-r' } : {})}>
          {isMobile ? (
            <div style={{ overflowX: 'auto', marginTop: 8, marginLeft: -8, marginRight: -8 }}>
              <table style={{ borderCollapse: 'collapse', tableLayout: 'fixed', fontSize: 11, width: '100%' }}>
                <thead>
                  <tr style={{ background: C.acl, borderBottom: `1px solid ${C.border}` }}>
                    <th style={{ position: 'sticky', left: 0, background: C.acl, zIndex: 2, padding: '10px 12px', textAlign: 'left', fontWeight: 700, color: C.t2, whiteSpace: 'nowrap', fontSize: 10, minWidth: 58 }}>ZONE</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, whiteSpace: 'nowrap', fontSize: 10, minWidth: 70 }}>SHIPMENTS</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, whiteSpace: 'nowrap', fontSize: 10, minWidth: 70 }}>AVG COST/SHIP</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, whiteSpace: 'nowrap', fontSize: 10, minWidth: 70 }}>COST/KG</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, whiteSpace: 'nowrap', fontSize: 10, minWidth: 55 }}>SHARE</th>
                  </tr>
                </thead>
                <tbody>
                  {zoneRowsShown.map((r, i) => (
                    <tr key={r.zone} style={{ borderBottom: `1px solid ${C.border}`, background: i % 2 === 0 ? C.card : C.bg }}>
                      <td style={{ position: 'sticky', left: 0, background: i % 2 === 0 ? C.card : C.bg, zIndex: 1, padding: '8px 12px', fontWeight: 600, color: C.t1, whiteSpace: 'nowrap' }}>Zone {r.zone}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmtBig(r.shipments)}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmtUnit(r.avgCost)}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{r.cpk != null ? fmtRate(r.cpk, 2) : '—'}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{r.share.toFixed(1) + '%'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
          <DataTable
            columns={[
              { key: 'zone', label: 'Zone', render: v => `Zone ${v}` },
              { key: 'shipments', label: 'Shipments', align: 'center', render: (_, r) => fmtN(r.shipments) },
              { key: 'avgCost', label: v2on ? 'Avg ₹ / shpmt' : 'Avg Cost / Shipment', title: 'Average cost per shipment', align: 'center', render: (_, r) => fmtUnit(r.avgCost) },
              { key: 'cpk', label: 'Cost / kg', align: 'center', render: (_, r) => (r.cpk != null ? fmtRate(r.cpk, 2) : '—') },
              { key: 'share', label: 'Share', align: 'center', render: (_, r) => <ShareBar pct={r.share}>{r.share.toFixed(1) + '%'}</ShareBar> },
            ]}
            rows={zoneRowsShown}
            footer={v2on ? { zone: 'Total', shipments: fmtN(zoneRowsShown.reduce((s, r) => s + r.shipments, 0)), avgCost: fmtUnit(zoneRowsShown.reduce((s, r) => s + r.shipments, 0) ? zoneRowsShown.reduce((s, r) => s + r.cost, 0) / zoneRowsShown.reduce((s, r) => s + r.shipments, 0) : 0), cpk: !zoneSub && kpis?.cpk != null ? fmtRate(kpis.cpk, 2) : '—', share: '100%' } : undefined}
          />
          )}
          </ZW>
          </ZW>
        </Card>

        {/* Part-to-whole is valid here: the three legs are mutually exclusive and sum to
            100% of freight spend, and three slices is well inside the ~6 slice limit.
            Rendered as a donut with direct labels because Forward takes 316° of arc
            while Reverse (28°) and RTO (15°) are thin wedges — the labels carry the
            comparison that the angles cannot. RVP and DTO are folded into Reverse
            upstream in api/logistics-cost.js; RTO is its own leg. */}
        <Card style={{ display: 'flex', flexDirection: 'column', ...(v2on ? { gridArea: '1 / 1', ...(zlView !== 'leg' ? { visibility: 'hidden', pointerEvents: 'none' } : {}) } : {}) }} title="Cost by leg" note={isMobile ? "" : "RVP and DTO count as reverse · RTO shown separately — both are cost with no revenue"}
          action={v2on ? <ZoneLegSwitch value={zlView} onChange={setZlView} /> : undefined}>
          <ZW {...(v2on ? { className: 'xgc-zl' } : {})}>
          {v2on && <CostCallout pair lines={dd(legLines(modeRows, agg.cost))} />}
          <ZW {...(v2on ? { className: 'xgc-zl-l' } : {})}>
          {isMobile ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
              <div style={{ width: 150, height: 150, flexShrink: 0 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart margin={{ top: 4, right: 4, left: 4, bottom: 4 }}>
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null
                        const r = payload[0].payload
                        return (
                          <div style={{ background: C.card, border: `1px solid ${C.border2}`, borderRadius: 9, padding: '9px 11px', boxShadow: '0 6px 20px rgba(0,0,0,.12)' }}>
                            <div style={{ fontSize: 13, fontWeight: 800, color: C.t1 }}>{fmt(r.cost)}</div>
                            <div style={{ fontSize: 11, color: C.t3, marginTop: 2 }}>{r.share.toFixed(1)}% of spend</div>
                          </div>
                        )
                      }} />
                    <Pie data={modeRows} dataKey="cost" nameKey="mode" cx="50%" cy="50%"
                      innerRadius={38} outerRadius={62} paddingAngle={2}
                      stroke={VIZ.surface} strokeWidth={2}
                      onClick={d => d?.mode && toggleIn('modes', d.mode)}
                      style={{ cursor: 'pointer' }} label={false} labelLine={false}>
                      {modeRows.map(r => (
                        <Cell key={r.mode} fill={MD[r.mode] || VIZ.muted}
                          opacity={filters.modes.length && !filters.modes.includes(r.mode) ? 0.35 : 1} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginLeft: 'auto' }}>
                {modeRows.map(r => (
                  <div key={r.mode} style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                    <span style={{ width: 10, height: 10, borderRadius: '50%', background: MD[r.mode] || VIZ.muted, flexShrink: 0 }} />
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: C.t1, lineHeight: 1.2 }}>{r.mode} <span style={{ fontWeight: 400, color: C.t3 }}>{r.share.toFixed(1)}%</span></div>
                      <div style={{ fontSize: 11, color: C.t3 }}>{fmt(r.cost)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div style={{ flex: 1, minHeight: 200 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart margin={{ top: 8, right: 8, left: 8, bottom: 8 }}>
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null
                      const r = payload[0].payload
                      return (
                        <div style={{ background: C.card, border: `1px solid ${C.border2}`, borderRadius: 9, padding: '9px 11px', boxShadow: '0 6px 20px rgba(0,0,0,.12)' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 4 }}>
                            <span style={{ width: 9, height: 9, borderRadius: 2, background: MD[r.mode] || VIZ.muted, flexShrink: 0 }} />
                            <span style={{ fontSize: 11.5, fontWeight: 700, color: C.t1 }}>{r.mode}</span>
                          </div>
                          <div style={{ fontSize: 15, fontWeight: 800, color: C.t1 }}>{fmt(r.cost)}</div>
                          <div style={{ fontSize: 11, color: C.t3, marginTop: 3 }}>
                            {fmtN(r.shipments)} shipments · {fmtUnit(r.avgCost)} avg · {r.share.toFixed(1)}% of spend
                          </div>
                        </div>
                      )
                    }} />
                  <Pie
                    data={modeRows}
                    dataKey="cost"
                    nameKey="mode"
                    cx="50%" cy="50%"
                    innerRadius={52} outerRadius={88}
                    paddingAngle={2}
                    stroke={VIZ.surface} strokeWidth={2}
                    onClick={d => d?.mode && toggleIn('modes', d.mode)}
                    style={{ cursor: 'pointer' }}
                    label={({ mode, share, x, y, textAnchor }) => (
                      <text x={x} y={y} textAnchor={textAnchor} dominantBaseline="central"
                        fontSize={11} fontWeight={700} fill={C.t2}>
                        {`${mode} ${share.toFixed(1)}%`}
                      </text>
                    )}
                    labelLine={{ stroke: VIZ.axis, strokeWidth: 1 }}
                  >
                    {modeRows.map(r => (
                      <Cell key={r.mode} fill={MD[r.mode] || VIZ.muted}
                        opacity={filters.modes.length && !filters.modes.includes(r.mode) ? 0.35 : 1} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
          {!isMobile && <div style={{ fontSize: 10.5, color: VIZ.muted, marginTop: -2, marginBottom: 6 }}>Click a slice to filter by leg</div>}
          </ZW>
          <ZW {...(v2on ? { className: 'xgc-zl-r' } : {})}>
          {isMobile ? (
            <div style={{ overflowX: 'auto', marginLeft: -8, marginRight: -8, WebkitOverflowScrolling: 'touch' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed', fontSize: 11.5 }}>
                <thead>
                  <tr style={{ background: C.acl, borderBottom: `1px solid ${C.border2}` }}>
                    <th style={{ position: 'sticky', left: 0, background: C.acl, zIndex: 2, padding: '10px 12px', textAlign: 'left', fontWeight: 700, color: C.t2, minWidth: 80, whiteSpace: 'nowrap', borderRight: `1px solid ${C.border}` }}>Mode</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, minWidth: 80, whiteSpace: 'nowrap' }}>Shipments</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, minWidth: 80, whiteSpace: 'nowrap' }}>Cost</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, minWidth: 90, whiteSpace: 'nowrap' }}>Avg/Ship</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, minWidth: 60, whiteSpace: 'nowrap' }}>Share</th>
                  </tr>
                </thead>
                <tbody>
                  {modeRows.map((r, i) => (
                    <tr key={r.mode} style={{ borderBottom: i < modeRows.length - 1 ? `1px solid ${C.border2}` : 'none', background: i % 2 === 0 ? 'transparent' : 'rgba(0,0,0,0.02)' }}>
                      <td style={{ position: 'sticky', left: 0, background: C.card, zIndex: 1, padding: '8px 12px', fontWeight: 600, color: C.t1, whiteSpace: 'nowrap', borderRight: `1px solid ${C.border}` }}>{r.mode}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmtBig(r.shipments)}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmt(r.cost)}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmtUnit(r.avgCost)}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{r.share.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
          <DataTable
            columns={[
              { key: 'mode', label: 'Mode' },
              { key: 'shipments', label: 'Shipments', align: 'center', render: (_, r) => fmtN(r.shipments) },
              { key: 'cost', label: 'Cost', align: 'center', colTotal: v2on, render: (_, r) => fmt(r.cost) },
              { key: 'avgCost', label: v2on ? 'Avg ₹ / shpmt' : 'Avg Cost / Shipment', title: 'Average cost per shipment', align: 'center', render: (_, r) => fmtUnit(r.avgCost) },
              { key: 'share', label: 'Share', align: 'center', render: (_, r) => <ShareBar pct={r.share}>{r.share.toFixed(1) + '%'}</ShareBar> },
            ]}
            rows={modeRows}
            footer={v2on ? { mode: 'Total', shipments: fmtN(modeRows.reduce((s, r) => s + r.shipments, 0)), cost: fmt(modeRows.reduce((s, r) => s + r.cost, 0)), avgCost: fmtUnit(modeRows.reduce((s, r) => s + r.shipments, 0) ? modeRows.reduce((s, r) => s + r.cost, 0) / modeRows.reduce((s, r) => s + r.shipments, 0) : 0), share: '100%' } : undefined}
          />
          )}
          </ZW>
          </ZW>
        </Card>
      </div>

      {/* ── Weight slab + service type ── */}
      <SectionHdr title="Rate Card Exposure" note={isMobile ? "" : "cost behaviour across billing slabs"} collapsed={secHid['ratecard']} onToggle={() => toggleSec('ratecard')} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(330px,1fr))', gap: 14 , ...(secHid['ratecard'] ? { display: 'none' } : {}) }}>
        {/* ONE chart, ONE axis, grouped bars.
            The two series are avg cost PER SHIPMENT and cost PER KG — both are
            per-shipment rupee figures on the same order of magnitude (₹44–₹415 and
            ₹20–₹89), so a single ₹ axis carries them honestly with no second scale.
            Total spend is deliberately NOT a series here: at ₹1.4 Cr it would render
            ₹/kg at 0.0006% of the axis, i.e. invisible. Spend lives in the table
            below and in the tooltip, where its own scale does it justice. */}
        <Card style={{ display: 'flex', flexDirection: 'column' }} title={isMobile ? "Cost Efficiency Across Weight Slabs" : "Cost per shipment vs cost per kg, by weight slab"}
          note={isMobile ? "" : "both in ₹ on one axis — heavier slabs cost more per parcel but less per kg"}>
          {v2on && <CostCallout pair lines={dd(slabLines(slabRows, kpis?.cpk))} />}
          <div className="xgc-multi" style={{ flex: 1, minHeight: v2on ? 260 : 200 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart {...(v2on ? { barCategoryGap: 12 } : {})} data={bandRows} margin={isMobile ? { top: 12, right: 10, left: -24, bottom: 4 } : { top: 12, right: 12, left: 4, bottom: 4 }} barGap={4}>
                <CartesianGrid stroke={VIZ.grid} vertical={false} />
                <XAxis dataKey="band" tick={{ fontSize: 11, fill: VIZ.muted }} axisLine={{ stroke: VIZ.axis }} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: VIZ.muted }} axisLine={false} tickLine={false}
                  tickFormatter={v => fmtUnit(v)}
                  {...(v2on ? (() => { const tk = niceTicks(Math.max(1, ...bandRows.map(z => Math.max(z.avgCost || 0, z.cpk || 0)))); return { ticks: tk, domain: [0, tk[tk.length - 1]] } })() : {})} />
                <Tooltip cursor={{ fill: 'rgba(11,11,11,0.04)' }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null
                    const r = payload[0].payload
                    return (
                      <div style={{ background: C.card, border: `1px solid ${C.border2}`, borderRadius: 9, padding: '9px 11px', boxShadow: '0 6px 20px rgba(0,0,0,.12)' }}>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: C.t1, marginBottom: 6 }}>{label}</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <span style={{ width: 9, height: 9, borderRadius: 2, background: S2.blue, flexShrink: 0 }} />
                          <span style={{ fontSize: 13, fontWeight: 800, color: C.t1 }}>{fmtUnit(r.avgCost)}</span>
                          <span style={{ fontSize: 11, color: C.t3 }}>per shipment</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginTop: 3 }}>
                          <span style={{ width: 9, height: 9, borderRadius: 2, background: S2.orange, flexShrink: 0 }} />
                          <span style={{ fontSize: 13, fontWeight: 800, color: C.t1 }}>{r.cpk != null ? fmtRate(r.cpk, 2) : '—'}</span>
                          <span style={{ fontSize: 11, color: C.t3 }}>per kg</span>
                        </div>
                        <div style={{ fontSize: 11, color: C.t3, marginTop: 5, paddingTop: 5, borderTop: `1px solid ${C.border}` }}>
                          {fmt(r.cost)} total · {fmtN(r.shipments)} shipments · {r.share.toFixed(1)}% of spend
                        </div>
                      </div>
                    )
                  }} />
                <Legend {...chartLegendProps({ fontSize: 12 })} />
                <Bar dataKey="avgCost" name="Avg ₹ / shipment" fill={v2on ? SERIES[0] : S2.blue} radius={[4, 4, 0, 0]} maxBarSize={30} />
                <Bar dataKey="cpk" name="Cost / kg" fill={v2on ? SERIES[1] : S2.orange} radius={[4, 4, 0, 0]} maxBarSize={30} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {isMobile ? (
            <div style={{ overflowX: 'auto', marginLeft: -8, marginRight: -8, WebkitOverflowScrolling: 'touch' }}>
              <table style={{ borderCollapse: 'collapse', tableLayout: 'fixed', width: 'max-content', minWidth: '100%', fontSize: 11.5 }}>
                <thead>
                  <tr style={{ background: C.acl, borderBottom: `1px solid ${C.border2}` }}>
                    <th style={{ position: 'sticky', left: 0, background: C.acl, zIndex: 2, padding: '10px 12px', textAlign: 'left', fontWeight: 700, color: C.t2, width: 72, whiteSpace: 'nowrap', borderRight: `1px solid ${C.border}` }}>Slab</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, width: 72, whiteSpace: 'nowrap' }}>Shipments</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, width: 72, whiteSpace: 'nowrap' }}>Cost</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, width: 58, whiteSpace: 'nowrap' }}>Share</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, width: 80, whiteSpace: 'nowrap' }}>Avg/Ship</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, width: 68, whiteSpace: 'nowrap' }}>Cost/kg</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, width: 72, whiteSpace: 'nowrap' }}>Overbilled</th>
                  </tr>
                </thead>
                <tbody>
                  {bandRows.map((r, i) => (
                    <tr key={r.band} style={{ borderBottom: i < bandRows.length - 1 ? `1px solid ${C.border2}` : 'none', background: i % 2 === 0 ? 'transparent' : 'rgba(0,0,0,0.02)' }}>
                      <td style={{ position: 'sticky', left: 0, background: C.card, zIndex: 1, padding: '8px 12px', fontWeight: 600, color: C.t1, whiteSpace: 'nowrap', borderRight: `1px solid ${C.border}` }}>{r.band}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmtBig(r.shipments)}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmt(r.cost)}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{r.share.toFixed(1)}%</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmtUnit(r.avgCost)}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{r.cpk != null ? fmtRate(r.cpk, 2) : '—'}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{r.overPct.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
          <DataTable
            columns={[
              { key: 'band', label: 'Slab' },
              { key: 'shipments', label: 'Shipments', align: 'center', render: (_, r) => fmtN(r.shipments) },
              { key: 'cost', label: isMobile ? 'Cost' : 'Total Cost', align: 'center', colTotal: v2on, render: (_, r) => fmt(r.cost) },
              { key: 'share', label: 'Share', align: 'center', render: (_, r) => <ShareBar pct={r.share}>{r.share.toFixed(1) + '%'}</ShareBar> },
              { key: 'avgCost', label: v2on ? 'Avg ₹ / shpmt' : 'Avg Cost / Shipment', title: 'Average cost per shipment', align: 'center', render: (_, r) => fmtUnit(r.avgCost) },
              { key: 'cpk', label: 'Cost / kg', align: 'center', render: (_, r) => (r.cpk != null ? fmtRate(r.cpk, 2) : '—') },
              { key: 'overPct', label: 'Overbilled', align: 'center', render: (_, r) => r.overPct.toFixed(1) + '%' },
            ]}
            rows={bandRows}
            {...(v2on ? { topN: 10, viewAllTitle: 'Slab bands', viewAllNoun: 'bands', viewAllFile: 'b2c_slab_bands' } : { maxHeight: 220 })}
            footer={v2on ? { band: 'Total', shipments: fmtN(bandRows.reduce((s, r) => s + r.shipments, 0)), cost: fmt(bandRows.reduce((s, r) => s + r.cost, 0)), avgCost: fmtUnit(bandRows.reduce((s, r) => s + r.shipments, 0) ? bandRows.reduce((s, r) => s + r.cost, 0) / bandRows.reduce((s, r) => s + r.shipments, 0) : 0), share: '100%' } : undefined}
          />
          )}
        </Card>

        {/* Note corrected: the old text claimed "express/NDD carries a premium over
            surface", which the data contradicts — NDD averages ₹59/shipment against
            Surface at ₹118, because NDD carries lighter parcels. The premium shows up
            per KG, not per shipment. */}
        {/* "By service type" removed. It listed 11 raw account_type values including
            "Surface" and "SURFACE" as separate rows — the same service split by casing,
            which made the table read as a data dump rather than analysis. Its useful
            content (₹/kg by tier) is already covered by the weight-slab chart beside it.
            Replaced with rate drift, which answers a question nobody could ask before:
            is any courier quietly raising its effective rate? */}
        {/* Same flex column + flex:1 chart as the weight-slab card beside it, so the two
            charts in this row share a baseline. With a fixed height the ten-courier legend
            wrapped to two lines and pushed this chart down relative to its neighbour. */}
        <Card style={{ display: 'flex', flexDirection: 'column' }} title="Effective rate drift by courier"
          note={isMobile ? "" : "₹/kg per month — a rising line is a rate increase, not a heavier mix"}>
          {v2on && <CostCallout pair lines={dd(driftLines(driftRowsCk))} />}
          <div style={{ flex: 1, minHeight: 200 }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart {...(v2on ? { barCategoryGap: 12 } : {})} data={driftSeries} margin={isMobile ? { top: 12, right: 16, left: -24, bottom: 4 } : { top: 12, right: 44, left: 4, bottom: 4 }}>
                <CartesianGrid stroke={VIZ.grid} vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: VIZ.muted }} axisLine={{ stroke: VIZ.axis }} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: VIZ.muted }} axisLine={false} tickLine={false}
                  tickFormatter={v => fmtUnit(v)} />
                {/* sortByValue: ten lines cross over each other month to month, so listing
                    them in series order forced the reader to match name to line by colour.
                    Sorted high-to-low, the rows mirror the lines' vertical order at the
                    hovered month — the top row is the top line.
                    wrapperStyle zIndex: the tooltip overlaps the legend and the table below
                    and has to paint over both. */}
                <Tooltip cursor={{ stroke: VIZ.axis, strokeWidth: 1 }}
                  wrapperStyle={{ zIndex: 60 }}
                  content={<ChartTooltip sortByValue maxHeight={240}
                    formatter={v => fmtRate(num(v), 2) + ' / kg'} />} />
                {/* Ten courier names have to fit one row, so this legend runs smaller and
                    tighter than the shared default: 9.5px with a 7px icon and reduced
                    item spacing. At the standard 11px/10px it wrapped, and the band is a
                    fixed-height reservation, so the second row was clipped with
                    "Urbanbolt" orphaned below the card. */}
                <Legend {...chartLegendProps({ fontSize: 11, iconSize: 7, height: 24 })}
                  iconType="plainline"
                  wrapperStyle={{ fontSize: 9.5, paddingTop: 2, lineHeight: 1.2 }}
                  wrapperClassName="drift-legend"
                  {...(v2on ? { onMouseEnter: e => setHoverDrift(e?.dataKey ?? null), onMouseLeave: () => setHoverDrift(null) } : {})} />
                {/* New layout: the 5 couriers with the most spend (driftCouriers is sorted by spend) take palette colours, the rest are light grey. */}
                {driftCouriers.map((c, i) => {
                  const top = v2on ? i < 5 : true
                  const dim = v2on && hoverDrift != null && hoverDrift !== c
                  return (
                    <Line connectNulls key={c} type="monotone" dataKey={c} name={c}
                      stroke={v2on ? (top ? SERIES[i] : SERIES[5]) : DRc[i % DRc.length]} strokeWidth={v2on && hoverDrift === c ? 3 : 2}
                      strokeOpacity={dim ? 0.18 : undefined} dot={dim ? { r: 2.5, fillOpacity: 0.18, strokeOpacity: 0.18 } : { r: 2.5 }} connectNulls />
                  )
                })}
                {v2on && partialMonthAreas(driftSeries, { xKey: 'month', rawKey: 'raw' })}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          {isMobile ? (
            <div style={{ overflowX: 'auto', marginLeft: -8, marginRight: -8, WebkitOverflowScrolling: 'touch' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed', fontSize: 11 }}>
                <thead>
                  <tr style={{ background: C.acl, borderBottom: `1px solid ${C.border2}` }}>
                    <th style={{ position: 'sticky', left: 0, background: C.acl, zIndex: 2, padding: '10px 12px', textAlign: 'left', fontWeight: 800, color: C.t1, width: '28%', whiteSpace: 'nowrap' }}>Courier</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 800, color: C.t1, width: '18%', whiteSpace: 'nowrap' }}>First</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 800, color: C.t1, width: '18%', whiteSpace: 'nowrap' }}>Latest</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 800, color: C.t1, width: '18%', whiteSpace: 'nowrap' }}>Drift</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 800, color: C.t1, width: '18%', whiteSpace: 'nowrap' }}>Months</th>
                  </tr>
                </thead>
                <tbody>
                  {driftRows.map((r, i) => (
                    <tr key={r.courier} style={{ borderBottom: i < driftRows.length - 1 ? `1px solid ${C.border2}` : 'none', background: i % 2 === 0 ? 'transparent' : 'rgba(0,0,0,0.02)' }}>
                      <td style={{ position: 'sticky', left: 0, background: i % 2 === 0 ? C.card : 'rgba(0,0,0,0.02)', zIndex: 1, padding: '8px 12px', fontWeight: 700, color: C.t1, whiteSpace: 'nowrap' }}><CourierCell name={r.courier} /></td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmtRate(r.first, 2)}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmtUnit(r.last)}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                        {r.months < 2 ? <span style={{ color: C.t3 }}>—</span>
                          : <span style={{ color: r.drift > 5 ? C.red.tx : r.drift < -5 ? C.green.tx : C.t1, fontWeight: Math.abs(r.drift) > 5 ? 700 : undefined }}>
                              {(r.drift >= 0 ? '+' : '') + r.drift.toFixed(1) + '%'}
                            </span>}
                      </td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmtN(r.months)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
          <DataTable
            columns={[
              { key: 'courier', label: 'Courier', render: v => <CourierCell name={v} size={14} /> },
              { key: 'first', label: 'First', align: 'center', render: (_, r) => fmtRate(r.first, 2) },
              { key: 'last', label: 'Latest', align: 'center', render: (_, r) => fmtUnit(r.last) },
              { key: 'drift', label: 'Drift', align: 'center', render: (_, r) => (
                r.months < 2 ? <span style={{ color: C.t3 }}>—</span>
                  : <span style={{ color: r.drift > 5 ? C.red.tx : r.drift < -5 ? C.green.tx : undefined, fontWeight: Math.abs(r.drift) > 5 ? 700 : undefined }}>
                      {(r.drift >= 0 ? '+' : '') + r.drift.toFixed(1) + '%'}
                    </span>
              ) },
              { key: 'months', label: 'Months', align: 'center', render: (_, r) => fmtN(r.months) },
            ]}
            rows={driftRows}
            {...(v2on ? { topN: 10, viewAllTitle: 'Rate drift by courier', viewAllNoun: 'couriers', viewAllFile: 'b2c_rate_drift' } : { maxHeight: 220 })}
          />
          )}
          {/* Caption removed at the user's request — it was costing two lines of height
              and pushing this card past its neighbour. The rule it described still holds:
              the TABLE's drift figures exclude months under 500 shipments (the floor is in
              the rate-drift query), while the chart reads trendAll and plots every month a
              courier billed. Currently that only differs on Bluedart B2B's July and
              August, whose rates sit in line with its other months. */}
        </Card>
      </div>

      {/* Weight overbilling only — the courier charged for weight we did not ship, the one
          dispute backed by our own declared figures rather than by a card inferred from
          their invoices. Rate variance sits beside it as a diagnostic, never summed in. */}
      {/* HIDDEN on request (Oct 2026). The section is switched off at the render guard
          rather than deleted: recoverRows/recoverTotals/courierSpendRows and every SQL
          column behind them stay live and correct, so nothing else on the page shifts and
          restoring this is a one-word change (RECOVERABLE_VISIBLE -> true).
          Note courierSpendRows also feeds the Overview carrier cards' claimable column,
          which is why none of the derivation was removed. */}
      {RECOVERABLE_VISIBLE && recoverRows.length > 0 && (
        <>
          <SectionHdr title="Recoverable"
            note={`${fmt(recoverTotals.infl)} claimable on weight across ${recoverRows.length} partners · ${fmt(recoverTotals.unexp)} rate variance shown separately, not invoiceable`} collapsed={secHid['recover']} onToggle={() => toggleSec('recover')} />

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(360px,1fr))', gap: 14 , ...(secHid['recover'] ? { display: 'none' } : {}) }}>
            <Card style={{ display: 'flex', flexDirection: 'column' }} title="Spend and claim by courier"
              note={v2on ? "" : "bars = total spend (left axis) · line = claim as % of that courier's spend (right axis)"}>
              {v2on && <CostCallout pair lines={dd(recoverLines(recoverRows, recoverTotals))} />}
              <div style={{ flex: 1, minHeight: 200 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart {...(v2on ? { barCategoryGap: 12 } : {})} data={courierSpendRows} margin={{ top: 10, right: 14, left: 4, bottom: 4 }}>
                    <CartesianGrid stroke={VIZ.grid} vertical={false} />
                    <XAxis dataKey="courier" tick={{ fontSize: 9.5, fill: VIZ.muted }}
                      axisLine={{ stroke: VIZ.axis }} tickLine={false} interval={0}
                      angle={-25} textAnchor="end" height={52} />
                    <YAxis yAxisId="spend" tick={{ fontSize: 11, fill: VIZ.muted }}
                      axisLine={false} tickLine={false} tickFormatter={v => fmt(v)} />
                    {/* Second axis is unavoidable: spend spans ₹1.5 L to ₹4.29 Cr while the
                        claim rate spans 0-8%. Bar-vs-line separates the encodings so neither
                        is read against the wrong scale. */}
                    <YAxis yAxisId="pct" orientation="right" tick={{ fontSize: 11, fill: VIZ.muted }}
                      axisLine={false} tickLine={false} tickFormatter={v => v.toFixed(0) + '%'} />
                    <Tooltip cursor={{ fill: 'rgba(11,11,11,0.04)' }}
                      content={({ active, payload, label }) => {
                        if (!active || !payload?.length) return null
                        const r = payload[0].payload
                        return (
                          <div style={{ background: C.card, border: `1px solid ${C.border2}`, borderRadius: 9, padding: '9px 11px', boxShadow: '0 6px 20px rgba(0,0,0,.12)' }}>
                            <div style={{ fontSize: 11.5, fontWeight: 700, color: C.t1, marginBottom: 5 }}>{label}</div>
                            <div style={{ fontSize: 15, fontWeight: 800, color: C.t1 }}>{fmt(r.spend)}</div>
                            <div style={{ fontSize: 11, color: C.t3, marginTop: 3 }}>total spend</div>
                            <div style={{ fontSize: 11.5, color: C.red.tx, marginTop: 5, fontWeight: 600 }}>
                              {fmt(r.claim)} claimable · {r.claimPct.toFixed(2)}% of their spend
                            </div>
                          </div>
                        )
                      }} />
                    <Legend {...chartLegendProps({ fontSize: 12 })} />
                    <Bar yAxisId="spend" dataKey="spend" name="Total spend" fill={v2on ? TOTAL_NEUTRAL : S2.blue}
                      fillOpacity={v2on ? 1 : 0.82} radius={[4, 4, 0, 0]} maxBarSize={v2on ? 34 : 38} />
                    <Line connectNulls yAxisId="pct" type="monotone" dataKey="claimPct" name="Claim % of spend"
                      stroke={(v2on ? S2.blue : S2.orange)} strokeWidth={2.5}
                      dot={{ r: 3.5, fill: (v2on ? S2.blue : S2.orange), stroke: VIZ.surface, strokeWidth: 2 }}
                      activeDot={{ r: 6, fill: (v2on ? S2.blue : S2.orange), stroke: VIZ.surface, strokeWidth: 2 }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card title="Escalation priority"
              note="what each courier over-billed, and how concentrated it is">
              {v2on && <CostCallout pair lines={dd(recoverLines(recoverRows, recoverTotals))} />}
              <DataTable
                columns={[
                  { key: 'courier', label: 'Courier', render: v => <CourierCell name={v} /> },
                  // Renamed from 'Total Claim': it is the over-billed amount, and saying so
                  // removes the guesswork about what the number represents.
                  { key: 'recInfl', label: 'Claimable (Weight)', align: 'center', render: (_, r) => (
                    <span style={{ fontWeight: 700, color: C.red.tx }}>{fmt(r.recInfl)}</span>
                  ) },
                  // Rate variance kept visible but plainly separate: it is measured against
                  // the courier own derived card, so it flags inconsistency, not a claim.
                  { key: 'recUnexp', label: 'Rate Variance', align: 'center', render: (_, r) => (
                    <span style={{ color: C.t2 }}>{r.recUnexp > 0 ? fmt(r.recUnexp) : '—'}</span>
                  ) },
                  // How many shipments it sits on, out of how many we could price. Without
                  // this the per-shipment figure has no visible denominator.
                  { key: 'disputedN', label: 'Shipments Affected', align: 'center', render: (_, r) => (
                    <span>
                      {fmtN(r.disputedN)}
                      <span style={{ fontSize: 10.5, color: C.t3 }}> of {fmtN(r.shipments)}</span>
                    </span>
                  ) },
                  { key: 'recPerShipment', label: 'Avg per Affected', align: 'center', render: (_, r) => (
                    <span style={{ color: C.t2 }}>{fmtUnit(r.recPerShipment)}</span>
                  ) },
                  // Intensity: over-billing as a share of what we pay that courier. Ranks by
                  // how wrong the billing is rather than by partner size.
                  { key: 'recPctFreight', label: '% of Their Bill', align: 'center', render: (_, r) => (
                    <span style={{ color: r.recPctFreight > 12 ? C.red.tx : undefined, fontWeight: r.recPctFreight > 12 ? 700 : undefined }}>
                      {r.recPctFreight.toFixed(1)}%
                    </span>
                  ) },
                ]}
                rows={recoverRows}
              />
            </Card>
          </div>
        </>
      )}

      {/* ── Cost by product ── */}
      <SectionHdr title="Cost by Product"
        note={isMobile ? "" : "category → sub-category, per shipment by leg. RTO is the return leg only"} collapsed={secHid['product']} onToggle={() => toggleSec('product')} />
      <div style={secHid['product'] ? { display: 'none' } : undefined}>
        {/* The note names any active slicer this table cannot honour. byProduct is rebuilt
            from subCube, which carries month, zone and leg but not courier, payment,
            service type or billing status — saying so is better than showing an unfiltered
            figure under a filtered header, which is the bug this table already had once. */}
        <Card title="Category detail"
          note={isMobile ? "" : (productUnfiltered.length
            ? `not filtered by ${productUnfiltered.join(', ')}`
            : "click a category to open its sub-categories")}
          action={
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <input value={subQuery} onChange={e => setSubQuery(e.target.value)}
                placeholder={isMobile ? "Search…" : "Find a category or sub-category…"}
                style={{
                  fontFamily: 'var(--font)', fontSize: 11.5, padding: '5px 10px',
                  width: isMobile ? 100 : 220,
                  borderRadius: 7, border: `1.5px solid ${subQuery.trim() ? C.acm : C.border2}`,
                  background: subQuery.trim() ? C.acl : C.card, color: C.t1, outline: 'none',
                }} />
              {subQuery.trim() && (
                <button onClick={() => setSubQuery('')}
                  style={{ border: 'none', background: 'none', color: C.t3, cursor: 'pointer', fontSize: 11, textDecoration: 'underline', padding: 0, fontFamily: 'var(--font)', whiteSpace: 'nowrap' }}>clear</button>
              )}
            </div>
          }>
          {(() => {
            // New layout: first 10 categories (with any that are expanded) in the card, every category in the View all window (expand rows keep working there)
            const catCost = rsTotalCol((productRowsV2 || []).map(r => r.cost)) // totals in Cr / L / K, one unit for the column (categories, sub-categories and Total)
            const capCats = (rows, limited) => { if (!limited) return rows; let n = 0; const out = []; for (const r of rows) { if (!r.isSub) { n += 1; if (n > 10) break } out.push(r) } return out }
            const tbl = limited => (
            <DataTable
              columns={[
                // Left-aligned so the indented sub-category names still read as a hierarchy.
                { key: 'label', label: isMobile ? 'Category' : 'Category / Sub-category', width: isMobile ? 129 : undefined, sticky: isMobile ? true : undefined, render: (_, r) => (
                  isMobile && r.isSub ? null :
                  r.isSub
                    ? <span onClick={e => { e.stopPropagation(); setCatTooltip(r.label) }} style={{ paddingLeft: 16, color: VIZ.muted, display: 'block', maxWidth: isMobile ? 129 : undefined, overflow: isMobile ? 'hidden' : 'visible', textOverflow: isMobile ? 'ellipsis' : 'unset', whiteSpace: isMobile ? 'nowrap' : 'normal' }}>{r.label}</span>
                    : <span style={{ fontWeight: 700, cursor: 'pointer', display: 'block', maxWidth: isMobile ? 129 : undefined, overflow: isMobile ? 'hidden' : 'visible', textOverflow: isMobile ? 'ellipsis' : 'unset', whiteSpace: isMobile ? 'nowrap' : 'normal' }}
                        onClick={() => toggleCat(r.label)}>
                        {!isMobile && <span style={{ display: 'inline-block', width: 12, color: VIZ.muted }}>
                          {r.hasKids ? (r.open ? '−' : '+') : ''}
                        </span>}{r.label}
                      </span>
                ) },
                // W: one shared width for every measure column. These were auto-sizing, so a
                // long header like 'Charged Underweight' stole width from its neighbours and the
                // row read as a ragged grid. The label column stays auto.
                { key: 'n', label: 'Shipments', align: 'center', width: v2on ? 80 : W, render: (_, r) => fmtN(r.n) },
                { key: 'cost', label: 'Spend', align: 'center', width: v2on ? 80 : W, render: (_, r) => (v2on ? catCost(r.cost) : fmt(r.cost)) },
                { key: 'fwd', label: 'Forward', align: 'center', width: v2on ? 80 : W, render: (_, r) => r.fwd ? fmtUnit(r.fwd) : '—' },
                { key: 'rev', label: 'Reverse', align: 'center', width: v2on ? 80 : W, render: (_, r) => r.rev ? fmtUnit(r.rev) : '—' },
                // Label carries a native-title tooltip rather than a longer header: at the
                // shared 104px width 'RTO (net of fwd)' wraps to three lines, and the caveat
                // needs more words than a header can hold anyway. The dotted underline is the
                // affordance — without it nobody discovers the explanation.
                { key: 'rto', align: 'center', width: v2on ? 80 : W,
                  label: (
                    <span title={RTO_NOTE} style={{ borderBottom: `1px dotted ${C.t3}`, cursor: 'help' }}>
                      RTO<span style={{ fontWeight: 400, color: C.t3 }}> net</span>
                    </span>
                  ),
                  render: (_, r) => r.rto ? fmtUnit(r.rto) : '—' },
                // Cost to serve one order: forward + reverse + RTO, each scaled by how often it
                // actually happens (return count ÷ forward count). Forward is the denominator
                // because every order has one; returns are the exception at 3-21%. A raw sum of
                // the three averages would assume every shipment goes out, is picked up AND is
                // RTO'd — overstating Footwear by ~2.5x (₹264 vs ₹103).
                { key: 'ctsReal', label: 'Cost / Order', align: 'center', width: v2on ? 80 : W, render: (_, r) => (
                  r.ctsReal ? <span style={{ fontWeight: 700 }}>{fmtUnit(r.ctsReal)}</span> : '—'
                ) },
                // Weight Slab: one real billable slab on sub-category rows, the
                // shipment-weighted average across the category on category rows.
                { key: 'slab', label: 'Billed Slab', align: 'center', width: v2on ? 80 : W, render: (_, r) => {
                  // Sub-category rows: the ONE billable slab from the item master — a real
                  // value the courier charges on.
                  if (r.masterSlab > 0) return <strong>{r.masterSlab} kg</strong>
                  // Category rows: the shipment-weighted AVERAGE billed slab across the
                  // category (AVG(cw_slab) server-side — verified equal to a manual
                  // shipment-weighted average of the children). Shown with a ~ and one
                  // decimal so it never reads as a real slab: a category spans products of
                  // different weights, so no single slab is true for all of them.
                  //
                  // Deliberately NOT masterKg, which is the actual product weight and now
                  // has its own column — repeating it here said nothing new.
                  if (r.cw > 0) return <span style={{ color: C.t2 }}>~{r.cw.toFixed(1)} kg</span>
                  return '—'
                } },
                // Actual product weight from the item master (Weight_gms / 1000 at sync), not
                // the volumetric figure this column used to show. That one came from
                // BigQuery's `total_weight`, which despite the name is L*B*H/5000 —
                // dimensional weight, not what the product weighs. Coverage is 87.8%;
                // an em-dash where the item master has no entry for that sub-category.
                //
                // Distinct from the Weight Slab column beside it: that shows the BILLABLE
                // slab the courier charges on, this shows the true weight.
                { key: 'masterKg', label: 'Actual Wt', align: 'center', width: v2on ? 80 : W, render: (_, r) => (
                  r.masterKg > 0 ? r.masterKg.toFixed(2) + ' kg' : '—'
                ) },
                // Average BILLABLE weight: every shipment is slabbed first (0.5 kg floor, then
                // CEIL to the next whole kg) and the slabs are averaged — not the raw charged
                // weights averaged and then slabbed, which would round the mean instead of
                // reflecting what was billed. Orthotics: 0.64 kg slabbed vs 0.59 kg raw.
                //
                // Reads from the same cw_slab_avg the Weight Slab column falls back to, so the
                // two never disagree. Distinct from Weight Slab beside it: that names the slab
                // the group is charged at, this is the mean across a mixed group.
                { key: 'cw', label: 'Avg Billed Wt', align: 'center', width: v2on ? 80 : W, render: (_, r) => (
                  r.cw > 0 ? r.cw.toFixed(2) + ' kg' : '—'
                ) },
                // Shipments whose CHARGED slab sits above / below the slab the product's true
                // weight earns. The % denominator is cmpN, not n: rows with no master weight
                // can be neither over nor under, so dividing by all shipments would understate
                // both rates on exactly the products where coverage is worst.
                { key: 'overSlabN', label: 'Over Wt', align: 'center', width: v2on ? 80 : W, render: (_, r) => (
                  r.cmpN > 0
                    ? <span style={{ fontWeight: r.overSlabN > 0 ? 700 : 400, color: r.overSlabN > 0 ? C.red.tx : C.t3 }}>
                        {fmtN(r.overSlabN)}{' '}
                        <span style={{ fontWeight: 400, color: C.t3 }}>({(r.overSlabN / r.cmpN * 100).toFixed(1)}%)</span>
                      </span>
                    : '—'
                ) },
                { key: 'underSlabN', label: 'Under Wt', align: 'center', width: v2on ? 80 : W, render: (_, r) => (
                  r.cmpN > 0
                    ? <span style={{ color: C.t2 }}>
                        {fmtN(r.underSlabN)}{' '}
                        <span style={{ color: C.t3 }}>({(r.underSlabN / r.cmpN * 100).toFixed(1)}%)</span>
                      </span>
                    : '—'
                ) },
              ]}
              rows={v2on ? capCats(productRowsV2, limited) : productRows}
              footer={v2on ? { label: subQuery.trim() ? 'Total (matching)' : 'Total', n: fmtN(productRowsV2.filter(r => !r.isSub).reduce((s, r) => s + r.n, 0)), cost: catCost(productRowsV2.filter(r => !r.isSub).reduce((s, r) => s + r.cost, 0)) } : undefined}
              {...(v2on ? { maxRows: 5000 } : { maxHeight: 480, maxRows: 200 })}
              style={isMobile ? { marginLeft: -8, marginRight: -8 } : undefined}
            />
            )
            const nCats = productRowsV2.filter(r => !r.isSub).length
            return v2on ? <CapView total={nCats} topN={10} noun="categories" title="Category detail" sub="Category → sub-category, per shipment by leg. Click a category to open its sub-categories" render={tbl} width={1250} /> : tbl(false)
          })()}
          {isMobile && catTooltip ? (
            <div onClick={() => setCatTooltip('')}
              style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <div style={{ background: C.card, border: `1px solid ${C.border2}`, borderRadius: 10, padding: '12px 16px', maxWidth: 260, boxShadow: '0 8px 24px rgba(0,0,0,0.15)', fontSize: 13, fontWeight: 600, color: C.t1, textAlign: 'center' }}>
                {catTooltip}
                <div style={{ fontSize: 11, color: C.t3, marginTop: 6 }}>tap anywhere to close</div>
              </div>
            </div>
          ) : null}
        </Card>
      </div>

      {/* ── Like-for-like courier comparison ── */}
      {activeCell && (
        <>
      <SectionHdr title="Like-for-Like Courier Cost"
            note={isMobile ? "" : "same zone, same weight slab, same leg — the only fair comparison"} collapsed={secHid['lfl']} onToggle={() => toggleSec('lfl')} />
          {/* Three independent multi-selects instead of one combined dropdown. Selecting
              nothing in a row means ALL of it, so the card always has data to show. */}
          {isMobile ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10, ...(secHid['lfl'] ? { display: 'none' } : {}) }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: C.t2, whiteSpace: 'nowrap', letterSpacing: '0.03em', minWidth: 32 }}>Zone</span>
                <ChipRow options={lflOptions.zones} selected={lflZones} small
                  onToggle={z => setLflZones(t => t.includes(z) ? t.filter(x => x !== z) : [...t, z])} />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, overflowX: 'auto', flexWrap: 'nowrap' }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: C.t2, whiteSpace: 'nowrap', letterSpacing: '0.03em', minWidth: 28, flexShrink: 0 }}>Slab</span>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'nowrap', flexShrink: 0 }}>
                  {lflOptions.bands.map(b => {
                    const on = lflBands.includes(b)
                    return <button key={b} onClick={() => setLflBands(t => t.includes(b) ? t.filter(x => x !== b) : [...t, b])}
                      style={{ border: `1.5px solid ${on ? C.acm : C.border2}`, cursor: 'pointer', background: on ? C.acl : C.card, color: C.t1, fontSize: 11, fontWeight: on ? 700 : 500, padding: '3px 6px', borderRadius: 6, fontFamily: 'var(--font)', whiteSpace: 'nowrap', flexShrink: 0 }}>{b}</button>
                  })}
                </div>
                <SlabDropdown value={lflSlab} onChange={setLflSlab} slabs={lflOptions.slabs} />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: C.t2, whiteSpace: 'nowrap', letterSpacing: '0.03em', minWidth: 32 }}>Leg</span>
                <ChipRow options={lflOptions.legs} selected={lflLegs} small
                  onToggle={l => setLflLegs(t => t.includes(l) ? t.filter(x => x !== l) : [...t, l])} />
              </div>
            </div>
          ) : v2on ? (
          // new layout: the same dropdowns the filter panel uses (SearchSelect), one row
          <div className="xgc-lflrow" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 12, ...(secHid['lfl'] ? { display: 'none' } : {}) }}>
            <div style={{ width: 170 }}><SearchSelect label="All zones" options={lflOptions.zones} multi selected={lflZones}
              onChange={v => setLflZones(v === null ? [] : v)} /></div>
            <div style={{ width: 170 }}><SearchSelect label="All weights" options={lflOptions.bands} multi selected={lflBands}
              onChange={v => setLflBands(v === null ? [] : v)} /></div>
            <div style={{ width: 170 }}><SearchSelect label="All legs" options={lflOptions.legs} multi selected={lflLegs}
              onChange={v => setLflLegs(v === null ? [] : v)} /></div>
            <div style={{ width: 170 }}><SearchSelect label="All slabs" options={lflOptions.slabs.map(String)} value={lflSlab === '' ? null : String(lflSlab)} display={x => x + ' kg'}
              onChange={v => setLflSlab(v === null ? '' : v)} /></div>
          </div>
          ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, marginBottom: 12, ...(secHid['lfl'] ? { display: 'none' } : {}) }}>
            <div>
              <div className="kpi-label" style={{ marginBottom: 6 }}>ZONE</div>
              <ChipRow options={lflOptions.zones} selected={lflZones}
                onToggle={z => setLflZones(t => t.includes(z) ? t.filter(x => x !== z) : [...t, z])} />
            </div>
            <div>
              <div className="kpi-label" style={{ marginBottom: 6 }}>WEIGHT SLAB</div>
              <ChipRow options={lflOptions.bands} selected={lflBands}
                onToggle={b => setLflBands(t => t.includes(b) ? t.filter(x => x !== b) : [...t, b])} />
            </div>
            <div>
              <div className="kpi-label" style={{ marginBottom: 6 }}>SHIPMENT LEG</div>
              <ChipRow options={lflOptions.legs} selected={lflLegs}
                onToggle={l => setLflLegs(t => t.includes(l) ? t.filter(x => x !== l) : [...t, l])} />
            </div>
            <div>
              <div className="kpi-label" style={{ marginBottom: 6 }}>SPECIFIC SLAB</div>
              <select value={lflSlab} onChange={e => setLflSlab(e.target.value)}
                style={{
                  fontFamily: 'var(--font)', fontSize: 11, padding: '6px 9px',
                  borderRadius: 7, border: `1.5px solid ${lflSlab !== '' ? C.acm : C.border2}`,
                  background: lflSlab !== '' ? C.acl : C.card, color: C.t1, cursor: 'pointer',
                }}>
                <option value="">All slabs</option>
                {lflOptions.slabs.map(sv => (
                  <option key={sv} value={sv}>{sv} kg</option>
                ))}
              </select>
            </div>
          </div>
          )}
          <Card style={secHid['lfl'] ? { display: 'none' } : undefined}
            title={[
              activeCell.allZones ? 'All zones' : 'Zone ' + activeCell.zones.join(', '),
              activeCell.slab !== '' ? activeCell.slab + ' kg slab'
                : activeCell.allBands ? 'all weights' : activeCell.bands.join(', '),
              activeCell.allLegs ? 'all legs' : activeCell.legs.join(', '),
            ].join(' · ')}
            note={activeCell.rows.length
              ? (isMobile ? '' : `${fmtN(activeCell.n)} shipments · min 50 per courier per cell`)
              : 'no shipments match this combination'}
          >
          {v2on && <CostCallout lines={dd(lflLines(activeCell))} />}
          {/* Empty and single-courier results render an explanation instead of a blank
              chart. Returning null from activeCell used to unmount this entire section —
              zone E is served by one courier — leaving no filters to click back with. */}
          {!activeCell.rows.length ? (
            <div style={{ fontSize: 12.5, color: C.t2, padding: '16px 0' }}>
              Nothing matches this combination. A courier needs 50+ shipments in the cell to
              appear, so a narrow zone, slab and leg together can rule everything out —
              widen any one of them.
            </div>
          ) : (
          <>
            {!activeCell.comparable && (
              <div style={{ fontSize: 11.5, color: C.t2, marginBottom: 10 }}>
                Only one courier ships this combination, so there is nothing to compare
                against — the figures below are that courier alone.
              </div>
            )}
            <div style={{ height: v2on ? Math.max(200, activeCell.rows.length * 26 + 30) : 200 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart {...(v2on ? { barCategoryGap: 12 } : {})} data={activeCell.rows} layout="vertical" margin={{ top: 10, right: 46, left: 8, bottom: 4 }}>
                  <CartesianGrid stroke={VIZ.grid} horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: VIZ.muted }} axisLine={false} tickLine={false}
                    tickFormatter={v => fmtUnit(v)} />
                  <YAxis type="category" dataKey="courier" width={82} interval={0} tick={{ fontSize: 11, fill: VIZ.muted }} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: 'rgba(11,11,11,0.04)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null
                      const r = payload[0].payload
                      const best = activeCell.rows[0]
                      const delta = r.avgCost - best.avgCost
                      return (
                        <div style={{ background: C.card, border: `1px solid ${C.border2}`, borderRadius: 9, padding: '9px 11px', boxShadow: '0 6px 20px rgba(0,0,0,.12)' }}>
                          <div style={{ fontSize: 11.5, fontWeight: 700, color: C.t1, marginBottom: 5 }}>{r.courier}</div>
                          <div style={{ fontSize: 15, fontWeight: 800, color: C.t1 }}>{fmtUnit(r.avgCost)}</div>
                          <div style={{ fontSize: 11, color: C.t3, marginTop: 3 }}>
                            {fmtN(r.n)} shipments · {fmtRate(r.cpk, 2)}/kg
                            {delta > 0.01 && <><br />{fmtUnit(delta)} above {best.courier}</>}
                          </div>
                        </div>
                      )
                    }} />
                  <Bar dataKey="avgCost" name="Avg ₹ / shipment" radius={[0, 4, 4, 0]} maxBarSize={26}>
                    {activeCell.rows.map((r, i) => (
                      // Cheapest in the cell is highlighted; the rest recede.
                      <Cell key={r.courier} fill={v2on ? (i === 0 ? BAR_ONE_HOVER : BAR_ONE) : (i === 0 ? S2.aqua : S2.blue)} fillOpacity={v2on ? 1 : (i === 0 ? 1 : 0.55)} />
                    ))}
                    <LabelList dataKey="avgCost" position="right" offset={8} fontSize={10.5}
                      fontWeight={700} fill={C.t2} formatter={v => '₹' + num(v).toFixed(0)} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            {isMobile ? (
              <div style={{ overflowX: 'auto', marginLeft: -8, marginRight: -8, WebkitOverflowScrolling: 'touch' }}>
                <table style={{ borderCollapse: 'collapse', tableLayout: 'fixed', width: 'max-content', minWidth: '100%', fontSize: 11.5 }}>
                  <thead>
                    <tr style={{ background: C.acl, borderBottom: `1px solid ${C.border2}` }}>
                      <th style={{ position: 'sticky', left: 0, background: C.acl, zIndex: 2, padding: '10px 12px', textAlign: 'left', fontWeight: 700, color: C.t2, width: 100, whiteSpace: 'nowrap', borderRight: `1px solid ${C.border}` }}>Courier</th>
                      <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, width: 50, whiteSpace: 'nowrap' }}>Shipments</th>
                      <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, width: 48, whiteSpace: 'nowrap' }}>Avg ₹</th>
                      <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, width: 44, whiteSpace: 'nowrap' }}>₹/kg</th>
                      <th style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: C.t2, width: 68, whiteSpace: 'nowrap' }}>Vs Cheap</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeCell.rows.map((r, i) => {
                      const d = r.avgCost - activeCell.rows[0].avgCost
                      return (
                        <tr key={r.courier} style={{ borderBottom: i < activeCell.rows.length - 1 ? `1px solid ${C.border2}` : 'none' }}>
                          <td style={{ position: 'sticky', left: 0, background: C.card, zIndex: 1, padding: '8px 12px', fontWeight: 600, color: C.t1, whiteSpace: 'nowrap', borderRight: `1px solid ${C.border}` }}><CourierCell name={r.courier} /></td>
                          <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmtBig(r.n)}</td>
                          <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmtUnit(r.avgCost)}</td>
                          <td style={{ padding: '8px 12px', textAlign: 'center', color: C.t1 }}>{fmtRate(r.cpk, 2)}</td>
                          <td style={{ padding: '8px 12px', textAlign: 'center' }}>{d < 0.01 ? <span style={{ color: C.green.tx, fontWeight: 700 }}>cheap</span> : <span style={{ color: C.red.tx }}>{'+' + fmtUnit(d)}</span>}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
            <DataTable
              columns={[
                { key: 'courier', label: 'Courier', render: v => <CourierCell name={v} /> },
                { key: 'n', label: 'Shipments', align: 'center', render: (_, r) => fmtN(r.n) },
                { key: 'avgCost', label: 'Avg ₹', align: 'center', render: (_, r) => fmtUnit(r.avgCost) },
                { key: 'cpk', label: '₹/kg', align: 'center', render: (_, r) => fmtRate(r.cpk, 2) },
                { key: 'vs', label: 'vs cheapest', align: 'center', render: (_, r) => {
                  const d = r.avgCost - activeCell.rows[0].avgCost
                  return d < 0.01
                    ? <span style={{ color: C.green.tx, fontWeight: 700 }}>cheapest</span>
                    : <span style={{ color: C.red.tx }}>{'+' + fmtUnit(d)}</span>
                } },
              ]}
              rows={activeCell.rows}
            />
            )}
            {!isMobile && <div style={{ fontSize: 11, color: C.t3, marginTop: 8 }}>
              Cost only — this does not account for SLA, coverage or damage rates. Confirm
              service levels are comparable before shifting volume.
            </div>}
          </>
          )}
          </Card>
        </>
      )}

      {/* Top Lanes removed from this tab. The B2C origin/destination columns are not
          clean enough to lane-analyse: 75,539 rows have no origin city (rendered as
          "?") and city casing is inconsistent (Mumbai / MUMBAI / mumbai), so one real
          lane was being split across several rows and counted separately. Restore this
          once cities are normalised at upload — the FTL/PTL tab carries lane analysis on
          data that does support it.

          The FTL/PTL invoice table also moved: it now lives on the FTL/PTL tab. */}
      </>
    )
  }

  // Below 1024px each sub-tab renders its mobile cards (LOGISTICS_MOBILE_REDESIGN_PROMPT.md §3–5) from the
  // same memos the desktop sections use.
  const mobileLayout = bp.isPhoneLandscape ? 'landscape' : bp.width >= 768 ? 'tablet' : 'phone'
  if (costMobile) {
    let mob = null
    if (scope === 'all' && overall) {
      mob = <CostOverviewMobile overall={overall} months={ovTrendWindow} trendWindow={ovTrendMonths} setTrendWindow={setOvTrendMonths}
        b2cCards={overviewB2cCards} b2bCards={overviewB2bCards} fixedVeh={fixedVeh} fixedVehMonths={b2b?.fixedVehMonths} tplPartners={tpl?.partners} layout={mobileLayout}
        cnEntry={onOpenCreditNotes ? <CnEntryCard onOpen={onOpenCreditNotes} /> : null}
        headDelta={overviewHeadDelta(overallMonths, filters.months, overall.total)} />
    }
    if (scope === 'b2c' && agg && kpis) {
      mob = <CostB2CMobile kpis={kpis} agg={agg} mom={mom} heroDeltas={heroDeltas} reverseBurden={reverseBurden} trendRows={trendRows} trendWindow={trendWindow}
        trendMonths={trendMonths} setTrendMonths={setTrendMonths} fmtKg={fmtKg} courierRows={courierRows} zoneRows={zoneRowsShown} modeRows={modeRows}
        zoneSub={zoneSub} setZoneSub={setZoneSub} zoneSubOptions={zoneSubOptions} slabRows={slabRows} bandRows={bandRows} driftRows={driftRows}
        costToServe={costToServe} activeCell={activeCell} lflOptions={lflOptions} layout={mobileLayout}
        unpriced={{ n: Number(agg.health?.unpriced_rows) || 0, cost: Number(agg.health?.unpriced_cost) || 0 }}
        lfl={{ zones: lflZones, setZones: setLflZones, bands: lflBands, setBands: setLflBands, legs: lflLegs, setLegs: setLflLegs, slab: lflSlab, setSlab: setLflSlab }} />
    }
    if (scope === 'b2b' && b2b) {
      mob = <CostFtlMobile b2b={b2b} b2bHead={b2bHead} b2bVariance={b2bVariance} fixedVeh={fixedVeh} vehicleRows={b2bVehicleRows} transRows={b2bTransRows} b2bSole={b2bSole}
        trendWindow={b2bTrendWindow} trendMonths={b2bTrendMonths} setTrendMonths={setB2bTrendMonths} transTrendRows={b2bTransTrendRows} laneRows={b2bLaneVehRows}
        spreadRows={b2bSpreadRows} typeRows={b2bTypeRows} invoiceRows={b2bRows} monthLabel={monthLabel} layout={mobileLayout}
        headDelta={ftlHeadDelta(ftlMonthRows(b2bVarMonthRows, b2b, filters), filters.months, b2bHead, Number(b2b.totals?.unpriced_rows) || 0)} />
    }
    if (scope === 'tpl' && tpl) {
      mob = <Cost3plMobile tpl={tpl} agg={agg} tplTrend={tplTrend} shareBySite={tplShareBySite} whTrend={tplWhTrend} whNames={tplWhNames} layout={mobileLayout}
        headDelta={tplHeadDelta(tpl.totals?.monthKeys, tplTrendMonths, tpl.totals?.cost, (tpl.warehouses || []).some(w => !(w.shipments > 0)))} />
    }
    if (mob) content = <div className="log-mobile ov-mobile" style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0, background: BASE_C.m.bg, color: BASE_C.m.ink, padding: phoneHeader ? '12px max(12px, var(--safe-right)) 24px max(12px, var(--safe-left))' : '4px 0 24px' }}>{scopeActions.length > 0 && <ActionList actions={scopeActions} max={ACTION_LOGISTICS_COST.maxActions} title="What to do" phone />}{mob}</div>
    // Phone / tablet loading: one skeleton per card (phone shapes) instead of the old "Loading ..." cards; a failed load is one card with Try again.
    else if (error) content = <div style={{ padding: 12 }}><MSkeletonStack error={error} retry={() => { setError(null); setReloadKey(k => k + 1) }} /></div>
    else if (scope === 'all' ? !overall : scope === 'b2c' ? (loading && (!agg || refetching)) : scope === 'b2b' ? !b2b : scope === 'tpl' ? !tpl : false) content = <div style={{ padding: 12 }}><MSkeletonStack kind={scope === 'all' ? 'dash' : 'list'} label="Loading costs" /></div>
  }

  return (
    <div className={v2on ? 'lc-page xgc-root' : 'lc-page'} style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden', position: 'relative' }}>
      {v2on && <style>{PNL_V2_CSS}{COST_V2_CSS}</style>}
      <LoadingOverlay loading={v2on || costMobile ? loading && !!agg && !refetching : loading} label="Loading costs" />
      {v2on && (
        <CostStrip scopes={scopes} scope={scope} onScope={setScope} filterCount={activeCount} loading={loading && !!agg}
          filters={scope !== 'all' && costHasFilters(scope) ? <FilterDrawer count={activeCount} onClear={() => { clearDeskFilters(); setDrill(null) }}>{slicerPanel}</FilterDrawer> : null}
          onAlloc={onOpenAllocation} onCn={onOpenCreditNotes}
          right={(
            <span className="pv2-ctl" style={{ display: 'contents' }}>
              <DataInfo scope={scope} health={agg?.health} months={opts.months} b2bMonths={b2b?.varMonths} b2bTotals={b2b?.totals}
                couriers={opts.couriers} transporters={opts.transporters} tplMonths={b2b?.tplWhMonths} tplTotals={tpl?.totals} />
              <ExportMenu v2={v2on} items={exportItems} suffix={exportSuffix} raw={rawExport} />
            </span>
          )} />
      )}
      {v2on && deskChips.length > 0 && (
        <div className="xgc-chips" role="group" aria-label="Applied filters">
          {allDrilled && <button type="button" className="xgc-back" onClick={allDrilled}>← All {drill.noun}</button>}
          {deskChips.map(c => <button type="button" key={c.key} className="xgc-chip" title={`Remove ${c.label}`} aria-label={`Remove filter ${c.label}`} onClick={() => { setFilters(costRemove(c.key)); if (drill?.key === c.key) setDrill(null) }}>{c.label}<span aria-hidden="true"> ×</span></button>)}
          {deskChips.length > 1 && <button type="button" className="xgc-clr" onClick={() => { clearDeskFilters(); setDrill(null) }}>Clear all</button>}
        </div>
      )}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        {!isMobile && !v2on && scope !== 'all' && sidebar}

        {/* Sidebar collapse handle — desktop only, and not on Overview where there is no
            sidebar to collapse. */}
        {!isMobile && !v2on && scope !== 'all' && (
          <button onClick={() => setSidebarOpen(o => !o)}
            className="sb-toggle" style={{ width: 16, alignSelf: 'flex-start', marginTop: 12, marginLeft: 0, height: 40, border: '1px solid transparent', borderLeft: 'none', background: C.card, cursor: 'pointer', borderRadius: '0 9px 9px 0', display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.t3, fontSize: 12, flexShrink: 0, boxShadow: '2px 0 4px rgba(0,0,0,0.06)', padding: 0 }}>
            {sidebarOpen ? '‹' : '›'}
          </button>
        )}

        <div className={v2on ? 'xgc-body' : undefined} style={{ flex: 1, overflow: 'auto', padding: v2on ? undefined : costMobile && phoneHeader ? 0 : isMobile ? '6px 8px 40px' : '6px 24px 40px 14px', background: costMobile && phoneHeader ? BASE_C.m.bg : undefined }}>
          {/* Scope tabs: which ledger this page is reporting on. Sits above everything
              it scopes, alongside the filter summary. */}
          {!phoneHeader && !v2on && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', paddingTop: 2, marginBottom: 18 }}>
            <div style={{ display: 'inline-flex', background: C.bg, borderRadius: 9, padding: 3, gap: 2 }}>
              {SCOPES.filter(sc => !allowedTabs || allowedTabs.includes(`logistics:cost:${sc.id}`) || allowedTabs.includes('logistics:cost')).map(sc => {
                const on = scope === sc.id
                return (
                  <button key={sc.id} onClick={() => setScope(sc.id)}
                    title={sc.hint}
                    style={{
                      border: 'none', cursor: 'pointer', fontFamily: 'var(--font)',
                      fontSize: 12, fontWeight: on ? 700 : 500,
                      padding: '6px 0', borderRadius: 7, width: 80, textAlign: 'center',
                      background: on ? C.acc : 'transparent',
                      color: on ? C.onAcc : C.t1,
                      transition: 'all .15s',
                    }}>
                    {sc.label}
                  </button>
                )
              })}
            </div>
            {/* Billing period actually in view. Styled as a quiet pill rather than a
                warning: it is normal information, not a problem, and it has to sit beside
                the scope toggle on all three tabs without competing with the KPIs.

                The wording follows the data. When the ledger holds fewer than the 6-month
                default it says so explicitly ("all 4 months available") instead of letting
                the reader assume a 6-month figure — the honesty this needs is the whole
                point of showing it. */}
            {/* Right-hand cluster: billing period, filter count, refresh state.
                marginLeft:auto claims the gap so this pins to the far right of the bar
                while the scope toggle stays hard left. */}
            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {loading && (
                <span style={{ fontSize: 11, color: C.t3, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  {/* Pulsing dot rather than the word alone — reads as activity at a glance
                      and takes less room than "Refreshing…" on a narrow bar. */}
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: C.acm, animation: 'lcPulse 1s ease-in-out infinite' }} />
                  Refreshing
                </span>
              )}
              {activeCount > 0 && scope !== 'all' && (
                <Badge type="blue">{activeCount} filter{activeCount === 1 ? '' : 's'}</Badge>
              )}
              {/* Data caveats, to the LEFT of the chip because they qualify everything to
                  its right. Overview shows both ledgers; B2C and FTL/PTL show their own. */}
              {/* Month props come from varMonths / tplWhMonths, NOT b2b.months / tpl.months:
                  this panel states how much data each LEDGER holds, which must not move when
                  a billing period is selected. The narrowed arrays made FTL/PTL and 3PL both
                  report "1 · Aug 2026" against a real 5 months. These two carry every period
                  by design, since they feed the trend charts. */}
              <DataInfo
                scope={scope}
                health={agg?.health}
                months={opts.months}
                b2bMonths={b2b?.varMonths}
                b2bTotals={b2b?.totals}
                couriers={opts.couriers}
                transporters={opts.transporters}
                tplMonths={b2b?.tplWhMonths}
                tplTotals={tpl?.totals}
              />
              {/* B2C only: the simulator reallocates parcel volume between couriers by
                  weight slab, and neither Overview nor FTL/PTL has that shape — freight is
                  priced per trip against transporters, not per shipment against couriers. */}
              {scope === 'b2c' && onOpenAllocation && (
                <button
                  onClick={onOpenAllocation}
                  title="Courier Allocation Simulator — best courier per weight slab on cost, RTO and speed"
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0,
                    background: C.card, border: `1px solid ${C.border2}`, borderRadius: 8,
                    padding: '5px 10px', cursor: 'pointer', fontFamily: 'var(--font)',
                    fontSize: 11.5, fontWeight: 700, color: C.t2, whiteSpace: 'nowrap',
                    transition: 'border-color .15s, color .15s',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = C.acm; e.currentTarget.style.color = C.t1 }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = C.border2; e.currentTarget.style.color = C.t2 }}>
                  <span aria-hidden style={{ fontSize: 12 }}>⚖</span>
                  Allocation
                </button>
              )}
              {/* Overview only: credit notes claimed from and credited by couriers,
                  transporters and 3PLs, uploaded under Documents → Logistics Credit Notes. */}
              {scope === 'all' && onOpenCreditNotes && (
                <button
                  onClick={onOpenCreditNotes}
                  title="Credit notes received — all formats by month, reason and partner"
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0,
                    background: C.card, border: `1px solid ${C.border2}`, borderRadius: 8,
                    padding: '5px 10px', cursor: 'pointer', fontFamily: 'var(--font)',
                    fontSize: 11.5, fontWeight: 700, color: C.t2, whiteSpace: 'nowrap',
                    transition: 'border-color .15s, color .15s',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = C.acm; e.currentTarget.style.color = C.t1 }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = C.border2; e.currentTarget.style.color = C.t2 }}>
                  <span aria-hidden style={{ fontSize: 12 }}>₹</span>
                  CN Received
                </button>
              )}
              {/* The chip IS the month slicer. Selecting nothing means "all months"
                  everywhere else on this page, so onAll clears rather than listing every
                  month — that keeps the request on the prewarmed {billing:"all"} cache key
                  instead of minting a new one for an equivalent selection. */}
              {/* MonthRangePicker (§1a): same output as the old checkbox dropdown — 'YYYY-MM' list,
                  [] only for "All available" or every month on offer. */}
              <MonthRangePicker months={scopeMonths} value={filters.months} onApply={v => setOne('months', v)} variant={costMobile ? 'sheet' : 'popover'} />
              {/* Export sits to the RIGHT of the chip: the chip says what period is in
                  view, and this exports exactly that. Last in the cluster so it reads as
                  the action after the state. */}
              <ExportMenu items={exportItems} suffix={exportSuffix} raw={rawExport} />
            </div>
            {/* The Lanes toggle went with the Top Lanes table it controlled. */}
          </div>
          )}
          {/* Refetch holds the previous render at reduced opacity — no skeleton flash,
              no layout jump, per the interaction rules. */}
          <div className={v2on ? 'xgc-flow' : undefined} style={{ opacity: loading && agg && !refetching ? 0.55 : 1, transition: 'opacity .18s ease' }}>
            {!costMobile && scopeActions.length > 0 && <ActionList actions={scopeActions} max={ACTION_LOGISTICS_COST.maxActions} title="What to do" />}
            {content}
          </div>
        </div>
      </div>
      {phoneHeader && (<>
        <MonthRangePicker variant="sheet" open={monthsOpen} onClose={() => setMonthsOpen(false)} months={scopeMonths} value={filters.months} onApply={v => setOne('months', v)} />
        {costHasFilters(scope) && (
          <CostFilterSheet open={filtersOpen} onClose={() => setFiltersOpen(false)} scope={scope} filters={filters} setFilters={setFilters} opts={opts}
            tplPartnerOpts={tplPartnerOpts} tplSiteOpts={tplSiteOpts} tplLocationOpts={tplLocationOpts} slabOptions={slabOptions} slabLabelOf={slabLabelOf} bands={WEIGHT_BANDS} logos={COURIER_LOGOS} />
        )}
        <BottomSheet open={infoOpen} onClose={() => setInfoOpen(false)} title="Data information">
          <DataInfo sheet scope={scope} health={agg?.health} months={opts.months} b2bMonths={b2b?.varMonths} b2bTotals={b2b?.totals}
            couriers={opts.couriers} transporters={opts.transporters} tplMonths={b2b?.tplWhMonths} tplTotals={tpl?.totals} />
        </BottomSheet>
      </>)}
    </div>
  )
}
