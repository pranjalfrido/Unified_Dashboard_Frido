import { fmtN } from './money.js'
import { fmtDateRangeHuman } from '../../responsive/format.js'
import { deliveryHealth } from './logisticsData.js'
import { logisticsMetrics } from '../overviewMetrics.js'
import { CT2_CSS } from './ChannelsTable.jsx'
import Info, { INFO_CSS } from './InfoTip.jsx'
import { DESKTOP_METRIC_TARGETS, desktopStatus } from '../../config/metricTargets.js'

const CSS = `
.lo2{margin:0 0 16px}.lo2 .badge{font-size:11.5px;font-weight:600;color:#1f5a3d;background:#e3f3ea;border-radius:999px;padding:3px 10px;white-space:normal;line-height:1.3}.lo2 .ct2-h{flex-wrap:wrap}.lo2 .ct2-h .r{margin-left:0;flex-basis:100%}
.lo2 .tl{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px 0;margin:2px 0 16px}
.lo2 .t{border:0;border-left:1px solid #e6ebe8;border-radius:0;background:none;padding:2px 8px 6px 14px;min-width:0}.lo2 .t:nth-child(4n+1){border-left:0;padding-left:0}
.lo2 .t .k{font-size:10.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#76807b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lo2 .t .v{font-size:20px;font-weight:700;color:#18221d;margin:3px 0 2px;white-space:nowrap}
.lo2 .t .s{font-size:11px;color:#76807b;white-space:nowrap}
.lo2 .badge.warn{color:#8a5a0a;background:#fbefd5}.lo2 .t.imm .v{color:#76807b}.lo2 .t.imm .s{color:#9a5b0f}.lo2 .rvcap{font-size:11px;color:#76807b;margin:-2px 0 4px}
.lo2 .t.bad .v{color:#c0392b}.lo2 .t.warn .v{color:#9a6a12}
@media (min-width:1600px){.lo2 .tl{grid-template-columns:repeat(8,minmax(0,1fr))}.lo2 .t:nth-child(4n+1){border-left:1px solid #e6ebe8;padding-left:14px}.lo2 .t:nth-child(8n+1){border-left:0;padding-left:0}}
.lo2 h4{margin:14px 0 8px;font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#42504a}
.lo2 .bar{display:flex;height:14px;border-radius:7px;overflow:hidden;background:#eef2f0;margin:4px 0 8px}.lo2 .bar i{display:block;height:100%}
.lo2 .lg{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:12px;color:#42504a}.lo2 .lg i{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:6px}.lo2 .lg b{color:#18221d}
.lo2 .cols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px}@media (max-width:1180px){.lo2 .cols{grid-template-columns:minmax(0,1fr)}}
.lo2 .row{display:flex;justify-content:space-between;gap:10px;font-size:13px;padding:6px 0;border-bottom:1px solid #f3f5f4}.lo2 .row span:first-child{color:#42504a}.lo2 .row b{color:#18221d}
.lo2 .sla{padding:6px 0;border-bottom:1px solid #f3f5f4}.lo2 .sla .top{display:flex;justify-content:space-between;font-size:13px;gap:10px}.lo2 .sla .top span:first-child{color:#42504a}
.lo2 .sla .mt{height:6px;border-radius:4px;background:#eef2f0;margin:5px 0 3px;overflow:hidden}.lo2 .sla .mt i{display:block;height:100%;background:#1f5a3d;border-radius:4px}.lo2 .sla .xy{font-size:11px;color:#76807b}
.lo2 .note{font-size:11.5px;color:#76807b;margin:10px 0 0}
`
const NDR_INFO = 'Shipments that had a non-delivery report: out for delivery at least once and not delivered on the first attempt, divided by all shipments. Same number as the Total row of NDR Analysis on the Logistics page.'
const NDR_RES_INFO = 'Of the shipments with an NDR, the share that was delivered in the end (the Logistics page shows this as →DEL %). The rest were returned or are still open.'
const pct = v => (v == null ? '—' : `${v.toFixed(1)}%`)
const days = v => (v == null ? '—' : `${v.toFixed(1)}d`)
const target = key => {
  const t = DESKTOP_METRIC_TARGETS[key]
  if (!t) return 'no target set'
  return t.lowerIsBetter ? `red above ${t.red}%` : `red below ${t.red}%`
}

