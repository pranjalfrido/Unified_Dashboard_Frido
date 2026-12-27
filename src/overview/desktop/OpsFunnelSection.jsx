import { useState, useEffect, useCallback } from 'react'
import SectionHeading from '../../shell/SectionHeading.jsx'
import { CardState } from '../../shell/Skeleton.jsx'
import { CT2_CSS } from './ChannelsTable.jsx'

const CSS = `
.ofs2{margin:0 0 24px}

/* ── KPI tile strip — identical to .lo2 .tl ── */
.ofs2-tl{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:0;margin-bottom:16px;padding-bottom:14px;border-bottom:1px solid #eef1ef}
@media(max-width:1200px){.ofs2-tl{grid-template-columns:repeat(3,minmax(0,1fr))}}
.ofs2-t{border:0;border-left:1px solid #e6ebe8;background:none;padding:2px 8px 4px 12px;min-width:0}
.ofs2-t:first-child{border-left:0;padding-left:0}
.ofs2-t .k{font-size:10.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#76807b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ofs2-t .v{font-size:19px;font-weight:700;color:#18221d;margin:3px 0 1px;white-space:nowrap;font-variant-numeric:tabular-nums}
.ofs2-t .v.del{color:#1a7a46}.ofs2-t .v.rto{color:#c0392b}.ofs2-t .v.trn{color:#9a6a12}
.ofs2-t .s{font-size:11px;color:#76807b;white-space:nowrap;min-height:14px;font-variant-numeric:tabular-nums}

/* ── Centered waterfall funnel (NDR-style) ── */
.ofs2-wf{margin:0 0 4px}
.ofs2-wf-row{display:grid;grid-template-columns:110px 1fr 160px;align-items:center;gap:0;padding:2px 0}
.ofs2-wf-row .wfl{font-size:12px;color:#76807b;text-align:right;padding-right:14px;white-space:nowrap}
.ofs2-wf-row .wfbar-wrap{display:flex;justify-content:center;align-items:center}
.ofs2-wf-row .wfbar{height:22px;border-radius:4px}
.ofs2-wf-row .wfr{padding-left:12px;display:flex;align-items:baseline;gap:7px}
.ofs2-wf-row .wfv{font-size:14px;font-weight:700;color:#18221d;font-variant-numeric:tabular-nums;white-space:nowrap}
.ofs2-wf-row .wfp{font-size:11.5px;color:#76807b;font-variant-numeric:tabular-nums}
.ofs2-wf-conn{display:grid;grid-template-columns:110px 1fr 160px;padding:0}
.ofs2-wf-conn .wfc{display:flex;flex-direction:column;align-items:center;gap:0;padding:1px 0}
.ofs2-wf-conn .wfc-line{width:2px;background:#dde6e1;border-radius:1px;height:10px}
.ofs2-wf-conn .wfc-drop{font-size:10.5px;color:#c0392b;font-weight:600;line-height:1.3}
.ofs2-wf-note{font-size:11.5px;color:#76807b;margin-top:10px;padding-top:8px;border-top:1px solid #eef1ef;line-height:1.5}
.ofs2-wf-note b{color:#c0392b}.ofs2-wf-note em{font-style:normal;color:#1a7a46}

/* ── 2-col layout for courier + COD ── */
.ofs2-cols{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:16px;margin-bottom:16px}
@media(max-width:1100px){.ofs2-cols{grid-template-columns:1fr}}

/* ── 3-col panels ── */
.ofs2-3col{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
@media(max-width:1100px){.ofs2-3col{grid-template-columns:1fr 1fr}}
@media(max-width:720px){.ofs2-3col{grid-template-columns:1fr}}

/* ── panel box — matches .lo2 .chip feel but bigger ── */
.ofs2-panel{background:#f6f8f7;border-radius:10px;padding:14px 16px}
.ofs2-panel-title{font-size:10.5px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:#76807b;margin:0 0 12px}

/* ── step funnel inside panels — matches .lo2 .sl style ── */
.ofs2-sf{margin-bottom:6px}
.ofs2-sf-row{display:grid;grid-template-columns:60px 1fr 46px;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid #f3f5f4}
.ofs2-sf-row:last-child{border-bottom:0}
.ofs2-sf-row .sfv{font-size:14px;font-weight:700;color:#18221d;font-variant-numeric:tabular-nums}
.ofs2-sf-row .sfk{font-size:12px;color:#42504a}
.ofs2-sf-barwrap{height:5px;background:#e8ede9;border-radius:3px;overflow:hidden;margin:3px 0 0}
.ofs2-sf-barwrap i{display:block;height:100%;border-radius:3px}
.ofs2-sf-row .sfp{font-size:11px;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;color:#1a7a46}
.ofs2-sf-row .sfp.bad{color:#c0392b}

/* ── reason bars — matches .lo2 .sl with mini bar ── */
.ofs2-rbar{display:flex;align-items:center;gap:8px;padding:4px 0;border-bottom:1px solid #f3f5f4;font-size:12px}
.ofs2-rbar:last-child{border-bottom:0}
.ofs2-rbar .rl{flex:1;color:#42504a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12px}
.ofs2-rbar .rmt{width:60px;height:5px;border-radius:3px;background:#e8ede9;overflow:hidden;flex-shrink:0}
.ofs2-rbar .rmt i{display:block;height:100%;border-radius:3px}
.ofs2-rbar .rv{min-width:34px;text-align:right;color:#18221d;font-weight:600;font-size:11.5px;font-variant-numeric:tabular-nums}

/* ── CS KPI mini boxes ── */
.ofs2-krow{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-bottom:10px}
.ofs2-kbox{background:#fff;border-radius:8px;padding:8px 10px;border:1px solid #e8ede9}
.ofs2-kbox .kv{font-size:16px;font-weight:700;color:#18221d;font-variant-numeric:tabular-nums}
.ofs2-kbox .kk{font-size:10px;color:#76807b;margin-top:2px;text-transform:uppercase;letter-spacing:.04em}

/* ── sub-section label ── */
.ofs2-sub{font-size:10px;font-weight:700;color:#76807b;letter-spacing:.05em;text-transform:uppercase;margin:10px 0 5px}
`

