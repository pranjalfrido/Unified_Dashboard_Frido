import { useState } from 'react'
import { fmt, fmtN } from './money.js'
import { fmtUnit } from '../../utils.js'
import { deltaView } from './delta.js'
import { CT2_CSS } from './ChannelsTable.jsx'
import { marketingData, customersData } from './marketingData.js'
import { customerMetrics } from '../overviewMetrics.js'
import { desktopStatus } from '../../config/metricTargets.js'
import Info, { INFO_CSS } from './InfoTip.jsx'
import { ROAS_FORMULA } from './marketingData.js'
import SectionHeading from '../../shell/SectionHeading.jsx'
import { CardState, CardError } from '../../shell/Skeleton.jsx'
import { ACCESS_FAILED_TEXT } from '../accessFailure.js'
import ViewAllModal from '../../shell/ViewAllModal.jsx'

const CSS = `
.mc2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px;align-items:stretch;margin:0 0 16px}.mc2.one{grid-template-columns:minmax(0,1fr)}
.mc2 .ct2{margin:0;min-width:0;display:flex;flex-direction:column}
.mc2 .tl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px 0;margin:2px 0 14px}
.mc2 .tl.c6{grid-template-columns:repeat(3,minmax(0,1fr));margin-bottom:10px}
.mc2 .t{border:0;border-left:1px solid #e6ebe8;border-radius:0;background:none;padding:2px 8px 6px 14px;min-width:0}.mc2 .t:nth-child(3n+1){border-left:0;padding-left:0}
.mc2 .t .k{font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#76807b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mc2 .t .v{font-size:20px;font-weight:700;color:#18221d;margin:3px 0 4px;white-space:nowrap;display:flex;align-items:center;gap:8px}
.mc2 .t .s{font-size:11.5px;color:#76807b;min-height:20px;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.mc2 .pl.neu{background:#eef1ef;color:#5d6762}
.mc2 .bar{display:flex;height:14px;border-radius:7px;overflow:hidden;background:#eef2f0;margin:6px 0 6px}.mc2 .bar i{display:block;height:100%}
.mc2 .bl{display:flex;justify-content:space-between;gap:12px;font-size:12px;color:#42504a;margin-bottom:14px;flex-wrap:wrap}.mc2 .bl b{color:#18221d}.mc2 .bl i{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:6px}
.mc2 .note{font-size:11.5px;color:#76807b;margin:auto 0 0;padding-top:8px}
.mc2 .ct2-h h3{display:flex;align-items:center;gap:0}.mc2 .ct2-h h3 .rc-info{margin-left:6px}.mc2 .ct2-h h3 .rc-info+span{margin-left:10px}
.mc2 .foot{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:auto;padding-top:10px;border-top:1px solid #eef1ef;font-size:12px;color:#76807b}
.mc2 .foot>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.mc2 .foot .lk{flex:none}
.mc2 .bt{font-size:12px;color:#42504a;margin:0 0 4px}
.mc2 .bl{margin-bottom:12px}.mc2 .bar{margin:4px 0 8px}
.mc2 .tl.c3{margin:2px 0 12px}.mc2 .tl.c3.end{margin:auto 0 12px}
.mc2 .tl.c4{grid-template-columns:repeat(4,minmax(0,1fr))}.mc2 .tl.c4 .t:nth-child(3n+1){border-left:1px solid #e6ebe8;padding-left:14px}.mc2 .tl.c4 .t:nth-child(4n+1){border-left:0;padding-left:0}
.mc2 .tl.c4 .t .k{white-space:normal;line-height:1.2;min-height:25px;overflow:visible}.mc2 .tl.c4 .t{padding-right:4px}.mc2 .tl.c4 .t .v{font-size:19px}
.mc2 .sh .b{max-width:44px;min-width:20px}
`

function Pill({ value, lowerIsBetter, unit, neutral }) {
  const v = deltaView(value, { lowerIsBetter, unit })
  if (!v) return null
  return <span className={`pl ${v.zero || neutral ? 'neu' : v.good ? 'up' : 'dn'}`}>{v.arrow && `${v.arrow} `}{v.text}</span>
}
const Tile = ({ k, v, sub, d, title, info }) => <div className="t" title={title}><div className="k">{k}{info && <> <Info text={info} label={`What is ${k}?`} /></>}</div><div className="v">{v}{d}</div><div className="s">{sub}</div></div>
const roasTxt = v => (v == null ? '—' : `${v.toFixed(2)}x`)

const TOP_PLATFORMS = 4
const MARKETING_NOTE = "Each row's ROAS is that channel's ex-GST sales ÷ its ad spend (D2C = Shopify sales ÷ Meta + Google spend). Channels with no spend are not listed. Same numbers as the Ads page."
const CUSTOMER_NOTE = 'New + repeat revenue add up to D2C gross revenue incl. GST, D2C only, so it is part of the Gross tile, not equal to it. Change arrows compare with the previous period.'

