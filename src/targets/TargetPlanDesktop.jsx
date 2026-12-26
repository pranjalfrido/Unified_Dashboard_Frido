// Laptop Target plan page. Props: see TargetPlanRoute (ym, plan, status, access, targets, today, setYm, onBack, onOpenPage).
import { useMemo } from 'react'
import { Wrap, PlanStyles } from './plan/ui.jsx'
import { rs } from './plan/format.js'
import HeroSummary, { ChartLegend } from './plan/Hero.jsx'
import BurnUpChart from './plan/BurnUpChart.jsx'
import BridgeChart from './plan/BridgeChart.jsx'
import ChannelBars from './plan/ChannelBars.jsx'
import LeverCards from './plan/LeverCards.jsx'
import ProductsDown from './plan/ProductsDown.jsx'
import StockPlan from './plan/StockPlan.jsx'
import ProfitPace from './plan/ProfitPace.jsx'
import YearPlan from './plan/YearPlan.jsx'
import HeldBack from './plan/HeldBack.jsx'
import { planCsv } from './plan/planCsv.js'
import { MONTH_NAMES, monthBounds } from './targetModel.js'

const mLong = ym => `${MONTH_NAMES[Number(ym.slice(5)) - 1]} ${ym.slice(0, 4)}`
const pill = { border: '1px solid #e6ebe8', borderRadius: 8, padding: '6px 11px', fontSize: 12, background: '#f4f9f6', color: '#1d2520', fontFamily: 'inherit' }

function download(plan) {
  const blob = new Blob([planCsv(plan)], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `target-plan-${plan.ym}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export default function TargetPlanDesktop({ ym, plan, status, targets, setYm, onBack, onOpenPage, today }) {
  const months = useMemo(() => Object.keys(targets?.months || {}).sort(), [targets])
  const ready = status === 'ready' && plan
  return (
    <div className="page-scroll" style={{ background: '#f3f5f4', minHeight: '100%' }}>
      <Wrap style={{ minHeight: '100%' }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', padding: '16px 28px', background: '#fff', borderBottom: '1px solid #e6ebe8', position: 'sticky', top: 0, zIndex: 5 }}>
          <div>
            <div className="tp-muted"><button type="button" className="tp-link" onClick={onBack} style={{ fontWeight: 500, color: '#7c8781' }}>Overview ›</button></div>
            <h1 style={{ fontSize: 20, margin: '2px 0 0', fontWeight: 650 }}>Target plan · {mLong(ym)}{ready && plan.closed ? ' · Month review' : ''}</h1>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {months.length > 0 && <select aria-label="Month" value={ym} onChange={e => setYm(e.target.value)} style={pill}>{months.map(m => <option key={m} value={m}>{MONTH_NAMES[Number(m.slice(5)) - 1].slice(0, 3)} {m.slice(0, 4)}</option>)}</select>}
            <span style={pill}>Net revenue</span>
            <button type="button" style={{ ...pill, cursor: ready ? 'pointer' : 'default', opacity: ready ? 1 : .5 }} disabled={!ready} onClick={() => download(plan)}>↓ Export</button>
          </div>
        </div>
        <div style={{ padding: '20px 28px 28px', display: 'grid', gap: 16 }}>
          {status === 'loading' && <Skeleton />}
          {status === 'error' && <Msg title="The plan could not load" text="The sales numbers did not come back. Reload the page in a minute; nothing is lost." />}
          {status === 'notarget' && <Msg title={`No target for ${mLong(ym)}`} text="There is no net revenue target set for this month. Pick another month from the list above." />}
          {ready && <Body plan={plan} setYm={setYm} onOpenPage={onOpenPage} today={today} access={null} />}
        </div>
      </Wrap>
    </div>
  )
}

function Body({ plan, setYm, onOpenPage, today }) {
  const next = plan.nextTarget
  return (
    <>
      <div className="tp-card tp-hero">
        <div>
          <HeroSummary plan={plan} />
          <ChartLegend closed={plan.closed} />
        </div>
        <BurnUpChart plan={plan} />
      </div>
      {plan.closed ? (
        <>
          <HeldBack plan={plan} onAll={null} />
          <div className="tp-card" style={{ padding: '14px 20px' }}>
            <b>Next month: </b>{next ? <>{MONTH_NAMES[Number(plan.next.slice(5)) - 1]} needs <b>{rs(next / monthBounds(plan.next).dim)}</b> net a day to reach its {rs(next)} target.</> : 'there is no target for the next month yet.'}
          </div>
        </>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 1fr', gap: 16 }}>
            <div className="tp-card">
              <div className="tp-h"><h3>How we close the gap</h3><span className="tp-muted">net ₹ for the rest of {plan.label}</span></div>
              <BridgeChart plan={plan} />
            </div>
            <ChannelBars plan={plan} />
          </div>
          <LeverCards plan={plan} onOpenPage={onOpenPage} />
        </>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: plan.closed ? '1fr' : '1.15fr 1fr 1fr', gap: 16 }}>
        {!plan.closed && <ProductsDown plan={plan} limit={5} />}
        {!plan.closed && (plan.stock ? <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}><StockPlan plan={plan} onOpenPage={onOpenPage} /><ProfitPace plan={plan} /></div> : <ProfitPace plan={plan} />)}
        <YearPlan plan={plan} setYm={setYm} today={today} />
      </div>
    </>
  )
}
const Msg = ({ title, text }) => <div className="tp-card" role="status" style={{ textAlign: 'center', padding: 48 }}><div style={{ fontSize: 17, fontWeight: 700, marginBottom: 6 }}>{title}</div><div style={{ color: '#5d6762' }}>{text}</div></div>
function Skeleton() {
  return <div aria-busy="true" aria-label="Loading the plan" style={{ display: 'grid', gap: 16 }}><PlanStyles />
    <div className="tp-skel" style={{ height: 300 }} /><div style={{ display: 'grid', gridTemplateColumns: '1.1fr 1fr', gap: 16 }}><div className="tp-skel" style={{ height: 320 }} /><div className="tp-skel" style={{ height: 320 }} /></div><div className="tp-skel" style={{ height: 130 }} /></div>
}
