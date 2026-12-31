import { useState, useMemo, useEffect, useRef } from 'react'
import PnLChannelTab from './PnLChannelTab.jsx'
import PnLChannelTabV2 from './desktop/PnLChannelTabV2.jsx'
import PnLOverallV2 from './desktop/PnLOverallV2.jsx'
import { PNL_V2_CSS, PnLStripControls, PnLSubRow } from './desktop/PnLFrameV2.jsx'
import FilterDrawer from '../shell/FilterDrawer.jsx'
import SearchableSelect from '../shell/SearchableSelect.jsx'
import ScrollTabs from '../sales/desktop/ScrollTabs.jsx'
import StorePnLTable from './StorePnLTable.jsx'
import PriceSimulator from './PriceSimulator.jsx'
import BreakevenRoasCalculator from './BreakevenRoasCalculator.jsx'
import B2BCostingCalculator from './B2BCostingCalculator.jsx'
import POApprovalChecker from './POApprovalChecker.jsx'
import { fmtSigned, netRevenueOf, getCogsPerUnit, getCogsForRange } from './pnlUtils.js'
import { loadCogsMonthly } from './cogsLoad.js'
import { kpiSummaryOf } from './kpiSummary.js'
import { C } from '../utils.js'
import { prevRange } from '../overview/usePrevPeriod.js'
import { useBreakpoint } from '../responsive/useBreakpoint.js'
import { fmtDateRange } from '../responsive/format.js'
import { buildFinancialRows } from './financialRows.js'
import { withD2cChannelNet, d2cOverallRows, netOfRows, sub1Scale } from './d2cNetPnl.js'
import { mobilityNotListed } from '../../api/_d2cNet.js'
import UndoToast from '../responsive/UndoToast.jsx'
import { toolPhoneCss } from './toolPhoneCss.js'
import { setPnlTool, usePnlTool, clearPnlToast } from './pnlToolStore.js'
import { DetailGate } from '../DetailGate.jsx'
import { useDetailReady } from '../detailPhase.js'
import { offlineNet } from '../offlineNet.js'
import { salesMetrics } from '../overview/overviewMetrics.js'
import { authFetch } from '../authFetch.js'
// The per-SKU-per-day arrays this page reads arrive as reductions / column packs (pnl_detail), or as
// the rows themselves (static pnl-data*.json); these helpers give the identical values either way.
import { shopifyNetScaleSums, amazonNetScaleSums, channelNetScaleSums, shopifyRatesBySku, eboRatesBySku, flipkartReturnsBySku, shopifyResolvedTrendRows, shopifyDailySkuRows, dailyPnLRows, adsDailyRows } from '../../api/_pnlAgg.js'

// D2C planning tools — not channels, so kept out of PNL_TABS/PNL_KEY_MAP (no allowedTabs gating,
// no per-channel data dependency beyond the D2C tab's own kpiSummary for the simulator). Rendered
// via their own small toggle instead of the channel tab bar.
const PNL_TOOLS = [
  { id: 'priceSimulator', label: 'Price Simulator' },
  { id: 'breakevenRoas', label: 'Breakeven ROAS' },
]

// Offline's own planning tool — a forward cost-plus pricing calculator (see
// B2BCostingCalculator.jsx), not a what-if on an existing live price like D2C's Price Simulator,
// since Offline has no tracked Listing Price/Discount to flex. Kept as its own single-item list
// (not merged into PNL_TOOLS) since it's gated on activeTab === 'offline', not 'shopify'.
const SIM_TOOL = { shopify: 'priceSimulator', offline: 'b2bCosting' }
const TOOL_TITLES = { priceSimulator: 'Price Simulator', breakevenRoas: 'Breakeven ROAS', b2bCosting: 'B2B Costing', poApproval: 'PO Approval' }
const OFFLINE_TOOLS = [
  { id: 'b2bCosting', label: 'B2B Costing Calculator' },
  { id: 'poApproval', label: 'PO Approval Checker' },
]
// Stockist sub-tab plus its per-person drilldown (Sayball / Ravi Shetty) — any of these three offlineSub
// values should keep the "Stockist" pill highlighted and show the person-toggle beside it.
const STOCKIST_GROUP = ['Stockist', 'Stockist_Sayball', 'Stockist_Ravi Shetty']
// Mobile Tools card (PNL_MASTER_PLAN.md Part B §4): the same tools, with a one-line description.
const MOBILE_TOOLS = {
  shopify: [
    { id: 'priceSimulator', label: 'Price Simulator', desc: 'Price, discount, volume, ROAS → CM1 / CM2', icon: '⚙' },
    { id: 'breakevenRoas', label: 'Breakeven ROAS', desc: 'New or launched product', icon: '◎' },
  ],
  offline: [
    { id: 'b2bCosting', label: 'B2B Costing Calculator', desc: 'Solve for price or profit', icon: '▦' },
    { id: 'poApproval', label: 'PO Approval Checker', desc: 'Bulk upload stays on laptop', icon: '✓' },
  ],
}

// One subtab per Sales-tab channel + a consolidated "All Channels" tab — same bar, same visual
// chrome as SalesPage. Every channel's Category→Product(→SKU) map is rebuilt here the same way
// each existing Sales channel tab already does it (small local pick()/aggregation transforms
// reading straight off `data`), so this needs no new API endpoint — 100% reuse of /api/bq's
// existing response shape. See PNL_TAB_ROADMAP.md for the COGS/SnD prerequisites still pending;
// the Financial View table (PnLFinancialTable.jsx) renders those columns as "—" until then.
// Tabs whose cost side isn't complete yet (fix/pnl-data item 3): COGS and everything below it show
// "—" with an "In progress" strip instead of a wrong number. Overall: COGS, SnD and spend aren't
// wired for every channel, and its product rows carry no ex-GST revenue (GM came out as −COGS).
// International: SKU COGS is unreliable (₹27.85 K COGS on ₹4.92 K gross for 1–25 Oct 2026).
const PNL_IN_PROGRESS = {
  all: "COGS, margins and marketing aren't complete for every channel yet, so they show —. Revenue, returns and units are final.",
  international: "COGS for International products isn't reliable yet, so margins show —. Revenue, returns and units are final.",
}

const PNL_TABS = [
  { id: 'all', label: 'Overall' },
  { id: 'shopify', label: 'D2C', logo: '/logo-shopify.png' },
  { id: 'ebo', label: 'EBO', logo: '/ebo.png' },
  { id: 'amazon', label: 'Amazon', logo: '/logo-amazon.png' },
  { id: 'flipkart', label: 'Flipkart', logo: '/logo-flipkart.png' },
  { id: 'blinkit', label: 'Blinkit', logo: '/logo-blinkit.png' },
  { id: 'cred', label: 'CRED', logo: '/logo-cred.png' },
  { id: 'firstcry', label: 'Firstcry', logo: '/logo-firstcry.png' },
  { id: 'instamart', label: 'Instamart', logo: '/logo-instamart.png' },
  { id: 'zepto', label: 'Zepto', logo: '/logo-zepto.png' },
  { id: 'myntra', label: 'Myntra', logo: '/logo-myntra.png' },
  // Channel='International' (Amazon International + Shopify International sub-brands, unified
  // under one Channel by the 2026-08 schema change) — India-scoped D2C/Amazon tabs no longer
  // carry these rows, so International gets its own top-level tab, same depth as every other
  // channel minus Marketing Spend/ROAS/CM2 (ad spend isn't attributable to international sales).
  { id: 'international', label: 'International', logo: '/logo-international.svg' },
  { id: 'offline', label: 'Offline Sales', logo: '/offline-sales.png' },
]
const PNL_EBO_SUBS = [{ id: '', label: 'Overall' }, { id: 'EBO-MyFrido', label: 'MyFrido' }, { id: 'EBO-Mobility', label: 'Mobility' }]

// Same shared per-row pick used by every existing FlatCategoryProductMatrix caller — kept
// local (not imported) since it's a 2-line pure function, not worth a shared-module trip.
// grossUnits: Offline-only (Sales-only ItemQty, pre-Credit-Note) — carried through alongside the
// standard `units` (already Sales − Credit Note for Offline) purely for display ("Sold Units" vs
// "Net Units" in the Offline tables), same pairing as Gross Revenue/Net Revenue. Not consumed by
// netRevenueOf()/COGS — those correctly keep using `units` (net) as before.
const pick = v => ({ rev: v.rev || 0, excRev: v.excRev || 0, units: v.units || v.aspUnits || 0, grossUnits: v.grossUnits || 0, returnUnits: v.returnUnits || 0, cancelRev: v.cancelRev || 0, codCancelRev: v.codCancelRev || 0, rtoRev: v.rtoRev || 0, cirRev: v.cirRev || 0, exchRev: v.exchRev || 0, returnRev: v.returnRev || 0 })

// Aggregates every {category: {subCategory: d}} row's Net Revenue via the shared netRevenueOf()
// formula (see ./pnlUtils.js) — no scName/mobility override passed here, since the Mobility
// whitelist-net override is applied afterward on the AGGREGATE n.net (see the `shopify` block
// below), exactly as this function did before centralization.
function netOf(subCatData, netScale = 1) {
  let gross = 0, excRev = 0, net = 0, returnRev = 0, units = 0
  Object.values(subCatData || {}).forEach(scMap => {
    Object.values(scMap).forEach(d => {
      const r = netRevenueOf(d, undefined, {}, undefined, netScale)
      gross += r.gross
      excRev += r.excRev
      units += r.units
      returnRev += r.totalReturnRev
      net += r.net
    })
  })
  return { gross, excRev, net, units, returnRev }
}

// Computes a netScale reconciliation factor against the SAME rolling-30-day resolved engine Sales
// tab uses (api/bq.js's resolveDailySkuComponents, exposed per-channel as `<channel>.resolvedDailySKU`)
// — confirmed 2026-10-22, "let's ensure we are using same queries for one thing everywhere... no
// duplicacy". Replaces each channel's own bespoke `netCalc.netRev` reconciliation target, which was
// still computed from raw/live Order_Status revenue (e.g. eboNetCalc/amzSCNetCalc in api/bq.js) and
// pre-dates the resolved engine — using it as a target silently pulled PnL's already-resolved
// row-level Net Revenue back toward an unresolved figure (confirmed root cause of the D2C Net
// Revenue mismatch this same fix resolved for Shopify). Replicates Sales tab's whole-range-GST-ratio
// formula (gross/returnRev summed first, one GST ratio applied once) rather than netOf()'s
// row-level-GST-ratio formula, which is exactly what this scale factor reconciles between.
// `sums` = the resolved rows' { n, gross: Σ(gross || 0), totalReturnRev: Σ(totalReturnRev || 0) }
// (api/_pnlAgg.js netScaleSums, shipped as <channel>.pnlAgg or computed from the rows).
function resolvedNetScale(sums, rawSubCatData) {
  if (!sums.n) return 1
  const resolvedGross = sums.gross
  const resolvedReturnRev = sums.totalReturnRev
  const { net: rawNet, excRev: rawExcRev } = netOf(rawSubCatData)
  if (rawNet <= 0 || resolvedGross <= 0) return 1
  const gstRatio = 1 - (rawExcRev / resolvedGross)
  const target = (resolvedGross - resolvedReturnRev) * (1 - gstRatio)
  return target / rawNet
}