function Marketing({ data, partial, cust, onOpen }) {
  const [open, setOpen] = useState(false)
  const m = marketingData({ ads: data.ads, chMap: data.chMap, prevChMap: data.prevChMap, prevFallback: { Shopify: data.shopify?.prevExcRev, Amazon: data.amzSC?.prevExcRev, Flipkart: data.flipkart?.prevExcRev }, cred: data.cred, custKpis: cust.kpis, custPrev: cust.prev })
  const d = x => (partial ? null : x)
  return (
    <section className="ct2" aria-label="Marketing">
      <div className="ct2-h"><h3>Marketing<Info text={MARKETING_NOTE} label="About the Marketing table" /><span>ad spend and return</span></h3>{onOpen && <div className="r"><button type="button" className="lk" onClick={() => onOpen('ads')}>Open Ads →</button></div>}</div>
      <div className="tl c4">
        <Tile k="Ad spend" v={fmt(m.spend)} d={<Pill value={d(m.spendDelta)} neutral />} title="Total ad spend across all platforms in the range (same as the Ads page)" />
        <Tile k="ROAS" v={roasTxt(m.roas)} sub={null} title="Ex-GST sales ÷ ad spend" info={ROAS_FORMULA} />
        <Tile k="CAC (D2C)" v={m.cac != null ? `₹${Math.round(m.cac).toLocaleString('en-IN')}` : '—'} d={<Pill value={d(m.cacDelta)} lowerIsBetter />} title="D2C customer acquisition cost (Customer page formula)" />
        <Tile k="Ad spend % of sales" v={m.spendPct != null ? `${m.spendPct.toFixed(1)}%` : '—'} d={<Pill value={d(m.spendPctDelta)} unit="pts" lowerIsBetter />} title="Ad spend ÷ ex-GST sales of the channels that run ads (1 ÷ ROAS). Change is in percentage points vs the previous period." />
      </div>
      <table>
        <colgroup><col /><col style={{ width: 84 }} /><col style={{ width: 100 }} /><col style={{ width: 78 }} /><col style={{ width: 62 }} /></colgroup>
        <thead><tr><th>Platform</th><th className="r">Spend</th><th>Share</th><th className="r">vs prev</th><th className="r">ROAS <Info text={ROAS_FORMULA} label="What is ROAS?" /></th></tr></thead>
        <tbody>
          {m.rows.slice(0, TOP_PLATFORMS).map(r => (
            <tr key={r.key}>
              <td style={{ fontWeight: 600 }} title={r.name}>{r.name}</td>
              <td className="r"><b>{fmt(r.spend)}</b></td>
              <td><span className="sh"><span className="b"><i style={{ width: `${Math.min(100, r.share)}%` }} /></span><span>{r.share.toFixed(1)}%</span></span></td>
              <td className="r">{partial || r.delta == null ? <span className="m">—</span> : <Pill value={r.delta} neutral />}</td>
              <td className="r">{roasTxt(r.roas)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {(() => { const rest = m.rows.slice(TOP_PLATFORMS), restSpend = rest.reduce((a, r) => a + r.spend, 0); return (
        <div className="foot">
          <span>{rest.length === 0 ? `${m.rows.length} platform${m.rows.length === 1 ? '' : 's'}` : `+ ${rest.length} smaller platform${rest.length === 1 ? '' : 's'} · ${fmt(restSpend)}`}</span>
          {rest.length > 0 && <button type="button" className="lk" aria-haspopup="dialog" onClick={() => setOpen(true)}>{`Show all ${m.rows.length}`}</button>}
          {open && <ViewAllModal title="Marketing · all platforms" sub="Ad spend and return" noun="platforms" rows={m.rows} rowKey={r => r.key}
            columns={[{ key: 'name', label: 'Platform' }, { key: 'spend', label: 'Spend', num: true, render: r => fmt(r.spend), text: r => String(Math.round(r.spend)) },
              { key: 'share', label: 'Share', num: true, render: r => `${r.share.toFixed(1)}%`, text: r => r.share.toFixed(1) + '%' },
              { key: 'delta', label: 'vs prev', num: true, value: r => (partial ? null : r.delta), render: r => (partial || r.delta == null ? '—' : `${r.delta > 0 ? '+' : ''}${r.delta.toFixed(1)}%`), text: r => (partial || r.delta == null ? '' : r.delta.toFixed(1) + '%') },
              { key: 'roas', label: 'ROAS', num: true, render: r => roasTxt(r.roas), text: r => roasTxt(r.roas) }]}
            defaultSort={{ key: 'spend', dir: -1 }} fileName="overview_marketing_platforms" onClose={() => setOpen(false)} />}
        </div>
      ) })()}
    </section>
  )
}

function Customers({ cust, onOpen, error, onRetry }) {
  const c = customersData({ kpis: cust.kpis, prev: cust.prev })
  const tot = c.newRev + c.repeatRev
  const ns = tot > 0 ? c.newRev / tot * 100 : 0
  const dash = <span className="m">—</span>
  const st = desktopStatus('repeatRate', c.repeat.value)
  return (
    <section className="ct2" aria-label="Customers">
      <div className="ct2-h"><h3>Customers<Info text={CUSTOMER_NOTE} label="About the Customers numbers" /><span>D2C (Shopify) only</span></h3>{onOpen && <div className="r"><button type="button" className="lk" onClick={() => onOpen('customer')}>Open Customer →</button></div>}</div>
      {!c.loaded ? <CardState loading={!error} error={error} retry={onRetry} shape="tiles" height={96} label="Loading customer data" keepHeight={false} /> : (
        <>
          <div className="tl c4">
            <Tile k="Customers" v={fmtN(c.customers.value)} d={<Pill value={c.customers.delta} />} />
            <Tile k="New customers" v={fmtN(c.newCust.value)} d={<Pill value={c.newCust.delta} />} sub={c.newCust.share != null ? <span>{c.newCust.share.toFixed(0)}% of total</span> : null} />
            <Tile k="Repeat rate" v={c.repeat.value != null ? `${c.repeat.value.toFixed(1)}%` : '—'} d={<Pill value={c.repeat.delta} unit="pts" />} sub={st === 'bad' ? <span className="pl dn">low</span> : null} />
            <Tile k="LTV : CAC" v={c.ltvCac.value != null ? `${c.ltvCac.value.toFixed(1)}x` : '—'} d={<Pill value={c.ltvCac.delta} />} sub={c.ltvCac.ok != null ? <span className={`pl ${c.ltvCac.ok ? 'up' : 'dn'}`}>{c.ltvCac.ok ? 'met' : 'below'}</span> : null} title="LTV (12 months) ÷ CAC, same figure as the Customer page. Target ≥ 3x." />
          </div>
          <div className="bt">Revenue by customer type</div>
          <div className="bar" role="img" aria-label="New vs repeat revenue"><i style={{ width: `${ns}%`, background: '#1f5a3d' }} /><i style={{ width: `${100 - ns}%`, background: '#2f7a55' }} /></div>
          <div className="bl"><span><i style={{ background: '#1f5a3d' }} />New customers <b>{fmt(c.newRev)}</b> ({ns.toFixed(1)}%)</span><span><i style={{ background: '#2f7a55' }} />Repeat customers <b>{fmt(c.repeatRev)}</b> ({(100 - ns).toFixed(1)}%)</span></div>
          <div className="tl c4 end">
            <Tile k="Orders / customer" v={c.opc.value != null ? c.opc.value.toFixed(2) : '—'} d={<Pill value={c.opc.delta} />} />
            <Tile k="LTV (12 mo)" v={c.ltv.value != null ? fmtUnit(c.ltv.value) : '—'} sub={dash} />
          </div>
          <div className="foot"><span title={CUSTOMER_NOTE}>New + repeat = D2C gross incl. GST ({fmt(c.grossSales)})</span></div>
        </>
      )}
    </section>
  )
}

// The server's admin check failed and held the figures back: say so (api/_overviewGate.js marker) instead of an empty card.
function AccessFailedCard({ title, sub }) {
  return (
    <section className="ct2" aria-label={title}>
      <div className="ct2-h"><h3>{title}<span>{sub}</span></h3></div>
      <CardError text={ACCESS_FAILED_TEXT} height={96} />
    </section>
  )
}

export default function MarketingCustomers({ accessFailed, data, customerData, customerError, onRetryCustomer, canSeeAds, canSeeCustomers = true, partial, onOpenPage }) {
  const { custKpis } = customerMetrics(customerData)
  const cust = { kpis: custKpis, prev: customerData?.prevKpis || {} }
  // Each card is its own Overview section (api/_overviewSections.js): one that may not be seen is not drawn and leaves no gap.
  if (!canSeeAds && !canSeeCustomers) return null
  return (
    <>
      <style>{CT2_CSS}{INFO_CSS}{CSS}</style>
      <SectionHeading title={canSeeAds && canSeeCustomers ? 'Ad spend and customers' : canSeeAds ? 'Ad spend' : 'Customers'} className="nl-sh-b" />
      <div className={`mc2${canSeeAds && canSeeCustomers ? '' : ' one'}`}>
        {canSeeAds && (accessFailed?.ads ? <AccessFailedCard title="Marketing" sub="ad spend and return" /> : <Marketing data={data} partial={partial} cust={cust} onOpen={onOpenPage} />)}
        {canSeeCustomers && (accessFailed?.customers ? <AccessFailedCard title="Customers" sub="D2C (Shopify) only" /> : <Customers cust={cust} onOpen={onOpenPage} error={customerError} onRetry={onRetryCustomer} />)}
      </div>
    </>
  )
}
