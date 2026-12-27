import { useState } from 'react'
import { Seg } from '../../shell/Seg.jsx'
import { fmtN } from './money.js'
import { fmtDateRangeHuman } from '../../responsive/format.js'
import { deliveryHealth } from './logisticsData.js'
import { logisticsMetrics } from '../overviewMetrics.js'
import { CT2_CSS } from './ChannelsTable.jsx'
import Info, { INFO_CSS } from './InfoTip.jsx'
import { DESKTOP_METRIC_TARGETS, desktopStatus } from '../../config/metricTargets.js'
import SectionHeading from '../../shell/SectionHeading.jsx'
import { CardState } from '../../shell/Skeleton.jsx'

// Delivery and operations (laptop polish block C): the phone card's layout on desktop. Left: delivered % ring, where shipments ended up,
// four tiles. Right: Speed and SLA for one flow at a time (Forward / RTO / Reverse). Same values as before and as the phone card.
const CSS = `
.lo2{margin:0 0 16px}
.lo2 .badge{font-size:11.5px;font-weight:600;color:#1f5a3d;background:#e3f3ea;border-radius:999px;padding:3px 10px;white-space:nowrap;line-height:1.3}.lo2 .badge.warn{color:#8a5a0a;background:#fbefd5}
.lo2 .ct2-h{flex-wrap:wrap;margin-bottom:12px}.lo2 .ct2-h .r{margin-left:auto}
.lo2 .cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);gap:28px;align-items:start}@media (max-width:1180px){.lo2 .cols{grid-template-columns:minmax(0,1fr)}}
.lo2 .hero{display:flex;gap:16px;align-items:center;margin-bottom:12px}
.lo2 .hero .big{font-size:30px;font-weight:700;letter-spacing:-.02em;line-height:1.1;color:#18221d}.lo2 .hero .big.bad{color:#c0392b}.lo2 .hero .big.warn{color:#9a6a12}.lo2 .hero .big.imm{color:#76807b}
.lo2 .hero .cap{color:#76807b;font-size:12px}
.lo2 .bar{display:flex;height:12px;border-radius:6px;overflow:hidden;background:#eef2f0;margin:0 0 8px}.lo2 .bar i{display:block;height:100%}
.lo2 .lg{display:flex;flex-wrap:wrap;gap:4px 16px;font-size:12px;color:#42504a;margin-bottom:14px}.lo2 .lg i{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:6px}.lo2 .lg b{color:#18221d}
.lo2 .tl{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:0}
.lo2 .t{border:0;border-left:1px solid #e6ebe8;border-radius:0;background:none;padding:2px 8px 4px 12px;min-width:0}.lo2 .t:first-child{border-left:0;padding-left:0}
.lo2 .t .k{font-size:10.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#76807b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;gap:5px;align-items:center}
.lo2 .t .v{font-size:19px;font-weight:700;color:#18221d;margin:3px 0 1px;white-space:nowrap}
.lo2 .t .s{font-size:11px;color:#76807b;white-space:nowrap;min-height:14px}
.lo2 .t.imm .v{color:#76807b}.lo2 .t.bad .v{color:#c0392b}.lo2 .t.warn .v{color:#9a6a12}
.lo2 .sph{display:flex;align-items:center;gap:8px;margin-bottom:8px}.lo2 .sph b{font-size:13px;color:#18221d;display:inline-flex;gap:6px;align-items:center}
.lo2 .sph .ct2-seg{margin-left:auto}
.lo2 .chips{display:grid;gap:8px;margin-bottom:10px}
.lo2 .chip{background:#f6f8f7;border-radius:10px;padding:7px 10px;min-width:0}.lo2 .chip .k{font-size:10.5px;color:#76807b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.lo2 .chip b{font-size:16px;color:#18221d}
.lo2 .sl{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr) 50px;gap:12px;align-items:center;padding:5px 0;border-bottom:1px solid #f3f5f4;font-size:12.5px}.lo2 .sl:last-child{border-bottom:0}
.lo2 .sl>span:first-child{color:#42504a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lo2 .sl .mt{height:6px;border-radius:4px;background:#eef2f0;overflow:hidden}.lo2 .sl .mt i{display:block;height:100%;background:#1f5a3d;border-radius:4px}
.lo2 .sl b{text-align:right;color:#18221d}
.lo2 .rvcap{font-size:11px;color:#76807b;margin:0 0 6px}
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

const SPEED_NOTE = 'Stage days are averages over the shipments that reached each stage, so Order → Delivery is not the sum of the stage rows above it. Change arrows vs the previous matured window are not shown: that window is not in the data yet.'

// matured=false: the shipments are still on their way, so no colour and no target judgement.
function Tile({ v, key2, label, matured, sub, info }) {
  const st = matured ? desktopStatus(key2, parseFloat(v)) : null
  return <div className={`t ${st || (matured ? '' : 'imm')}`} title={matured ? `${label}: ${target(key2)}` : `${label}: not matured yet`}><div className="k">{label}{info && <Info text={info} label={`What is ${label}?`} />}</div><div className="v">{v}</div><div className="s">{sub}</div></div>
}
const Sla = ({ label, p, x, y }) => (
  <div className="sl" title={y > 0 ? `${label}: ${fmtN(x)} of ${fmtN(y)}` : label}><span>{label}</span><div className="mt"><i style={{ width: `${Math.max(0, Math.min(100, p || 0))}%` }} /></div><b>{pct(p)}</b></div>
)

// fwd: forward shipments, rev: reverse (customer-return) shipments - the Logistics page's two Shipment Direction views, for the matured window.
// `matured` is false when the live call was not available and the cached (recent, still open) window is shown instead.
export default function LogisticsOps({ fwd, rev, onOpenPage, onViewOpsFunnel }) {
  const [flow, setFlow] = useState('fwd')
  const { data: logisticsData, failed, matured, shown } = fwd
  const h = logisticsData ? deliveryHealth(logisticsData) : null
  const rv = rev?.data?.kpis ? logisticsMetrics(rev.data) : null
  const m = h?.m ? { ...h.m, lAvgRvpCreatedToPickup: rv?.lAvgRvpCreatedToPickup ?? null, lAvgRvpPickupToDelivery: rv?.lAvgRvpPickupToDelivery ?? null, lAvgRvpTat: rv?.lAvgRvpTat ?? null, lRvpDoneWithin2dPct: rv?.lRvpDoneWithin2dPct ?? null, lRvpDoneWithin2d: rv?.lRvpDoneWithin2d ?? 0, lRvpCreated: rv?.lRvpCreated ?? 0, lRvpDeliveredWithin5dPct: rv?.lRvpDeliveredWithin5dPct ?? null, lRvpDeliveredWithin5d: rv?.lRvpDeliveredWithin5d ?? 0, lRvpDone: rv?.lRvpDone ?? 0 } : null
  const total = h?.total || 0, parts = h?.parts || [], T = h?.tiles || {}
  const win = shown ? fmtDateRangeHuman(shown.start, shown.end) : ''
  const badge = matured ? `Matured window · ${win}` : `Matured data not available · showing cached ${win} · not matured yet`
  const flows = m ? {
    fwd: { tab: 'Forward', chips: [['Order → AWB', m.lAvgProcessing], ['AWB → Pickup', m.lAvgPickup], ['Pickup → Delivery', m.lAvgIntransit], ['Order → Delivery', m.lAvgFul]],
      sla: [['Processed ≤ 24h', m.lProcessedWithin24hPct, m.lProcessedWithin24h, m.lOrdersWithOrderDate], ['Picked up ≤ 24h', m.lPickedUpWithin24hPct, m.lPickedUpWithin24h, m.lOrdersPickedUp],
        ['Delivered ≤ 3d of pickup', m.lDeliveredWithin3dPickupPct, m.lDeliveredWithin3dPickup, m.lOrdersDeliveredTotal], ['Delivered ≤ 5d of order', m.lDeliveredWithin5dOrderPct, m.lDeliveredWithin5dOrder, m.lOrdersDeliveredTotal]] },
    rto: { tab: 'RTO', chips: [['AWB → RTO mark', m.lAvgAwbToRtoMark], ['RTO mark → RTO delivered', m.lAvgRtoTat], ['AWB → RTO delivered', m.lAvgAwbToRtoDelivered]],
      sla: [['RTO delivered ≤ 5d of mark', m.lRtoDeliveredWithin5dMarkPct, m.lRtoDeliveredWithin5dMark, m.lRtoCompleted], ['RTO delivered ≤ 10d of mark', m.lRtoDeliveredWithin10dMarkPct, m.lRtoDeliveredWithin10dMark, m.lRtoCompleted]] },
    rvp: { tab: 'Reverse', chips: [['RVP created → pickup', m.lAvgRvpCreatedToPickup], ['RVP pickup → delivery', m.lAvgRvpPickupToDelivery], ['RVP created → delivery', m.lAvgRvpTat]],
      sla: [['RVP done ≤ 2d of created', m.lRvpDoneWithin2dPct, m.lRvpDoneWithin2d, m.lRvpCreated], ['RVP delivered ≤ 5d of done', m.lRvpDeliveredWithin5dPct, m.lRvpDeliveredWithin5d, m.lRvpDone]] },
  } : null
  const f = flows?.[flow]
  const inTransit = parts.find(p => p.key === 'in_transit')
  const delSt = matured ? desktopStatus('delPct', T.delPct) : null
  const R = 30, C = 2 * Math.PI * R, dv = Math.max(0, Math.min(100, T.delPct || 0))
  return (
    <>
      <style>{CT2_CSS}{INFO_CSS}{CSS}</style>
      <SectionHeading title="Delivery and operations" className="nl-sh-b" />
      <section className="ct2 lo2" aria-label="Logistics and ops">
        <div className="ct2-h">
          <h3>Delivery health<span>forward shipments, whole business · {logisticsData ? `${fmtN(total)} shipments` : failed ? 'unavailable' : 'loading'}</span></h3>
          <span className={`badge${matured ? '' : ' warn'}`} title={matured ? 'Shipments this recent are still on their way, so the section uses a window old enough to be complete.' : 'The live call for the matured window was not available, so the last cached window is shown. Its shipments are still on their way: no colours, no alerts.'}>{badge}</span>
          <div className="r" style={{ display: 'flex', gap: 12 }}>
            {onViewOpsFunnel && <button type="button" className="lk" onClick={onViewOpsFunnel}>Ops funnel →</button>}
            {onOpenPage && <button type="button" className="lk" onClick={() => onOpenPage('logistics')}>Open Logistics →</button>}
          </div>
        </div>
        {!logisticsData ? <CardState loading={!failed} error={failed} retry={fwd.retry} shape="chart" height={220} label="Loading logistics" keepHeight={false} /> : (
          <div className="cols">
            <div>
              <div className="hero">
                <svg width="74" height="74" viewBox="0 0 74 74" role="img" aria-label={`Delivered ${pct(T.delPct)}`}>
                  <circle cx="37" cy="37" r={R} fill="none" stroke="#edf1ef" strokeWidth="9" />
                  <circle cx="37" cy="37" r={R} fill="none" stroke="#1f5a3d" strokeWidth="9" strokeDasharray={`${dv / 100 * C} ${C}`} transform="rotate(-90 37 37)" strokeLinecap="round" />
                </svg>
                <div title={matured ? `Delivered %: ${target('delPct')}` : 'Delivered %: not matured yet'}>
                  <div className={`big ${delSt || (matured ? '' : 'imm')}`}>{pct(T.delPct)}</div>
                  <div className="cap">delivered{inTransit && total > 0 ? ` · ${(inTransit.n / total * 100).toFixed(1)}% still in transit` : ''}</div>
                </div>
              </div>
              <div className="bar" role="img" aria-label="Shipment outcomes">{parts.map(p => p.n > 0 && <i key={p.key} style={{ width: `${p.n / total * 100}%`, background: p.color }} title={`${p.label} ${fmtN(p.n)} (${(p.n / total * 100).toFixed(1)}%)`} />)}</div>
              <div className="lg">{parts.filter(p => p.n > 0).map(p => <span key={p.key} title={`${(p.n / total * 100).toFixed(1)}% of shipments`}><i style={{ background: p.color }} />{p.label} <b>{fmtN(p.n)}</b></span>)}</div>
              <div className="tl">
                <Tile label="RTO %" v={pct(T.rtoPct)} key2="rtoPct" matured={matured} />
                <Tile label="First attempt" v={pct(T.fasr)} key2="fasr" matured={matured} />
                <Tile label="NDR" v={pct(T.ndrPct)} key2="ndrPct" matured={matured} sub={T.ndrResolvedPct != null ? `${T.ndrResolvedPct.toFixed(1)}% resolved` : ''} info={`${NDR_INFO} ${NDR_RES_INFO}`} />
                <Tile label="Zero-att. RTO" v={pct(T.zRtoPct)} key2="zRtoPct" matured={matured} />
              </div>
            </div>
            <div>
              <div className="sph"><b>Speed and SLA<Info text={SPEED_NOTE} label="About Speed and SLA" /></b>
                <Seg as="div" className="ct2-seg" label="Shipment flow" value={flow} onChange={setFlow} options={Object.entries(flows).map(([id, x]) => [id, x.tab])} />
              </div>
              {flow === 'rvp' && !rev?.data && <CardState loading={!rev?.failed} error={rev?.failed} retry={rev?.retry} shape="table" height={150} rows={3} label="Loading reverse shipments" keepHeight={false} />}
              {flow === 'rvp' && rev?.shown && <div className="rvcap">Reverse shipments · {fmtDateRangeHuman(rev.shown.start, rev.shown.end)}{rev.matured ? '' : ' · not matured'}</div>}
              <div className="chips" style={{ gridTemplateColumns: `repeat(${f.chips.length},minmax(0,1fr))` }}>{f.chips.map(([l, v]) => <div className="chip" key={l}><div className="k" title={l}>{l}</div><b>{days(v)}</b></div>)}</div>
              {f.sla.map(([l, p, x, y]) => <Sla key={l} label={l} p={p} x={x} y={y} />)}
            </div>
          </div>
        )}
      </section>
    </>
  )
}
