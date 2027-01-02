// Inventory > Demand planning: header, 8 tabs, product deep-dive mount. Tabs get { d, phone }.
import { Suspense, useMemo, useState, useCallback, useEffect, useRef } from 'react'
import { lazyRetry } from '../../lazyRetry.js'
import { useDemandPlan } from './useDemandPlan.js'
import { DpStyle, SkelCard, Card, Skel, dateShort, DemandCtx, Sheet, PlanningLine, Info } from './kit.jsx'
import { planningChipText } from '../rateChoice.js'
import { countRateEdits } from './plannerModel.js'
import { marketingTabs, defaultTab } from './marketingUi.jsx'
import { poDraftRows } from '../index.js'
import { freshness } from './freshness.js'
import { exportCSV } from '../../utils.js'
import { SOURCES } from '../source.js'
import { TabControls } from '../../inventory/desktop/frame/InventoryFrameV2.jsx'
import SummaryTab from './SummaryTab.jsx'
import OrderPlannerTab from './OrderPlannerTab.jsx'
import CriticalTab from './CriticalTab.jsx'
import SupplyDemandTab from './SupplyDemandTab.jsx'
const TrendsTab = lazyRetry(() => import('./TrendsTab.jsx'))
const VariantBalanceTab = lazyRetry(() => import('./VariantBalanceTab.jsx'))
const SlowDeadTab = lazyRetry(() => import('./SlowDeadTab.jsx'))
const MarketingPlanTab = lazyRetry(() => import('./MarketingPlanTab.jsx'))
const ProductPanel = lazyRetry(() => import('./ProductPanel.jsx'))

const TABS = [
  ['summary', 'Summary', SummaryTab], ['planner', 'Order planner', OrderPlannerTab], ['critical', 'Critical & watch', CriticalTab],
  ['supply', 'Supply vs demand', SupplyDemandTab], ['trends', 'Trends & seasonality', TrendsTab], ['variants', 'Variant balance', VariantBalanceTab],
  ['slowdead', 'Slow & dead stock', SlowDeadTab], ['marketing', 'Marketing plan', MarketingPlanTab],
]
const PHONE_LABEL = { summary: 'Summary', planner: 'Planner', critical: 'Critical', supply: 'Supply/Demand', trends: 'Trends', variants: 'Variants', slowdead: 'Slow & dead', marketing: 'Marketing' }

// Phone: tabs that fall back to the PO draft when they register no export of their own (see useDemandPlan header).
const PO_FALLBACK = new Set(['summary', 'planner', 'critical', 'supply'])
// Laptop header Export = the full PO draft; only on Summary, which has no export of its own (every other tab has an Export / PO draft button in its card).
const LAPTOP_PO_EXPORT = new Set(['summary'])   // Planner (PO draft, filtered) and Critical (critical-only PO draft) have their own button in the card
// "How demand planning works" sheet (phone): plain-word headings of docs/demand/HOW_IT_WORKS.md.
const HOW = [
  ['Which sales count', 'Only real customer demand: all sales channels, minus cancelled and returned orders and days the product was out of stock.'],
  ['Rates', 'Units per day, worked out over several windows (recent weeks, same season last year). The planner picks the one set under "Planning rate".'],
  ['Classes and lifecycle', 'Each product gets a sales-size class (A, B, C), a steadiness class (X, Y, Z) and a lifecycle (new, growing, seasonal, declining, dead).'],
  ['Stock and cover', 'Stock plus what is on order, divided by the daily rate, gives the days of cover. Lead time is how long new stock takes to arrive.'],
  ['Order quantity', 'Enough to cover lead time plus the review period plus a safety buffer, minus stock and open orders. The "Why order" lines show each part.'],
  ['Status', 'Critical = runs out before new stock can arrive. Watch = order soon. Healthy = enough cover. Overstock = more than 180 days of stock.'],
  ['Rupees lost', 'Days with no stock (the gap) times the daily rate times the selling price. It is an estimate of sales missed, not a booked figure.'],
  ['Trends', 'Year on year and seasonality are worked out per in-stock day, so a stock-out does not look like weak demand.'],
]
const PHONE_CSS = `
.dp.phone .dp-tabstrip{flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;align-items:center}
.dp.phone .dp-tabstrip::-webkit-scrollbar{display:none}
.dp.phone .dp-tabstrip .dp-tab{flex:none;white-space:nowrap;min-height:40px}
.dp.phone .dp-striprow{display:flex;align-items:center;gap:8px;position:sticky;top:0;z-index:4;background:#eef2f0;margin:0 -12px;padding:8px 12px}
.dp.phone .dp-striprow .dp-tabstrip{position:static;margin:0;padding:0;flex:1 1 auto;min-width:0}
.dp.phone .dp-srcchip{flex:none;display:inline-flex;align-items:center;gap:6px;min-height:40px;min-width:40px;padding:0 12px;border-radius:999px;border:1px solid var(--g);background:#e6efe9;color:var(--g);font:inherit;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap}
`
function TabFallback() { return <div style={{ display: 'grid', gap: 12 }}><SkelCard rows={5} /><SkelCard rows={4} /></div> }

