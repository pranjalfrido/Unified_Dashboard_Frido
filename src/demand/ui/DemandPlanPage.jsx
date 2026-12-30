// Inventory > Demand planning: header, 7 tabs, product deep-dive mount. Tabs get { d, phone }.
import { lazy, Suspense, useMemo, useState, useCallback } from 'react'
import { useDemandPlan } from './useDemandPlan.js'
import { DpStyle, SkelCard, Card, Skel, dateShort, DemandCtx } from './kit.jsx'
import { poDraftRows } from '../index.js'
import { exportCSV } from '../../utils.js'
import SummaryTab from './SummaryTab.jsx'
import OrderPlannerTab from './OrderPlannerTab.jsx'
import CriticalTab from './CriticalTab.jsx'
import SupplyDemandTab from './SupplyDemandTab.jsx'
const TrendsTab = lazy(() => import('./TrendsTab.jsx'))
const VariantBalanceTab = lazy(() => import('./VariantBalanceTab.jsx'))
const SlowDeadTab = lazy(() => import('./SlowDeadTab.jsx'))
const ProductPanel = lazy(() => import('./ProductPanel.jsx'))

const TABS = [
  ['summary', 'Summary', SummaryTab], ['planner', 'Order planner', OrderPlannerTab], ['critical', 'Critical & watch', CriticalTab],
  ['supply', 'Supply vs demand', SupplyDemandTab], ['trends', 'Trends & seasonality', TrendsTab], ['variants', 'Variant balance', VariantBalanceTab],
  ['slowdead', 'Slow & dead stock', SlowDeadTab],
]
const PHONE_LABEL = { summary: 'Summary', planner: 'Planner', critical: 'Critical', supply: 'Supply/Demand', trends: 'Trends', variants: 'Variants', slowdead: 'Slow & dead' }

function istStamp(iso) {
  if (!iso) return null
  try { return new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', '') } catch { return null }
}

function TabFallback() { return <div style={{ display: 'grid', gap: 12 }}><SkelCard rows={5} /><SkelCard rows={4} /></div> }

export default function DemandPlanPage({ isAdmin = false, allowedTabs = null, phone = false }) {
  const base = useDemandPlan({ isAdmin, allowedTabs })
  const [tab, setTab] = useState('summary')
  const [seen, setSeen] = useState(() => new Set(['summary']))
  const goTab = useCallback(t => { setTab(t); setSeen(s => (s.has(t) ? s : new Set(s).add(t))) }, [])
  const d = useMemo(() => ({ ...base, goTab, tab }), [base, goTab, tab])

  const exportPo = () => {
    if (!d.plan) return
    exportCSV(poDraftRows(d.plan.rows, d.qtyEdits, { withCost: d.access.cost }), `PO_draft_${d.today}.csv`)
  }
  const stamp = istStamp(d.summary?.stockAsOf)

  return (
    <DemandCtx.Provider value={d}>
      <div className={`dp${phone ? ' phone' : ''}`}>
        <DpStyle />
        <div className="dp-wrap">
          <div className="dp-head">
            <div>
              <div className="sub">Inventory ›</div>
              <h2>Demand planning</h2>
            </div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              {d.summary && <span className="dp-btn" style={{ cursor: 'default' }}>Stock {stamp || '–'} · sales to {dateShort(d.summary.asOf)}</span>}
              <button type="button" className="dp-btn" onClick={exportPo} disabled={!d.plan}>⤓ Export</button>
            </div>
          </div>
          <div className={phone ? 'dp-pills' : 'dp-tabs'} role="tablist">
            {TABS.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} className={`dp-tab${tab === id ? ' on' : ''}`} onClick={() => goTab(id)}>{phone ? PHONE_LABEL[id] : label}</button>)}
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
          {d.summary && d.plan && TABS.map(([id, , Tab]) => seen.has(id) && (
            <div key={id} style={{ display: tab === id ? 'block' : 'none' }} role="tabpanel">
              <Suspense fallback={<TabFallback />}><Tab d={d} phone={phone} active={tab === id} /></Suspense>
            </div>
          ))}
        </div>
        {d.openKey && <Suspense fallback={null}><ProductPanel d={d} phone={phone} /></Suspense>}
      </div>
    </DemandCtx.Provider>
  )
}