// SnD rates — {weightGm, forward, rto, reverse, fulfilment}, sorted ascending by weightGm.
let sndRatesPromise = null
function loadSndRates() {
  if (!sndRatesPromise) sndRatesPromise = authFetch('/snd-rates.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : []).catch(() => [])
  return sndRatesPromise
}
// Renormalizes the 4 outcome %ages (rto/cir/cancel/exchange) so they never sum above 1 — their
// SUM can exceed 1 in principle (they're independently resolved per-component rates on whole-range
// or immature-day aggregates, not a strict partition of real per-unit outcomes), which would
// otherwise leave deliveredPct clamped to 0 while the other 4 legs still summed past 100% of units,
// pricing MORE unit-outcomes than units actually sold for that SKU (confirmed gap 2026-10-22,
// found via independent re-audit). Returns the same 4 values, scaled down proportionally if needed,
// plus deliveredPct = max(1 - their sum, 0) computed AFTER scaling.
function normalizeOutcomePcts(rtoPct, cirPct, cancelPct, exchPct) {
  const sum = rtoPct + cirPct + cancelPct + exchPct
  const scale = sum > 1 ? 1 / sum : 1
  const rto = rtoPct * scale, cir = cirPct * scale, cancel = cancelPct * scale, exch = exchPct * scale
  return { rtoPct: rto, cirPct: cir, cancelPct: cancel, exchPct: exch, deliveredPct: Math.max(1 - rto - cir - cancel - exch, 0) }
}
function rateForSlab(slabs, weightSlab) {
  if (!slabs || !slabs.length || weightSlab == null) return null
  const exact = slabs.find(s => s.weightGm === weightSlab)
  if (exact) return exact
  // shSkuWeightSlab/eboSkuWeightSlab pass a units-weighted AVERAGE slab (a continuous float, e.g.
  // 1847.3) which almost never equals a discrete rate-card weightGm exactly — an exact-only match
  // silently returned null for most SKUs here, zeroing their entire logistics+fulfilment cost
  // (confirmed live 2026-10-22: MyFrido Sept SnD showed 7.4% of Net Rev instead of ~15-17%, with
  // only Payment Gateway/Software Fee surviving). Bracket to the nearest slab <= the value instead,
  // same convention as fulfilmentForWeight() below — identical result for an exact discrete input.
  let match = null
  for (const s of slabs) {
    if (s.weightGm <= weightSlab) match = s
    else break
  }
  return match || slabs[0]
}
// Offline's fulfilment lookup is bracketed (highest slab <= total weight), unlike D2C/EBO's
// rateForSlab() which matches a single order's EXACT weightSlab value — offline has no per-order
// line-item weight, only each SKU's total net weight moved across the whole date range (confirmed
// 2026-08-20: treat that total as one shipment for slab-lookup purposes). Assumes slabs is sorted
// ascending by weightGm (true of snd-rates.json as generated).
function fulfilmentForWeight(slabs, weightGm) {
  if (!slabs || !slabs.length || weightGm == null) return null
  let match = null
  for (const s of slabs) {
    if (s.weightGm <= weightGm) match = s
    else break
  }
  return match || slabs[0]
}

// Previous-period payloads for the KPI cards' ▲/▼ (fix/pnl-data item 1), loaded through App's shared
// loader (same /api/bq request and static-file shortcuts as the page itself, previous equal-length
// range). In memory per (range, filters) for the session; only the last few kept — they're large.
const pnlPrevCache = new Map()
function loadPnlPrev(loadPeriod, key, start, end) {
  if (!pnlPrevCache.has(key)) {
    pnlPrevCache.set(key, loadPeriod(start, end).catch(e => { pnlPrevCache.delete(key); throw e }))
    while (pnlPrevCache.size > 4) pnlPrevCache.delete(pnlPrevCache.keys().next().value)
  }
  return pnlPrevCache.get(key)
}
// The small per-view result (one channel / sub-tab's previous-period KPI totals) is also kept in
// sessionStorage, so the ▲/▼ come back instantly for the rest of the session — after a reload too —
// without re-running the ~16 s live load. Storage can be full or disabled: try/catch, then reload.
const PREV_SS = 'pnl.prev3.' // v3: + the % lines and cover bases the new desktop layout compares
const readPrevSummary = sig => { try { const v = sessionStorage.getItem(PREV_SS + sig); return v ? JSON.parse(v) : null } catch { return null } }
const writePrevSummary = (sig, v) => { try { sessionStorage.setItem(PREV_SS + sig, JSON.stringify(v)) } catch { /* quota / private mode */ } }

// Small checkbox-list multi-select popover — same interaction as OfflinePartyTable's own
// Sub-channel filter dropdown (PnLChannelTabV2.jsx), reused here for the Offline Sales P&L tab's
// Category / Sub-category / Super Category filters so all three share one compact control instead
// of pulling in App.jsx's SearchableSelect (a bigger, differently-styled component built for the
// Sales tab's filter drawer).
function OffCatFilterPop({ label, options, value, onChange }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const onDown = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])
  const toggle = v => onChange(value.includes(v) ? value.filter(x => x !== v) : [...value, v])
  if (!options.length) return null
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button type="button" onClick={() => setOpen(o => !o)} style={{ fontSize: 12, fontWeight: value.length ? 700 : 500, padding: '5px 12px', borderRadius: 7, border: `1px solid ${value.length ? C.acs : C.border}`, background: value.length ? C.acs : '#fff', color: C.t1, cursor: 'pointer', whiteSpace: 'nowrap' }}>
        {label}{value.length > 0 ? ` (${value.length})` : ''} ▾
      </button>
      {open && (
        <div style={{ position: 'absolute', top: '110%', left: 0, zIndex: 60, background: '#fff', border: `1px solid ${C.border}`, borderRadius: 8, boxShadow: '0 8px 24px rgba(0,0,0,.12)', padding: 8, minWidth: 220, maxHeight: 280, overflow: 'auto' }}>
          {options.map(opt => (
            <label key={opt} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, padding: '5px 6px', cursor: 'pointer', borderRadius: 5 }}>
              <input type="checkbox" checked={value.includes(opt)} onChange={() => toggle(opt)} />
              {opt}
            </label>
          ))}
          {value.length > 0 && <button type="button" onClick={() => onChange([])} style={{ marginTop: 4, fontSize: 11, color: C.t2, background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}>Clear</button>}
        </div>
      )}
    </div>
  )
}
export default function PnLPage({ data: dataIn, filters, setFilters, activeTab: activeTabProp, setActiveTab: setActiveTabProp, amzChannelView: amzChannelViewProp, setAmzChannelView: setAmzChannelViewProp, offlineSub: offlineSubProp, setOfflineSub: setOfflineSubProp, d2cSubCh: d2cSubChProp, setD2cSubCh: setD2cSubChProp, allowedTabs, loadPeriod, summaryOnly = false, onSummary, withMargins = false, withChannelBE = false, onChannelBE, desktopV2 = false, filtersSlot = null }) {
  // D2C net on the option-C basis (Sales' number): a payload built before the change is corrected here, a rebuilt one passes through unchanged
  const data = useMemo(() => withD2cChannelNet(dataIn), [dataIn])
  const PNL_KEY_MAP = { 'all': 'pnl:all', 'shopify': 'pnl:shopify', 'ebo': 'pnl:ebo', 'amazon': 'pnl:amazon', 'flipkart': 'pnl:flipkart', 'blinkit': 'pnl:blinkit', 'cred': 'pnl:cred', 'firstcry': 'pnl:firstcry', 'instamart': 'pnl:instamart', 'zepto': 'pnl:zepto', 'myntra': 'pnl:myntra', 'international': 'pnl:international', 'offline': 'pnl:offline' }
  const allowedPnlTabs = PNL_TABS.filter(t => !allowedTabs || allowedTabs.includes(PNL_KEY_MAP[t.id]))
  const [activeTabLocal, setActiveTabLocal] = useState('all')
  const [amzChannelViewLocal, setAmzChannelViewLocal] = useState('all') // 'all' | 'sc' | 'vc'
  const [offlineSubLocal, setOfflineSubLocal] = useState('all') // 'all' | 'b2b' | 'Stockist' | 'misc'
  // Offline Sales P&L's own Category / Sub-category / Super Category (item-master Category_Finance)
  // filters — NOT the same mechanism as the page's `filters` prop (filters.category/subCategory are
  // read by the Sales tab's live /api/bq fetch only; PnLPage never reads them, so they're a no-op
  // here — confirmed by grep, see chat). These three arrays filter off.subCategoryRows/skuRows
  // client-side (both already carry category/subCategory/categoryFinance per row) before anything
  // downstream (KPIs, bridge, Product P&L table, Party-wise table) aggregates them.
  const [offCategoryFilter, setOffCategoryFilter] = useState([])
  const [offSubCategoryFilter, setOffSubCategoryFilter] = useState([])
  const [offCategoryFinanceFilter, setOffCategoryFinanceFilter] = useState([])
  // D2C is India-only permanently (International orders live under their own top-level
  // "International" PnL tab) — no region toggle/state needed here anymore.
  const [d2cSubChLocal, setD2cSubChLocal] = useState('all') // 'all' | 'MyFrido' | 'Mobility'
  // Which of the two planning tools (if any) is showing INSTEAD of the normal channel view —
  // null means "show the normal channel tab content". Independent of activeTab so switching back
  // just restores whichever channel was already selected.
  const [activeTool, setActiveTool] = useState(null) // null | 'priceSimulator' | 'breakevenRoas' | 'b2bCosting' | 'poApproval'
  const exportsRef = useRef({}) // new layout: export handlers the channel tab registers for the strip's Export menu
  // "Simulate ↗" (watchlist / Financial View): opens the channel's tool on that product ('cat::sc').
  // D2C → Price Simulator, Offline → B2B Costing; other channels have no product tool.
  const [toolProduct, setToolProduct] = useState(null)
  // Phones use the P&L header (channel chips + sub-tabs, App.jsx Topnav) instead of this page's own
  // tab bars; below 1024px the channel tab renders the mobile layout (PnLMobileView).
  const bp = useBreakpoint()
  const phoneHeader = bp.width <= 768 || bp.isPhoneLandscape
  const mobileLayout = bp.width < 1024 || bp.isPhoneLandscape
  // New desktop layout (behind the admin switch): desktop width only, never the hidden previous-period instance
  const newFrame = desktopV2 && !mobileLayout && !summaryOnly
  const activeTab = activeTabProp !== undefined ? activeTabProp : activeTabLocal
  const setActiveTab = setActiveTabProp || setActiveTabLocal
  const amzChannelView = amzChannelViewProp !== undefined ? amzChannelViewProp : amzChannelViewLocal
  const setAmzChannelView = setAmzChannelViewProp || setAmzChannelViewLocal
  const offlineSub = offlineSubProp !== undefined ? offlineSubProp : offlineSubLocal
  const setOfflineSub = setOfflineSubProp || setOfflineSubLocal
  const d2cSubCh = d2cSubChProp !== undefined ? d2cSubChProp : d2cSubChLocal
  // A channel / sub-tab change from the header closes an open tool (the page's own buttons already do).
  const navSig = `${activeTab}|${d2cSubCh}|${offlineSub}|${amzChannelView}`
  const [lastNavSig, setLastNavSig] = useState(navSig)
  if (navSig !== lastNavSig) { setLastNavSig(navSig); if (activeTool) setActiveTool(null) }
  const setD2cSubCh = setD2cSubChProp || setD2cSubChLocal
  // Phones: an open tool takes over the header ("‹ D2C  Price Simulator", PNL_REVIEW_FIXES.md §2).
  // The hidden previous-period instance (summaryOnly) never touches it.
  const toolStore = usePnlTool()
  // Every P&L view (KPI cards, waterfall, Financial View, tools) mixes headline totals with the
  // pnl_detail group of /api/bq (SKU cost / SnD / sales rows) — staged loading: the channel content
  // shows one loader (or an inline error + Retry) until that group lands; tabs stay usable.
  const pnlDetailReady = useDetailReady()
  useEffect(() => {
    if (summaryOnly) return
    const backLabel = activeTab === 'offline' ? 'Offline' : PNL_TABS.find(t => t.id === activeTab)?.label || 'P&L'
    setPnlTool(phoneHeader && activeTool ? { id: activeTool, title: TOOL_TITLES[activeTool], backLabel, onBack: () => setActiveTool(null) } : null)
  }, [summaryOnly, phoneHeader, activeTool, activeTab])
  useEffect(() => () => { if (!summaryOnly) setPnlTool(null) }, [summaryOnly])
  const [sndRates, setSndRates] = useState(null)
  // cogsState.map: null while /api/cogs-monthly is loading, {} when it failed (ASP estimate), else the cost sheet by SKU and month
  const [cogsState, setCogsState] = useState({ map: null, failed: false })
  const cogsMonthlyMap = cogsState.map

  useEffect(() => { loadSndRates().then(setSndRates) }, [])

  // Previous period (fix/pnl-data item 1): the page's own payload for the previous equal-length range.
  // A hidden summary-only PnLPage (rendered below) runs the identical calculations on it — same
  // channel, sub-tab, COGS-by-month and costs — and reports the KPI totals the cards compare against.
  const prevPeriodRange = useMemo(() => prevRange(filters?.start, filters?.end), [filters?.start, filters?.end])
  const prevKey = !summaryOnly && loadPeriod && prevPeriodRange
    ? `${prevPeriodRange.start}:${prevPeriodRange.end}:${JSON.stringify({ ...filters, start: undefined, end: undefined })}`
    : null
  const [prevPayload, setPrevPayload] = useState({ key: null, data: null, status: 'loading' })
  const viewSig = `${prevKey}|${activeTab}|${amzChannelView}|${offlineSub}|${d2cSubCh}`
  const cachedPrevSummary = prevKey ? readPrevSummary(viewSig) : null
  const needPrevPayload = !!prevKey && !cachedPrevSummary
  useEffect(() => {
    if (!needPrevPayload) return
    let cancelled = false
    loadPnlPrev(loadPeriod, prevKey, prevPeriodRange.start, prevPeriodRange.end)
      .then(d => { if (!cancelled) setPrevPayload({ key: prevKey, data: d, status: 'ready' }) })
      .catch(() => { if (!cancelled) setPrevPayload({ key: prevKey, data: null, status: 'error' }) })
    return () => { cancelled = true }
  }, [prevKey, needPrevPayload]) // eslint-disable-line react-hooks/exhaustive-deps -- prevKey identifies loadPeriod/range/filters
  const prevView = prevPayload.key === prevKey ? prevPayload : { status: 'loading', data: null }
  // Summary from the hidden instance, tagged with the view it was computed for so a stale one
  // (tab or sub-tab just changed) is never shown.
  const [prevSummaryRaw, setPrevSummaryRaw] = useState(null)
  const prevSummary = !prevKey ? { status: 'off' }
    : cachedPrevSummary ? { status: 'ready', ...cachedPrevSummary }
    : prevView.status === 'error' ? { status: 'error' }
    : prevSummaryRaw?.sig === viewSig ? { status: 'ready', ...prevSummaryRaw.values }
    : { status: 'loading' }
  useEffect(() => {
    if (!filters?.start || !filters?.end) return
    let off = false
    loadCogsMonthly(filters.start, filters.end).then(r => { if (!off) setCogsState(r) })
    return () => { off = true }
  }, [filters?.start, filters?.end])

  // Offline CM2/CM3/EBITDA costs — fetched from Supabase via /api/offline-costs when on the
  // offline tab. Null while loading, {} on error (shows "—" for CM2+/CM3+/EBITDA).
  const [offlineCostsRaw, setOfflineCostsRaw] = useState(null)
  useEffect(() => {
    if (!filters?.start || !filters?.end || activeTab !== 'offline') return
    let cancelled = false
    const startMonth = filters.start.slice(0, 7) + '-01'
    const endMonth = filters.end.slice(0, 7) + '-01'
    authFetch('/api/offline-costs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ startMonth, endMonth }) })
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (!cancelled) setOfflineCostsRaw(d || {}) })
      .catch(() => { if (!cancelled) setOfflineCostsRaw({}) })
    return () => { cancelled = true }
  }, [activeTab, filters?.start, filters?.end])

  // Aggregate offline costs by sub-channel (all / b2b / Stockist).
  // Savio → b2b, Ravi + Sayball → Stockist. Each level (cm2/cm3/ebitda) is a total ₹ amount
  // applied against the whole sub-channel's CM1 (not per-product).
  const offlineCosts = useMemo(() => {
    if (!offlineCostsRaw) return null
    if (offlineCostsRaw.noData) return { noData: true }  // no cost data → pass sentinel so tiles show —
    const t = offlineCostsRaw.teams
    if (!t) return null
    const sumLevel = (level, ...keys) => keys.reduce((s, k) => s + (t[k]?.[level] || 0), 0)
    const build = (...keys) => ({
      cm2: sumLevel('cm2', ...keys),
      cm3: sumLevel('cm3', ...keys),
      ebitda: sumLevel('ebitda', ...keys),
    })
    return {
      all: build('savio', 'ravi', 'sayball'),
      b2b: build('savio'),
      Stockist: build('ravi', 'sayball'),
      Stockist_Sayball: build('sayball'),
      'Stockist_Ravi Shetty': build('ravi'),
      misc: { cm2: 0, cm3: 0, ebitda: 0 },
      detail: offlineCostsRaw.detail || null,
    }
  }, [offlineCostsRaw])

  // Units-weighted average weight-SLAB per SKU — this is a courier-BILLING weight (real per-unit
  // weight × units in that order, bucketed to the courier's rate-card slabs), NOT the product's
  // actual single-unit weight. It's a legitimate input to a COST lookup (a fallback when a SKU's
  // real per-bucket distribution — shSkuWeightBuckets — isn't available, e.g. the Price
  // Simulator's incremental RTO/reverse-logistics cost lookup via snd-rates.json), but must NEVER
  // be shown to the user or treated as "this product weighs X" — see shSkuWeightGm below for that.
  const shSkuWeightSlab = useMemo(() => {
    const rows = data?.shopify?.skuCostRows
    if (!rows?.length) return {}
    const totals = {}
    rows.forEach(row => {
      const { sku, weightSlab, totalQty } = row
      if (!sku || weightSlab == null) return
      if (!totals[sku]) totals[sku] = { weightedSum: 0, qty: 0 }
      totals[sku].weightedSum += weightSlab * (totalQty || 0)
      totals[sku].qty += (totalQty || 0)
    })
    const out = {}
    Object.entries(totals).forEach(([sku, t]) => { if (t.qty > 0) out[sku] = t.weightedSum / t.qty })
    return out
  }, [data])

  // Real, single-unit item-master weight per SKU (confirmed bug fix 2026-10-23) — sourced from
  // data.shopify.skuWeightGm (api/bq.js's shSKUWeight query, a plain per-SKU Weight_gms lookup,
  // never multiplied by units). THIS is "the product's weight" for display (Breakeven ROAS'
  // reference-product seed, Price Simulator's product picker) and for any single-unit cost model
  // — shSkuWeightSlab above is a different, courier-billing-weight concept and must not be used
  // for this purpose. Root cause of the bug this fixes: "Ultimate Cozy Pillow" showed 8.4-8.5kg
  // in Breakeven ROAS/Price Simulator (shSkuWeightSlab's blended shipment-weight average, inflated
  // by real 2-4 unit orders) when its actual item-master weight is 3.48kg.
  const shSkuWeightGm = useMemo(() => data?.shopify?.skuWeightGm || {}, [data])

  // Per-SKU weight-slab BUCKET shares (confirmed bug fix 2026-10-23: "Ultimate Cozy Pillow" showed
  // 77.5% SnD — a bulk order for 18 units landed at a 63kg slab (Weight_gms × ItemQty is computed
  // PER ORDER LINE, not per unit), which pulled the SKU's units-weighted AVERAGE slab up to 8.5kg
  // even though the real single-pillow weight is ~3.5kg — that inflated blended rate then applied
  // flat across every unit sold, including the many single-pillow orders that should ship much
  // cheaper, silently overstating SnD/understating CM1-CM2 for any SKU with a minority of bulk
  // orders). Replaces the single blended shSkuWeightSlab scalar for the outcome-dependent logistics
  // legs below with each SKU's own REAL weight-slab bucket distribution — e.g. {500: 0.82, 2000:
  // 0.15, 63000: 0.03} — so the resolved RTO/CIR/Exchange/Delivered/Fulfilment costs are priced
  // bucket-by-bucket at each bucket's own real weight, then summed, instead of one blended average
  // weight applied to every unit regardless of which real orders they came from.
  const shSkuWeightBuckets = useMemo(() => {
    const rows = data?.shopify?.skuCostRows
    if (!rows?.length) return {}
    const bySku = {}
    rows.forEach(row => {
      const { sku, weightSlab, totalQty, lineCount } = row
      if (!sku || weightSlab == null || !totalQty) return
      if (!bySku[sku]) bySku[sku] = { buckets: {}, totalQty: 0 }
      const b = bySku[sku].buckets[weightSlab] || (bySku[sku].buckets[weightSlab] = { qty: 0, lineCount: 0 })
      b.qty += totalQty
      b.lineCount += lineCount || 0
      bySku[sku].totalQty += totalQty
    })
    const out = {}
    Object.entries(bySku).forEach(([sku, { buckets, totalQty }]) => {
      if (totalQty <= 0) return
      // unitsPerOrder: the shipment this bucket's weight slab represents is ONE physical box
      // containing, on average, qty÷lineCount units — confirmed bug fix 2026-10-23 ("the shipment
      // will be one only.. pack of two will be dispatched.. but in our calculation we are going
      // component level qty wise.. so we need to get the logistics based on a unit"). The courier
      // bill (rate.forward etc, looked up per bucket) is a PER-SHIPMENT cost, not per-unit — a
      // 7kg/2-unit shipment's ₹198 forward leg must be split 2 ways (₹99/unit), not charged in
      // full to each of the 2 units it contains. Without this division, every unit in a bucket was
      // charged as if it alone caused the ENTIRE shipment's cost, inflating SnD by roughly the
      // average order size in that bucket (e.g. ~2x for 2-unit orders, ~4x for 4-unit orders).
      out[sku] = Object.entries(buckets).map(([slab, b]) => ({ slab: Number(slab), share: b.qty / totalQty, unitsPerOrder: b.lineCount > 0 ? b.qty / b.lineCount : 1 }))
    })
    return out
  }, [data])

  // Per-SKU D2C cost breakdown: logistics, fulfilment, payment gateway, software fee. All four are
  // now RESOLVED-ENGINE-BASED (confirmed 2026-10-22, "for SnD.. we have to apply the logistics cost
  // based on return type %ages.. so rto cost will be - total sold qty * RTO% .. and then apply the
  // sku/slab wise rate" — extended to every cost line per "i would suggest to change that too"),
  // not a real-line-item lookup. The old version summed each order-line's REAL, already-happened
  // Order_Status (Delivered/RTO/CIR/Exchange/Cancelled) — on an immature (recent) day, a unit that
  // will eventually RTO/CIR/Exchange hasn't posted that status yet, so its reverse-logistics leg
  // was silently missing from that day's SnD even though Net Revenue/COGS already assume a
  // rolling-rate share will come back (the same inconsistency fixed for netUnits earlier this
  // session). Payment Gateway/Software Fee don't themselves depend on return outcome any more than
  // Fulfilment does, but are included anyway so every D2C cost line derives from the SAME resolved
  // per-SKU totals (units, gross) Net Revenue/COGS already use — none left on raw per-line-item
  // sums. Filtered by d2cRegion/d2cSubCh so SND matches the revenue toggle selection. Now:
  //   rtoCost      = units × resolvedRtoPct      × (forward + rto)       [reverse leg]
  //   cirCost      = units × resolvedCirPct      × (forward + reverse)   [reverse leg]
  //   exchangeCost = units × resolvedExchangePct × (forward + reverse + forward) [2nd forward leg]
  //   cancelCost   = 0 (order never shipped)
  //   deliveredCost  = units × (1 − rtoPct − cirPct − exchangePct − cancelPct) × forward
  //   fulfilmentCost = units × rate.fulfilment       (one unit = one shipment, same convention as
  //                                                    the logistics legs above)
  //   paymentGwCost  = resolvedGross × 1.1%
  //   softwareFeeCost = units × ₹15
  // per SKU, using that SKU's own units-weighted average weight slab (shSkuWeightSlab, computed
  // below from the same skuCostRows) for the rate lookup — "sku/slab wise rate" — rather than each
  // individual line's own per-order weight. On a mature day this reduces to ~the same number the
  // old line-item lookup gave (the resolved rate IS the live rate there); only immature days differ.
  // Per SKU: Σunits, Σgross and Σ rto / cir / cancel / exchange units of shopify.resolvedDailySKU for
  // the selected sub-channel (api/_pnlAgg.js resolvedRatesBySku — shipped reduced, or from the rows).
  const shResolvedRatesBySku = useMemo(() => shopifyRatesBySku(data?.shopify, d2cSubCh === 'Mobility' ? 'mobility' : d2cSubCh === 'MyFrido' ? 'myfrido' : 'notIntl'), [data, d2cSubCh])

  const shSkuCosts = useMemo(() => {
    const rows = data?.shopify?.skuCostRows
    if (!sndRates || !rows?.length) return {}
    const bySku = {}
    rows.forEach(row => {
      const { sku, weightSlab, lineCount } = row
      if (!sku) return
      if (d2cSubCh === 'Mobility' && row.subChannel !== 'mobility') return
      if (d2cSubCh === 'MyFrido' && row.subChannel !== 'myfrido') return
      // Fallback: missing weight → treat as 2kg slab
      const effectiveSlab = weightSlab != null ? weightSlab : 2000
      const rate = rateForSlab(sndRates, effectiveSlab)
      // Stock-movement (₹4/kg) stays per line item, same as before — it's a fixed per-shipment
      // warehouse-transfer cost unrelated to return outcome.
      const stockMovement = rate ? (effectiveSlab / 1000) * 4 * lineCount : 0
      if (!bySku[sku]) bySku[sku] = { logistics: 0, fulfilment: 0, paymentGw: 0, softwareFee: 0 }
      bySku[sku].logistics += stockMovement
    })
    // Logistics' outcome-dependent leg (forward/rto/reverse), Fulfilment, Payment Gateway, and
    // Software Fee are ALL now resolved-units/resolved-gross-based per SKU (confirmed 2026-10-22,
    // "i would suggest to change that too"). Payment Gateway/Software Fee don't depend on return
    // outcome any more than Fulfilment does, but are moved here anyway for full consistency — every
    // cost line in D2C's SnD now derives from the SAME resolved per-SKU totals (units, gross) Net
    // Revenue/COGS already use, none left on raw per-line-item sums:
    //   paymentGwCost  = resolvedGross × 1.1%
    //   softwareFeeCost = resolvedUnits × ₹15
    // Logistics/Fulfilment are priced PER WEIGHT-SLAB BUCKET (shSkuWeightBuckets), not one blended
    // average slab (confirmed bug fix 2026-10-23 — see shSkuWeightBuckets' own comment) — the SKU's
    // resolved RTO%/CIR%/Exchange%/Delivered% split is applied identically within EACH bucket, and
    // each bucket is priced at its own real weight, then summed across buckets.
    Object.entries(shResolvedRatesBySku).forEach(([sku, r]) => {
      if (!r.units) return
      if (!bySku[sku]) bySku[sku] = { logistics: 0, fulfilment: 0, paymentGw: 0, softwareFee: 0 }
      bySku[sku].paymentGw += r.gross * 0.011
      bySku[sku].softwareFee += r.units * 15
      const { rtoPct, cirPct, cancelPct, exchPct, deliveredPct } = normalizeOutcomePcts(
        r.rtoUnits / r.units, r.cirUnits / r.units, r.cancelUnits / r.units, r.exchUnits / r.units
      )
      const buckets = shSkuWeightBuckets[sku] || [{ slab: shSkuWeightSlab[sku] != null ? shSkuWeightSlab[sku] : 2000, share: 1, unitsPerOrder: 1 }]
      buckets.forEach(({ slab, share, unitsPerOrder }) => {
        const rate = rateForSlab(sndRates, slab)
        if (!rate) return
        const bucketUnits = r.units * share
        // rate.forward/.rto/.reverse are PER-SHIPMENT costs — a shipment containing unitsPerOrder
        // units must divide that cost across them, not charge it in full to each unit (confirmed
        // bug fix 2026-10-23, see shSkuWeightBuckets' own comment for the "pack of 2 ships as ONE
        // box" business confirmation this corrects).
        const perUnitDivisor = unitsPerOrder > 0 ? unitsPerOrder : 1
        const outcomeLogistics =
          bucketUnits * rtoPct * (rate.forward + rate.rto) / perUnitDivisor +
          bucketUnits * cirPct * (rate.forward + rate.reverse) / perUnitDivisor +
          bucketUnits * exchPct * (rate.forward + rate.reverse + rate.forward) / perUnitDivisor +
          bucketUnits * deliveredPct * rate.forward / perUnitDivisor
        bySku[sku].logistics += outcomeLogistics
        bySku[sku].fulfilment += bucketUnits * rate.fulfilment / perUnitDivisor
      })
    })
    return bySku
  }, [sndRates, data, d2cSubCh, shResolvedRatesBySku, shSkuWeightSlab, shSkuWeightBuckets])

  // D2C S&D summed to the same {sku: totalCost} shape the Amazon-architecture `sndBySku` prop
  // expects (PnLFinancialTable's costsForSkus() only ever consumes a single combined number per
  // SKU) — the 4-component breakdown (logistics/fulfilment/paymentGw/softwareFee) itself has no
  // other consumer (no cost-breakdown tooltip/export column exists), so summing here is lossless
  // for everything downstream while still keeping shSkuCosts itself available if a future
  // breakdown view is added.
  const shSndBySku = useMemo(() => {
    const out = {}
    Object.entries(shSkuCosts).forEach(([sku, c]) => {
      out[sku] = (c.logistics || 0) + (c.fulfilment || 0) + (c.paymentGw || 0) + (c.softwareFee || 0)
    })
    return out
  }, [shSkuCosts])

  // Units-weighted average weight-slab per SKU for EBO — same purpose as shSkuWeightSlab above,
  // sourced from ebo.skuCostRows (real per-order_status/weight_slab rows, see eboStoreSkuCosts in
  // api/bq.js).
  const eboSkuWeightSlab = useMemo(() => {
    const rows = data?.ebo?.skuCostRows
    if (!rows?.length) return {}
    const totals = {}
    rows.forEach(row => {
      const { sku, weightSlab, totalQty } = row
      if (!sku || weightSlab == null) return
      if (!totals[sku]) totals[sku] = { weightedSum: 0, qty: 0 }
      totals[sku].weightedSum += weightSlab * (totalQty || 0)
      totals[sku].qty += (totalQty || 0)
    })
    const out = {}
    Object.entries(totals).forEach(([sku, t]) => { if (t.qty > 0) out[sku] = t.weightedSum / t.qty })
    return out
  }, [data])

  // Per-SKU weight-slab BUCKET shares for EBO — same fix/purpose as shSkuWeightBuckets above.
  const eboSkuWeightBuckets = useMemo(() => {
    const rows = data?.ebo?.skuCostRows
    if (!rows?.length) return {}
    const bySku = {}
    rows.forEach(row => {
      const { sku, weightSlab, totalQty, lineCount } = row
      if (!sku || weightSlab == null || !totalQty) return
      if (!bySku[sku]) bySku[sku] = { buckets: {}, totalQty: 0 }
      const b = bySku[sku].buckets[weightSlab] || (bySku[sku].buckets[weightSlab] = { qty: 0, lineCount: 0 })
      b.qty += totalQty
      b.lineCount += lineCount || 0
      bySku[sku].totalQty += totalQty
    })
    const out = {}
    Object.entries(bySku).forEach(([sku, { buckets, totalQty }]) => {
      if (totalQty <= 0) return
      // unitsPerOrder — same per-shipment-cost-division fix as D2C's shSkuWeightBuckets above.
      out[sku] = Object.entries(buckets).map(([slab, b]) => ({ slab: Number(slab), share: b.qty / totalQty, unitsPerOrder: b.lineCount > 0 ? b.qty / b.lineCount : 1 }))
    })
    return out
  }, [data])

  // EBO resolved per-SKU units/gross — same aggregation as shResolvedRatesBySku, sourced from
  // ebo.resolvedDailySKU (eboResolvedForMaps in api/bq.js, already built from the same
  // resolveDailySkuComponents() output as D2C's). EBO has no sub-channel split to filter by.
  const eboResolvedRatesBySku = useMemo(() => eboRatesBySku(data?.ebo), [data])

  // EBO S&D: same resolved-rate courier formula as D2C (confirmed 2026-10-22 — extending the D2C
  // fix "for SnD.. we have to apply the logistics cost based on return type %ages.." to EBO), using
  // resolved units/rates per SKU instead of each real order-line's already-happened orderStatus —
  // on an immature (recent) day the old per-line lookup silently priced that unit as "Delivered"
  // (cheapest leg) until the real outcome settled, understating SnD for recent dates the same way
  // D2C's did before this session's fix. ~70% of EBO orders are punched online and shipped
  // courier-direct from the warehouse, indistinguishable in the data from a normal D2C order, and
  // no field marks the remaining ~30% fulfilled directly from the physical store instead.
  // EBO_SND_SCALE approximates that in-store share's lower logistics cost as a flat 15% reduction
  // on the whole formula, rather than a per-order split (confirmed with user 2026-08-20 —
  // deliberately not modeling the separate ₹4/kg warehouse→store movement cost, since the two paths
  // can't be told apart; unlike D2C, EBO's skuCostRows carries no such stock-movement leg at all).
  const EBO_SND_SCALE = 0.85
  const eboSkuCosts = useMemo(() => {
    if (!sndRates) return {}
    const bySku = {}
    Object.entries(eboResolvedRatesBySku).forEach(([sku, r]) => {
      if (!r.units) return
      if (!bySku[sku]) bySku[sku] = { logistics: 0, fulfilment: 0, paymentGw: 0, softwareFee: 0 }
      bySku[sku].paymentGw += r.gross * 0.011
      bySku[sku].softwareFee += r.units * 15
      const { rtoPct, cirPct, cancelPct, exchPct, deliveredPct } = normalizeOutcomePcts(
        r.rtoUnits / r.units, r.cirUnits / r.units, r.cancelUnits / r.units, r.exchUnits / r.units
      )
      // Priced per weight-slab bucket, not one blended average slab — same fix as D2C's shSkuCosts.
      const buckets = eboSkuWeightBuckets[sku] || [{ slab: eboSkuWeightSlab[sku] != null ? eboSkuWeightSlab[sku] : 2000, share: 1, unitsPerOrder: 1 }]
      buckets.forEach(({ slab, share, unitsPerOrder }) => {
        const rate = rateForSlab(sndRates, slab)
        if (!rate) return
        const bucketUnits = r.units * share
        // Per-shipment rate divided across the shipment's real unit count — same fix as D2C.
        const perUnitDivisor = unitsPerOrder > 0 ? unitsPerOrder : 1
        const outcomeLogistics =
          bucketUnits * rtoPct * (rate.forward + rate.rto) / perUnitDivisor +
          bucketUnits * cirPct * (rate.forward + rate.reverse) / perUnitDivisor +
          bucketUnits * exchPct * (rate.forward + rate.reverse + rate.forward) / perUnitDivisor +
          bucketUnits * deliveredPct * rate.forward / perUnitDivisor
        bySku[sku].logistics += outcomeLogistics
        bySku[sku].fulfilment += bucketUnits * rate.fulfilment / perUnitDivisor
      })
    })
    return bySku
  }, [sndRates, eboResolvedRatesBySku, eboSkuWeightSlab, eboSkuWeightBuckets])
  const eboSndBySku = useMemo(() => {
    const out = {}
    Object.entries(eboSkuCosts).forEach(([sku, c]) => {
      out[sku] = ((c.logistics || 0) + (c.fulfilment || 0) + (c.paymentGw || 0) + (c.softwareFee || 0)) * EBO_SND_SCALE
    })
    return out
  }, [eboSkuCosts])

  // Store-wise EBO P&L, down to EBITDA (confirmed 2026-08-20). SnD reuses the identical
  // weight-slab formula as eboSkuCosts above (same EBO_SND_SCALE), just computed per (store, sku)
  // from ebo.storeSkuCostRows instead of per-SKU across the whole channel — a SKU sold from two
  // different stores gets two independent cost lines rather than one blended figure. Marketing
  // Spend uses the same flat 1.5%-of-Net-Revenue assumption as the channel-level eboAdSpendMap
  // above, applied per store. Fixed costs (rent/employee/CAM/utilities/software/volumetric rent)
  // come straight from ebo.storeRows[].fixedCosts (already resolved server-side in api/bq.js via
  // api/_store_pnl.js's Supabase fetch) — summed across every month the current date range spans,
  // since EBITDA here is for the whole selected range, not one specific month.
  const EBO_STORE_SPEND_RATE = 0.015
  const storePnLRows = useMemo(() => {
    const storeRows = data?.ebo?.storeRows
    if (!storeRows?.length) return []

    // Per (store, sku) SnD — same logistics/fulfilment/paymentGw/softwareFee formula as
    // eboSkuCosts, scaled by EBO_SND_SCALE, just keyed by store additionally.
    const skuCostRows = data?.ebo?.storeSkuCostRows || []
    const sndByStoreSku = {}
    if (sndRates?.length) {
      skuCostRows.forEach(row => {
        const { storeName, sku, orderStatus, weightSlab, lineCount, totalQty, grossIncGst } = row
        if (!storeName || !sku) return
        const effectiveSlab = weightSlab != null ? weightSlab : 2000
        const rate = rateForSlab(sndRates, effectiveSlab)
        let logistics = 0
        const fulfilment = rate ? rate.fulfilment * lineCount : 0
        if (rate) {
          const st = (orderStatus || '').toLowerCase()
          if (st === 'cancelled') logistics = 0
          else if (st === 'rto') logistics = (rate.forward + rate.rto) * lineCount
          else if (st === 'cir' || st === 'exchange' || st === 'return') logistics = (rate.forward + rate.reverse) * lineCount
          else logistics = rate.forward * lineCount
        }
        const paymentGw = grossIncGst * 0.011
        const softwareFee = totalQty * 15
        const key = `${storeName}::${sku}`
        sndByStoreSku[key] = (sndByStoreSku[key] || 0) + (logistics + fulfilment + paymentGw + softwareFee) * EBO_SND_SCALE
      })
    }
    // COGS per (store, sku) — net units (gross − cancelled/RTO/CIR/return/exchange) × a per-unit
    // COGS rate. The rate itself (real cogsMonthlyMap entry, blended across the months this
    // range touches, or the ASP-based estimate fallback) is
    // computed ONCE per SKU at the CHANNEL-WIDE grain (same ASP the Financial View's skuMap/
    // costsForSkus() uses — gross ÷ units summed across every store), not re-derived per store from
    // that store's own narrower ASP — confirmed 2026-08-20 the user wants Store-wise's Total row to
    // match the Financial View bit-for-bit through CM2. Computing the ASP-fallback per store instead
    // (each store's own gross/netUnits ratio) is legitimate but produces a slightly different
    // number whenever a SKU's per-store ASP differs from its channel-wide ASP — a real, if small
    // (~0.15% of COGS observed), rounding gap versus the Financial View's one-rate-per-SKU figure.
    const perUnitCogsBySku = {}
    if (cogsMonthlyMap) {
      const channelUnitsBySku = {}
      const channelGrossBySku = {}
      skuCostRows.forEach(row => {
        const { sku, totalQty, grossIncGst } = row
        if (!sku) return
        channelUnitsBySku[sku] = (channelUnitsBySku[sku] || 0) + totalQty
        channelGrossBySku[sku] = (channelGrossBySku[sku] || 0) + grossIncGst
      })
      Object.keys(channelUnitsBySku).forEach(sku => {
        const units = channelUnitsBySku[sku] || 0
        const asp = units > 0 ? (channelGrossBySku[sku] || 0) / units : 0
        perUnitCogsBySku[sku] = getCogsForRange({ sku, units, startDate: filters.start, endDate: filters.end, cogsMonthlyMap, asp }).perUnitBlended
      })
    }
    const cogsByStoreSku = {}
    if (cogsMonthlyMap) {
      const netUnitsByStoreSku = {}
      skuCostRows.forEach(row => {
        const { storeName, sku, orderStatus, totalQty } = row
        if (!storeName || !sku) return
        const key = `${storeName}::${sku}`
        const st = (orderStatus || '').toLowerCase()
        const isReturnLike = st === 'cancelled' || st === 'rto' || st === 'cir' || st === 'exchange' || st === 'return'
        netUnitsByStoreSku[key] = (netUnitsByStoreSku[key] || 0) + (isReturnLike ? 0 : totalQty)
      })
      Object.entries(netUnitsByStoreSku).forEach(([key, netUnits]) => {
        const sku = key.split('::')[1]
        const perUnitCogs = perUnitCogsBySku[sku] || 0
        if (perUnitCogs > 0 || netUnits > 0) cogsByStoreSku[key] = perUnitCogs * netUnits
      })
    }
    // Aggregate SnD/COGS from (store, sku) grain up to (store) grain — the store P&L row itself
    // doesn't need per-SKU detail, only the store-level total.
    const sndByStore = {}
    Object.entries(sndByStoreSku).forEach(([key, v]) => {
      const storeName = key.split('::')[0]
      sndByStore[storeName] = (sndByStore[storeName] || 0) + v
    })
    const anySndByStore = new Set(Object.keys(sndByStore))
    const cogsByStore = {}
    const anyCogsByStore = new Set()
    Object.entries(cogsByStoreSku).forEach(([key, v]) => {
      const storeName = key.split('::')[0]
      cogsByStore[storeName] = (cogsByStore[storeName] || 0) + v
      anyCogsByStore.add(storeName)
    })

    // storeRows is (store, month) grain — collapse to one row per store for the selected range.
    // fix/pnl-data item 4:
    //  - "Unmapped / Other" / "Ignored (UTSAV)" (api/_store_pnl.js) are real EBO sales from POS ids
    //    that aren't mapped stores; they carry revenue and margins but no store fixed costs.
    //  - Rent and utilities are monthly figures; each month is pro-rated to the days of it inside
    //    the selected range (rent from the % of Net fallback already scales with the range, so it
    //    isn't pro-rated again).
    //  - A fixed-cost line with no sheet row stays null ("Not available"), never 0.
    const NOT_A_STORE = new Set(['Unmapped / Other', 'Ignored (UTSAV)'])
    const rangeStart = filters.start ? new Date(`${filters.start}T00:00:00`) : null
    const rangeEnd = filters.end ? new Date(`${filters.end}T00:00:00`) : null
    const monthShare = monthKey => {
      if (!rangeStart || !rangeEnd || !monthKey) return 1
      const [y, m] = monthKey.split('-').map(Number)
      const first = new Date(y, m - 1, 1), last = new Date(y, m, 0)
      const from = rangeStart > first ? rangeStart : first, to = rangeEnd < last ? rangeEnd : last
      const days = Math.round((to - from) / 86400000) + 1
      return days > 0 ? days / last.getDate() : 0
    }
    const addCost = (cur, v) => (v == null ? cur : (cur || 0) + v)
    const byStore = {}
    storeRows.forEach(row => {
      const { storeName } = row
      if (!byStore[storeName]) {
        byStore[storeName] = {
          storeName, isBucket: NOT_A_STORE.has(storeName), gross: 0, excRev: 0, netRev: 0, cancelRev: 0, rtoRev: 0, returnRev: 0, cirRev: 0,
          orders: 0, units: 0, rentProRated: false,
          fixedCosts: { rent: null, utilities: null, employeeCost: null, cam: null, software: null, volumetricRent: null },
        }
      }
      const s = byStore[storeName]
      s.gross += row.gross || 0
      s.excRev += row.excRev || 0
      s.netRev += row.netRev || 0
      s.cancelRev += row.cancelRev || 0
      s.rtoRev += row.rtoRev || 0
      s.returnRev += row.returnRev || 0
      s.cirRev += row.cirRev || 0
      s.orders += row.orders || 0
      s.units += row.units || 0
      if (s.isBucket) return
      const fc = row.fixedCosts || {}
      const share = monthShare(row.month)
      if (share < 1) s.rentProRated = true
      s.fixedCosts.rent = addCost(s.fixedCosts.rent, fc.rent == null ? null : fc.rentIsPctOfNet ? fc.rent : fc.rent * share)
      s.fixedCosts.utilities = addCost(s.fixedCosts.utilities, fc.utilities == null ? null : fc.utilities * share)
      s.fixedCosts.employeeCost = addCost(s.fixedCosts.employeeCost, fc.employeeCost)
      s.fixedCosts.cam = addCost(s.fixedCosts.cam, fc.cam)
      s.fixedCosts.software = addCost(s.fixedCosts.software, fc.software)
      s.fixedCosts.volumetricRent = addCost(s.fixedCosts.volumetricRent, fc.volumetricRent)
    })

    // Net Revenue is each store's own (no rescale to the channel total any more: the old ×1.12
    // factor spread unmapped stores' revenue over the mapped ones — fix/pnl-data item 4).
    return Object.values(byStore).map(s => {
      const cogs = anyCogsByStore.has(s.storeName) ? cogsByStore[s.storeName] : null
      const gm = cogs != null ? s.netRev - cogs : null
      const snd = anySndByStore.has(s.storeName) ? sndByStore[s.storeName] : null
      const cm1 = gm != null && snd != null ? gm - snd : null
      const spend = s.netRev * EBO_STORE_SPEND_RATE
      const cm2 = cm1 != null ? cm1 - spend : null
      const known = Object.values(s.fixedCosts).filter(v => v != null)
      const totalFixedCosts = known.length ? known.reduce((a, b) => a + b, 0) : null
      // EBITDA is partial: only the fixed-cost lines that have data (today rent + utilities).
      const ebitda = !s.isBucket && cm2 != null ? cm2 - (totalFixedCosts || 0) : null
      return { ...s, cogs, gm, snd, cm1, spend, cm2, totalFixedCosts, ebitda }
    }).sort((a, b) => (a.isBucket - b.isBucket) || (b.gross - a.gross))
  }, [data, sndRates, cogsMonthlyMap, filters.start, filters.end])

  // Offline S&D: ₹8/kg transport (on total net weight moved) + a weight-wise fulfilment cost
  // (confirmed 2026-08-20, supersedes the earlier flat ₹9/kg-only formula). Fulfilment reuses the
  // same D2C/EBO rate card (snd-rates.json) but its `fulfilment` figure (VAS + storage + box-in —
  // see the rate-card build formula) is a cost to store/handle/box ONE unit at that unit's own
  // weight, so it's looked up PER UNIT SOLD at the SKU's per-unit weight (unitWeightGms) and
  // multiplied by units — not once for the SKU's aggregate total weight (that undercounted
  // fulfilment for any SKU shipped across many units, since one lookup was applied regardless of
  // how many units it actually covered). fulfilmentForWeight brackets to the highest slab <= the
  // given weight (D2C/EBO's rateForSlab does an exact match instead, since they always have a
  // real discrete weightSlab value per order-line; offline's item-master weight is continuous).
  // Scoped to the selected offlineSub (all/b2b/Stockist/misc) the same way offSkuData/
  // offSubCatData above are; "all" combines every sub-channel's units/weight per SKU first, so a
  // SKU sold across multiple sub-channels is costed once on its true combined total.
  const OFFLINE_TRANSPORT_PER_KG = 20
  // Payment gateway fee = 1.1% of (gross, exc-GST) Sales revenue — confirmed 2026-08-20, applies
  // only to sub-channels that actually take card/UPI payment at point of sale (B2B, Stockist);
  // Miscellaneous settles by other means (credit terms / cash-and-carry) so no gateway
  // fee applies there. Must be computed per (subChannel, sku) row BEFORE the cross-sub-channel
  // aggregation below — collapsing rows into one bySku total first would lose which sub-channel
  // each unit of revenue came from, silently applying (or skipping) the fee for the wrong rows
  // once "all" combines multiple sub-channels for the same SKU.
  const OFFLINE_PAYMENT_GW_RATE = 0.011
  const offlinePaymentGwSubChannels = sc => {
    const isB2B = sc === 'Shopify B2B' || sc?.startsWith('Offline_B2B')
    const isStockist = sc?.startsWith('Stockist')
    return isB2B || isStockist
  }
  const offSndBySku = useMemo(() => {
    const rows = data?.offline?.skuRows
    if (!rows?.length || !sndRates) return {}
    const isB2B = sc => sc === 'Shopify B2B' || sc?.startsWith('Offline_B2B')
    const isStockist = sc => sc?.startsWith('Stockist')
    const filtered = offlineSub === 'all' ? rows
      : offlineSub === 'b2b' ? rows.filter(r => isB2B(r.subChannel))
      : offlineSub === 'Stockist' ? rows.filter(r => isStockist(r.subChannel))
      : offlineSub === 'misc' ? rows.filter(r => !isB2B(r.subChannel) && !isStockist(r.subChannel))
      : rows.filter(r => r.subChannel === offlineSub)
    const bySku = {}
    filtered.forEach(row => {
      if (!row.sku) return
      if (!bySku[row.sku]) bySku[row.sku] = { weightGms: 0, units: 0, unitWeightGms: row.unitWeightGms || 0, paymentGw: 0 }
      bySku[row.sku].weightGms += row.weightGms || 0
      bySku[row.sku].units += row.units || 0
      // unitWeightGms is constant per SKU (item-master value) — keep the first non-zero sighting
      // rather than overwrite with a later 0 from a sub-channel row missing the join.
      if (!bySku[row.sku].unitWeightGms && row.unitWeightGms) bySku[row.sku].unitWeightGms = row.unitWeightGms
      if (offlinePaymentGwSubChannels(row.subChannel)) {
        bySku[row.sku].paymentGw += (row.excRev || 0) * OFFLINE_PAYMENT_GW_RATE
      }
    })
    const out = {}
    Object.entries(bySku).forEach(([sku, { weightGms, units, unitWeightGms, paymentGw }]) => {
      const transport = (weightGms / 1000) * OFFLINE_TRANSPORT_PER_KG
      const rate = fulfilmentForWeight(sndRates, unitWeightGms)
      const fulfilment = (rate ? rate.fulfilment : 0) * units
      out[sku] = transport + fulfilment + paymentGw
    })
    return out
  }, [data, offlineSub, sndRates])

  // Option lists for the Offline Sales P&L tab's Category/Sub-category/Super Category filter
  // dropdowns — every distinct real value seen in data.offline.skuRows, independent of the current
  // filter selections (so picking one filter never narrows what the others can still be set to).
  const offCatFilterOptions = useMemo(() => {
    const rows = data?.offline?.skuRows || []
    return {
      category: [...new Set(rows.map(r => r.category).filter(Boolean))].sort(),
      subCategory: [...new Set(rows.map(r => r.subCategory).filter(Boolean))].sort(),
      categoryFinance: [...new Set(rows.map(r => r.categoryFinance).filter(Boolean))].sort(),
    }
  }, [data])

  // The Offline Sales P&L tab's own Filters drawer (replaces the generic Category/Sub-category
  // filtersSlot passed in from App.jsx for every other tab — that one only ever reaches the Sales
  // tab's live fetch via filters.category/subCategory, so it was a no-op here; see offCategoryFilter
  // state decl above). Reuses the shared FilterDrawer shell (same look as every other tab's Filters
  // button) with the 3 OffCatFilterPop controls as its body, so it stays visually consistent.
  const offFiltersChips = [
    ...offCategoryFilter.map(v => ({ key: `cat:${v}`, label: `Category: ${v}`, onRemove: () => setOffCategoryFilter(f => f.filter(x => x !== v)) })),
    ...offSubCategoryFilter.map(v => ({ key: `subcat:${v}`, label: `Sub-category: ${v}`, onRemove: () => setOffSubCategoryFilter(f => f.filter(x => x !== v)) })),
    ...offCategoryFinanceFilter.map(v => ({ key: `scat:${v}`, label: `Super Category: ${v}`, onRemove: () => setOffCategoryFinanceFilter(f => f.filter(x => x !== v)) })),
  ]
  const offFiltersCount = offCategoryFilter.length + offSubCategoryFilter.length + offCategoryFinanceFilter.length
  const offFiltersSlot = (
    <FilterDrawer
      title="Filters"
      count={offFiltersCount}
      chips={offFiltersChips}
      onClear={() => { setOffCategoryFilter([]); setOffSubCategoryFilter([]); setOffCategoryFinanceFilter([]) }}
    >
      <SearchableSelect multi options={offCatFilterOptions.categoryFinance} value={offCategoryFinanceFilter} onChange={setOffCategoryFinanceFilter} placeholder="All Super Categories" dropdownWidth={320} />
      <SearchableSelect multi options={offCatFilterOptions.category} value={offCategoryFilter} onChange={setOffCategoryFilter} placeholder="All Categories" />
      <SearchableSelect multi options={offCatFilterOptions.subCategory} value={offSubCategoryFilter} onChange={setOffSubCategoryFilter} placeholder="All Sub-categories" dropdownWidth={320} />
    </FilterDrawer>
  )

  // Per-SKU weight (constant, item-master value) used by offSndBySku above — re-derived here as
  // its own small map so offlineProductList below can look up a SKU's weight without re-scanning
  // data.offline.skuRows a second time per product.
  const offlineSkuWeightGm = useMemo(() => {
    const rows = data?.offline?.skuRows
    if (!rows?.length) return {}
    const out = {}
    rows.forEach(r => { if (r.sku && !out[r.sku] && r.unitWeightGms) out[r.sku] = r.unitWeightGms })
    return out
  }, [data])

  // Amazon Seller Central S&D: real per-MasterSKU cost from the settlement report (see
  // amzSCSettlement in api/bq.js) — no rate-card estimate needed, unlike Shopify. Only
  // meaningful for the "Seller Central" view; Vendor Central has no settlement report, so this
  // is intentionally not applied when amzChannelView is 'all' or 'vc' (would silently attribute
  // an SC-only cost to VC's share of a combined SKU row).
  const amzSndBySku = data?.amzSC?.sndBySku
  // Amazon Vendor Central S&D: stock movement only, ₹10/kg (VC selling price is the PO rate since
  // 2026-12-21, so no margin%), see amzVCMatrix.sndBySku in api/bq.js — different from SC's real
  // settlement cost, per user directive that SC/VC S&D need separate approaches. Only meaningful for the
  // "Vendor Central" view, same isolation logic as amzSndBySku above.
  const amzVCSndBySku = data?.amzVCMatrix?.sndBySku
  // Amazon "All" (SC+VC combined) S&D: sum of both channels' own SnD per SKU — a SKU sold
  // through BOTH SC and VC gets both its real settlement cost AND its VC stock-movement cost
  // added together, matching how gross/units/etc already combine SC+VC on this view (see
  // pickAmz below). Without this, "All" would show blank SnD/CM1 and marketing-spend/CM2
  // (added here) would have nothing to subtract from.
  const amzAllSndBySku = useMemo(() => {
    const merged = {}
    Object.entries(amzSndBySku || {}).forEach(([sku, v]) => { merged[sku] = (merged[sku] || 0) + v })
    Object.entries(amzVCSndBySku || {}).forEach(([sku, v]) => { merged[sku] = (merged[sku] || 0) + v })
    return merged
  }, [amzSndBySku, amzVCSndBySku])
  // Amazon marketing spend by SubCategory — reused verbatim from the Ads tab's own "By Product"
  // breakdown (data.ads.categoryBreakdown.productRows, platform === 'Amazon') so the PnL tab's
  // Marketing Spend/CM2 numbers are always identical to what the Ads tab already shows, never a
  // separately-derived figure that could silently drift from it.
  // productRows undercounts vs. the true per-Category total (categoryRows/adsTotals) by design —
  // it's built by iterating SALES data and looking up matching ad spend, so any ad spend whose
  // target doesn't fully attribute down to a SubCategory with matching sales in this exact range
  // falls through. Rescale each Category's SubCategory spend up so it sums EXACTLY to that
  // Category's real total (categoryRows), so the PnL total always ties out to the Ads tab's
  // headline Total Spend number — never silently short by the unattributed remainder.
  const amzAdSpendMap = useMemo(() => {
    const productRows = (data?.ads?.categoryBreakdown?.productRows || []).filter(r => r.platform === 'Amazon')
    const categoryRows = (data?.ads?.categoryBreakdown?.categoryRows || []).filter(r => r.platform === 'Amazon')

    const productSpendByCat = {}
    productRows.forEach(r => {
      const cat = r.category || 'Others'
      productSpendByCat[cat] = (productSpendByCat[cat] || 0) + (r.spend || 0)
    })
    const catTotalSpend = {}
    categoryRows.forEach(r => { catTotalSpend[r.category || 'Others'] = r.spend || 0 })

    // Only keys that actually exist as an Amazon SubCategory (SC or VC) for THIS date range can
    // ever be reached by kpiSummary (it sums activeAdSpendMap[sc] only for sc keys present in
    // amzSubCatData) — a productRows subCategory that doesn't exactly match a real SubCategory
    // (renamed/discontinued/spelling drift) would otherwise sit under an orphaned key forever
    // summed into nothing, silently undercounting Marketing Spend/CM2 versus the Ads tab's raw
    // Amazon total (same class of bug fixed for D2C's pnlAdSpendMap — see api/bq.js comment).
    const validSubCats = new Set()
    Object.values(data?.amzSC?.subCatChannel || {}).forEach(scMap => Object.keys(scMap).forEach(sc => validSubCats.add(sc)))
    Object.values(data?.amzVCMatrix?.subCatData || {}).forEach(scMap => Object.keys(scMap).forEach(sc => validSubCats.add(sc)))

    const map = {}
    productRows.forEach(r => {
      const cat = r.category || 'Others'
      const keyRaw = r.subCategory || 'Others'
      const key = validSubCats.has(keyRaw) ? keyRaw : 'Others'
      const catProductSum = productSpendByCat[cat] || 0
      const catTrueTotal = catTotalSpend[cat]
      // Scale factor: if this Category's true total is known and its product-level sum is
      // short of it, scale every SubCategory's spend up proportionally so they sum exactly to
      // the true total. Falls back to 1 (no scaling) if either side is zero/unknown.
      const scale = catProductSum > 0 && catTrueTotal != null ? catTrueTotal / catProductSum : 1
      map[key] = (map[key] || 0) + (r.spend || 0) * scale
    })
    return map
  }, [data])

  // Flipkart marketing spend by SubCategory — same reuse-and-rescale pattern as amzAdSpendMap
  // above, filtered to platform === 'Flipkart' instead of 'Amazon', so the PnL tab's Marketing
  // Spend/CM2 numbers for Flipkart always match the Ads tab's own Flipkart breakdown.
  const fkAdSpendMap = useMemo(() => {
    const productRows = (data?.ads?.categoryBreakdown?.productRows || []).filter(r => r.platform === 'Flipkart')
    const categoryRows = (data?.ads?.categoryBreakdown?.categoryRows || []).filter(r => r.platform === 'Flipkart')

    const productSpendByCat = {}
    productRows.forEach(r => {
      const cat = r.category || 'Others'
      productSpendByCat[cat] = (productSpendByCat[cat] || 0) + (r.spend || 0)
    })
    const catTotalSpend = {}
    categoryRows.forEach(r => { catTotalSpend[r.category || 'Others'] = r.spend || 0 })

    // Same orphaned-key protection as amzAdSpendMap: only fold into a real Flipkart SubCategory
    // name for this date range, otherwise 'Others' — data.flipkart.subCategories is the exact
    // universe activeData.subCatData exposes for the Flipkart tab elsewhere in this file.
    const validSubCats = new Set()
    ;(data?.flipkart?.subCategories || []).forEach(x => validSubCats.add(x.subcategory))

    const map = {}
    productRows.forEach(r => {
      const cat = r.category || 'Others'
      const keyRaw = r.subCategory || 'Others'
      const key = validSubCats.has(keyRaw) ? keyRaw : 'Others'
      const catProductSum = productSpendByCat[cat] || 0
      const catTrueTotal = catTotalSpend[cat]
      const scale = catProductSum > 0 && catTrueTotal != null ? catTrueTotal / catProductSum : 1
      map[key] = (map[key] || 0) + (r.spend || 0) * scale
    })
    return map
  }, [data])

  // Blinkit/Zepto/Instamart marketing spend by SubCategory — identical reuse-and-rescale
  // pattern as amzAdSpendMap/fkAdSpendMap above. fact_all_platform_ads_report already carries
  // Blinkit/Zepto/Instamart rows (confirmed via adsCategoryBreakdown, which includes them in
  // its sales_rev_raw Channel filter) — this was previously just never read on the frontend.
  const qcAdSpendMap = useMemo(() => {
    const platforms = ['Blinkit', 'Zepto', 'Instamart']
    const result = {}
    platforms.forEach(platform => {
      const productRows = (data?.ads?.categoryBreakdown?.productRows || []).filter(r => r.platform === platform)
      const categoryRows = (data?.ads?.categoryBreakdown?.categoryRows || []).filter(r => r.platform === platform)

      const productSpendByCat = {}
      productRows.forEach(r => {
        const cat = r.category || 'Others'
        productSpendByCat[cat] = (productSpendByCat[cat] || 0) + (r.spend || 0)
      })
      const catTotalSpend = {}
      categoryRows.forEach(r => { catTotalSpend[r.category || 'Others'] = r.spend || 0 })

      const validSubCats = new Set()
      const channelKey = platform.toLowerCase()
      ;(data?.[channelKey]?.subCategories || []).forEach(x => validSubCats.add(x.subcategory))

      const map = {}
      productRows.forEach(r => {
        const cat = r.category || 'Others'
        const keyRaw = r.subCategory || 'Others'
        const key = validSubCats.has(keyRaw) ? keyRaw : 'Others'
        const catProductSum = productSpendByCat[cat] || 0
        const catTrueTotal = catTotalSpend[cat]
        const scale = catProductSum > 0 && catTrueTotal != null ? catTrueTotal / catProductSum : 1
        map[key] = (map[key] || 0) + (r.spend || 0) * scale
      })
      result[channelKey] = map
    })
    return result
  }, [data])

  const channelData = useMemo(() => {
    if (!data) return null

    // ── All Channels (consolidated) ──
    const allSubCatData = {}
    Object.entries(data.subCatMap || {}).forEach(([k, v]) => {
      const [cat, sc] = k.split('::')
      if (!allSubCatData[cat]) allSubCatData[cat] = {}
      allSubCatData[cat][sc || 'Others'] = pick(v)
    })
    const allSkuData = {}
    ;(data.skuRows || []).forEach(x => {
      const cat = x.category || 'Others', sc = x.subCategory || 'Others', sku = x.sku
      if (!sku) return
      if (!allSkuData[cat]) allSkuData[cat] = {}
      if (!allSkuData[cat][sc]) allSkuData[cat][sc] = {}
      if (!allSkuData[cat][sc][sku]) allSkuData[cat][sc][sku] = { rev: 0, units: 0 }
      allSkuData[cat][sc][sku].rev += x.rev || 0
      allSkuData[cat][sc][sku].units += x.units || 0
    })

    // ── D2C / Shopify — filtered by region + sub-channel toggles ──
    const sh = data.shopify || {}
    // Derived from sh.skuMap (confirmed 2026-10-22) — NOT the separate salesCategoryOrders/
    // pnlSalesRows query this used to read. skuMap's cancelRev/rtoRev/cirRev/exchRev are already
    // resolved-engine-correct (api/bq.js's shResolvedBySkuSubCh override) and carry subChannelRows
    // per SKU, so this single source gives PnL both the sub-channel filterability pnlSalesRows
    // used to provide AND the resolved Return%/Net Revenue Sales tab already shows — the two can
    // no longer silently disagree for D2C (confirmed explicit requirement: "can't we use the
    // same?").
    const subChKeyForSubCat = d2cSubCh === 'MyFrido' ? 'myfrido' : d2cSubCh === 'Mobility' ? 'mobility' : null
    const shSubCatData = {}
    Object.entries(sh.skuMap || {}).forEach(([cat, scMap]) => {
      Object.entries(scMap).forEach(([sc, skuMap_]) => {
        Object.values(skuMap_).forEach(v => {
          const rows = v.subChannelRows || {}
          const keys = subChKeyForSubCat
            ? (rows[subChKeyForSubCat] ? [subChKeyForSubCat] : [])
            : Object.keys(rows).filter(k => k !== 'shopify international')
          if (keys.length === 0) return
          if (!shSubCatData[cat]) shSubCatData[cat] = {}
          if (!shSubCatData[cat][sc]) shSubCatData[cat][sc] = { rev: 0, excRev: 0, units: 0, returnUnits: 0, cancelRev: 0, codCancelRev: 0, rtoRev: 0, cirRev: 0, exchRev: 0, returnRev: 0 }
          const acc = shSubCatData[cat][sc]
          keys.forEach(k => {
            const r = rows[k]
            acc.rev += r.rev || 0; acc.excRev += r.excRev || 0; acc.units += r.units || 0
            acc.returnUnits += r.returnUnits || 0; acc.cancelRev += r.cancelRev || 0
            acc.codCancelRev += r.codCancelRev || 0; acc.rtoRev += r.rtoRev || 0
            acc.cirRev += r.cirRev || 0; acc.exchRev += r.exchRev || 0
          })
        })
      })
    })
    Object.keys(shSubCatData).forEach(cat => Object.keys(shSubCatData[cat]).forEach(sc => { shSubCatData[cat][sc] = pick(shSubCatData[cat][sc]) }))
    // netScale reconciles PnL's row-level blended-GST-ratio Net Revenue to the Sales tab's more
    // precise whole-range netCalc.netRev (real per-line-item GST summed over completed orders
    // only) — confirmed 2026-08-19 the two tabs should tie out exactly rather than differ by a
    // small methodology margin. Computed once here (needed by both shDailyPnL below and the
    // `shopify` channelData block further down) as (Sales tab's authoritative total) ÷ (this same
    // row set's raw, unscaled netOf() sum). 'all' (Overall D2C) reconciles to sh.netCalc.netRev;
    // 'MyFrido' reconciles to subChannelMap.MyFrido.netCalc.netRev (added alongside bySubChannel
    // in api/bq.js). Mobility is excluded — it already has its own exact manager-defined whitelist
    // override, which must stay unscaled.
    // D2C net = MyFrido net + Mobility net (option C, docs/responsive/PNL_D2C_NET_OPTION_C.md), the SAME numbers as Sales: the shared helper
    // api/_d2cNet.js via src/pnl/d2cNetPnl.js. Overall D2C: MyFrido rows at the MyFrido scale + Mobility rows at the manager whitelist net
    // (per Category::SubCategory), so the products add up to the channel net. MyFrido: scale targets the helper's MyFrido net. Mobility: unscaled
    // (its whitelist override is applied on the aggregate below). A payload without sub-channel data keeps the former reconciliation.
    const d2cC = d2cSubCh === 'all' && sh.skuMap && data.subChannelMap?.MyFrido && data.subChannelMap?.Mobility ? d2cOverallRows(sh, shSubCatData, data.subChannelMap) : null
    const shNetScale = (() => {
      if (d2cSubCh === 'Mobility') return 1
      if (d2cC) return d2cC.netScale
      if (d2cSubCh === 'MyFrido' && data.subChannelMap?.MyFrido) return sub1Scale(sh, shSubCatData, 'myfrido', data.subChannelMap)
      const rawNet = netOf(shSubCatData).net
      const { gross: resolvedGross, totalReturnRev: resolvedReturnRev } = shopifyNetScaleSums(sh, subChKeyForSubCat || 'notIntl')
      const excRevTarget = netOf(shSubCatData).excRev
      const gstRatio = resolvedGross > 0 ? 1 - (excRevTarget / resolvedGross) : 0
      const target = (resolvedGross - resolvedReturnRev) * (1 - gstRatio)
      return (target != null && rawNet > 0) ? target / rawNet : 1
    })()
    const shOverallMobMap = d2cC ? d2cC.override : {}
    const shSkuData = {}
    const subChKey = d2cSubCh === 'MyFrido' ? 'myfrido' : d2cSubCh === 'Mobility' ? 'mobility' : null
    Object.entries(sh.skuMap || {}).forEach(([cat, scMap]) => {
      shSkuData[cat] = {}
      Object.entries(scMap).forEach(([sc, skMap]) => {
        shSkuData[cat][sc] = {}
        Object.entries(skMap).forEach(([sku, v]) => {
          const rows = v.subChannelRows || {}
          const keys = subChKey
            ? (rows[subChKey] ? [subChKey] : [])
            : Object.keys(rows).filter(k => k !== 'shopify international')
          if (keys.length === 0) return
          const agg = { rev: 0, excRev: 0, units: 0, returnUnits: 0, cancelRev: 0, codCancelRev: 0, rtoRev: 0, cirRev: 0, exchRev: 0, returnRev: 0 }
          keys.forEach(k => { const r = rows[k]; Object.keys(agg).forEach(f => { agg[f] = (agg[f] || 0) + (r[f] || 0) }) })
          shSkuData[cat][sc][sku] = pick(agg)
        })
      })
    })

    // ── EBO ──
    const ebo = data.ebo || {}
    const eboSubCatData = {}
    Object.entries(ebo.subCatMap || {}).forEach(([k, v]) => {
      const [cat, sc] = k.split('::')
      if (!eboSubCatData[cat]) eboSubCatData[cat] = {}
      eboSubCatData[cat][sc || 'Others'] = pick(v)
    })
    // EBO Marketing Spend: flat assumed rate, 1.5% of each SubCategory's own Net Revenue
    // (confirmed 2026-08-20) — a placeholder assumption, same pattern as D2C's flat 1.1% payment
    // gateway rate, until/unless a real EBO marketing cost source exists. Built here (not inside
    // PnLFinancialTable) using the same netRevenueOf() every row/SKU in the table already calls,
    // so `spend = 1.5% × r.net` lines up exactly with the Net Rev the table actually displays for
    // that row — summed by bare SubCategory (not Category::SubCategory) to match adSpendMap's own
    // lookup key (adSpendMap[sc]), consistent with how every other channel's adSpendMap is keyed.
    const EBO_SPEND_RATE = 0.015
    const eboAdSpendMap = {}
    Object.entries(eboSubCatData).forEach(([, scMap]) => {
      Object.entries(scMap).forEach(([sc, d]) => {
        const net = netRevenueOf(d).net
        eboAdSpendMap[sc] = (eboAdSpendMap[sc] || 0) + net * EBO_SPEND_RATE
      })
    })
    const eboSkuData = {}
    Object.entries(ebo.skuMap || {}).forEach(([cat, scMap]) => {
      eboSkuData[cat] = {}
      Object.entries(scMap).forEach(([sc, skMap]) => {
        eboSkuData[cat][sc] = {}
        Object.entries(skMap).forEach(([sku, v]) => { eboSkuData[cat][sc][sku] = pick(v) })
      })
    })
    // Reconciles to the SAME resolved engine Sales tab uses (ebo.resolvedDailySKU), not the old
    // eboNetCalc.netRev (raw/live Order_Status revenue) — confirmed 2026-10-22, same fix as D2C's
    // shNetScale above. See resolvedNetScale()'s doc comment for why.
    const eboNetScale = resolvedNetScale(channelNetScaleSums(ebo), eboSubCatData)

    // ── Amazon (SC + VC combined, filtered by amzChannelView) ──
    const amzSC = data.amzSC || {}
    const amzVCMatrix = data.amzVCMatrix || {}
    const showSC = amzChannelView !== 'vc'
    const showVC = amzChannelView !== 'sc'
    const pickAmz = (scChData, vc) => {
      const r = {}
      ;['rev', 'excRev', 'units', 'returnedUnits', 'cancelRev', 'rtoRev', 'cirRev', 'exchRev', 'returnRev'].forEach(k => {
        r[k] = (showSC ? (scChData?.FBA?.[k] || 0) + (scChData?.MFN?.[k] || 0) : 0) + (showVC ? (vc?.[k] || 0) : 0)
      })
      return r
    }
    // Key-space for category/subcategory/SKU iteration must itself be scoped to the selected
    // view — 'sc' should only ever produce rows that exist in SC's own data, never a phantom
    // zero-value row whose only reason for existing is that the SKU/category appears in VC.
    const allScSub = amzSC.subCatChannel || {}
    const allVcSub = amzVCMatrix.subCatData || {}
    // True combined Amazon (SC+VC) gross revenue, computed independent of amzChannelView, so
    // Seller Central's / Vendor Central's own "% of total" Gross Revenue KPI card always means
    // "% of Amazon's whole business" regardless of which toggle is currently selected.
    let amzTotalGross = 0
    Object.values(allScSub).forEach(scMap => Object.values(scMap).forEach(d => {
      amzTotalGross += (d.FBA?.rev || 0) + (d.MFN?.rev || 0)
    }))
    Object.values(allVcSub).forEach(scMap => Object.values(scMap).forEach(d => { amzTotalGross += d.rev || 0 }))
    const subCatKeySource = amzChannelView === 'sc' ? [allScSub] : amzChannelView === 'vc' ? [allVcSub] : [allScSub, allVcSub]
    const amzSubCatData = {}
    new Set(subCatKeySource.flatMap(m => Object.keys(m))).forEach(cat => {
      amzSubCatData[cat] = {}
      new Set(subCatKeySource.flatMap(m => Object.keys(m[cat] || {}))).forEach(sc => {
        amzSubCatData[cat][sc] = pickAmz(allScSub[cat]?.[sc], allVcSub[cat]?.[sc])
      })
    })
    const allScSku = amzSC.skuChannel || {}
    const allVcSku = amzVCMatrix.skuData || {}
    const skuKeySource = amzChannelView === 'sc' ? [allScSku] : amzChannelView === 'vc' ? [allVcSku] : [allScSku, allVcSku]
    const amzSkuData = {}
    new Set(skuKeySource.flatMap(m => Object.keys(m))).forEach(cat => {
      amzSkuData[cat] = {}
      new Set(skuKeySource.flatMap(m => Object.keys(m[cat] || {}))).forEach(sc => {
        amzSkuData[cat][sc] = {}
        new Set(skuKeySource.flatMap(m => Object.keys(m[cat]?.[sc] || {}))).forEach(sku => {
          amzSkuData[cat][sc][sku] = pickAmz(allScSku[cat]?.[sc]?.[sku], allVcSku[cat]?.[sc]?.[sku])
        })
      })
    })
    // Amazon trend — scoped to the selected amzChannelView (SC only / VC only / SC+VC summed),
    // same as every other number on this page. Built from dailyPnLBySku (real per-day per-SKU
    // gross/net/units for BOTH SC and VC — see api/bq.js) rather than the old amzSC.daily (which
    // only ever had SC's own numbers, hardcoded, regardless of which toggle was active — "All"
    // and "Vendor Central" were silently showing SC's revenue shape).
    // excRev here is x.net (GST-exclusive AND returns-excluded), NOT x.excRev (GST-exclusive
    // only) — "Net Revenue" everywhere else on this page (the KPI card, netOf() above) means the
    // returns-adjusted figure, so the trend chart's "Net Revenue" line must use the same
    // definition or it silently disagrees with the KPI card and its own tooltip for the same day.
    const amzDailyMap = {}
    const amzSCDailyRows = dailyPnLRows(amzSC), amzVCDailyRows = dailyPnLRows(amzVCMatrix)
    const amzDailySourceRows = [
      ...(amzChannelView !== 'vc' ? amzSCDailyRows : []),
      ...(amzChannelView !== 'sc' ? amzVCDailyRows : []),
    ]
    amzDailySourceRows.forEach(x => {
      if (!amzDailyMap[x.date]) amzDailyMap[x.date] = { date: x.date, rev: 0, excRev: 0, units: 0 }
      amzDailyMap[x.date].rev += x.gross || 0
      amzDailyMap[x.date].excRev += x.net || 0
      amzDailyMap[x.date].units += x.units || 0
    })
    const amzDaily = Object.values(amzDailyMap).sort((a, b) => a.date.localeCompare(b.date))

    // Amazon day-wise SnD%/GM%/CM1%/CM2% trend — built from amzSC/amzVCMatrix's dailyPnLBySku
    // (see api/bq.js: same per-SKU day-wise settlement gross-up / VC stock-movement logic that feeds
    // the whole-range sndBySku, just also keyed by date). Scoped to the selected amzChannelView
    // the same way subCatData/skuData above are (SC only / VC only / SC+VC summed), so switching
    // the toggle changes the trend the same way it changes every other number on the page. COGS
    // is applied per day using that day's own month's rate (cogsMonthlyMap) — unlike the
    // whole-range table's blended rate, a day right at a month boundary picks up the new month's
    // rate exactly on that day, not averaged across the whole selected range. CM2 uses the ACTUAL
    // day's Amazon ad spend (data.ads.adsDailyByCategory, already daily/real — not a share of the
    // whole-range total spread out) summed across every SubCategory, only ever shown on the
    // combined "All" view (amzChannelView === 'all'), matching showMarketing's own gating.
    const amzDailyPnL = (() => {
      const scRows = amzChannelView !== 'vc' ? amzSCDailyRows : []
      const vcRows = amzChannelView !== 'sc' ? amzVCDailyRows : []
      const byDate = {}
      ;[...scRows, ...vcRows].forEach(x => {
        if (!byDate[x.date]) byDate[x.date] = { date: x.date, gross: 0, excRev: 0, net: 0, totalReturnRev: 0, snd: 0, sndNetCovered: 0, anySnd: false, cogs: 0, netCovered: 0, anyCosted: false, cm1NetCovered: 0, cm2NetCovered: 0 }
        const d = byDate[x.date]
        d.gross += x.gross || 0
        d.excRev += x.excRev || 0
        d.net += x.net || 0
        d.totalReturnRev += x.totalReturnRev || 0
        const rowSndCovered = x.snd != null
        if (rowSndCovered) { d.snd += x.snd || 0; d.sndNetCovered += x.net || 0; d.anySnd = true }
        // Month-aware COGS (replaces the old flat cogs-data.json lookup, 2026-10-18): this row's
        // own date picks that month's rate from cogsMonthlyMap, falling back to the SAME
        // ASP-based estimateCogsPerUnit PnLFinancialTable.jsx's costsForSkus() uses for any
        // sku+month missing a real entry — previously this trend calc read cogsMap[x.sku].cogs
        // directly with NO fallback, so a day with SKUs not yet in the cost sheet showed a
        // different (lower-coverage) COGS%/GM%/CM1%/CM2% here than the whole-range Financial View
        // table for the identical date range.
        const netUnits = Math.max((x.units || 0) - (x.returnedUnits || 0), 0)
        const asp = (x.units || 0) > 0 ? (x.gross || 0) / x.units : 0
        const perUnitCogs = getCogsPerUnit({ sku: x.sku, date: x.date, cogsMonthlyMap, asp })
        const rowCosted = perUnitCogs > 0 || netUnits > 0
        if (rowCosted) {
          d.cogs += perUnitCogs * netUnits
          d.netCovered += x.net || 0
          d.anyCosted = true
        }
        if (rowCosted && rowSndCovered) { d.cm1NetCovered += x.net || 0; d.cm2NetCovered += x.net || 0 }
      })
      const spendByDate = {}
      if (amzChannelView === 'all') {
        adsDailyRows(data.ads).filter(x => x.platform === 'Amazon').forEach(x => {
          spendByDate[x.date] = (spendByDate[x.date] || 0) + (x.spend || 0)
        })
      }
      return Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date)).map(d => {
        const gm = d.anyCosted ? d.netCovered - d.cogs : null
        const cm1Covered = d.anyCosted && d.anySnd
        const cm1 = cm1Covered ? gm - d.snd : null
        const spend = spendByDate[d.date] || 0
        const cm2 = cm1Covered && amzChannelView === 'all' ? cm1 - spend : null
        return {
          date: d.date,
          dayNet: d.net, // the day's net (same loop), for the mobile chart
          returnPct: d.gross > 0 ? (d.totalReturnRev / d.gross * 100) : 0,
          cogsPct: d.anyCosted && d.netCovered > 0 ? (d.cogs / d.netCovered * 100) : null,
          sndPct: d.anySnd && d.sndNetCovered > 0 ? (d.snd / d.sndNetCovered * 100) : null,
          gmPct: gm != null && d.netCovered > 0 ? (gm / d.netCovered * 100) : null,
          cm1Pct: cm1 != null && d.cm1NetCovered > 0 ? (cm1 / d.cm1NetCovered * 100) : null,
          cm2Pct: cm2 != null && d.cm2NetCovered > 0 ? (cm2 / d.cm2NetCovered * 100) : null,
        }
      })
    })()

    // D2C day-wise SnD per SKU — REBUILT onto the resolved-rate formula (confirmed bug fix
    // 2026-10-22: this previously still used the OLD per-order-status real-row orderStatus
    // if/else logic that shSkuCosts, the whole-range Financial View/KPI-card equivalent, was
    // explicitly migrated away from earlier this session — meaning the trend chart could show a
    // DIFFERENT day-wise SnD%/CM1% than the Financial View table/KPI card for the identical date
    // range, the exact class of two-numbers-disagree bug this session's resolved-engine work was
    // built to catch). Now sourced from data.shopify.resolvedDailySKU (already per (sku, date)
    // grain — each row IS one day's resolved units/rates, so no further aggregation is needed,
    // unlike shResolvedRatesBySku's whole-range collapse) using the exact same formula as
    // shSkuCosts: resolved RTO/CIR/Exchange/Delivered legs + resolved-units Fulfilment +
    // resolved-gross Payment Gateway + resolved-units Software Fee, each day's own SKU weight slab
    // (shSkuWeightSlab, the whole-range average — a day-level weight slab doesn't exist, same
    // approximation shSkuCosts already makes for Fulfilment at the whole-range grain).
    const shDailySndBySku = (() => {
      const rows = shopifyResolvedTrendRows(data?.shopify)
      if (!sndRates || !rows?.length) return {}
      const filtered = d2cSubCh === 'Mobility' ? rows.filter(r => r.subChannel === 'mobility')
        : d2cSubCh === 'MyFrido' ? rows.filter(r => r.subChannel === 'myfrido')
        : rows.filter(r => r.subChannel !== 'shopify international')
      const out = {}
      filtered.forEach(r => {
        if (!r.sku || !r.units) return
        const paymentGw = (r.gross || 0) * 0.011
        const softwareFee = r.units * 15
        let logistics = 0, fulfilment = 0
        const { rtoPct, cirPct, cancelPct, exchPct, deliveredPct } = normalizeOutcomePcts(
          (r.components?.rto?.units || 0) / r.units, (r.components?.cir?.units || 0) / r.units,
          (r.components?.cancel?.units || 0) / r.units, (r.components?.exchange?.units || 0) / r.units
        )
        // Priced per weight-slab bucket, not one blended average slab — same fix as shSkuCosts.
        const buckets = shSkuWeightBuckets[r.sku] || [{ slab: shSkuWeightSlab[r.sku] != null ? shSkuWeightSlab[r.sku] : 2000, share: 1, unitsPerOrder: 1 }]
        buckets.forEach(({ slab, share, unitsPerOrder }) => {
          const rate = rateForSlab(sndRates, slab)
          if (!rate) return
          const bucketUnits = r.units * share
          // Per-shipment rate divided across the shipment's real unit count — same fix as shSkuCosts.
          const perUnitDivisor = unitsPerOrder > 0 ? unitsPerOrder : 1
          logistics +=
            bucketUnits * rtoPct * (rate.forward + rate.rto) / perUnitDivisor +
            bucketUnits * cirPct * (rate.forward + rate.reverse) / perUnitDivisor +
            bucketUnits * exchPct * (rate.forward + rate.reverse + rate.forward) / perUnitDivisor +
            bucketUnits * deliveredPct * rate.forward / perUnitDivisor
          fulfilment += bucketUnits * rate.fulfilment / perUnitDivisor
        })
        const key = `${r.date}::${r.sku}`
        out[key] = (out[key] || 0) + logistics + fulfilment + paymentGw + softwareFee
      })
      return out
    })()

    // D2C day-wise COGS%/GM%/SnD%/CM1%/CM2% for the trend chart — same "covered net" convention
    // and ASP-COGS fallback (estimateCogsPerUnit) as amzDailyPnL above, built from shDailySKU
    // (real per-day Net Revenue via netRevenueOf()) and shDailySndBySku (real per-day SnD above).
    const shDailyPnL = (() => {
      const allRows = shopifyDailySkuRows(data?.shopify)
      // Same d2cSubCh scoping as shSubCatData/shSkuData above — without this, the trend chart's
      // day-wise %-metrics were always computed from ALL sub-channels combined, identical on
      // every Overall/MyFrido/Mobility view regardless of the selected toggle.
      const rows = d2cSubCh === 'all' ? allRows : allRows.filter(x => d2cSubCh === 'Mobility' ? x.subChannel === 'mobility' : d2cSubCh === 'MyFrido' ? x.subChannel === 'myfrido' : true)
      // Day-wise Meta+Google ad spend (adsDailyByCategory has no MyFrido/Mobility dimension at
      // all — only product Category, e.g. "Mobility" the CATEGORY, which is a different concept
      // from the Mobility SUB-CHANNEL toggle and coincidentally shares the name) — so "Overall"
      // gets the real, exact day-wise total (matches the KPI card precisely), while MyFrido/
      // Mobility approximate it via the same revenue-share ratio already used for the raw
      // Gross/Net Revenue trend line on those views (confirmed acceptable with the user).
      const shTotalRevForRatio = data?.shopify?.totals?.rev || 0
      const subChGrossForRatio = rows.reduce((s, x) => s + (x.rev || 0), 0)
      const cm2Ratio = d2cSubCh !== 'all' && shTotalRevForRatio > 0 ? subChGrossForRatio / shTotalRevForRatio : 1
      const spendByDate = {}
      adsDailyRows(data.ads).filter(x => x.platform === 'Meta' || x.platform === 'Google').forEach(x => {
        spendByDate[x.date] = (spendByDate[x.date] || 0) + (x.spend || 0) * cm2Ratio
      })
      const byDate = {}
      rows.forEach(x => {
        if (!byDate[x.date]) byDate[x.date] = { date: x.date, gross: 0, excRev: 0, net: 0, totalReturnRev: 0, snd: 0, sndNetCovered: 0, anySnd: false, cogs: 0, netCovered: 0, anyCosted: false, cm1NetCovered: 0, cm2NetCovered: 0 }
        const d = byDate[x.date]
        // Overall D2C: the whitelist net has no per-day split, so Mobility days stay on the formula (as on the Mobility tab); MyFrido days use the MyFrido scale
        const r = netRevenueOf(x, undefined, {}, undefined, d2cC && x.subChannel === 'mobility' ? 1 : shNetScale)
        d.gross += r.gross
        d.excRev += r.excRev
        d.net += r.net
        d.totalReturnRev += r.totalReturnRev
        const snd = shDailySndBySku[`${x.date}::${x.sku}`]
        const rowSndCovered = snd != null
        if (rowSndCovered) { d.snd += snd; d.sndNetCovered += r.net; d.anySnd = true }
        const asp = r.units > 0 ? r.gross / r.units : 0
        const perUnitCogs = getCogsPerUnit({ sku: x.sku, date: x.date, cogsMonthlyMap, asp })
        const rowCosted = perUnitCogs > 0 || r.netUnits > 0
        if (rowCosted) {
          d.cogs += perUnitCogs * r.netUnits
          d.netCovered += r.net
          d.anyCosted = true
        }
        if (rowCosted && rowSndCovered) { d.cm1NetCovered += r.net; d.cm2NetCovered += r.net }
      })
      return Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date)).map(d => {
        const gm = d.anyCosted ? d.netCovered - d.cogs : null
        const cm1Covered = d.anyCosted && d.anySnd
        const cm1 = cm1Covered ? gm - d.snd : null
        const spend = spendByDate[d.date] || 0
        const cm2 = cm1Covered ? cm1 - spend : null
        return {
          date: d.date,
          dayNet: d.net, // the day's net (same loop), for the mobile chart
          returnPct: d.gross > 0 ? (d.totalReturnRev / d.gross * 100) : 0,
          cogsPct: d.anyCosted && d.netCovered > 0 ? (d.cogs / d.netCovered * 100) : null,
          sndPct: d.anySnd && d.sndNetCovered > 0 ? (d.snd / d.sndNetCovered * 100) : null,
          gmPct: gm != null && d.netCovered > 0 ? (gm / d.netCovered * 100) : null,
          cm1Pct: cm1 != null && d.cm1NetCovered > 0 ? (cm1 / d.cm1NetCovered * 100) : null,
          cm2Pct: cm2 != null && d.cm2NetCovered > 0 ? (cm2 / d.cm2NetCovered * 100) : null,
        }
      })
    })()

    // ── Flipkart ──
    const fk = data.flipkart || {}
    const fkCatMatrix = {}
    ;(fk.categories || []).forEach(c => { fkCatMatrix[c.category] = { rev: 0, excRev: 0, units: 0 } })
    const fkSubCatData = {}
    ;(fk.subCategories || []).forEach(x => {
      if (!fkSubCatData[x.category]) fkSubCatData[x.category] = {}
      // fk.subCategories has one row per (category, subcategory, sub) — sub being FBF/NON-FBF —
      // so a plain `fkSubCatData[cat][sc] = {...}` assignment here silently OVERWRITES the FBF
      // row with the NON-FBF row (or vice versa, whichever the array visits last), discarding
      // roughly half of every subcategory's real revenue. Must ACCUMULATE across both `sub`
      // values into the same (category, subcategory) bucket instead — confirmed this was
      // silently collapsing Net Revenue and inflating COGS%/SnD% to nonsensical levels (COGS%
      // >95%) before this fix, caught via a full CM1/CM2 waterfall sanity check (GM - SnD did
      // not equal CM1, which it must by construction).
      const existing = fkSubCatData[x.category][x.subcategory] || { rev: 0, excRev: 0, units: 0, returnRev: 0, cancelRev: 0, returnUnits: 0 }
      fkSubCatData[x.category][x.subcategory] = {
        rev: existing.rev + (x.rev || 0),
        excRev: existing.excRev + (x.excRev || 0),
        units: existing.units + (x.units || 0),
        returnRev: existing.returnRev + (x.returnRev || 0),
        cancelRev: existing.cancelRev + (x.cancelRev || 0),
        // returnUnits combines resolved returnUnits+cancelUnits (confirmed 2026-10-22, per-
        // component resolved units) — netRevenueOf()/pick() only read ONE returnUnits field, while
        // Flipkart tracks RTO+Return+CIR units (x.returnUnits) and Cancelled units (x.cancelUnits)
        // separately upstream, same as returnRev/cancelRev above.
        returnUnits: existing.returnUnits + (x.returnUnits || 0) + (x.cancelUnits || 0),
      }
    })
    // returnRev already combines RTO+Return+CIR (Flipkart doesn't split them — see fkNetCalc's note
    // in api/bq.js), passed as returnRev with rtoRev/cirRev omitted so netRevenueOf()'s
    // totalReturnRev = cancelRev+rtoRev+cirRev+returnRev doesn't double-count. cancelRev now comes
    // directly from x.cancelRev (api/bq.js's fkResolvedByCatSubCat override, confirmed 2026-10-22)
    // — NOT the old `rev - deliveredRev` formula, which produced a 6x-inflated Cancellation figure
    // (₹39.3L vs the resolved engine's real ₹6.39L for the same date range), silently feeding
    // Returns%/Net Revenue even after returnRev itself was fixed to use the resolved engine
    // (confirmed live: PnL showed 36.1% Returns vs Sales tab's correct 22.3% for the identical
    // Flipkart/date range before this fix).
    Object.keys(fkSubCatData).forEach(cat => {
      Object.keys(fkSubCatData[cat]).forEach(sc => {
        fkSubCatData[cat][sc] = pick(fkSubCatData[cat][sc])
      })
    })
    // fk.skuMatrix gives the (category, subcategory, sku) grouping and whole-range rev/units;
    // fk.dailyPnLBySku (built alongside sndBySku in api/bq.js's flipkart block) carries the real
    // per-SKU totalReturnRev this grouping lacks — merge them so fkSkuData's rows aren't missing
    // returns the way fk.skuMatrix alone would leave them (same bug fkSubCatData had above).
    // (api/_pnlAgg.js fkReturnsBySku — shipped reduced, or summed from the rows)
    const { returnRev: fkReturnRevBySku, returnedUnits: fkReturnedUnitsBySku } = flipkartReturnsBySku(fk)

    const fkSkuData = {}
    Object.entries(fk.skuMatrix || {}).forEach(([cat, scMap]) => {
      fkSkuData[cat] = {}
      Object.entries(scMap).forEach(([sc, skuMap]) => {
        fkSkuData[cat][sc] = {}
        Object.entries(skuMap).forEach(([sku, d]) => {
          // totalReturnRev already folds cancel+return together for Flipkart (see fkNetCalc's
          // note) — passed as returnRev with cancelRev left at 0 so netRevenueOf() doesn't add it
          // twice. returnedUnits lets netRevenueOf() derive netUnits (gross units minus
          // returned/cancelled) so COGS prices only units that stayed sold, not gross units —
          // without this, COGS silently overstated by pricing every returned unit too.
          fkSkuData[cat][sc][sku] = { ...d, returnRev: fkReturnRevBySku[sku] || 0, cancelRev: 0, returnedUnits: fkReturnedUnitsBySku[sku] || 0 }
        })
      })
    })

    // Flipkart day-wise COGS%/GM%/SnD%/CM1%/CM2% trend — same algorithm as amzDailyPnL above
    // (per-day accumulate, ASP-fallback COGS via estimateCogsPerUnit, per-row SnD/COGS coverage
    // gating so CM1/CM2 only count days where a row has BOTH), simpler here since
    // fk.dailyPnLBySku already carries a real per-row `snd` field with no SC/VC-style merge
    // needed. Without this, the Flipkart tab's trend chart silently dropped every %-metric from
    // its picker (PnLChannelTab's availableMetrics filters out all axis:'pct' metrics unless
    // dailyPnL is non-empty) even though whole-range SnD/COGS/CM1/CM2 already worked correctly
    // in the KPI cards and Financial Table.
    const fkDailyPnL = (() => {
      const byDate = {}
      dailyPnLRows(fk).forEach(x => {
        if (!byDate[x.date]) byDate[x.date] = { date: x.date, gross: 0, excRev: 0, net: 0, totalReturnRev: 0, snd: 0, sndNetCovered: 0, anySnd: false, cogs: 0, netCovered: 0, anyCosted: false, cm1NetCovered: 0, cm2NetCovered: 0 }
        const d = byDate[x.date]
        d.gross += x.gross || 0
        d.excRev += x.excRev || 0
        d.net += x.net || 0
        d.totalReturnRev += x.totalReturnRev || 0
        const rowSndCovered = x.snd != null
        if (rowSndCovered) { d.snd += x.snd || 0; d.sndNetCovered += x.net || 0; d.anySnd = true }
        const netUnits = Math.max((x.units || 0) - (x.returnedUnits || 0), 0)
        const asp = (x.units || 0) > 0 ? (x.gross || 0) / x.units : 0
        const perUnitCogs = getCogsPerUnit({ sku: x.sku, date: x.date, cogsMonthlyMap, asp })
        const rowCosted = perUnitCogs > 0 || netUnits > 0
        if (rowCosted) {
          d.cogs += perUnitCogs * netUnits
          d.netCovered += x.net || 0
          d.anyCosted = true
        }
        if (rowCosted && rowSndCovered) { d.cm1NetCovered += x.net || 0; d.cm2NetCovered += x.net || 0 }
      })
      const spendByDate = {}
      adsDailyRows(data.ads).filter(x => x.platform === 'Flipkart').forEach(x => {
        spendByDate[x.date] = (spendByDate[x.date] || 0) + (x.spend || 0)
      })
      return Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date)).map(d => {
        const gm = d.anyCosted ? d.netCovered - d.cogs : null
        const cm1Covered = d.anyCosted && d.anySnd
        const cm1 = cm1Covered ? gm - d.snd : null
        const spend = spendByDate[d.date] || 0
        const cm2 = cm1Covered ? cm1 - spend : null
        return {
          date: d.date,
          dayNet: d.net, // the day's net (same loop), for the mobile chart
          returnPct: d.gross > 0 ? (d.totalReturnRev / d.gross * 100) : 0,
          cogsPct: d.anyCosted && d.netCovered > 0 ? (d.cogs / d.netCovered * 100) : null,
          sndPct: d.anySnd && d.sndNetCovered > 0 ? (d.snd / d.sndNetCovered * 100) : null,
          gmPct: gm != null && d.netCovered > 0 ? (gm / d.netCovered * 100) : null,
          cm1Pct: cm1 != null && d.cm1NetCovered > 0 ? (cm1 / d.cm1NetCovered * 100) : null,
          cm2Pct: cm2 != null && d.cm2NetCovered > 0 ? (cm2 / d.cm2NetCovered * 100) : null,
        }
      })
    })()

    // ── Blinkit / Instamart / Zepto (quick-commerce, identical shape) ──
    const qcSubCatOf = qc => {
      const m = {}
      ;(qc.subCategories || []).forEach(x => {
        if (!m[x.category]) m[x.category] = {}
        m[x.category][x.subcategory] = pick({ rev: x.rev, excRev: x.excRev || 0, units: x.units })
      })
      return m
    }
    const bl = data.blinkit || {}
    const ins = data.instamart || {}
    const zp = data.zepto || {}

    // ── CRED / Firstcry / Myntra (identical shape, real returnRev in totals) ──
    // Confirmed bug fix 2026-10-22: previously only passed returnRev into pick(), silently dropping
    // cancelRev/rtoRev/cirRev (and their matching *Units) for Myntra (which genuinely has nonzero
    // Cancelled revenue, confirmed live: ₹3.08L on a sample date range) and any other channel on
    // this path with a real cancelRev/rtoRev/cirRev. cancelUnits/rtoUnits/cirUnits are combined into
    // ONE returnUnits (pick()/netRevenueOf() only read a single returnUnits field, same reasoning
    // as Flipkart's fkSubCatData returnUnits combination above).
    const simpleSubCatOf = (rows) => {
      const m = {}
      rows.forEach(x => {
        if (!m[x.category]) m[x.category] = {}
        m[x.category][x.subcategory] = pick({
          rev: x.rev, excRev: x.excRev || 0, units: x.units,
          cancelRev: x.cancelRev || 0, rtoRev: x.rtoRev || 0, cirRev: x.cirRev || 0, returnRev: x.returnRev || 0,
          returnUnits: (x.cancelUnits || 0) + (x.rtoUnits || 0) + (x.cirUnits || 0) + (x.returnUnits || 0),
        })
      })
      return m
    }
    const cr = data.cred || {}
    const fc = data.firstcry || {}
    const mn = data.myntra || {}
    // ── International (Channel='International', both Amazon International + Shopify
    // International sub-brands) — same simple single-Channel shape as CRED/Firstcry/Myntra above.
    const intl = data.international || {}

    // ── Offline (row-array shape, sub-channel filterable) ──
    const off = data.offline || {}
    const isOffB2B = sc => sc === 'Shopify B2B' || sc?.startsWith('Offline_B2B')
    const isOffStockist = sc => sc?.startsWith('Stockist')
    const filterOffSub = rows => {
      if (offlineSub === 'all') return rows
      if (offlineSub === 'b2b') return rows.filter(r => isOffB2B(r.subChannel))
      if (offlineSub === 'Stockist') return rows.filter(r => isOffStockist(r.subChannel))
      // Miscellaneous: catch-all for any offline SubChannel that isn't B2B/Stockist (MT GT is excluded at the source) — picks
      // up new SubChannel values (e.g. a future BQ sync) automatically with no code change needed.
      if (offlineSub === 'misc') return rows.filter(r => !isOffB2B(r.subChannel) && !isOffStockist(r.subChannel))
      return rows.filter(r => r.subChannel === offlineSub)
    }
    // Offline Sales P&L's own Category / Sub-category / Super Category filters (see state decl
    // above) — applied on top of filterOffSub, only to rows that actually carry those fields
    // (subCategoryRows/skuRows; totalsBySub/prevBySub are SubChannel-grain only and have no
    // category to filter by — see offTotalsBySubFiltered below for how KPIs/bridge handle that).
    const hasOffCatFilter = offCategoryFilter.length > 0 || offSubCategoryFilter.length > 0 || offCategoryFinanceFilter.length > 0
    const filterOffCat = rows => {
      if (!hasOffCatFilter) return rows
      return rows.filter(r =>
        (offCategoryFilter.length === 0 || offCategoryFilter.includes(r.category)) &&
        (offSubCategoryFilter.length === 0 || offSubCategoryFilter.includes(r.subCategory)) &&
        (offCategoryFinanceFilter.length === 0 || offCategoryFinanceFilter.includes(r.categoryFinance))
      )
    }
    // Offline has no Cancel/RTO/Return/CIR order-status concept — its equivalent of a "return" is
    // a Credit Note (Order_Status='Credit Note'), which the API now surfaces per Category/
    // SubCategory as cnRev (Inc-GST, offlineSubCategory query in api/bq.js). Fed into `returnRev`
    // (the same field pick()/netRevenueOf() read for every other channel's Returns KPI) so the
    // "Returns" card and Return% actually reflect Credit Notes instead of always showing 0.
    const offSubCategoryRowsFiltered = filterOffCat(filterOffSub(off.subCategoryRows || []))
    const offSkuRowsFiltered = filterOffCat(filterOffSub(off.skuRows || []))
    // Category-filtered only (NOT offlineSub-filtered) — OfflineSubTable/cm1BySub apply their own
    // offlineSub bucketing internally (they need every sub-channel's own row, not pre-narrowed to
    // the active one), so this applies only the Category/Sub-category/Super Category filters on
    // top of the full subCategoryRows/skuRows, same as filterOffCat does, minus filterOffSub.
    const offSubCategoryRowsCatOnly = filterOffCat(off.subCategoryRows || [])
    const offSkuRowsCatOnly = filterOffCat(off.skuRows || [])
    const offSubCatData = {}
    offSubCategoryRowsFiltered.forEach(x => {
      if (!offSubCatData[x.category]) offSubCatData[x.category] = {}
      if (!offSubCatData[x.category][x.subCategory]) offSubCatData[x.category][x.subCategory] = { rev: 0, excRev: 0, units: 0, grossUnits: 0, returnRev: 0 }
      offSubCatData[x.category][x.subCategory].rev += x.rev || 0
      offSubCatData[x.category][x.subCategory].excRev += x.excRev || 0
      offSubCatData[x.category][x.subCategory].units += x.units || 0
      offSubCatData[x.category][x.subCategory].grossUnits += x.grossUnits || 0
      offSubCatData[x.category][x.subCategory].returnRev += Math.abs(x.cnRev || 0)
    })
    Object.keys(offSubCatData).forEach(cat => Object.keys(offSubCatData[cat]).forEach(sc => { offSubCatData[cat][sc] = pick(offSubCatData[cat][sc]) }))
    // Product-level rows carry the credit notes too (fix/pnl-data item 2, decision 3), so the margin
    // lines are measured on the same Net Revenue as the cards: each sub-category's credit notes are
    // spread over that sub-tab's SKUs in the same sub-category by revenue share; credit notes with no
    // sub-category (blank or the server's 'Others' fallback, or none of its SKUs sold) are spread over
    // the whole sub-tab by revenue share.
    // COGS stays on gross units — credit notes carry no unit count.
    const offSubTabOf = sc => (isOffB2B(sc) ? 'b2b' : isOffStockist(sc) ? 'Stockist' : 'misc')
    const offSkuAgg = {}
    offSkuRowsFiltered.forEach(x => {
      const tab = offSubTabOf(x.subChannel)
      const k = `${tab}|${x.category}|${x.subCategory}|${x.sku}`
      if (!offSkuAgg[k]) offSkuAgg[k] = { tab, cat: x.category, sc: x.subCategory, sku: x.sku, rev: 0, excRev: 0, units: 0, grossUnits: 0, returnRev: 0 }
      offSkuAgg[k].rev += x.rev || 0
      offSkuAgg[k].excRev += x.excRev || 0
      offSkuAgg[k].units += x.units || 0
      offSkuAgg[k].grossUnits += x.grossUnits || 0
    })
    const offSkuList = Object.values(offSkuAgg)
    const offRevByGroup = {}, offRevByTab = {}
    offSkuList.forEach(r => {
      const g = `${r.tab}|${r.cat}|${r.sc}`
      offRevByGroup[g] = (offRevByGroup[g] || 0) + r.rev
      offRevByTab[r.tab] = (offRevByTab[r.tab] || 0) + r.rev
    })
    const offCnByGroup = {}, offCnPool = {}
    offSubCategoryRowsFiltered.forEach(x => {
      const cn = Math.abs(x.cnRev || 0)
      if (!cn) return
      const tab = offSubTabOf(x.subChannel)
      const g = `${tab}|${x.category}|${x.subCategory}`
      const noSubCategory = !x.subCategory || x.subCategory === 'Others'
      if (!noSubCategory && offRevByGroup[g] > 0) offCnByGroup[g] = (offCnByGroup[g] || 0) + cn
      else offCnPool[tab] = (offCnPool[tab] || 0) + cn
    })
    offSkuList.forEach(r => {
      const g = `${r.tab}|${r.cat}|${r.sc}`
      if (offCnByGroup[g]) r.returnRev += offCnByGroup[g] * (r.rev / offRevByGroup[g])
      if (offCnPool[r.tab] && offRevByTab[r.tab] > 0) r.returnRev += offCnPool[r.tab] * (r.rev / offRevByTab[r.tab])
    })
    const offSkuData = {}
    offSkuList.forEach(r => {
      if (!offSkuData[r.cat]) offSkuData[r.cat] = {}
      if (!offSkuData[r.cat][r.sc]) offSkuData[r.cat][r.sc] = {}
      const d = offSkuData[r.cat][r.sc][r.sku] || (offSkuData[r.cat][r.sc][r.sku] = { rev: 0, excRev: 0, units: 0, grossUnits: 0, returnRev: 0 })
      d.rev += r.rev; d.excRev += r.excRev; d.units += r.units; d.grossUnits += r.grossUnits; d.returnRev += r.returnRev
    })
    // Trend chart: off.dailyCat (date×subChannel×Category×SubCategory×categoryFinance grain, see
    // api/bq.js's offlineDailyCat) only when a filter is active — off.daily (date×subChannel only,
    // cheaper, loaded for every Offline P&L view regardless of filters) otherwise. chartRowsOf's
    // own dedupeDaily collapses multiple rows per date (summing rev/excRev), so handing it the
    // finer, already-filtered grain directly — without first re-aggregating to date×subChannel
    // ourselves — works unchanged.
    const offDaily = hasOffCatFilter ? filterOffCat(filterOffSub(off.dailyCat || [])) : filterOffSub(off.daily || [])

    // data.dailyArr is channel-keyed (e.g. {date, D2C: rev, D2C_net, D2C_o, D2C_u, Amazon: rev, ...}
    // — see api/bq.js's dailyArr construction), not the flat {date, rev, excRev, units} shape
    // PnLTrendCard's TREND_METRICS reads. Flatten by summing every channel's rev/_net/_u field per
    // date so the Overall PnL trend chart actually has something to plot (it was previously handed
    // the raw per-channel object straight through, so `rev`/`excRev`/`units` were always undefined).
    const allDailyFlat = (data.dailyArr || []).map(row => {
      let rev = 0, excRev = 0, units = 0
      Object.entries(row).forEach(([k, v]) => {
        if (k === 'date' || typeof v !== 'number') return
        if (k.endsWith('_net')) excRev += v
        else if (k.endsWith('_o') || k.endsWith('_u')) { if (k.endsWith('_u')) units += v }
        else rev += v
      })
      return { date: row.date, rev, excRev, units }
    })

    return {
      all: { subCatData: allSubCatData, skuData: allSkuData, daily: allDailyFlat, gross: data.totalRev || 0, excRev: data.totalExcRev || 0, net: data.netRevenueCalc || 0, units: data.totalQty || 0, orders: data.nOrders || 0, returnRev: data.returnRev || 0, prevGross: data.prevRev || 0, prevExcRev: data.prevExcRev || 0, prevReturnRev: (data.prevRtoRev || 0) + (data.prevCirRev || 0), prevOrders: data.prevOrders || 0 },
      shopify: (() => {
        // shNetScale (computed above, right after shSubCatData, so shDailyPnL can use it too) — see
        // that computation's comment for the full reconciliation rationale.
        const n = d2cC ? netOfRows(shSubCatData, shNetScale, shOverallMobMap) : netOf(shSubCatData, shNetScale)
        // For Mobility sub-channel, override net revenue with manager-defined filter
        // (paid/pending/partially_paid × Delivered/Dispatched/Exchange/Blank, SellingPrice_Exc_GST)
        // computed server-side as mobilityNetCalc and stored in subChannelMap.Mobility.netRev —
        // takes priority over netCalc.netRev above, since netCalc isn't Mobility-scoped.
        if (d2cSubCh === 'Mobility') {
          const mobilityNet = data.subChannelMap?.Mobility?.netRev
          if (mobilityNet != null && mobilityNet > 0) n.net = mobilityNet
        }
        // Reconcile mobilityNetBySubCat's SubCategory keys against shSubCatData's actual
        // SubCategory names before exposing it below — mobilityNetBySubCat is built server-side
        // from a SEPARATE BigQuery query (mobilityNetBySubCat, keyed by raw SubCategory ALONE,
        // with no Category dimension) than shSubCatData (built here from pnlSalesRows, which null-
        // coalesces a missing sub_category to 'Others'). Two real problems this must handle:
        // (1) a row whose SubCategory is null/blank can independently normalize to two different
        // names across these two paths (observed: 'Frido' in one, 'Others' in the other) — an
        // orphaned whitelist key like that would silently never attach to a Financial View row;
        // (2) the SAME SubCategory name can appear under TWO DIFFERENT Categories (observed:
        // 'Sparepart' exists under both Category='Mobility' and Category='Sparepart (Chair &
        // Mobility)') — since netRevenueOf() looks up mobilityNetBySubCat BY BARE SUBCATEGORY NAME
        // (no Category dimension), a flat SubCategory-only map would apply that ONE whitelist
        // value to BOTH rows independently, double-counting it in the Financial Table's Total sum
        // versus the KPI card's true whole-range total (mobilityNetCalc) — this is why the two
        // previously disagreed by exactly one Sparepart-value's worth even after case (1) above
        // was fixed. Guarded against by keying this reconciled map by 'Category::SubCategory' and
        // changing consumers (PnLFinancialTable.jsx's mapRow, kpiSummary below) to look up that
        // same composite key instead of bare SubCategory.
        const reconciledMobilityNetBySubCat = {}
        if (d2cSubCh === 'Mobility' && sh.mobilityNetBySubCat) {
          const scToCats = new Map()
          Object.entries(shSubCatData).forEach(([cat, scMap]) => Object.keys(scMap).forEach(sc => {
            if (!scToCats.has(sc)) scToCats.set(sc, [])
            scToCats.get(sc).push(cat)
          }))
          Object.entries(sh.mobilityNetBySubCat).forEach(([sc, val]) => {
            const cats = scToCats.get(sc)
            if (!cats || cats.length === 0) {
              // Orphaned — no row anywhere has this SubCategory name; fold into whichever
              // Category actually has an 'Others' bucket in shSubCatData (there's normally at
              // most one, since 'Others' itself is a null-coalesce fallback, not a real product
              // category), defaulting to a bare 'Others::Others' key if none exists at all.
              const othersCat = Object.keys(shSubCatData).find(cat => shSubCatData[cat]?.Others) || 'Others'
              const key = `${othersCat}::Others`
              reconciledMobilityNetBySubCat[key] = (reconciledMobilityNetBySubCat[key] || 0) + val
            } else if (cats.length === 1) {
              const key = `${cats[0]}::${sc}`
              reconciledMobilityNetBySubCat[key] = (reconciledMobilityNetBySubCat[key] || 0) + val
            } else {
              // SubCategory name collides across multiple Categories — the raw whitelist query has
              // no Category dimension to split this by, so distribute proportionally to each
              // colliding row's own gross revenue share (same fallback already used for Mobility's
              // whitelist-net-by-SKU distribution elsewhere in this file).
              const grossByCat = cats.map(cat => shSubCatData[cat]?.[sc]?.rev || 0)
              const totalGross = grossByCat.reduce((s, g) => s + g, 0)
              cats.forEach((cat, i) => {
                const share = totalGross > 0 ? val * (grossByCat[i] / totalGross) : val / cats.length
                const key = `${cat}::${sc}`
                reconciledMobilityNetBySubCat[key] = (reconciledMobilityNetBySubCat[key] || 0) + share
              })
            }
          })
        }
        // Mobility whitelist guard: a product with Mobility gross but no whitelist entry gets a 0 override (net 0, as the Mobility net has none for it); the table labels it
        if (newFrame && d2cSubCh === 'Mobility' && sh.mobilityNetBySubCat) mobilityNotListed(sh).items.forEach(i => { if (shSubCatData[i.category]?.[i.subCategory] && reconciledMobilityNetBySubCat[i.key] == null) reconciledMobilityNetBySubCat[i.key] = 0 })
        // Scale daily values by subchannel share when MyFrido/Mobility is selected
        const shTotalRev = sh.totals?.rev || 0
        const isSubChFiltered = d2cSubCh === 'MyFrido' || d2cSubCh === 'Mobility'
        const subChRatio = (isSubChFiltered && shTotalRev > 0) ? n.gross / shTotalRev : 1
        const daily = subChRatio === 1 ? (sh.daily || []) : (sh.daily || []).map(d => ({ ...d, rev: (d.rev || 0) * subChRatio, excRev: (d.excRev || 0) * subChRatio }))
        // shDailyPnL is unscaled by subChRatio unlike `daily` above — every one of its fields
        // (cogsPct/sndPct/gmPct/cm1Pct) is a ratio (numerator ÷ denominator), and MyFrido/Mobility
        // filtering would scale both halves of each ratio by the same factor, leaving the % itself
        // unchanged — only the raw ₹ `daily` line needs the scale-down, not this %-only series.
        // prevGross/prevExcRev are whole-D2C prior-period totals (sh.prevRev/prevExcRev have no
        // MyFrido/Mobility split available) — scaled by the same subChRatio used for `daily`
        // above so a filtered sub-channel's hero delta isn't compared against the unfiltered
        // whole-channel prior-period number.
        return { subCatData: shSubCatData, skuData: shSkuData, daily, dailyPnL: shDailyPnL, ...n, netScale: shNetScale, mobilityNetBySubCat: d2cC ? shOverallMobMap : reconciledMobilityNetBySubCat, orders: d2cSubCh === 'all' ? (sh.totals?.orders || 0) : (data.subChannelMap?.[d2cSubCh]?.orders || 0), prevGross: (sh.prevRev || 0) * subChRatio, prevExcRev: (sh.prevExcRev || 0) * subChRatio, prevOrders: d2cSubCh === 'all' ? (sh.prevOrders || 0) : Math.round((sh.prevOrders || 0) * subChRatio) }
      })(),
      ebo: (() => {
        // net/returnRev now derived from eboSubCatData (resolved-engine-correct via ebo.skuMap/
        // subCatMap's server-side override, same as D2C) via the shared netOf()+netScale
        // reconciliation, NOT ebo.netCalc directly (raw/live Order_Status revenue, confirmed
        // 2026-10-22) — same fix as D2C/shNetScale, applied here for consistency.
        const n = netOf(eboSubCatData, eboNetScale)
        return { subCatData: eboSubCatData, skuData: eboSkuData, daily: ebo.daily || [], gross: ebo.totals?.rev || 0, excRev: ebo.totals?.excRev || 0, net: n.net, units: ebo.totals?.qty || 0, orders: ebo.totals?.orders || 0, returnRev: n.returnRev, netScale: eboNetScale, adSpendMap: eboAdSpendMap, prevGross: ebo.prevRev || 0, prevExcRev: ebo.prevExcRev || 0, prevOrders: ebo.prevOrders || 0, prevSkuData: ebo.prevSkuMap || {} }
      })(),
      // Amazon/Flipkart/CRED/Firstcry/Myntra now reconcile to the SAME resolved engine Sales tab
      // uses (each channel's own resolvedDailySKU) via resolvedNetScale(), not a bespoke precise-
      // netCalc target or no reconciliation at all — confirmed 2026-10-22, same fix as D2C/EBO
      // above ("let's ensure we are using same queries for one thing everywhere"). Amazon combines
      // SC+VC resolvedDailySKU per the active amzChannelView toggle, matching how amzSubCatData
      // itself is combined via pickAmz above.
      amazon: (() => {
        // SC rows, VC rows, or SC rows followed by VC rows (one sequence) per amzChannelView
        const amzNetScale = resolvedNetScale(amazonNetScaleSums(data, amzChannelView), amzSubCatData)
        const n = netOf(amzSubCatData, amzNetScale)
        // prevGross/prevExcRev summed the same way as amzTotalGross above — SC-only/VC-only/
        // SC+VC per the active amzChannelView toggle. Vendor Central's previous period lives on
        // data.amzVC (prevRev/prevExcRev), not amzVCMatrix (which has none) — reading the matrix
        // made Overall compare SC+VC against SC alone (▲137% instead of ▲45%, fix/pnl-data 4b).
        // VC has no order count, so prevOrders stays SC-only.
        const amzVCPrev = data.amzVC || {}
        const prevGross = (amzChannelView !== 'vc' ? (amzSC.prevRev || 0) : 0) + (amzChannelView !== 'sc' ? (amzVCPrev.prevRev || 0) : 0)
        const prevExcRev = (amzChannelView !== 'vc' ? (amzSC.prevExcRev || 0) : 0) + (amzChannelView !== 'sc' ? (amzVCPrev.prevExcRev || 0) : 0)
        const prevOrders = (amzChannelView !== 'vc' ? (amzSC.prevOrders || 0) : 0)
        return { subCatData: amzSubCatData, skuData: amzSkuData, daily: amzDaily, dailyPnL: amzDailyPnL, amzTotalGross, ...n, netScale: amzNetScale, prevGross, prevExcRev, prevOrders }
      })(),
      flipkart: (() => { const fkNetScale = resolvedNetScale(channelNetScaleSums(fk), fkSubCatData); const n = netOf(fkSubCatData, fkNetScale); return { subCatData: fkSubCatData, skuData: fkSkuData, daily: fk.daily || [], dailyPnL: fkDailyPnL, ...n, netScale: fkNetScale, prevGross: fk.prevRev || 0, prevExcRev: fk.prevExcRev || 0, prevReturnRev: fk.prevReturnRev || 0, prevOrders: fk.prevOrders || 0 } })(),
      blinkit: (() => { const sc = qcSubCatOf(bl); const n = netOf(sc); return { subCatData: sc, skuData: bl.skuMatrix || {}, daily: bl.daily || [], ...n, prevGross: bl.prevRev || 0, prevExcRev: bl.prevExcRev || 0, prevOrders: bl.prevOrders || 0 } })(),
      instamart: (() => { const sc = qcSubCatOf(ins); const n = netOf(sc); return { subCatData: sc, skuData: ins.skuMatrix || {}, daily: ins.daily || [], ...n, prevGross: ins.prevRev || 0, prevExcRev: ins.prevExcRev || 0, prevOrders: ins.prevOrders || 0 } })(),
      zepto: (() => { const sc = qcSubCatOf(zp); const n = netOf(sc); return { subCatData: sc, skuData: zp.skuMatrix || {}, daily: zp.daily || [], ...n, prevGross: zp.prevRev || 0, prevExcRev: zp.prevExcRev || 0, prevOrders: zp.prevOrders || 0 } })(),
      cred: (() => { const sc = simpleSubCatOf(cr.subCategories || []); const crNetScale = resolvedNetScale(channelNetScaleSums(cr), sc); const n = netOf(sc, crNetScale); return { subCatData: sc, skuData: cr.skuMatrix || {}, daily: cr.daily || [], ...n, netScale: crNetScale, prevGross: cr.prevRev || 0, prevExcRev: cr.prevExcRev || 0, prevOrders: cr.prevOrders || 0 } })(),
      firstcry: (() => { const sc = simpleSubCatOf(fc.subCategories || []); const fcNetScale = resolvedNetScale(channelNetScaleSums(fc), sc); const n = netOf(sc, fcNetScale); return { subCatData: sc, skuData: fc.skuMatrix || {}, daily: fc.daily || [], ...n, netScale: fcNetScale, prevGross: fc.prevRev || 0, prevExcRev: fc.prevExcRev || 0, prevOrders: fc.prevOrders || 0 } })(),
      myntra: (() => { const sc = simpleSubCatOf(mn.subCategories || []); const mnNetScale = resolvedNetScale(channelNetScaleSums(mn), sc); const n = netOf(sc, mnNetScale); return { subCatData: sc, skuData: mn.skuMatrix || {}, daily: mn.daily || [], ...n, netScale: mnNetScale, prevGross: mn.prevRev || 0, prevExcRev: mn.prevExcRev || 0, prevOrders: mn.prevOrders || 0 } })(),
      international: (() => { const sc = simpleSubCatOf(intl.subCategories || []); const n = netOf(sc); return { subCatData: sc, skuData: intl.skuMatrix || {}, daily: intl.daily || [], ...n, prevGross: intl.prevRev || 0, prevExcRev: intl.prevExcRev || 0, prevOrders: intl.prevOrders || 0 } })(),
      offline: (() => {
        // Credit notes: Sales takes them off at their own ex-GST value (cn_exc_rev). The rows here carry them inc. GST and convert at the
        // sales GST rate, which over-deducts (credit notes carry more GST). Scale the rows to Sales' net, as every other channel does
        // (netScale), so the Offline tab, the Overall row and Sales agree. Correction, see RELEASE_NOTES.md.
        //
        // When a Category/Sub-category/Super Category filter is active, "Sales' own net" has to be
        // re-derived from the SAME filtered rows (offSubCategoryRowsFiltered, grouped back up to
        // SubChannel) instead of off.totalsBySub (SubChannel-only grain, no category) — otherwise
        // offNetScale would scale a filtered subset's raw net against the WHOLE channel's
        // Sales-reconciled net, silently inflating/deflating net revenue by the ratio of
        // filtered-to-total sales. off.totalsBySub itself is only ever correct for the unfiltered case.
        const offTotalsBySubForNet = hasOffCatFilter
          ? Object.values(offSubCategoryRowsFiltered.reduce((m, x) => {
              if (!m[x.subChannel]) m[x.subChannel] = { subChannel: x.subChannel, revSales: 0, excRevSales: 0, cnRev: 0, cnExcRev: 0, orders: 0, units: 0 }
              m[x.subChannel].revSales += x.rev || 0; m[x.subChannel].excRevSales += x.excRev || 0
              m[x.subChannel].cnRev += x.cnRev || 0; m[x.subChannel].cnExcRev += x.cnExcRev || 0
              m[x.subChannel].orders += x.orders || 0; m[x.subChannel].units += x.units || 0
              return m
            }, {}))
          : filterOffSub(off.totalsBySub || [])
        const offSalesNet = offlineNet(offTotalsBySubForNet).netRev
        const offRawNet = netOf(offSubCatData).net
        const offNetScale = offRawNet > 0 && offSalesNet > 0 ? offSalesNet / offRawNet : 1
        const n = netOf(offSubCatData, offNetScale)
        // Prev-period offline data: prevBySub (SubChannel-only grain) normally, or — when a
        // Category/Sub-category/Super Category filter is active — off.prevSubCategoryRows
        // (same Category/SubCategory/categoryFinance grain as subCategoryRows, offlinePartySku's
        // prevOfflineSubCategory query) filtered the same way, so the "vs previous period"
        // comparison stays correct instead of silently reverting to whole-channel under a filter.
        const prevRows = hasOffCatFilter
          ? filterOffCat(filterOffSub(off.prevSubCategoryRows || []))
          : filterOffSub((off.prevBySub || []).map(x => ({ subChannel: x.subChannel, rev: x.revSales, excRev: x.excRevSales, orders: x.orders })))
        const prevGross = prevRows.reduce((s, r) => s + (r.rev || 0), 0)
        const prevExcRev = prevRows.reduce((s, r) => s + (r.excRev || 0), 0)
        const prevOrders = prevRows.reduce((s, r) => s + (r.orders || 0), 0)
        // Credit notes spread across a whole sub-tab (no sub-category, or none of its SKUs sold) — named
        // in the allocation note on the Offline GM/CM1 cards, waterfall and Financial View.
        const cnUnallocated = Object.values(offCnPool).reduce((a, b) => a + b, 0)
        // Credit notes (ex-GST and incl. GST) of the active sub-tab and of the previous period, for the Credit notes tile (same helper as Sales)
        // prevRows already carries rev/excRev/cnRev/cnExcRev when category-filtered (prevSubCategoryRows'
        // own field names) — offlineNet() reads revSales/excRevSales, so remap to those field names here
        // for that case; the unfiltered branch already has the right field names from off.prevBySub.
        const prevRowsForNet = hasOffCatFilter
          ? prevRows.map(x => ({ subChannel: x.subChannel, revSales: x.rev, excRevSales: x.excRev, cnRev: x.cnRev, cnExcRev: x.cnExcRev }))
          : filterOffSub(off.prevBySub || [])
        const cnCur = offlineNet(offTotalsBySubForNet), cnPrev = offlineNet(prevRowsForNet)
        const creditNote = { cnExc: cnCur.cnExcRev, cnRev: cnCur.cnRev, prevCnExc: (off.prevBySub || []).length ? cnPrev.cnExcRev : null }
        return { subCatData: offSubCatData, skuData: offSkuData, daily: offDaily, ...n, netScale: offNetScale, prevGross, prevExcRev, prevOrders, cnUnallocated, creditNote }
      })(),
    }
  }, [data, amzChannelView, offlineSub, d2cSubCh, cogsMonthlyMap, sndRates, newFrame, offCategoryFilter, offSubCategoryFilter, offCategoryFinanceFilter])

  const activeData = channelData ? (channelData[activeTab] || channelData.all) : null
  const activeTabMeta = PNL_TABS.find(t => t.id === activeTab)

  const activeSndBySku = activeTab === 'shopify' ? shSndBySku : activeTab === 'ebo' ? eboSndBySku : activeTab === 'offline' ? offSndBySku : (activeTab === 'amazon' && amzChannelView === 'sc') ? amzSndBySku : (activeTab === 'amazon' && amzChannelView === 'vc') ? amzVCSndBySku : (activeTab === 'amazon' && amzChannelView === 'all') ? amzAllSndBySku : activeTab === 'flipkart' ? data?.flipkart?.sndBySku : activeTab === 'blinkit' ? data?.blinkit?.sndBySku : activeTab === 'instamart' ? data?.instamart?.sndBySku : activeTab === 'zepto' ? data?.zepto?.sndBySku : undefined
  const activeAdSpendMap = activeTab === 'amazon' && amzChannelView === 'all' ? amzAdSpendMap : activeTab === 'shopify' ? (data?.pnlAdSpendMap || {}) : activeTab === 'ebo' ? (activeData?.adSpendMap || {}) : activeTab === 'flipkart' ? fkAdSpendMap : (activeTab === 'blinkit' || activeTab === 'zepto' || activeTab === 'instamart') ? qcAdSpendMap[activeTab] : undefined
  // International and Offline have no attributable ad spend (same treatment as Amazon SC/VC
  // individually) — Marketing Spend/ROAS/CM2 columns are hidden rather than showing an
  // always-zero spend.
  const activeShowMarketing = !(activeTab === 'amazon' && (amzChannelView === 'sc' || amzChannelView === 'vc')) && activeTab !== 'international' && activeTab !== 'offline'
  // "All" D2C ad-spend covers SubCategories with no matching sales row in this exact range (an
  // unattributed remainder) — only fold that bucket in when viewing the unfiltered D2C total, or
  // MyFrido/Mobility's own numbers would silently absorb spend that belongs to the other sub-channel.
  const activeIncludeUnmatched = activeTab === 'shopify' && d2cSubCh === 'all'

  // Per-product baseline for the Price Simulator's product picker — one row per D2C SKU with its
  // own real ASP, units, COGS/unit, and SnD/unit for the selected date range, so simulating "this
  // one SKU" uses that SKU's actual economics instead of the whole tab's blended average. Same
  // COGS-fallback (estimateCogsPerUnit) every other per-SKU consumer in this file already uses —
  // a SKU never silently reads as COGS-free just because cogs-data.json has no row for it.
  // Day count in the selected range — for DRR (Daily Run Rate = average units sold per day),
  // shown in the Price Simulator alongside Units Sold. Inclusive of both endpoints, matching how
  // every other "days in range" figure in this app counts (e.g. blTotals's COUNT(DISTINCT
  // OrderDate) semantics) — falls back to 1 (never 0) so a same-day range doesn't divide by zero.
  const daysInRange = useMemo(() => {
    if (!filters?.start || !filters?.end) return 1
    const s = new Date(filters.start), e = new Date(filters.end)
    const days = Math.round((e - s) / 86400000) + 1
    return days > 0 ? days : 1
  }, [filters?.start, filters?.end])

  const d2cProductList = useMemo(() => {
    const skuData = channelData?.shopify?.skuData
    if (!skuData) return []
    const listingPriceBySku = data?.shopify?.listingPriceBySku || {}
    const prepaidAspBySku = data?.shopify?.prepaidAspBySku || {}
    // Return-rate baseline for the Price Simulator's Return Rate Impact lever — ALWAYS sourced
    // from the mature (today-44d to today-14d) window computed server-side
    // (data.shopify.returnRateMature — see api/bq.js's shReturnRateMature query), NEVER from this
    // SKU's own status mix within the user's live-selected date range. A recent range hasn't had
    // time for its RTOs/returns/CIRs to resolve yet, so its own return rate silently reads too low
    // (see that query's comment) — the mature window is the only trustworthy source for "what does
    // this product's return behavior actually look like." Falls back SKU → Category → whole D2C
    // whenever a grain has too few mature-window units to trust (returnRateMature.minMatureUnits).
    // netRevenueReturnPct = RTO+CIR+Return+FULL Cancellation (COD included) ÷ Gross Inc GST — the
    // SAME cancellation treatment computeNetRevenueMeasures' retainedShare uses to derive real Net
    // Revenue (api/_bq.js), NOT the D2C Return Analysis tab's headline "Return%" KPI
    // (overallReturnPct), which deliberately narrows to prepaid-only cancellation for that one
    // display metric — a Net Revenue simulation needs the full-cancellation treatment instead.
    const rrm = data?.shopify?.returnRateMature
    // Returns the FULL component breakdown ({netRevenueReturnPct, rtoPct, cirPct, returnPct,
    // cancelPct, exchPct}), not just one blended number — SnD impact needs the individual rates
    // (each outcome has a different real logistics cost path — see pnlUtils.js's
    // blendedLogisticsPerUnit), while Net Revenue impact only needs netRevenueReturnPct (see
    // PriceSimulator.jsx). `source` tells the UI which fallback tier actually backed these
    // numbers, so a category- or portfolio-level borrow (this SKU didn't sell enough in the
    // mature window on its own) can be labeled honestly instead of presented as if it were this
    // SKU's own measured rate.
    const resolveReturnRate = sku => {
      if (!rrm) return { components: null, source: null }
      if (rrm.skuRate?.[sku] != null) return { components: rrm.skuRate[sku], source: 'sku' }
      const cat = rrm.categoryBySku?.[sku]
      if (cat && rrm.catRate?.[cat] != null) return { components: rrm.catRate[cat], source: 'category' }
      return { components: rrm.allRate ?? null, source: rrm.allRate != null ? 'all' : null }
    }
    const rows = []
    Object.entries(skuData).forEach(([cat, scMap]) => {
      Object.entries(scMap).forEach(([sc, skMap]) => {
        Object.entries(skMap).forEach(([sku, d]) => {
          const r = netRevenueOf(d, sc, {}, cat, 1)
          if (r.units <= 0) return
          const asp = r.units > 0 ? r.gross / r.units : 0
          const { perUnitBlended: cogsPerUnit } = getCogsForRange({ sku, units: r.units, startDate: filters.start, endDate: filters.end, cogsMonthlyMap, asp })
          const cogsMonthEntry = cogsMonthlyMap?.[sku] ? Object.values(cogsMonthlyMap[sku])[0] : null
          const sndTotal = shSndBySku?.[sku] ?? null
          const lp = listingPriceBySku[sku]
          const prepaid = prepaidAspBySku[sku]
          const rr = resolveReturnRate(sku)
          rows.push({
            sku, category: cat, subCategory: sc,
            name: cogsMonthEntry?.subCategory || sc,
            units: r.units, gross: r.gross, net: r.net,
            // Gross Ex GST BEFORE any return/RTO/cancel deduction — a stable revenue figure
            // return-status can't distort, unlike `net` (which nets out whatever return status
            // happens to be recorded in the LIVE-selected date range, immature or not). The Price
            // Simulator uses this + the mature-window return rate to rebuild a "Current" baseline
            // that isn't itself understated by an immature recent range — see its baseline comment.
            excRev: r.excRev,
            asp, cogsPerUnit,
            // Daily Run Rate — average units sold per day over the selected range, so a promo
            // decision has a sense of real day-to-day sales velocity alongside the range's total.
            drr: r.units / daysInRange,
            sndPerUnit: sndTotal != null && r.units > 0 ? sndTotal / r.units : null,
            // Real Listing_Price/Discount straight from the fact table (see shListingPrice query
            // in api/bq.js) — null when this SKU has no listing-price data in the selected range,
            // so callers can fall back to treating ASP itself as the reference price instead of
            // fabricating a listing price.
            listingPrice: lp?.listingPrice ?? null,
            currentDiscount: lp?.discount ?? null,
            // Prepaid-only ASP (see shPrepaidAsp query in api/bq.js) — used ONLY by the Price
            // Simulator's Current Discount / reference-price comparison against Listing Price.
            // COD orders carry a real handling-fee surcharge baked into SellingPrice_Inc_GST that
            // Listing_Price never reflects, which was making Listing Price read BELOW blended ASP
            // for COD-heavy products (an impossible-looking negative "current discount," confirmed
            // via live BigQuery order-level detail). null when this SKU has no Prepaid orders in
            // the selected range, so callers can fall back to the blended `asp` instead.
            prepaidAsp: prepaid?.asp ?? null,
            prepaidUnits: prepaid?.units ?? 0,
            // Real single-unit item-master weight (confirmed bug fix 2026-10-23) — was previously
            // shSkuWeightSlab[sku], a blended courier-billing SHIPMENT weight, not this product's
            // actual weight (see shSkuWeightGm's own comment for the "Ultimate Cozy Pillow" case
            // this fixes: 8.4kg shown instead of the real 3.48kg).
            weightGm: shSkuWeightGm[sku] ?? null,
            // Real weight-SLAB BUCKET shares for this SKU (confirmed bug fix 2026-10-23) — e.g.
            // [{slab: 7000, share: 0.52}, {slab: 14000, share: 0.22}, ...], same shape/source as
            // shSkuWeightBuckets. Lets Price Simulator price its own logistics simulation against
            // this product's REAL order-size mix (most orders are 2-4 units, shipping at 2-4x the
            // single-unit weight) instead of assuming every unit ships alone — the same "one unit
            // = one shipment" assumption shSkuCosts had before today's bucket fix.
            weightBuckets: shSkuWeightBuckets[sku] || null,
            // Kept flat (not nested under a sub-object) so PriceSimulator.jsx and
            // d2cProductGroups' units-weighted blend below can read/aggregate each field directly.
            returnRevRate: rr.components?.netRevenueReturnPct ?? null,
            rtoPct: rr.components?.rtoPct ?? null,
            cirPct: rr.components?.cirPct ?? null,
            returnStatusPct: rr.components?.returnPct ?? null,
            cancelPct: rr.components?.cancelPct ?? null,
            exchPct: rr.components?.exchPct ?? null,
            returnRateSource: rr.source, // 'sku' | 'category' | 'all' | null — see resolveReturnRate above
          })
        })
      })
    })
    return rows.sort((a, b) => b.gross - a.gross)
  }, [channelData, cogsMonthlyMap, shSndBySku, data, shSkuWeightSlab, daysInRange])

  // Product-level (not variant-level) rollup for the Price Simulator's "Product-wise" mode —
  // groups d2cProductList's per-SKU rows by SubCategory (each SKU is one color/size VARIANT of a
  // product; SubCategory is the product itself — confirmed via cogs-data.json, e.g. "XL Coccyx
  // Seat Cushion" has 3 SKU variants FR-UCSC-XL-B1/G1/RW1). ASP/COGS/SnD per unit are blended
  // across all of that product's variants, weighted by each variant's own units — so a product's
  // simulated economics reflect its real variant mix, not an unweighted average.
  const d2cProductGroups = useMemo(() => {
    const bySubCat = {}
    d2cProductList.forEach(p => {
      const key = `${p.category}::${p.subCategory}`
      if (!bySubCat[key]) bySubCat[key] = { key, name: p.subCategory, category: p.category, subCategory: p.subCategory, units: 0, gross: 0, net: 0, excRev: 0, cogsTotal: 0, sndTotal: 0, sndKnownUnits: 0, variantCount: 0, listingTotal: 0, listingKnownUnits: 0, discountTotal: 0, prepaidAspTotal: 0, prepaidKnownUnits: 0, returnRevTotal: 0, rtoTotal: 0, cirTotal: 0, returnStatusTotal: 0, cancelTotal: 0, exchTotal: 0, weightTotal: 0, weightKnownUnits: 0, weightBucketUnits: {}, weightBucketTotalUnits: 0, sourceTiers: new Set() }
      const g = bySubCat[key]
      g.units += p.units
      g.gross += p.gross
      g.net += p.net
      g.excRev += p.excRev || 0
      g.cogsTotal += p.cogsPerUnit * p.units
      if (p.sndPerUnit != null) { g.sndTotal += p.sndPerUnit * p.units; g.sndKnownUnits += p.units }
      if (p.listingPrice != null) { g.listingTotal += p.listingPrice * p.units; g.discountTotal += (p.currentDiscount || 0) * p.units; g.listingKnownUnits += p.units }
      if (p.prepaidAsp != null && p.prepaidUnits > 0) { g.prepaidAspTotal += p.prepaidAsp * p.prepaidUnits; g.prepaidKnownUnits += p.prepaidUnits }
      if (p.weightGm != null) { g.weightTotal += p.weightGm * p.units; g.weightKnownUnits += p.units }
      // Combine this variant's real weight-bucket shares into the SubCategory's pooled bucket
      // distribution, in ABSOLUTE units (share × this variant's own units), not shares directly —
      // shares from different variants aren't on the same base until converted to absolute units
      // first, then re-normalized to shares once at the very end (see weightBuckets below).
      if (p.weightBuckets?.length) {
        p.weightBuckets.forEach(({ slab, share }) => {
          g.weightBucketUnits[slab] = (g.weightBucketUnits[slab] || 0) + share * p.units
        })
        g.weightBucketTotalUnits += p.units
      }
      g.returnRevTotal += (p.returnRevRate || 0) * p.units
      g.rtoTotal += (p.rtoPct || 0) * p.units
      g.cirTotal += (p.cirPct || 0) * p.units
      g.returnStatusTotal += (p.returnStatusPct || 0) * p.units
      g.cancelTotal += (p.cancelPct || 0) * p.units
      g.exchTotal += (p.exchPct || 0) * p.units
      if (p.returnRateSource) g.sourceTiers.add(p.returnRateSource)
      g.variantCount += 1
    })
    return Object.values(bySubCat).map(g => ({
      sku: g.key, // reuses the same `sku` field name as the variant list so the picker/lookup code is shared
      category: g.category, subCategory: g.subCategory, name: g.name,
      units: g.units, gross: g.gross, net: g.net, excRev: g.excRev,
      asp: g.units > 0 ? g.gross / g.units : 0,
      drr: g.units / daysInRange,
      cogsPerUnit: g.units > 0 ? g.cogsTotal / g.units : 0,
      sndPerUnit: g.sndKnownUnits > 0 ? g.sndTotal / g.sndKnownUnits : null,
      listingPrice: g.listingKnownUnits > 0 ? g.listingTotal / g.listingKnownUnits : null,
      currentDiscount: g.listingKnownUnits > 0 ? g.discountTotal / g.listingKnownUnits : null,
      prepaidAsp: g.prepaidKnownUnits > 0 ? g.prepaidAspTotal / g.prepaidKnownUnits : null,
      weightGm: g.weightKnownUnits > 0 ? g.weightTotal / g.weightKnownUnits : null,
      // Pooled real weight-bucket shares across this SubCategory's variants (confirmed bug fix
      // 2026-10-23) — re-normalized to shares (÷ weightBucketTotalUnits) once, here, at the end.
      weightBuckets: g.weightBucketTotalUnits > 0
        ? Object.entries(g.weightBucketUnits).map(([slab, units]) => ({ slab: Number(slab), share: units / g.weightBucketTotalUnits }))
        : null,
      returnRevRate: g.units > 0 ? g.returnRevTotal / g.units : 0,
      rtoPct: g.units > 0 ? g.rtoTotal / g.units : 0,
      cirPct: g.units > 0 ? g.cirTotal / g.units : 0,
      returnStatusPct: g.units > 0 ? g.returnStatusTotal / g.units : 0,
      cancelPct: g.units > 0 ? g.cancelTotal / g.units : 0,
      exchPct: g.units > 0 ? g.exchTotal / g.units : 0,
      // 'sku' only when EVERY variant's own mature-window data was trusted directly; 'category'/
      // 'all' if any variant had to borrow — labeled by the weakest tier actually used, so the UI
      // never implies more precision than the underlying data supports.
      returnRateSource: g.sourceTiers.has('all') ? 'all' : g.sourceTiers.has('category') ? 'category' : (g.sourceTiers.has('sku') ? 'sku' : null),
      variantCount: g.variantCount,
      // Real Meta+Google ad spend for this product, from the same pnlAdSpendMap the D2C tab's own
      // kpiSummary/Financial View already use (api/bq.js, keyed by item-master SubCategory — the
      // exact grain a "Product" here already is). Powers the Price Simulator's real CM2 = CM1 −
      // this spend, instead of the previous always-0 placeholder. Not available at the Product
      // Variant (per-SKU) grain — no ad platform attributes spend below SubCategory.
      adSpend: data?.pnlAdSpendMap?.[g.subCategory] ?? null,
    })).sort((a, b) => b.gross - a.gross)
  }, [d2cProductList, daysInRange, data])

  // Product-level (SubCategory grain, same convention as d2cProductGroups above) rollup for the
  // B2B Costing Calculator — built from data.offline.skuRows (ALL sub-channels combined,
  // independent of the offlineSub toggle, since the calculator is a forward pricing tool for a
  // product in general, not scoped to "what already sold through B2B vs Stockist this range").
  // COGS/unit comes from the same cogsMonthlyMap/estimateCogsPerUnit fallback every other per-SKU
  // consumer in this file uses; Vol. Weight (kg) comes from offlineSkuWeightGm (item-master
  // unitWeightGms, grams → kg). Offline has no Listing_Price/GST tracked per SKU (confirmed: no
  // such columns in the offlineSKU query) and no RTO/CIR/Return/Cancel order-status concept (its
  // "return" is a Credit Note, not a per-unit outcome rate) — so unlike d2cProductGroups, this
  // list deliberately carries NO listingPrice/discount/returnRevRate/adSpend fields; the B2B
  // Costing Calculator asks the user for Listing Price and GST% directly per product, matching
  // the original B2B Costing Calculator spreadsheet's own manual-entry convention for those two.
  // PO Approval (phone, PNL_REVIEW_FIXES.md §6): each Offline product's CM1 % for the current range and
  // Offline sub-tab, from the same Financial View rows the Offline tab shows. Only built while the tool is open.
  const offlineCm1ByProduct = useMemo(() => {
    const d = channelData?.offline
    if (activeTool !== 'poApproval' || !d?.subCatData) return null
    const { allRows } = buildFinancialRows({ subCatData: d.subCatData, skuData: d.skuData, sndBySku: offSndBySku, netScale: d.netScale ?? 1, cogsMonthlyMap, startDate: filters.start, endDate: filters.end })
    return Object.fromEntries(allRows.filter(r => r.cm1Pct != null).map(r => [`${r.cat}::${r.sc}`, r.cm1Pct]))
  }, [activeTool, channelData, offSndBySku, cogsMonthlyMap, filters.start, filters.end])
  const offlineProductGroups = useMemo(() => {
    const rows = data?.offline?.skuRows
    if (!rows?.length) return []
    const bySubCat = {}
    rows.forEach(r => {
      if (!r.sku) return
      const key = `${r.category}::${r.subCategory}`
      if (!bySubCat[key]) bySubCat[key] = { key, name: r.subCategory, category: r.category, subCategory: r.subCategory, units: 0, gross: 0, excRev: 0, cogsTotal: 0, weightTotal: 0, weightKnownUnits: 0, variantCount: 0, skus: new Set() }
      const g = bySubCat[key]
      g.units += r.units || 0
      g.gross += r.rev || 0
      g.excRev += r.excRev || 0
      const asp = r.units > 0 ? (r.rev || 0) / r.units : 0
      const { perUnitBlended: cogsPerUnit } = getCogsForRange({ sku: r.sku, units: r.units || 0, startDate: filters.start, endDate: filters.end, cogsMonthlyMap, asp })
      g.cogsTotal += cogsPerUnit * (r.units || 0)
      const weightGm = offlineSkuWeightGm[r.sku]
      if (weightGm != null) { g.weightTotal += weightGm * (r.units || 0); g.weightKnownUnits += (r.units || 0) }
      if (!g.skus.has(r.sku)) { g.skus.add(r.sku); g.variantCount += 1 }
    })
    return Object.values(bySubCat).map(g => ({
      sku: g.key, // same convention as d2cProductGroups — reuses `sku` as the picker's lookup key
      category: g.category, subCategory: g.subCategory, name: g.name,
      units: g.units, gross: g.gross, excRev: g.excRev,
      asp: g.units > 0 ? g.gross / g.units : 0,
      cogsPerUnit: g.units > 0 ? g.cogsTotal / g.units : 0,
      // kg, not grams — the B2B Costing Calculator's Vol. Weight field is in kg (matching the
      // original spreadsheet), unlike D2C's weightGm (grams) convention elsewhere in this file.
      weightKg: g.weightKnownUnits > 0 ? (g.weightTotal / g.weightKnownUnits) / 1000 : null,
      variantCount: g.variantCount,
    })).sort((a, b) => b.gross - a.gross)
  }, [data, cogsMonthlyMap, offlineSkuWeightGm])
  // Sourced from channelData's reconciled version (activeData.mobilityNetBySubCat), NOT the raw
  // data.shopify.mobilityNetBySubCat server payload — the raw version's SubCategory keys can
  // include names (e.g. a null-SubCategory row normalizing to 'Frido' server-side) that don't
  // match any SubCategory actually present in activeData.subCatData (which instead null-coalesces
  // to 'Others'), silently excluding that whitelist value from every per-row consumer (this KPI
  // card, the Financial Table) while the whole-range KPI net total included it — a real, visible
  // gap between the two for the exact same date range. See channelData's shopify branch above.
  const activeMobilityNetBySubCat = activeTab === 'shopify' && (d2cSubCh === 'Mobility' || d2cSubCh === 'all') ? (activeData?.mobilityNetBySubCat || {}) : {}
  // Mobility whitelist guard (desktop frame only): products with Mobility gross that are not on the whitelist; the table shows them labelled, their net stays 0
  const activeMobNotListed = newFrame && activeTab === 'shopify' && (d2cSubCh === 'Mobility' || d2cSubCh === 'all') ? mobilityNotListed(data?.shopify) : null
  // netScale reconciles PnL's row-level Net Revenue to the Sales tab's whole-range figure (see
  // the `shopify` block's netScale comment in channelData above) — only ever non-1 for D2C
  // Overall/MyFrido. Threaded into kpiSummary's own netRevenueOf() calls below so COGS%/GM%/
  // CM1%/CM2% (which divide by this same rescaled net) stay consistent with the KPI card and
  // Financial Table, which already receive it via activeData.netScale / the netScale prop.
  const activeNetScale = activeData?.netScale ?? 1

  // Whole-range GM%/SnD%/CM1%/CM2% KPI summary — same aggregation PnLFinancialTable.jsx's Total
  // row computes (net units × flat COGS rate, SnD from sndBySku, CM1 = GM − SnD, CM2 = CM1 −
  // marketing spend), lifted up here so the KPI card row can surface the same headline numbers
  // without duplicating the whole Financial View table.
  // Every %-metric here divides by its own "covered net" (net revenue of only the rows where
  // that specific metric is actually known), exactly matching PnLFinancialTable.jsx's Total row
  // (tot.cogs/tot.netCovered, tot.snd/tot.sndNetCovered, tot.cm1/tot.cm1NetCovered, tot.cm2/
  // tot.cm2NetCovered) and the trend chart's tooltip (amzDailyPnL below) — dividing by the whole
  // range's net instead (as an earlier version of this did for cogsPct/sndPct/cm1Pct/cm2Pct)
  // silently disagreed with both of those by a few points whenever coverage is partial (COGS in
  // particular, since not every SKU has a cogs-data.json entry).
  const kpiSummary = useMemo(() => kpiSummaryOf({ inProgress: !!PNL_IN_PROGRESS[activeTab], activeData, activeSndBySku, activeAdSpendMap, cogsMonthlyMap, activeMobilityNetBySubCat, activeNetScale, filters }), [activeTab, activeData, activeSndBySku, activeAdSpendMap, cogsMonthlyMap, activeMobilityNetBySubCat, activeNetScale]) // eslint-disable-line react-hooks/exhaustive-deps -- filters.start/end ride along with activeData

  // Offline CM2/CM3/EBITDA for the current sub-channel view, derived from kpiSummary.cm1.
  const offlinePnl = useMemo(() => {
    if (activeTab !== 'offline' || !offlineCosts || kpiSummary?.cm1 == null) return null
    if (offlineCosts.noData) return { cm2: null, cm3: null, ebitda: null, cm2Pct: null, cm3Pct: null, ebitdaPct: null, cm2Costs: 0, cm3Costs: 0, ebitdaCosts: 0 }
    const costs = offlineCosts[offlineSub] || offlineCosts.all
    const net = kpiSummary.cm1NetCovered > 0 ? kpiSummary.cm1NetCovered : null
    const cm1 = kpiSummary.cm1
    const cm2 = cm1 - costs.cm2
    const cm3 = cm2 - costs.cm3
    const ebitda = cm3 - costs.ebitda
    // Per-cost-type ₹ breakdown within each level (cm2/cm3/ebitda), for the bridge's hover tooltips
    // ("what's inside Brand & Expo / Fixed costs") — summed across the teams that apply to the
    // active offlineSub view, same team split TEAMS_FOR_SUB uses on the Cost mapping card.
    const teamsOrder = offlineSub === 'b2b' ? ['savio'] : offlineSub === 'Stockist' ? ['sayball', 'ravi']
      : offlineSub === 'misc' ? [] : offlineSub === 'Stockist_Sayball' ? ['sayball'] : offlineSub === 'Stockist_Ravi Shetty' ? ['ravi']
      : ['savio', 'sayball', 'ravi']
    const byLevel = { cm2: {}, cm3: {}, ebitda: {} }
    const detail = offlineCostsRaw?.detail
    if (detail) {
      teamsOrder.forEach(team => {
        (detail[team] || []).forEach(d => {
          if (!byLevel[d.level]) return
          const ct = d.cost_type || '—'
          byLevel[d.level][ct] = (byLevel[d.level][ct] || 0) + (d.cost || 0)
        })
      })
    }
    return {
      cm2Costs: costs.cm2, cm3Costs: costs.cm3, ebitdaCosts: costs.ebitda,
      cm2, cm3, ebitda,
      cm2Pct: net ? cm2 / net * 100 : null,
      cm3Pct: net ? cm3 / net * 100 : null,
      ebitdaPct: net ? ebitda / net * 100 : null,
      costBreakdown: byLevel,
    }
  }, [activeTab, offlineSub, offlineCosts, offlineCostsRaw, kpiSummary])

  // CM1 by sub-channel for OfflineSubTable — COGS + S&D aggregated per subChannel from skuRows.
  // netRev per sub-channel comes from totalsBySub; this provides the cost side only.
  // Category/Sub-category/Super Category filters applied here too (same condition channelData's
  // offline block uses) so OfflineSubTable's CM1% stays consistent with the rest of the filtered
  // page instead of silently showing whole-channel numbers under an active filter.
  const cm1BySub = useMemo(() => {
    if (activeTab !== 'offline') return null
    const hasCatFilter = offCategoryFilter.length > 0 || offSubCategoryFilter.length > 0 || offCategoryFinanceFilter.length > 0
    const allRows = data?.offline?.skuRows
    const rows = hasCatFilter ? (allRows || []).filter(r =>
      (offCategoryFilter.length === 0 || offCategoryFilter.includes(r.category)) &&
      (offSubCategoryFilter.length === 0 || offSubCategoryFilter.includes(r.subCategory)) &&
      (offCategoryFinanceFilter.length === 0 || offCategoryFinanceFilter.includes(r.categoryFinance))
    ) : allRows
    if (!rows?.length || !cogsMonthlyMap || !sndRates) return null
    const bySub = {}
    rows.forEach(r => {
      const sc = r.subChannel
      if (!sc || !r.sku) return
      if (!bySub[sc]) bySub[sc] = { cogs: 0, snd: 0, units: 0 }
      const g = bySub[sc]
      const asp = r.units > 0 ? (r.rev || 0) / r.units : 0
      const { perUnitBlended } = getCogsForRange({ sku: r.sku, units: r.units || 0, startDate: filters.start, endDate: filters.end, cogsMonthlyMap, asp })
      g.cogs += perUnitBlended * (r.units || 0)
      g.units += r.units || 0
      const transport = ((r.weightGms || 0) / 1000) * OFFLINE_TRANSPORT_PER_KG
      const rate = fulfilmentForWeight(sndRates, r.unitWeightGms || 0)
      const fulfilment = (rate ? rate.fulfilment : 0) * (r.units || 0)
      const paymentGw = offlinePaymentGwSubChannels(sc) ? (r.excRev || 0) * OFFLINE_PAYMENT_GW_RATE : 0
      g.snd += transport + fulfilment + paymentGw
    })
    return bySub
  }, [activeTab, data, cogsMonthlyMap, sndRates, filters.start, filters.end, offCategoryFilter, offSubCategoryFilter, offCategoryFinanceFilter]) // eslint-disable-line react-hooks/exhaustive-deps

  // Category/Sub-category/Super Category-filtered substitute for data.offline.totalsBySub (same
  // SubChannel grain, re-derived from subCategoryRows which carries category per row) — passed to
  // OfflineSubTable instead of the raw unfiltered totalsBySub whenever a filter is active, so its
  // netRev/units (and therefore CM1% alongside cm1BySub above) matches the rest of the filtered
  // page. OfflineSubTable applies its own offlineSub bucketing on top of this, so this is
  // intentionally NOT also filtered by offlineSub here.
  const offTotalsBySubFiltered = useMemo(() => {
    if (activeTab !== 'offline') return null
    const hasCatFilter = offCategoryFilter.length > 0 || offSubCategoryFilter.length > 0 || offCategoryFinanceFilter.length > 0
    if (!hasCatFilter) return data?.offline?.totalsBySub || []
    const rows = (data?.offline?.subCategoryRows || []).filter(r =>
      (offCategoryFilter.length === 0 || offCategoryFilter.includes(r.category)) &&
      (offSubCategoryFilter.length === 0 || offSubCategoryFilter.includes(r.subCategory)) &&
      (offCategoryFinanceFilter.length === 0 || offCategoryFinanceFilter.includes(r.categoryFinance))
    )
    const bySub = {}
    rows.forEach(x => {
      if (!bySub[x.subChannel]) bySub[x.subChannel] = { subChannel: x.subChannel, revSales: 0, excRevSales: 0, cnRev: 0, cnExcRev: 0, orders: 0, units: 0, grossUnits: 0 }
      const g = bySub[x.subChannel]
      g.revSales += x.rev || 0; g.excRevSales += x.excRev || 0
      g.cnRev += x.cnRev || 0; g.cnExcRev += x.cnExcRev || 0
      g.orders += x.orders || 0; g.units += x.units || 0; g.grossUnits += x.grossUnits || 0
    })
    return Object.values(bySub)
  }, [activeTab, data, offCategoryFilter, offSubCategoryFilter, offCategoryFinanceFilter])

  // Overall (new layout): every channel's own kpiSummary, computed from the same inputs its tab uses, with every sub-view on 'all'
  // (the sub-view state is reset while Overall is open, see the effect below).
  const channelKpis = useMemo(() => {
    if (!(newFrame || withChannelBE || (mobileLayout && !summaryOnly)) || activeTab !== 'all' || !channelData) return null
    const inputs = {
      shopify: { snd: shSndBySku, ad: data?.pnlAdSpendMap || {} }, ebo: { snd: eboSndBySku, ad: channelData.ebo?.adSpendMap || {} }, amazon: { snd: amzAllSndBySku, ad: amzAdSpendMap },
      flipkart: { snd: data?.flipkart?.sndBySku, ad: fkAdSpendMap }, blinkit: { snd: data?.blinkit?.sndBySku, ad: qcAdSpendMap?.blinkit }, cred: {}, firstcry: {},
      instamart: { snd: data?.instamart?.sndBySku, ad: qcAdSpendMap?.instamart }, zepto: { snd: data?.zepto?.sndBySku, ad: qcAdSpendMap?.zepto }, myntra: {}, international: {}, offline: { snd: offSndBySku },
    }
    return PNL_TABS.filter(t => t.id !== 'all' && channelData[t.id]).map(t => {
      const cd = channelData[t.id], inp = inputs[t.id] || {}
      const kpi = kpiSummaryOf({ inProgress: !!PNL_IN_PROGRESS[t.id], activeData: cd, activeSndBySku: inp.snd, activeAdSpendMap: inp.ad, cogsMonthlyMap, activeMobilityNetBySubCat: cd.mobilityNetBySubCat || {}, activeNetScale: cd.netScale ?? 1, filters })
      // Ads (hidden pass, withChannelBE): this channel's per-product Gross ex GST and CM1 ₹ (same rows the Ads channel-tab probe reads), so Ads can show
      // breakeven ROAS per channel and per product on its Overall tab without one probe per channel.
      const margins = withChannelBE && cogsMonthlyMap ? buildFinancialRows({ subCatData: cd.subCatData, skuData: cd.skuData, adSpendMap: inp.ad || {}, sndBySku: inp.snd, mobilityNetBySubCat: cd.mobilityNetBySubCat || {}, netScale: cd.netScale ?? 1, cogsMonthlyMap, startDate: filters.start, endDate: filters.end }).allRows.filter(r => r.cm1 != null).map(r => [r.sc, { cat: r.cat, excRev: r.excRev, cm1: r.cm1 }]) : null
      const salesKey = { shopify: 'Shopify', ebo: 'EBO', amazon: 'Amazon', flipkart: 'Flipkart', blinkit: 'Blinkit', cred: 'CRED', firstcry: 'Firstcry', instamart: 'Instamart', zepto: 'Zepto', myntra: 'Myntra', offline: 'offline_sales' }[t.id]
      const salesNet = salesKey ? data?.chMap?.[salesKey]?.netRev ?? null : null
      return { id: t.id, label: t.label, gross: cd.gross, net: cd.net, salesNet, prevGross: cd.prevGross, kpi, margins, allocated: t.id === 'ebo',
        why: { gm: t.id === 'international' ? 'COGS for International products isn’t reliable yet' : 'No cost data for this channel yet', cm1: t.id === 'international' ? 'COGS for International products isn’t reliable yet' : t.id === 'myntra' ? 'Myntra has COGS but no shipping and fulfilment rates yet, so CM1 can’t be worked out' : 'No cost data for this channel yet', spend: t.id === 'offline' || t.id === 'international' ? 'No ad spend is attributable to this channel' : 'No ad spend source for this channel yet', cm2: 'Needs ad spend or an allocation' } }
    })
  }, [newFrame, withChannelBE, mobileLayout, summaryOnly, activeTab, channelData, cogsMonthlyMap, data, shSndBySku, eboSndBySku, amzAllSndBySku, amzAdSpendMap, fkAdSpendMap, qcAdSpendMap, offSndBySku, filters.start, filters.end]) // eslint-disable-line react-hooks/exhaustive-deps -- filters ride along with channelData
  // Ads hidden pass on Overall (withChannelBE): report each channel's CM1 and CM1-covered gross ex GST (breakeven ROAS = gross ÷ CM1) and the per-product
  // rows once, when the cost sheet and rate card are in. Renders nothing (summaryOnly).
  const chBeSig = withChannelBE && channelKpis && cogsMonthlyMap && sndRates ? JSON.stringify(channelKpis.map(c => [c.id, c.kpi.cm1, c.kpi.cm1ExcRev, c.margins?.length])) : null
  useEffect(() => {
    if (!chBeSig || !onChannelBE) return
    onChannelBE({
      channels: Object.fromEntries(channelKpis.map(c => [c.id, { cm1: c.kpi.cm1 ?? null, cm1ExcRev: c.kpi.cm1ExcRev ?? null }])),
      margins: channelKpis.reduce((acc, c) => { (c.margins || []).forEach(([sc, v]) => { const o = acc[sc] || (acc[sc] = { cat: v.cat, excRev: 0, cm1: 0 }); o.excRev += v.excRev || 0; o.cm1 += v.cm1 || 0 }); return acc }, {}),
    })
  }, [chBeSig]) // eslint-disable-line react-hooks/exhaustive-deps -- chBeSig captures every reported value
  // Overall shows every channel as a whole: a sub-view picked on D2C / Amazon / Offline must not leak into it.
  useEffect(() => {
    if (!newFrame || activeTab !== 'all') return
    if (d2cSubCh !== 'all') setD2cSubCh('all')
    if (amzChannelView !== 'all') setAmzChannelView('all')
    if (offlineSub !== 'all') setOfflineSub('all')
  }, [newFrame, activeTab]) // eslint-disable-line react-hooks/exhaustive-deps -- runs on entering Overall

  // Summary-only instance (the previous period, see prevSummary above): report this view's KPI totals
  // once COGS-by-month and the rate card have loaded, render nothing.
  const summaryReady = summaryOnly && !!channelData && !!cogsMonthlyMap && !!sndRates && !!activeData
  const summarySig = summaryReady ? JSON.stringify([activeData.gross, activeData.net, kpiSummary.cogs, kpiSummary.snd, kpiSummary.spend, kpiSummary.cm2]) : null
  useEffect(() => {
    if (!summaryReady || !onSummary) return
    // Per-product rows (gross, units, returns — the same netRevenueOf() figures the previous
    // period's own Financial View would show) for the watchlist's "Returns up" / "ASP down", and the
    // daily series for the mobile chart's dashed previous-period line.
    const rows = {}
    Object.entries(activeData.subCatData || {}).forEach(([cat, scMap]) => Object.entries(scMap).forEach(([sc, d]) => {
      const r = netRevenueOf(d, sc, activeMobilityNetBySubCat, cat, activeNetScale)
      rows[`${cat}::${sc}`] = { gross: r.gross, units: r.units, returnRev: r.totalReturnRev }
    }))
    const byDate = {}
    ;(activeData.daily || []).forEach(d => {
      const x = byDate[d.date] || (byDate[d.date] = { date: d.date, rev: 0, excRev: 0, units: 0 })
      x.rev += d.rev || 0; x.excRev += d.excRev || 0; x.units += d.units || 0
    })
    ;(activeData.dailyPnL || []).forEach(d => { if (byDate[d.date]) Object.assign(byDate[d.date], d) })
    // withMargins (Ads watchlist, ADS_MASTER_PLAN.md Part B §1.5): each product's Gross ex GST and CM1 ₹
    // from this tab's own Financial View rows, for its breakeven ROAS (Gross ex GST ÷ CM1).
    const margins = withMargins ? Object.fromEntries(buildFinancialRows({ subCatData: activeData.subCatData, skuData: activeData.skuData, adSpendMap: activeAdSpendMap || {}, sndBySku: activeSndBySku, mobilityNetBySubCat: activeMobilityNetBySubCat, netScale: activeNetScale, cogsMonthlyMap, startDate: filters.start, endDate: filters.end })
      .allRows.filter(r => r.cm1 != null).map(r => [r.sc, { cat: r.cat, excRev: r.excRev, cm1: r.cm1 }])) : null
    onSummary({
      gross: activeData.gross, net: activeData.net, returnRev: activeData.returnRev, orders: activeData.orders, units: activeData.units,
      cogs: kpiSummary.cogs, gm: kpiSummary.gm, snd: kpiSummary.snd, cm1: kpiSummary.cm1, spend: kpiSummary.spend, roas: kpiSummary.roas, cm2: kpiSummary.cm2,
      cogsPct: kpiSummary.cogsPct, gmPct: kpiSummary.gmPct, sndPct: kpiSummary.sndPct, cm1Pct: kpiSummary.cm1Pct, spendPct: kpiSummary.spendPct, cm2Pct: kpiSummary.cm2Pct, actualNet: kpiSummary.actualNet, cm1ExcRev: kpiSummary.cm1ExcRev,
      rows, daily: Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date)), margins,
    })
  }, [summarySig]) // eslint-disable-line react-hooks/exhaustive-deps -- summarySig captures every reported value
  if (summaryOnly) return null

  if (!data || !channelData) return null
  // EBO MyFrido / Mobility: a server-side filter (filters.subChannel, see api/_bq.js eboSubChannelCondition), the same one
  // the Sales EBO tab's toggle sets; the Dashboard clears it on every other page / tab. Store fixed costs are then split by
  // the brand's share of each store-month's net revenue (api/bq.js eboBrandShare).
  const eboSub = PNL_EBO_SUBS.some(o => o.id && o.id === filters?.subChannel) ? filters.subChannel : ''
  const setEboSub = id => setFilters?.(f => ((f.subChannel || '') === id ? f : { ...f, subChannel: id }))
  const subOpts = activeTab === 'shopify' ? [{ id: 'all', label: 'Overall' }, { id: 'MyFrido', label: 'MyFrido' }, { id: 'Mobility', label: 'Mobility' }].map(o => ({ ...o, active: !activeTool && d2cSubCh === o.id, onPick: () => { setActiveTool(null); setD2cSubCh(o.id) } }))
    : activeTab === 'amazon' ? [{ id: 'all', label: 'Overall' }, { id: 'sc', label: 'Seller Central' }, { id: 'vc', label: 'Vendor Central' }].map(o => ({ ...o, active: amzChannelView === o.id, onPick: () => setAmzChannelView(o.id) }))
    : activeTab === 'offline' ? [{ id: 'all', label: 'Overall' }, { id: 'b2b', label: 'B2B' }, { id: 'Stockist', label: 'Stockist' }, { id: 'misc', label: 'Miscellaneous' }].map(o => ({ ...o, active: !activeTool && (o.id === 'Stockist' ? STOCKIST_GROUP.includes(offlineSub) : offlineSub === o.id), onPick: () => { setActiveTool(null); setOfflineSub(o.id) } }))
    : activeTab === 'ebo' && setFilters ? PNL_EBO_SUBS.map(o => ({ ...o, active: eboSub === o.id, onPick: () => setEboSub(o.id) }))
    : null
  const subExtra = activeTab === 'offline' && !activeTool && STOCKIST_GROUP.includes(offlineSub)
    ? [{ id: 'Stockist', label: 'All' }, { id: 'Stockist_Sayball', label: 'Sayball' }, { id: 'Stockist_Ravi Shetty', label: 'Ravi Shetty' }].map(o => ({ ...o, active: offlineSub === o.id, onPick: () => setOfflineSub(o.id) }))
    : null
  const toolList = activeTab === 'shopify' ? PNL_TOOLS : activeTab === 'offline' ? OFFLINE_TOOLS : []
  const subTools = toolList.map(t => ({ id: t.id, label: t.label, active: activeTool === t.id, onPick: () => { setToolProduct(null); setActiveTool(activeTool === t.id ? null : t.id) } }))
  const TabComp = newFrame ? PnLChannelTabV2 : PnLChannelTab
  const overallModel = channelKpis && activeData ? { returnPct: salesMetrics(data).totalReturnPct, entries: channelKpis, gross: activeData.gross, net: activeData.net, units: activeData.units, orders: activeData.orders, returnRev: activeData.returnRev, daily: activeData.daily, prevDaily: prevSummary.daily, prevGrossAll: activeData.prevGross, prevSummary, startDate: filters.start, endDate: filters.end, cogs: { failed: cogsState.failed, loading: cogsMonthlyMap == null }, onPickTab: id => { setActiveTool(null); setActiveTab(id) } } : null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0 }}>
      {newFrame && <style>{PNL_V2_CSS}</style>}
      {newFrame && (
        <ScrollTabs activeKey={activeTab} right={<PnLStripControls filtersNode={activeTab === 'offline' ? offFiltersSlot : filtersSlot} exportItems={activeTab === 'all' ? [] : [{ label: 'Product P&L (CSV)', onClick: () => exportsRef.current.product?.() }, { label: 'Watchlist (CSV)', onClick: () => exportsRef.current.watchlist?.() }, { label: 'Full P&L (Excel, 3 sheets)', onClick: () => exportsRef.current.full?.() }]} />}>
          {PNL_TABS.map(tab => {
            const allowed = !allowedTabs || allowedTabs.includes(PNL_KEY_MAP[tab.id])
            const isActive = !activeTool && activeTab === tab.id
            return (
              <button key={tab.id} type="button" onClick={() => { if (!allowed) return; setActiveTool(null); if (tab.id === 'all') { setD2cSubCh('all'); setAmzChannelView('all'); setOfflineSub('all') } setActiveTab(tab.id) }} className={`stab${isActive ? ' active' : ''}`} aria-selected={isActive} role="tab" title={allowed ? undefined : 'No access to this tab'} style={!allowed ? { opacity: 0.35, cursor: 'not-allowed', pointerEvents: 'auto' } : undefined}>
                {tab.logo && <img src={tab.logo} alt="" style={{ width: 14, height: 14, borderRadius: 3, flexShrink: 0, objectFit: 'contain', filter: tab.id === 'cred' ? 'invert(1)' : 'none' }} />}
                {tab.label}
              </button>
            )
          })}
        </ScrollTabs>
      )}
      {newFrame && <PnLSubRow opts={subOpts} tools={activeTool ? null : subTools} extra={subExtra} />}
      {!phoneHeader && !newFrame && <div className="sales-tabs">
        {PNL_TABS.map(tab => {
          const allowed = !allowedTabs || allowedTabs.includes(PNL_KEY_MAP[tab.id])
          const isActive = !activeTool && activeTab === tab.id
          return (
          <button key={tab.id} onClick={() => { if (!allowed) return; setActiveTool(null); setActiveTab(tab.id) }} className={`stab${isActive ? ' active' : ''}`} style={{ ...(tab.id === 'all' ? { fontWeight: isActive ? 800 : 700, fontSize: 13 } : {}), ...(!allowed ? { opacity: 0.35, cursor: 'not-allowed', pointerEvents: 'auto' } : {}) }}>
            {tab.logo && <img src={tab.logo} alt="" style={{ width: 14, height: 14, borderRadius: 3, flexShrink: 0, objectFit: 'contain', filter: tab.id === 'cred' ? 'invert(1)' : 'none' }} />}
            {tab.label}
          </button>
          )
        })}
      </div>}
      {!phoneHeader && !newFrame && activeTab === 'ebo' && setFilters && <div className="fbar">
        <div className="fbar-inner">
          {PNL_EBO_SUBS.map((opt, i) => (
            <div key={opt.id || 'all'} style={{ display: 'flex', alignItems: 'center' }}>
              {i > 0 && <div style={{ width: 1, height: 14, background: '#E3E0D8', margin: '0 2px' }} />}
              <button onClick={() => setEboSub(opt.id)} style={{ fontSize: 12, fontWeight: eboSub === opt.id ? 700 : 500, padding: '5px 14px', borderRadius: 7, border: 'none', background: eboSub === opt.id ? C.acs : 'transparent', color: C.t1, cursor: 'pointer' }}>{opt.label}</button>
            </div>
          ))}
        </div>
      </div>}
      {!phoneHeader && !newFrame && (!activeTool || activeTab === 'shopify') && <div className="fbar">
        <div className="fbar-inner">
          {activeTab === 'shopify' && (
            [{ id: 'all', label: 'Overall' }, { id: 'MyFrido', label: 'MyFrido' }, { id: 'Mobility', label: 'Mobility' }].map((opt, i) => (
              <div key={opt.id} style={{ display: 'flex', alignItems: 'center' }}>
                {i > 0 && <div style={{ width: 1, height: 14, background: '#E3E0D8', margin: '0 2px' }} />}
                <button onClick={() => { setActiveTool(null); setD2cSubCh(opt.id) }} style={{ fontSize: 12, fontWeight: !activeTool && d2cSubCh === opt.id ? 700 : 500, padding: '5px 14px', borderRadius: 7, border: 'none', background: !activeTool && d2cSubCh === opt.id ? C.acs : 'transparent', color: C.t1, cursor: 'pointer' }}>{opt.label}</button>
              </div>
            ))
          )}
          {/* D2C-only planning tools — same gold-brown active-pill treatment as the MyFrido/
              Mobility sub-channel pills, but pushed to the right side of the bar (marginLeft:
              auto) since they only ever operate on D2C data (Price Simulator reuses the D2C tab's
              own kpiSummary/product list as its baseline; Breakeven ROAS is a D2C launch-planning
              tool) — they have no meaning on any other channel tab, so they don't appear there at
              all rather than showing disabled. */}
          {activeTab === 'shopify' && (
            <div style={{ display: 'flex', alignItems: 'center', marginLeft: 'auto', paddingLeft: 10, borderLeft: `1px solid ${C.border}`, gap: 4 }}>
              {PNL_TOOLS.map(tool => {
                const isActive = activeTool === tool.id
                return (
                  <button key={tool.id} onClick={() => { setToolProduct(null); setActiveTool(isActive ? null : tool.id) }}
                    className={`tool-btn${isActive ? ' is-active' : ''}`} aria-pressed={isActive}>
                    {tool.id === 'priceSimulator' ? (
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="4" y1="21" x2="4" y2="14" /><line x1="4" y1="10" x2="4" y2="3" />
                        <line x1="12" y1="21" x2="12" y2="12" /><line x1="12" y1="8" x2="12" y2="3" />
                        <line x1="20" y1="21" x2="20" y2="16" /><line x1="20" y1="12" x2="20" y2="3" />
                        <line x1="1" y1="14" x2="7" y2="14" /><line x1="9" y1="8" x2="15" y2="8" /><line x1="17" y1="16" x2="23" y2="16" />
                      </svg>
                    ) : (
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" />
                      </svg>
                    )}
                    {tool.label}
                  </button>
                )
              })}
            </div>
          )}
          {activeTab === 'amazon' && (
            [{ id: 'all', label: 'Overall' }, { id: 'sc', label: 'Seller Central' }, { id: 'vc', label: 'Vendor Central' }].map((opt, i) => (
              <div key={opt.id} style={{ display: 'flex', alignItems: 'center' }}>
                {i > 0 && <div style={{ width: 1, height: 14, background: '#E3E0D8', margin: '0 2px' }} />}
                <button onClick={() => setAmzChannelView(opt.id)} style={{ fontSize: 12, fontWeight: amzChannelView === opt.id ? 700 : 500, padding: '5px 14px', borderRadius: 7, border: 'none', background: amzChannelView === opt.id ? C.acs : 'transparent', color: C.t1, cursor: 'pointer' }}>{opt.label}</button>
              </div>
            ))
          )}
          {activeTab === 'offline' && (
            <>
              {[{ id: 'all', label: 'Overall' }, { id: 'b2b', label: 'B2B' }, { id: 'Stockist', label: 'Stockist' }, { id: 'misc', label: 'Miscellaneous' }].map((opt, i) => (
                <div key={opt.id} style={{ display: 'flex', alignItems: 'center' }}>
                  {i > 0 && <div style={{ width: 1, height: 14, background: '#E3E0D8', margin: '0 2px' }} />}
                  <button onClick={() => { setActiveTool(null); setOfflineSub(opt.id) }} style={{ fontSize: 12, fontWeight: !activeTool && STOCKIST_GROUP.includes(offlineSub) ? (opt.id === 'Stockist' ? 700 : 500) : (!activeTool && offlineSub === opt.id ? 700 : 500), padding: '5px 14px', borderRadius: 7, border: 'none', background: !activeTool && (offlineSub === opt.id || (opt.id === 'Stockist' && STOCKIST_GROUP.includes(offlineSub))) ? C.acs : 'transparent', color: C.t1, cursor: 'pointer' }}>{opt.label}</button>
                </div>
              ))}
              {!activeTool && STOCKIST_GROUP.includes(offlineSub) && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginLeft: 8, paddingLeft: 8, borderLeft: `1px solid ${C.border}` }}>
                  {[{ id: 'Stockist', label: 'All' }, { id: 'Stockist_Sayball', label: 'Sayball' }, { id: 'Stockist_Ravi Shetty', label: 'Ravi Shetty' }].map(opt => (
                    <button key={opt.id} onClick={() => setOfflineSub(opt.id)} style={{ fontSize: 11, fontWeight: offlineSub === opt.id ? 700 : 500, padding: '4px 10px', borderRadius: 6, border: `1px solid ${offlineSub === opt.id ? C.acs : C.border}`, background: offlineSub === opt.id ? C.acs : '#fff', color: C.t1, cursor: 'pointer' }}>{opt.label}</button>
                  ))}
                </div>
              )}
              {/* Category / Sub-category / Super Category (item-master Category_Finance) filters —
                  Offline Sales P&L only. Genuinely filters every number on the page (KPIs, bridge,
                  Product P&L table, Party-wise table) via offCategoryFilter/offSubCategoryFilter/
                  offCategoryFinanceFilter state, unlike the page's `filters` prop's own Category/
                  Sub-category control (that one only ever reaches the Sales tab's live fetch —
                  PnLPage never reads filters.category/subCategory). */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 8, paddingLeft: 8, borderLeft: `1px solid ${C.border}` }}>
                <OffCatFilterPop label="Category" options={offCatFilterOptions.category} value={offCategoryFilter} onChange={setOffCategoryFilter} />
                <OffCatFilterPop label="Sub-category" options={offCatFilterOptions.subCategory} value={offSubCategoryFilter} onChange={setOffSubCategoryFilter} />
                <OffCatFilterPop label="Super Category" options={offCatFilterOptions.categoryFinance} value={offCategoryFinanceFilter} onChange={setOffCategoryFinanceFilter} />
              </div>
              {/* Offline's own planning tool — same gold-brown pill treatment as D2C's tools,
                  pushed to the right (marginLeft: auto) since it's a forward pricing calculator
                  unrelated to the B2B/Stockist/Misc sub-channel toggle to its left. */}
              <div style={{ display: 'flex', alignItems: 'center', marginLeft: 'auto', paddingLeft: 10, borderLeft: `1px solid ${C.border}`, gap: 4 }}>
                {OFFLINE_TOOLS.map(tool => {
                  const isActive = activeTool === tool.id
                  return (
                    <button key={tool.id} onClick={() => { setToolProduct(null); setActiveTool(isActive ? null : tool.id) }}
                      className={`tool-btn${isActive ? ' is-active' : ''}`} aria-pressed={isActive}>
                      {tool.id === 'b2bCosting' ? (
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" />
                          <rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" />
                        </svg>
                      ) : (
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                        </svg>
                      )}
                      {tool.label}
                    </button>
                  )
                })}
              </div>
            </>
          )}
          {!['shopify', 'amazon', 'offline'].includes(activeTab) && (
            <span style={{ fontSize: 12, fontWeight: 700, padding: '5px 14px', borderRadius: 7, background: C.acs, color: C.t1, display: 'inline-block' }}>{activeTabMeta?.label || ''}</span>
          )}
        </div>
      </div>}
      <div className={newFrame ? 'page-scroll pg-strip' : 'page-scroll'}>
        {phoneHeader && activeTool && (
          // Phone tools: inputs 16px (no iOS zoom) and in ink (not blue / amber); room for the sticky result bar
          <style>{`${toolPhoneCss()}.pnl-tool-phone input,.pnl-tool-phone select,.pnl-tool-phone textarea{font-size:16px!important;color:${C.m.ink}!important}.pnl-tool-phone{padding-bottom:72px}`}</style>
        )}
        {newFrame && activeTool && (
          <div className="pv2-ts" role="tablist" aria-label="Planning tools">
            <button type="button" className="bk" onClick={() => setActiveTool(null)}>‹ Back to {activeTabMeta?.label}</button>
            <span className="sp" />
            {subTools.map(t => <button key={t.id} type="button" role="tab" aria-selected={t.active} aria-pressed={t.active} className="tt" onClick={() => { setToolProduct(null); setActiveTool(t.id) }}>{t.label}</button>)}
          </div>
        )}
        {phoneHeader && activeTool && <UndoToast toast={toolStore.toast} onDone={clearPnlToast} />}
        {!pnlDetailReady ? (
          <DetailGate stack="pnl" label="Loading P&L detail (costs, SnD, margins)" height={420} />
        ) : activeTool === 'priceSimulator' ? (
          <div className={phoneHeader ? 'pnl-tool-phone' : undefined}><PriceSimulator key={toolProduct || 'none'} variantProducts={d2cProductList} productGroups={d2cProductGroups} initialProductKey={toolProduct} phone={phoneHeader} /></div>
        ) : activeTool === 'breakevenRoas' ? (
          <div className={phoneHeader ? 'pnl-tool-phone' : undefined}><BreakevenRoasCalculator productGroups={d2cProductGroups} variantProducts={d2cProductList} phone={phoneHeader} /></div>
        ) : activeTool === 'b2bCosting' ? (
          <div className={phoneHeader ? 'pnl-tool-phone' : undefined}><B2BCostingCalculator key={toolProduct || 'none'} productGroups={offlineProductGroups} initialProductKey={toolProduct} phone={phoneHeader} /></div>
        ) : activeTool === 'poApproval' ? (
          <div className={phoneHeader ? 'pnl-tool-phone' : undefined}><POApprovalChecker productGroups={offlineProductGroups} phone={phoneHeader} offlineCm1={offlineCm1ByProduct} /></div>
        ) : newFrame && activeTab === 'all' ? (
          channelKpis ? <PnLOverallV2 model={overallModel} /> : <DetailGate stack="pnl" label="Loading channel margins" height={420} />
        ) : (
        <TabComp
          exportsRef={exportsRef}
          cogs={{ loading: cogsMonthlyMap == null, failed: cogsState.failed }}
          title={activeTabMeta?.label || 'PnL'}
          note={activeTab === 'amazon' ? (amzChannelView === 'all' ? 'SC + VC' : amzChannelView === 'sc' ? 'Seller Central' : 'Vendor Central') : activeTab === 'offline' ? (offlineSub === 'all' ? undefined : offlineSub === 'misc' ? 'Miscellaneous' : offlineSub === 'Stockist_Sayball' ? 'Stockist · Sayball' : offlineSub === 'Stockist_Ravi Shetty' ? 'Stockist · Ravi Shetty' : offlineSub) : activeTab === 'shopify' ? (d2cSubCh === 'all' ? undefined : d2cSubCh) : undefined}
          gross={activeData.gross}
          excRev={activeData.excRev}
          net={activeData.net}
          units={activeData.units}
          orders={activeData.orders}
          returnRev={activeData.returnRev}
          prevGross={activeData.prevGross}
          prevExcRev={activeData.prevExcRev}
          prevReturnRev={activeData.prevReturnRev}
          prevOrders={activeData.prevOrders}
          subCatData={activeData.subCatData}
          skuData={activeData.skuData}
          sndBySku={activeSndBySku}
          adSpendMap={activeAdSpendMap}
          showMarketing={activeShowMarketing}
          daily={activeData.daily}
          dailyPnL={activeData.dailyPnL}
          kpiSummary={kpiSummary}
          prevSummary={prevSummary}
          grossOfTotalPct={activeTab === 'amazon' && (amzChannelView === 'sc' || amzChannelView === 'vc') && activeData.amzTotalGross > 0 ? (activeData.gross / activeData.amzTotalGross * 100) : null}
          noReturnAccent={activeTab === 'amazon' && amzChannelView === 'vc'}
          grossColor={C.acc}
          gradId={`pnl${activeTab}Grad`}
          hasReturnBreakdown={['shopify', 'amazon', 'ebo'].includes(activeTab)}
          includeUnmatched={activeIncludeUnmatched}
          mobilityNetBySubCat={activeMobilityNetBySubCat}
          mobNotListed={activeMobNotListed}
          netScale={activeData?.netScale ?? 1}
          hideTrendUnits={activeTab === 'amazon' || activeTab === 'shopify'}
          cogsMonthlyMap={PNL_IN_PROGRESS[activeTab] ? null : cogsMonthlyMap}
          inProgress={PNL_IN_PROGRESS[activeTab] || null}
          returnsNotCaptured={['blinkit', 'instamart', 'zepto'].includes(activeTab)}
          spendAllocated={activeTab === 'ebo'}
          creditNotesStep={activeTab === 'offline'}
          creditNote={activeTab === 'offline' ? activeData.creditNote : null}
          offlinePnl={activeTab === 'offline' ? offlinePnl : null}
          offlineSubRows={activeTab === 'offline' ? { totalsBySub: offTotalsBySubFiltered || [], prevBySub: data?.offline?.prevBySub || [], offlineSub, cm1BySub, offlineCosts, partyRows: data?.offline?.partyRows || [], partySkuRows: data?.offline?.partySkuRows || [], offSndBySku, cogsMonthlyMap, startDate: filters.start, endDate: filters.end, categoryFilter: offCategoryFilter, subCategoryFilter: offSubCategoryFilter, categoryFinanceFilter: offCategoryFinanceFilter } : null}
          marginInfo={activeTab === 'offline' ? `Credit notes allocated by revenue share within sub-tab and sub-category; ${fmtSigned(activeData.cnUnallocated || 0)} had no sub-category and is spread across the sub-tab.` : null}
          estimatedDays={activeTab === 'flipkart' ? (data.flipkart?.estimatedDays || 0) : activeTab === 'myntra' ? (data.myntra?.estimatedDays || 0) : 0}
          startDate={filters.start}
          endDate={filters.end}
          tab={activeTab}
          onSimulate={SIM_TOOL[activeTab] ? key => { setToolProduct(key); setActiveTool(SIM_TOOL[activeTab]); window.scrollTo({ top: 0, behavior: 'smooth' }) } : undefined}
          simulateLabel={activeTab === 'offline' ? 'B2B costing' : 'Price simulator'}
          mobileLayout={mobileLayout}
          mobileExtras={mobileLayout ? {
            amzView: amzChannelView, period: fmtDateRange(filters.start, filters.end), cogsFailed: cogsState.failed, mobNotListed: activeMobNotListed,
            overall: activeTab === 'all' && channelKpis ? { entries: channelKpis, returnPct: salesMetrics(data).totalReturnPct, cogsLoading: cogsMonthlyMap == null } : null,
            tools: MOBILE_TOOLS[activeTab] || [], onTool: id => { setToolProduct(null); setActiveTool(id); window.scrollTo({ top: 0 }) },
            storeRows: activeTab === 'ebo' ? storePnLRows : null, renderStoreTable: () => <StorePnLTable rows={storePnLRows} stickyFirst />,
          } : null}
        />
        )}
        {pnlDetailReady && !activeTool && activeTab === 'ebo' && !mobileLayout && <StorePnLTable rows={storePnLRows} />}
        {needPrevPayload && prevView.data && prevPeriodRange && (
          <PnLPage data={prevView.data} filters={{ ...filters, start: prevPeriodRange.start, end: prevPeriodRange.end }} summaryOnly
            onSummary={values => { writePrevSummary(viewSig, values); setPrevSummaryRaw({ sig: viewSig, values }) }}
            activeTab={activeTab} amzChannelView={amzChannelView} offlineSub={offlineSub} d2cSubCh={d2cSubCh} allowedTabs={allowedTabs} />
        )}
      </div>
    </div>
  )
}