const nf = n => (n == null ? '—' : Number(n).toLocaleString('en-IN'))
const pct = (a, b) => (b > 0 ? `${((a / b) * 100).toFixed(1)}%` : '—')
const pctNum = (a, b) => (b > 0 ? (a / b) * 100 : 0)
const mins = m => (m == null ? '—' : m < 60 ? `${m.toFixed(0)}m` : `${(m / 60).toFixed(1)}h`)
const hrs = h => (h == null ? '—' : `${h.toFixed(1)}h`)

/* NDR-style centered waterfall funnel */
function WaterfallFunnel({ steps }) {
  const max = steps[0]?.value || 1
  return (
    <div className="ofs2-wf">
      {steps.map((s, i) => {
        const widthPct = Math.max(5, pctNum(s.value, max))
        const dropPct = i > 0 && steps[i - 1]?.value > 0
          ? (1 - s.value / steps[i - 1].value) * 100
          : null
        return (
          <div key={s.label}>
            {i > 0 && (
              <div className="ofs2-wf-conn">
                <div />
                <div className="wfc">
                  <div className="wfc-line" />
                  {dropPct != null && dropPct > 0.1 && (
                    <div className="wfc-drop">↓ {dropPct.toFixed(1)}%</div>
                  )}
                  <div className="wfc-line" />
                </div>
                <div />
              </div>
            )}
            <div className="ofs2-wf-row">
              <div className="wfl">{s.label}</div>
              <div className="wfbar-wrap">
                <div className="wfbar" style={{ width: `${widthPct}%`, background: s.color }} />
              </div>
              <div className="wfr">
                <span className="wfv">{nf(s.value)}</span>
                {i > 0 && <span className="wfp">{pct(s.value, max)}</span>}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

/* step funnel with inline shrinking bar — matches .lo2 .sl style */
function StepFunnelPanel({ steps, color }) {
  const base = steps[0]?.value || 1
  return (
    <div className="ofs2-sf">
      {steps.map((s, i) => {
        const barW = pctNum(s.value, base)
        const dropPct = i > 0 && steps[i - 1]?.value > 0
          ? (1 - s.value / steps[i - 1].value) * 100
          : null
        return (
          <div className="ofs2-sf-row" key={s.label}>
            <span className="sfv">{nf(s.value)}</span>
            <div>
              <div className="sfk">{s.label}</div>
              <div className="ofs2-sf-barwrap"><i style={{ width: `${barW}%`, background: color }} /></div>
            </div>
            <span className={`sfp${dropPct != null && dropPct > 20 ? ' bad' : ''}`}>
              {i === 0 ? <span style={{ color: '#76807b', fontSize: 10 }}>base</span> : pct(s.value, base)}
            </span>
          </div>
        )
      })}
    </div>
  )
}

function RBar({ label, cnt, max, barColor }) {
  return (
    <div className="ofs2-rbar">
      <span className="rl" title={label}>{label}</span>
      <div className="rmt"><i style={{ width: `${max > 0 ? (cnt / max) * 100 : 0}%`, background: barColor || '#1f5a3d' }} /></div>
      <span className="rv">{nf(cnt)}</span>
    </div>
  )
}

export default function OpsFunnelSection({ dateRange }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [fetched, setFetched] = useState(null)

  const load = useCallback(async () => {
    if (!dateRange?.start || !dateRange?.end) return
    const key = `${dateRange.start}|${dateRange.end}`
    if (fetched === key) return
    setLoading(true)
    setError(null)
    try {
      const r = await fetch('/api/logistics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'ops_funnel', start: dateRange.start, end: dateRange.end }),
      })
      if (!r.ok) throw new Error(`${r.status}`)
      setData(await r.json())
      setFetched(key)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [dateRange, fetched])

  useEffect(() => { load() }, [load])

  if (loading) return (
    <>
      <style>{CT2_CSS}{CSS}</style>
      <SectionHeading title="Ops funnel" className="nl-sh-b" />
      <CardState loading shape="tiles" height={160} label="Loading ops funnel" keepHeight={false} />
    </>
  )
  if (error) return (
    <>
      <style>{CT2_CSS}{CSS}</style>
      <SectionHeading title="Ops funnel" className="nl-sh-b" />
      <div style={{ color: '#c0392b', fontSize: 13, padding: '12px 0' }}>Failed to load: {error}</div>
    </>
  )
  if (!data) return null

  const of_ = data.orderFunnel || {}
  const rf = data.returnsFunnel || {}
  const ef = data.exchangeFunnel || {}
  const er = data.exchangeReplacement || {}
  const cs = data.csKpis || {}
  const total = of_.total_orders || 0
  const rMax = data.returnReasons?.[0]?.cnt || 1
  const eMax = data.exchangeReasons?.[0]?.cnt || 1
  const csMax = data.csCategories?.[0]?.cnt || 1

  /* best/worst courier by del% */
  const cb = data.courierBreakdown?.filter(r => r.total >= 100) || []
  const bestCourier = cb.length ? cb.reduce((a, b) => (b.delivered / b.total > a.delivered / a.total ? b : a)) : null
  const worstCourier = cb.length ? cb.reduce((a, b) => (b.rto / b.total > a.rto / a.total ? b : a)) : null

  /* order funnel steps for waterfall */
  const orderSteps = [
    { label: 'All orders',  value: total,              color: '#2d6a4f' },
    { label: 'Delivered',   value: of_.delivered || 0, color: '#1a7a46' },
    { label: 'In Transit',  value: of_.in_transit || 0, color: '#d4a017' },
    { label: 'RTO',         value: of_.rto || 0,       color: '#c0392b' },
    { label: 'Cancelled',   value: of_.cancelled || 0, color: '#a3b0aa' },
  ].filter(s => s.value > 0)

  return (
    <>
      <style>{CT2_CSS}{CSS}</style>
      <SectionHeading title="Ops funnel" className="nl-sh-b" />
      <section className="ct2 ofs2" aria-label="Ops funnel">

        {/* ── header ── */}
        <div className="ct2-h">
          <h3>Order pipeline<span>forward orders · {total > 0 ? `${nf(total)} orders` : 'no data'}</span></h3>
        </div>

        {/* ── KPI tile strip — same structure as .lo2 .tl ── */}
        <div className="ofs2-tl">
          <div className="ofs2-t"><div className="k">Total Orders</div><div className="v">{nf(total)}</div><div className="s">&nbsp;</div></div>
          <div className="ofs2-t"><div className="k">Delivered</div><div className="v del">{nf(of_.delivered)}</div><div className="s">{pct(of_.delivered, total)}</div></div>
          <div className="ofs2-t"><div className="k">In Transit</div><div className="v trn">{nf(of_.in_transit)}</div><div className="s">{pct(of_.in_transit, total)}</div></div>
          <div className="ofs2-t"><div className="k">RTO</div><div className="v rto">{nf(of_.rto)}</div><div className="s">{pct(of_.rto, total)}</div></div>
          <div className="ofs2-t"><div className="k">Cancelled</div><div className="v">{nf(of_.cancelled)}</div><div className="s">{pct(of_.cancelled, total)}</div></div>
          <div className="ofs2-t"><div className="k">Other</div><div className="v">{nf(of_.other)}</div><div className="s">{pct(of_.other, total)}</div></div>
        </div>

        {/* ── NDR-style centered waterfall funnel ── */}
        {total > 0 && (
          <>
            <WaterfallFunnel steps={orderSteps} />
            {(bestCourier || worstCourier) && (
              <div className="ofs2-wf-note">
                {worstCourier && <><b>Worst</b> {worstCourier.courier}: {pct(worstCourier.rto, worstCourier.total)} RTO · only {pct(worstCourier.delivered, worstCourier.total)} delivered{bestCourier ? '  ·  ' : ''}</>}
                {bestCourier && <><em>Best</em> {bestCourier.courier}: {pct(bestCourier.delivered, bestCourier.total)} delivered</>}
              </div>
            )}
            <div style={{ height: 16 }} />
          </>
        )}

        {/* ── Courier + COD/Prepaid ── */}
        <div className="ofs2-cols" style={{ gridTemplateColumns: 'minmax(0,1.6fr) minmax(0,1fr)', gap: 16 }}>
          {data.courierBreakdown?.length > 0 && (
            <div className="ofs2-panel">
              <div className="ofs2-panel-title">By Courier</div>
              <table className="ofs2-tbl">
                <thead>
                  <tr>
                    <th>Courier</th>
                    <th className="num">Orders</th>
                    <th className="num">Del%</th>
                    <th className="num">RTO%</th>
                    <th className="num">NDR%</th>
                    <th className="num">EDD Breach%</th>
                    <th className="num">Avg Transit</th>
                  </tr>
                </thead>
                <tbody>
                  {data.courierBreakdown.map(r => {
                    const delPct = pctNum(r.delivered, r.total)
                    const rtoPct = pctNum(r.rto, r.total)
                    const ndrPct = pctNum(r.ndr_count, r.total)
                    const eddPct = pctNum(r.edd_breach, r.delivered)
                    return (
                      <tr key={r.courier}>
                        <td>{r.courier}</td>
                        <td className="num">{nf(r.total)}</td>
                        <td className="num" style={{ color: delPct < 65 ? '#c0392b' : '#1a7a46', fontWeight: 600 }}>{pct(r.delivered, r.total)}</td>
                        <td className="num" style={{ color: rtoPct > 15 ? '#c0392b' : '#42504a', fontWeight: rtoPct > 15 ? 600 : 400 }}>{pct(r.rto, r.total)}</td>
                        <td className="num" style={{ color: ndrPct > 12 ? '#c0392b' : '#42504a', fontWeight: ndrPct > 12 ? 600 : 400 }}>{r.ndr_count != null ? pct(r.ndr_count, r.total) : '—'}</td>
                        <td className="num" style={{ color: eddPct > 20 ? '#c0392b' : '#42504a', fontWeight: eddPct > 20 ? 600 : 400 }}>{r.edd_breach != null ? pct(r.edd_breach, r.delivered) : '—'}</td>
                        <td className="num">{r.avg_transit_days != null ? `${r.avg_transit_days}d` : '—'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          {data.codPrepaid?.length > 0 && (
            <div className="ofs2-panel">
              <div className="ofs2-panel-title">COD vs Prepaid</div>
              <table className="ofs2-tbl">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th className="num">Orders</th>
                    <th className="num">Del%</th>
                    <th className="num">RTO%</th>
                    <th className="num">NDR%</th>
                    <th className="num">EDD Breach%</th>
                    <th className="num">Avg Transit</th>
                  </tr>
                </thead>
                <tbody>
                  {data.codPrepaid.map(r => {
                    const ndrPct = pctNum(r.ndr_count, r.total)
                    const eddPct = pctNum(r.edd_breach, r.delivered)
                    return (
                      <tr key={r.payment_type}>
                        <td>{r.payment_type}</td>
                        <td className="num">{nf(r.total)}</td>
                        <td className="num" style={{ color: '#1a7a46', fontWeight: 600 }}>{pct(r.delivered, r.total)}</td>
                        <td className="num" style={{ color: '#c0392b' }}>{pct(r.rto, r.total)}</td>
                        <td className="num" style={{ color: ndrPct > 12 ? '#c0392b' : '#42504a', fontWeight: ndrPct > 12 ? 600 : 400 }}>{r.ndr_count != null ? pct(r.ndr_count, r.total) : '—'}</td>
                        <td className="num" style={{ color: eddPct > 20 ? '#c0392b' : '#42504a', fontWeight: eddPct > 20 ? 600 : 400 }}>{r.edd_breach != null ? pct(r.edd_breach, r.delivered) : '—'}</td>
                        <td className="num">{r.avg_transit_days != null ? `${r.avg_transit_days}d` : '—'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* ── Returns · Exchanges · CS ── */}
        <div className="ofs2-3col">

          {/* Returns */}
          <div className="ofs2-panel">
            <div className="ofs2-panel-title">Returns</div>
            <StepFunnelPanel
              color="#1f5a3d"
              steps={[
                { label: 'Requested',       value: rf.requested        || 0 },
                { label: 'Picked Up',        value: rf.picked_up        || 0 },
                { label: 'Refunded',         value: rf.refund_processed || 0 },
                { label: 'Refund Initiated', value: rf.refund_initiated || 0 },
              ].filter(s => s.value > 0)}
            />
            {data.returnReasons?.length > 0 && (
              <>
                <div className="ofs2-sub">Top Reasons</div>
                {data.returnReasons.slice(0, 7).map(r => (
                  <RBar key={r.reason} label={r.reason} cnt={r.cnt} max={rMax} barColor="#1f5a3d" />
                ))}
              </>
            )}
          </div>

          {/* Exchanges */}
          <div className="ofs2-panel">
            <div className="ofs2-panel-title">Exchanges</div>
            <StepFunnelPanel
              color="#2563a8"
              steps={[
                { label: 'Requested',            value: ef.requested             || 0 },
                { label: 'Linked Orders',         value: er.linked_requests       || 0 },
                { label: 'Replacement Delivered', value: er.replacement_delivered || 0 },
              ].filter(s => s.value > 0)}
            />
            {data.exchangeStatus?.length > 0 && (
              <>
                <div className="ofs2-sub">Status Pipeline</div>
                {data.exchangeStatus.slice(0, 6).map(r => (
                  <RBar key={r.status} label={r.status} cnt={r.cnt} max={data.exchangeStatus[0]?.cnt || 1} barColor="#2563a8" />
                ))}
              </>
            )}
            {data.exchangeReasons?.length > 0 && (
              <>
                <div className="ofs2-sub">Top Reasons</div>
                {data.exchangeReasons.slice(0, 5).map(r => (
                  <RBar key={r.reason} label={r.reason} cnt={r.cnt} max={eMax} barColor="#2563a8" />
                ))}
              </>
            )}
          </div>

          {/* Customer Support */}
          <div className="ofs2-panel">
            <div className="ofs2-panel-title">Customer Support</div>
            <div className="ofs2-krow">
              <div className="ofs2-kbox"><div className="kv">{nf(cs.total_interactions)}</div><div className="kk">Interactions</div></div>
              <div className="ofs2-kbox"><div className="kv">{mins(cs.avg_frt_min)}</div><div className="kk">Avg FRT</div></div>
              <div className="ofs2-kbox"><div className="kv">{hrs(cs.avg_resolution_hr)}</div><div className="kk">Avg Resolution</div></div>
            </div>
            <div className="ofs2-krow">
              <div className="ofs2-kbox"><div className="kv">{nf(cs.n_chat)}</div><div className="kk">Chat</div></div>
              <div className="ofs2-kbox"><div className="kv">{nf(cs.n_email)}</div><div className="kk">Email</div></div>
              <div className="ofs2-kbox"><div className="kv">{nf(cs.n_inbound)}</div><div className="kk">Inbound</div></div>
            </div>
            {data.csChannels?.length > 0 && (
              <>
                <div className="ofs2-sub">By Channel</div>
                {data.csChannels.map(r => (
                  <RBar key={r.channel} label={r.channel} cnt={r.cnt} max={data.csChannels[0]?.cnt || 1} barColor="#6b46c1" />
                ))}
              </>
            )}
            {data.csCategories?.length > 0 && (
              <>
                <div className="ofs2-sub">Top Issues</div>
                {data.csCategories.slice(0, 7).map(r => (
                  <RBar key={r.category} label={r.category} cnt={r.cnt} max={csMax} barColor="#6b46c1" />
                ))}
              </>
            )}
          </div>
        </div>

      </section>
    </>
  )
}