export default function DemandPlanPage({ isAdmin = false, allowedTabs = null, phone = false, access = null, v2 = false, onDemandCtrl = null }) {
  const base = useDemandPlan({ isAdmin, allowedTabs, access })
  // Tab list depends on access: marketing-only people get Summary (read-only) + Marketing plan and land on Marketing plan.
  const visible = useMemo(() => new Set(marketingTabs(base.access)), [base.access])
  const tabs = useMemo(() => TABS.filter(([id]) => visible.has(id)), [visible])
  const [picked, setTab] = useState(null)
  const tab = picked && visible.has(picked) ? picked : defaultTab(base.access)
  const [seen, setSeen] = useState(() => new Set())
  const seenAll = useMemo(() => new Set([...seen, tab]), [seen, tab])
  const goTab = useCallback(t => { setTab(t); setSeen(s => (s.has(t) ? s : new Set(s).add(t))) }, [])
  const d = useMemo(() => ({ ...base, goTab, tab }), [base, goTab, tab])

  const exportPo = () => {
    if (!d.plan) return
    exportCSV(poDraftRows(d.plan.rows, d.qtyEdits, { withCost: d.access.cost }), `PO_draft_${d.today}.csv`)
  }
  const fresh = useMemo(() => freshness(d.summary), [d.summary])

  // Phone: the header "⋯" menu lives in the Inventory header (App.jsx); report its data up through InventoryPage.
  const [howOpen, setHowOpen] = useState(false)
  const { runExport, hasExport, exportVer } = base
  const canExport = !d.access.marketingOnly && (hasExport(tab) || (PO_FALLBACK.has(tab) && !!d.plan))
  const exportRef = useRef(null)
  useEffect(() => { exportRef.current = () => { if (!runExport(tab)) exportPo() } })
  const onExport = useCallback(() => exportRef.current && exportRef.current(), [])
  const openHow = useCallback(() => setHowOpen(true), [])
  // exportVer is read so the memo re-evaluates when a tab registers its export
  const exportOn = canExport && exportVer >= 0
  useEffect(() => {
    if (!phone || !onDemandCtrl) return undefined
    onDemandCtrl({ asOfText: d.summary ? fresh.label : null, source: d.source, sources: SOURCES, setSource: d.setSource, onExport: exportOn ? onExport : null, onHowItWorks: openHow })
    return () => onDemandCtrl(null)
  }, [phone, onDemandCtrl, d.summary, fresh.label, d.source, d.setSource, exportOn, onExport, openHow])
  // Active tab pill scrolls into view inside the strip.
  const stripRef = useRef(null)
  // r25: the laptop tab row sticks right under the Inventory pill row: measure that row's real height (it changes with wrapping / the chips slot)
  const rootRef = useRef(null)
  useEffect(() => {
    if (phone || !v2) return undefined
    const bar = rootRef.current?.closest('.iv-root')?.querySelector('.iv-tabbar')
    if (!bar || !rootRef.current) return undefined
    const root = rootRef.current
    const set = () => root.style.setProperty('--dp-tabtop', `${Math.round(bar.getBoundingClientRect().height)}px`)
    set()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(set); ro.observe(bar)
    return () => ro.disconnect()
  }, [phone, v2])
  useEffect(() => {
    if (!phone) return
    const el = stripRef.current?.querySelector('.dp-tab.on')
    if (el && el.scrollIntoView) el.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [phone, tab])
  // r18 laptop v3: row 1 (next to the Inventory pills) = planning chip (only when not default) + Source + Export; row 2 = tabs + "Data as of".
  const chipText = !phone && d.rateChoice ? planningChipText(d.rateChoice, countRateEdits(d.controls)) : null
  const resetAll = () => { d.resetRateChoice(); d.setControls({ overrides: {}, productOverrides: {} }) }
  const controls = phone ? null : (
    <>
      {chipText && <span className="dp-planchip" data-testid="planning-chip" role="status">{chipText}<button type="button" onClick={resetAll}>Reset</button></span>}
      <div className="dp-srcseg" role="group" aria-label="Source filter (applies to every tab)" title="Source filter: applies to every tab"><span className="dp-srclbl">Source</span>{SOURCES.map(x => <button key={x} type="button" aria-pressed={d.source === x} className={d.source === x ? 'on' : ''} onClick={() => d.setSource(x)}>{x}</button>)}</div>
      {/* r29: on laptop every tab registers no export of its own (that is phone-only), so this button always downloaded the PO draft, even on
          Trends / Variant balance / Slow & dead / Marketing / Supply, next to their own "Export". It now shows only where the PO draft is the tab's export. */}
      {!d.access.marketingOnly && LAPTOP_PO_EXPORT.has(tab) && <button type="button" className="dp-btn" title="Download the PO draft (CSV)" onClick={() => { if (!runExport(tab)) exportPo() }} disabled={!d.plan}>Export</button>}
    </>
  )
  const asOf = !phone && d.summary ? <span className="dp-asof" data-testid="dp-asof">{fresh.since ? `Data as of ${fresh.since}` : fresh.label}<Info text={`Stock ${fresh.stockDay || '–'} · sales to ${dateShort(d.summary.asOf)} · refreshes nightly. The time is when the nightly demand file was built; stock is the latest warehouse snapshot at build time.`} label="About data freshness" /></span> : null

  // r10: on the phone the source chip sits OUTSIDE the horizontally scrolling strip (its own slot at the left), so it can never cover a pill
  const stripEl = (
    <div ref={stripRef} className={`${phone ? 'dp-pills' : 'dp-tabs'} dp-tabstrip${v2 && !phone ? ' under-frame' : ''}`} role="tablist" aria-label="Demand planning sections">
            {tabs.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} className={`dp-tab${tab === id ? ' on' : ''}`} onClick={() => goTab(id)}>{phone ? PHONE_LABEL[id] : label}</button>)}
            {phone
              ? null
              : <><span className="dp-sp" />{asOf}</>}
          </div>
  )
  return (
    <DemandCtx.Provider value={d}>
      <div ref={rootRef} className={`dp${phone ? ' phone' : ''}`}>
        <DpStyle />
        {phone && <style>{PHONE_CSS}</style>}
        <div className="dp-wrap">
          {/* "Data as of" + Export live on the Inventory sub-tab row (new layout) like Sales & allocation / Inward / POs; elsewhere the same two controls sit in a slim row. */}
          {phone ? null : v2 ? <TabControls>{controls}</TabControls> : <div className="dp-head">{controls}</div>}
          {d.summary && fresh.stale && (
            <div role="alert" style={{ background: '#FEF3C7', border: '1px solid #F59E0B', color: '#78350F', borderRadius: 10, padding: '10px 14px', margin: '0 0 12px', fontSize: 13, lineHeight: 1.4 }}>
              <b>Data not refreshed since {fresh.since}.</b> The nightly demand file is {Math.round(fresh.hours)} hours old, so these numbers may be out of date.
            </div>
          )}
          {phone ? <div className="dp-striprow">{d.source !== 'All' && <button type="button" className="dp-srcchip" aria-label={`Source filter ${d.source}, tap to clear`} onClick={() => d.setSource('All')}>{d.source} <span aria-hidden="true">✕</span></button>}{stripEl}</div> : stripEl}

          {phone && d.summary && d.plan && !d.access.marketingOnly && <PlanningLine d={d} />}

          {d.error && !d.summary && (
            <Card title="Could not load demand planning"><div className="dp-bad" style={{ marginBottom: 10 }}>{d.error}</div><div><button type="button" className="dp-btn pri" onClick={d.reload}>Retry</button></div></Card>
          )}
          {d.loading && !d.summary && !d.error && (
            <div aria-busy="true" style={{ display: 'grid', gap: 14 }}>
              <div className="dp-card" style={{ flexDirection: 'row', gap: 24 }}>{Array.from({ length: phone ? 2 : 6 }, (_, i) => <div key={i} style={{ flex: 1 }}><Skel w="60%" h={12} /><Skel w="80%" h={26} style={{ marginTop: 8 }} /></div>)}</div>
              <SkelCard rows={5} /><SkelCard rows={4} />
            </div>
          )}
          {d.summary && d.plan && tabs.map(([id, , Tab]) => seenAll.has(id) && (
            <div key={id} className="dp-panel" style={{ display: tab === id ? 'flex' : 'none' }} role="tabpanel">
              <Suspense fallback={<TabFallback />}><Tab d={d} phone={phone} active={tab === id} /></Suspense>
            </div>
          ))}
        </div>
        {phone && (
          <Sheet open={howOpen} onClose={() => setHowOpen(false)} title="How demand planning works">
            <div style={{ display: 'grid', gap: 10, fontSize: 13, lineHeight: 1.45, maxHeight: '60vh', overflowY: 'auto' }}>
              {HOW.map(([h, t]) => <div key={h}><b>{h}</b><div className="dp-mut">{t}</div></div>)}
            </div>
          </Sheet>
        )}
        {d.openKey && <Suspense fallback={null}><ProductPanel d={d} phone={phone} /></Suspense>}
      </div>
    </DemandCtx.Provider>
  )
}
