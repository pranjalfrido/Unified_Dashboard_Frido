// Laptop Target plan page. Props: see TargetPlanRoute (ym, plan, status, access, targets, today, setYm, onBack, onOpenPage).
import { Wrap } from './plan/ui.jsx'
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
import { Skeleton } from '../shell/Skeleton.jsx'
import { MONTH_NAMES, monthBounds } from './targetModel.js'

const mLong = ym => `${MONTH_NAMES[Number(ym.slice(5)) - 1]} ${ym.slice(0, 4)}`

// Laptop Target plan page: the app's standard page (header with the month picker comes from App via planHeader.js; no header of its own).
// Every section keeps its place and shows the shared skeleton until the plan is built, so nothing jumps when the numbers arrive.
export default function TargetPlanDesktop({ ym, plan, status, setYm, onOpenPage, today }) {
  const ready = status === 'ready' && plan
  const loading = !ready && status !== 'error' && status !== 'notarget'
  return (
    <div className="page-scroll">
      <Wrap style={{ display: 'grid', gap: 16 }}>
        {status === 'error' && <Msg title="The plan could not load" text="The sales numbers did not come back. Reload the page in a minute; nothing is lost." />}
        {status === 'notarget' && <Msg title={`No target for ${mLong(ym)}`} text="There is no net revenue target set for this month. Pick another month from the month list in the header." />}
        {loading && <Body plan={null} />}
        {ready && <Body plan={plan} setYm={setYm} onOpenPage={onOpenPage} today={today} />}
      </Wrap>
    </div>
  )
}

const Sk = ({ plan, shape, height, tiles, children }) => (plan ? children : <Skeleton shape={shape} height={height} tiles={tiles} label="Loading the plan" />)

function Body({ plan, setYm, onOpenPage, today }) {
  const next = plan?.nextTarget
  const closed = !!plan?.closed
  return (
    <>
      <Sk plan={plan} shape="chart" height={SKH.hero}>
        {plan && <div className="tp-card tp-hero">
          <div>
            <HeroSummary plan={plan} />
            <ChartLegend closed={plan.closed} />
          </div>
          <BurnUpChart plan={plan} />
        </div>}
      </Sk>
      {closed ? (
        <>
          <HeldBack plan={plan} onAll={null} />
          <div className="tp-card" style={{ padding: '14px 20px' }}>
            <b>Next month: </b>{next ? <>{MONTH_NAMES[Number(plan.next.slice(5)) - 1]} needs <b>{rs(next / monthBounds(plan.next).dim)}</b> net a day to reach its {rs(next)} target.</> : 'there is no target for the next month yet.'}
          </div>
        </>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 1fr', gap: 16 }}>
            <Sk plan={plan} shape="chart" height={SKH.bridge}>
              {plan && <div className="tp-card">
                <div className="tp-h"><h3>How we close the gap</h3><span className="tp-muted">net ₹ for the rest of {plan.label}</span></div>
                <BridgeChart plan={plan} />
              </div>}
            </Sk>
            <Sk plan={plan} shape="table" height={SKH.bridge}>{plan && <ChannelBars plan={plan} />}</Sk>
          </div>
          <Sk plan={plan} shape="tiles" tiles={4} height={SKH.levers}>{plan && <LeverCards plan={plan} onOpenPage={onOpenPage} />}</Sk>
        </>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: closed ? '1fr' : '1.15fr 1fr 1fr', gap: 16, alignItems: 'start' }}>
        {!closed && <Sk plan={plan} shape="table" height={SKH.products}>{plan && <ProductsDown plan={plan} limit={5} />}</Sk>}
        {!closed && <Sk plan={plan} shape="table" height={SKH.stock}>{plan && (plan.stock ? <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}><StockPlan plan={plan} onOpenPage={onOpenPage} /><ProfitPace plan={plan} /></div> : <ProfitPace plan={plan} />)}</Sk>}
        <Sk plan={plan} shape="chart" height={SKH.year}>{plan && <YearPlan plan={plan} setYm={setYm} today={today} />}</Sk>
      </div>
    </>
  )
}
// Skeleton heights = the loaded sections' heights (measured on the laptop at 1440), so the page does not jump.
const SKH = { hero: 359, bridge: 452, levers: 264, products: 554, stock: 568, year: 331 }
const Msg = ({ title, text }) => <div className="tp-card" role="status" style={{ textAlign: 'center', padding: 48 }}><div style={{ fontSize: 17, fontWeight: 700, marginBottom: 6 }}>{title}</div><div style={{ color: '#5d6762' }}>{text}</div></div>