// matured=false: the shipments are still on their way, so no colour and no target judgement - the tile only says so.
function Tile({ v, key2, label, matured, sub, info }) {
  const st = matured ? desktopStatus(key2, parseFloat(v)) : null
  return <div className={`t ${st || (matured ? '' : 'imm')}`}><div className="k">{label}{info && <> <Info text={info} label={`What is ${label}?`} /></>}</div><div className="v">{v}</div><div className="s">{matured ? (sub || target(key2)) : 'not matured yet'}</div></div>
}
const Sla = ({ label, p, x, y }) => (
  <div className="sla"><div className="top"><span>{label}</span><b>{pct(p)}</b></div><div className="mt"><i style={{ width: `${Math.max(0, Math.min(100, p || 0))}%` }} /></div><div className="xy">{y > 0 ? `${fmtN(x)} of ${fmtN(y)}` : '—'}</div></div>
)

// fwd: forward shipments, rev: reverse (customer-return) shipments - the Logistics page's two Shipment Direction views, for the matured window.
// `matured` is false when the live call was not available and the cached (recent, still open) window is shown instead.
export default function LogisticsOps({ fwd, rev }) {
  const { data: logisticsData, failed, matured, shown } = fwd
  const h = logisticsData ? deliveryHealth(logisticsData) : null
  const rv = rev?.data?.kpis ? logisticsMetrics(rev.data) : null
  const m = h?.m ? { ...h.m, lAvgRvpCreatedToPickup: rv?.lAvgRvpCreatedToPickup ?? null, lAvgRvpPickupToDelivery: rv?.lAvgRvpPickupToDelivery ?? null, lAvgRvpTat: rv?.lAvgRvpTat ?? null, lRvpDoneWithin2dPct: rv?.lRvpDoneWithin2dPct ?? null, lRvpDoneWithin2d: rv?.lRvpDoneWithin2d ?? 0, lRvpCreated: rv?.lRvpCreated ?? 0, lRvpDeliveredWithin5dPct: rv?.lRvpDeliveredWithin5dPct ?? null, lRvpDeliveredWithin5d: rv?.lRvpDeliveredWithin5d ?? 0, lRvpDone: rv?.lRvpDone ?? 0 } : null
  const total = h?.total || 0, parts = h?.parts || [], T = h?.tiles || {}
  const win = shown ? fmtDateRangeHuman(shown.start, shown.end) : ''
  const badge = matured ? `Matured window · ${win}` : `Matured data not available · showing cached ${win} · not matured yet`
  const noSla = logisticsData?.kpis?.avg_sla == null
  return (
    <>
      <style>{CT2_CSS}{INFO_CSS}{CSS}</style>
      <div className="ov-sec"><h2>Logistics & ops</h2><div className="ln" /></div>
      <section className="ct2 lo2" aria-label="Logistics and ops">
        <div className="ct2-h">
          <h3>Delivery health<span>forward shipments, whole business · {logisticsData ? `${fmtN(total)} shipments` : failed ? 'unavailable' : 'loading'}</span></h3>
          <div className="r"><span className={`badge${matured ? '' : ' warn'}`} title={matured ? 'Shipments this recent are still on their way, so the section uses a window old enough to be complete.' : 'The live call for the matured window was not available, so the last cached window is shown. Its shipments are still on their way: no colours, no alerts.'}>{badge}</span></div>
        </div>
        {!logisticsData ? <div className="note">{failed ? 'Could not load logistics data. Try Refresh.' : 'Loading logistics…'}</div> : (
          <>
            <div className="tl">
              <Tile label="Delivered %" v={pct(T.delPct)} key2="delPct" matured={matured} />
              <Tile label="RTO %" v={pct(T.rtoPct)} key2="rtoPct" matured={matured} />
              <Tile label="Zero-attempt RTO" v={pct(T.zRtoPct)} key2="zRtoPct" matured={matured} />
              <Tile label="SLA breach %" v={pct(T.slaBreachPct)} key2="slaBreachPct" matured={matured} sub={noSla ? 'No SLA data for this range' : undefined} />
              <Tile label="First attempt %" v={pct(T.fasr)} key2="fasr" matured={matured} />
              <Tile label="Reattempt %" v={pct(T.rasr)} key2="rasr" matured={matured} />
              <Tile label="NDR %" v={pct(T.ndrPct)} key2="ndrPct" matured={matured} info={NDR_INFO} />
              <Tile label="NDR resolved %" v={pct(T.ndrResolvedPct)} key2="ndrResolvedPct" matured={matured} info={NDR_RES_INFO} />
            </div>
            <h4>Where shipments ended up</h4>
            <div className="bar" role="img" aria-label="Shipment outcomes">{parts.map(p => p.n > 0 && <i key={p.key} style={{ width: `${p.n / total * 100}%`, background: p.color }} title={`${p.label} ${fmtN(p.n)}`} />)}</div>
            <div className="lg">{parts.filter(p => p.n > 0).map(p => <span key={p.key}><i style={{ background: p.color }} />{p.label} <b>{fmtN(p.n)}</b> ({(p.n / total * 100).toFixed(1)}%)</span>)}</div>
            <h4>Speed & SLA</h4>
            <div className="cols">
              <div>
                <div className="row"><b>Forward</b><span /></div>
                <div className="row"><span>Order → AWB</span><b>{days(m.lAvgProcessing)}</b></div>
                <div className="row"><span>AWB → Pickup</span><b>{days(m.lAvgPickup)}</b></div>
                <div className="row"><span>Pickup → Delivery</span><b>{days(m.lAvgIntransit)}</b></div>
                <div className="row"><span>Order → Delivery</span><b>{days(m.lAvgFul)}</b></div>
                <Sla label="Processed ≤ 24h" p={m.lProcessedWithin24hPct} x={m.lProcessedWithin24h} y={m.lOrdersWithOrderDate} />
                <Sla label="Picked up ≤ 24h" p={m.lPickedUpWithin24hPct} x={m.lPickedUpWithin24h} y={m.lOrdersPickedUp} />
                <Sla label="Delivered ≤ 3d of pickup" p={m.lDeliveredWithin3dPickupPct} x={m.lDeliveredWithin3dPickup} y={m.lOrdersDeliveredTotal} />
                <Sla label="Delivered ≤ 5d of order" p={m.lDeliveredWithin5dOrderPct} x={m.lDeliveredWithin5dOrder} y={m.lOrdersDeliveredTotal} />
              </div>
              <div>
                <div className="row"><b>RTO</b><span /></div>
                <div className="row"><span>AWB → RTO mark</span><b>{days(m.lAvgAwbToRtoMark)}</b></div>
                <div className="row"><span>RTO mark → RTO delivered</span><b>{days(m.lAvgRtoTat)}</b></div>
                <div className="row"><span>AWB → RTO delivered</span><b>{days(m.lAvgAwbToRtoDelivered)}</b></div>
                <Sla label="RTO delivered ≤ 5d of mark" p={m.lRtoDeliveredWithin5dMarkPct} x={m.lRtoDeliveredWithin5dMark} y={m.lRtoCompleted} />
                <Sla label="RTO delivered ≤ 10d of mark" p={m.lRtoDeliveredWithin10dMarkPct} x={m.lRtoDeliveredWithin10dMark} y={m.lRtoCompleted} />
              </div>
              <div>
                <div className="row"><b>Reverse (customer returns)</b><span /></div>
                {!rev?.data && <div className="rvcap">{rev?.failed ? 'Reverse shipments could not be loaded.' : 'Loading reverse shipments…'}</div>}
                {rev?.shown && <div className="rvcap">Reverse shipments · {fmtDateRangeHuman(rev.shown.start, rev.shown.end)}{rev.matured ? '' : ' · not matured'}</div>}
                <div className="row"><span>RVP created → pickup</span><b>{days(m.lAvgRvpCreatedToPickup)}</b></div>
                <div className="row"><span>RVP pickup → delivery</span><b>{days(m.lAvgRvpPickupToDelivery)}</b></div>
                <div className="row"><span>RVP created → delivery</span><b>{days(m.lAvgRvpTat)}</b></div>
                <Sla label="RVP done ≤ 2d of created" p={m.lRvpDoneWithin2dPct} x={m.lRvpDoneWithin2d} y={m.lRvpCreated} />
                <Sla label="RVP delivered ≤ 5d of done" p={m.lRvpDeliveredWithin5dPct} x={m.lRvpDeliveredWithin5d} y={m.lRvpDone} />
              </div>
            </div>
            <div className="note">Stage days are averages over the shipments that reached each stage, so Order → Delivery is not the sum of the stage rows above it. Change arrows vs the previous matured window are not shown: that window is not in the data yet.</div>
          </>
        )}
      </section>
    </>
  )
}
