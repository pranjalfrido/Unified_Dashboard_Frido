// Inventory > Demand planning: header, 8 tabs, product deep-dive mount. Tabs get { d, phone }.
import { lazy, Suspense, useMemo, useState, useCallback } from 'react'
import { useDemandPlan } from './useDemandPlan.js'
import { DpStyle, SkelCard, Card, Skel, dateShort, DemandCtx } from './kit.jsx'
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
const TrendsTab = lazy(() => import('./TrendsTab.jsx'))
const VariantBalanceTab = lazy(() => import('./VariantBalanceTab.jsx'))
const SlowDeadTab = lazy(() => import('./SlowDeadTab.jsx'))
const MarketingPlanTab = lazy(() => import('./MarketingPlanTab.jsx'))
const ProductPanel = lazy(() => import('./ProductPanel.jsx'))

const TABS = [
  ['summary', 'Summary', SummaryTab], ['planner', 'Order planner', OrderPlannerTab], ['critical', 'Critical & watch', CriticalTab],
  ['supply', 'Supply vs demand', SupplyDemandTab], ['trends', 'Trends & seasonality', TrendsTab], ['variants', 'Variant balance', VariantBalanceTab],
  ['slowdead', 'Slow & dead stock', SlowDeadTab], ['marketing', 'Marketing plan', MarketingPlanTab],
]
const PHONE_LABEL = { summary: 'Summary', planner: 'Planner', critical: 'Critical', supply: 'Supply/Demand', trends: 'Trends', variants: 'Variants', slowdead: 'Slow & dead', marketing: 'Marketing' }

function TabFallback() { return <div style={{ display: 'grid', gap: 12 }}><SkelCard rows={5} /><SkelCard rows={4} /></div> }

export default function DemandPlanPage({ isAdmin = false, allowedTabs = null, phone = false, access = null, v2 = false }) {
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
  const controls = (
    <>
      {d.summary && <span className="dp-asof" title="When the nightly demand file was built. Sales in it run up to the date shown; stock is the latest warehouse snapshot at build time.">{fresh.label} · sales to {dateShort(d.summary.asOf)}</span>}
      {!d.access.marketingOnly && <button type="button" className="dp-btn" onClick={exportPo} disabled={!d.plan}>⤓ Export</button>}
    </>
  )

  return (
    <DemandCtx.Provider value={d}>
      <div className={`dp${phone ? ' phone' : ''}`}>
        <DpStyle />
        <div className="dp-wrap">
          {/* "Data as of" + Export live on the Inventory sub-tab row (new layout) like Sales & allocation / Inward / POs; elsewhere the same two controls sit in a slim row. */}
          {v2 && !phone ? <TabControls>{controls}</TabControls> : <div className="dp-head">{controls}</div>}
          {d.summary && fresh.stale && (
            <div role="alert" style={{ background: '#FEF3C7', border: '1px solid #F59E0B', color: '#78350F', borderRadius: 10, padding: '10px 14px', margin: '0 0 12px', fontSize: 13, lineHeight: 1.4 }}>
              <b>Data not refreshed since {fresh.since}.</b> The nightly demand file is {Math.round(fresh.hours)} hours old, so these numbers may be out of date.
            </div>
          )}
          <div className={`${phone ? 'dp-pills' : 'dp-tabs'} dp-tabstrip${v2 && !phone ? ' under-frame' : ''}`} role="tablist" aria-label="Demand planning sections">
            {tabs.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} className={`dp-tab${tab === id ? ' on' : ''}`} onClick={() => goTab(id)}>{phone ? PHONE_LABEL[id] : label}</button>)}
            <span className="dp-sp" />
            {phone
              ? <label className="dp-srcpill" title="Source filter: applies to every tab"><span>Source</span><select aria-label="Source" value={d.source} onChange={e => d.setSource(e.target.value)}>{SOURCES.map(x => <option key={x} value={x}>{x}</option>)}</select></label>
              : <div className="dp-srcseg" role="group" aria-label="Source filter (applies to every tab)" title="Source filter: applies to every tab"><span className="dp-srclbl">Source</span>{SOURCES.map(x => <button key={x} type="button" aria-pressed={d.source === x} className={d.source === x ? 'on' : ''} onClick={() => d.setSource(x)}>{x}</button>)}</div>}
          </div>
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
        {d.openKey && <Suspense fallback={null}><ProductPanel d={d} phone={phone} /></Suspense>}
      </div>
    </DemandCtx.Provider>
  )
}
