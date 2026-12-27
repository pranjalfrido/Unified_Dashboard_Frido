import { useState, useEffect, useCallback } from 'react'

const CSS = `
.ofd-backdrop{position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:1200;opacity:0;pointer-events:none;transition:opacity .22s}
.ofd-backdrop.open{opacity:1;pointer-events:auto}
.ofd-panel{position:fixed;top:0;right:0;bottom:0;width:min(540px,100vw);background:#fff;z-index:1201;
  display:flex;flex-direction:column;box-shadow:-4px 0 32px rgba(0,0,0,.14);
  transform:translateX(100%);transition:transform .24s cubic-bezier(.4,0,.2,1)}
.ofd-panel.open{transform:translateX(0)}
.ofd-head{display:flex;align-items:center;gap:10px;padding:16px 20px;border-bottom:1px solid #e8ede9;flex-shrink:0}
.ofd-head h2{flex:1;margin:0;font-size:15px;font-weight:700;color:#18221d;letter-spacing:-.01em}
.ofd-head .dr{font-size:11.5px;color:#76807b;font-weight:400}
.ofd-close{background:none;border:none;cursor:pointer;padding:4px;border-radius:6px;color:#76807b;display:flex;align-items:center;justify-content:center}
.ofd-close:hover{background:#f0f4f1;color:#18221d}
.ofd-scroll{flex:1;overflow-y:auto;padding:0 20px 32px}
.ofd-loading{padding:60px 20px;text-align:center;color:#76807b;font-size:13px}
.ofd-err{padding:40px 20px;text-align:center;color:#c0392b;font-size:13px}
.ofd-sec{margin-top:24px}
.ofd-sec-title{font-size:11px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:#76807b;margin:0 0 12px}
/* funnel pills */
.ofd-funnel{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:4px}
.ofd-pill{flex:1;min-width:80px;background:#f4f7f5;border-radius:10px;padding:10px 12px}
.ofd-pill .pv{font-size:20px;font-weight:700;color:#18221d;line-height:1.1}
.ofd-pill .pk{font-size:10.5px;color:#76807b;margin-top:3px;white-space:nowrap}
.ofd-pill .pp{font-size:11px;color:#42504a;margin-top:2px}
.ofd-pill.del{background:#e8f5ee}.ofd-pill.del .pv{color:#1a7a46}
.ofd-pill.rto{background:#fdecea}.ofd-pill.rto .pv{color:#c0392b}
.ofd-pill.intx{background:#fff9ec}.ofd-pill.intx .pv{color:#9a6a12}
.ofd-pill.grey{background:#f4f7f5}
/* table */
.ofd-tbl{width:100%;border-collapse:collapse;font-size:12.5px;margin-top:8px}
.ofd-tbl th{font-size:10.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#76807b;padding:4px 6px;text-align:left;border-bottom:1px solid #e8ede9}
.ofd-tbl td{padding:5px 6px;border-bottom:1px solid #f3f5f4;color:#18221d}
.ofd-tbl tr:last-child td{border-bottom:0}
.ofd-tbl .num{text-align:right;font-variant-numeric:tabular-nums}
.ofd-tbl .bar-cell{width:80px}
.ofd-tbl .mini-bar{height:5px;border-radius:3px;background:#eef2f0;overflow:hidden;margin-top:2px}
.ofd-tbl .mini-bar i{display:block;height:100%;border-radius:3px}
/* step funnel */
.ofd-steps{display:flex;flex-direction:column;gap:0}
.ofd-step{display:flex;align-items:center;gap:10px;padding:8px 10px;background:#f8faf8;border-radius:8px;margin-bottom:4px}
.ofd-step .sv{font-size:17px;font-weight:700;color:#18221d;min-width:60px}
.ofd-step .sk{font-size:11.5px;color:#42504a}
.ofd-step .sp{font-size:11px;color:#1a7a46;margin-left:auto}
.ofd-step .sp.warn{color:#c0392b}
/* reason bars */
.ofd-rbar{display:flex;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid #f3f5f4;font-size:12px}
.ofd-rbar:last-child{border-bottom:0}
.ofd-rbar .rl{flex:1;color:#42504a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ofd-rbar .rmt{width:70px;height:5px;border-radius:3px;background:#eef2f0;overflow:hidden;flex-shrink:0}
.ofd-rbar .rmt i{display:block;height:100%;border-radius:3px;background:#1f5a3d}
.ofd-rbar .rv{min-width:36px;text-align:right;color:#18221d;font-weight:600}
/* kpi row */
.ofd-krow{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-bottom:14px}
.ofd-kbox{background:#f4f7f5;border-radius:10px;padding:10px 12px}
.ofd-kbox .kv{font-size:19px;font-weight:700;color:#18221d}
.ofd-kbox .kk{font-size:10.5px;color:#76807b;margin-top:2px}
/* divider */
.ofd-div{height:1px;background:#e8ede9;margin:20px 0 0}
`

const nf = n => (n == null ? '—' : Number(n).toLocaleString('en-IN'))
const pct = (a, b) => (b > 0 ? `${((a / b) * 100).toFixed(1)}%` : '—')
const mins = m => (m == null ? '—' : m < 60 ? `${m.toFixed(0)}m` : `${(m / 60).toFixed(1)}h`)
const hrs = h => (h == null ? '—' : `${h.toFixed(1)}h`)

function Pill({ label, value, total, className }) {
  return (
    <div className={`ofd-pill ${className || ''}`}>
      <div className="pv">{nf(value)}</div>
      <div className="pk">{label}</div>
      {total > 0 && <div className="pp">{pct(value, total)}</div>}
    </div>
  )
}

function RBar({ label, cnt, max }) {
  return (
    <div className="ofd-rbar">
      <span className="rl" title={label}>{label}</span>
      <div className="rmt"><i style={{ width: `${max > 0 ? (cnt / max) * 100 : 0}%` }} /></div>
      <span className="rv">{nf(cnt)}</span>
    </div>
  )
}

function CourierTable({ rows }) {
  if (!rows?.length) return null
  return (
    <table className="ofd-tbl">
      <thead><tr><th>Courier</th><th className="num">Orders</th><th className="num">Del%</th><th className="num">RTO%</th></tr></thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.courier}>
            <td>{r.courier}</td>
            <td className="num">{nf(r.total)}</td>
            <td className="num" style={{ color: '#1a7a46' }}>{pct(r.delivered, r.total)}</td>
            <td className="num" style={{ color: '#c0392b' }}>{pct(r.rto, r.total)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function ChannelTable({ rows }) {
  if (!rows?.length) return null
  const total = rows.reduce((s, r) => s + (r.cnt || 0), 0)
  return (
    <table className="ofd-tbl">
      <thead><tr><th>Channel</th><th className="num">Interactions</th><th className="num">Share</th></tr></thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.channel}>
            <td>{r.channel}</td>
            <td className="num">{nf(r.cnt)}</td>
            <td className="num">{pct(r.cnt, total)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export default function OpsFunnelDrawer({ open, onClose, dateRange }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [fetched, setFetched] = useState(null)

  const fetch = useCallback(async () => {
    if (!dateRange?.start || !dateRange?.end) return
    const key = `${dateRange.start}|${dateRange.end}`
    if (fetched === key && data) return
    setLoading(true)
    setError(null)
    try {
      const r = await window.fetch('/api/logistics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'ops_funnel', start: dateRange.start, end: dateRange.end }),
      })
      if (!r.ok) throw new Error(`${r.status}`)
      const j = await r.json()
      setData(j)
      setFetched(key)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [dateRange, fetched, data])

  useEffect(() => { if (open) fetch() }, [open, fetch])

  useEffect(() => {
    if (!open) return
    const onKey = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const d = data || {}
  const of_ = d.orderFunnel || {}
  const rf = d.returnsFunnel || {}
  const ef = d.exchangeFunnel || {}
  const cs = d.csKpis || {}
  const total = of_.total_orders || 0
  const rMax = d.returnReasons?.[0]?.cnt || 1
  const eMax = d.exchangeReasons?.[0]?.cnt || 1
  const csMax = d.csCategories?.[0]?.cnt || 1

  const drLabel = dateRange ? `${dateRange.start} – ${dateRange.end}` : ''

  return (
    <>
      <style>{CSS}</style>
      <div className={`ofd-backdrop${open ? ' open' : ''}`} onClick={onClose} aria-hidden="true" />
      <aside className={`ofd-panel${open ? ' open' : ''}`} role="dialog" aria-label="Ops Funnel detail" aria-modal="true">
        <div className="ofd-head">
          <h2>Ops Funnel <span className="dr">{drLabel}</span></h2>
          <button className="ofd-close" onClick={onClose} aria-label="Close">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M4 4l10 10M14 4L4 14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
          </button>
        </div>
        <div className="ofd-scroll">
          {loading && <div className="ofd-loading">Loading…</div>}
          {error && <div className="ofd-err">Failed to load: {error}</div>}
          {!loading && !error && data && (
            <>
              {/* ── Section 1: Orders ── */}
              <div className="ofd-sec">
                <div className="ofd-sec-title">Orders</div>
                <div className="ofd-funnel">
                  <Pill label="Total Orders" value={total} total={0} className="grey" />
                  <Pill label="Delivered" value={of_.delivered} total={total} className="del" />
                  <Pill label="In Transit" value={of_.in_transit} total={total} className="intx" />
                  <Pill label="RTO" value={of_.rto} total={total} className="rto" />
                  <Pill label="Cancelled" value={of_.cancelled} total={total} className="grey" />
                  <Pill label="Other" value={of_.other} total={total} className="grey" />
                </div>

                {d.courierBreakdown?.length > 0 && (
                  <>
                    <div style={{ marginTop: 16, marginBottom: 6, fontSize: 11, fontWeight: 700, color: '#76807b', letterSpacing: '.04em', textTransform: 'uppercase' }}>By Courier</div>
                    <CourierTable rows={d.courierBreakdown} />
                  </>
                )}

                {d.codPrepaid?.length > 0 && (
                  <>
                    <div style={{ marginTop: 16, marginBottom: 6, fontSize: 11, fontWeight: 700, color: '#76807b', letterSpacing: '.04em', textTransform: 'uppercase' }}>COD vs Prepaid</div>
                    <table className="ofd-tbl">
                      <thead><tr><th>Type</th><th className="num">Orders</th><th className="num">Del%</th><th className="num">RTO%</th></tr></thead>
                      <tbody>
                        {d.codPrepaid.map(r => (
                          <tr key={r.payment_type}>
                            <td>{r.payment_type}</td>
                            <td className="num">{nf(r.total)}</td>
                            <td className="num" style={{ color: '#1a7a46' }}>{pct(r.delivered, r.total)}</td>
                            <td className="num" style={{ color: '#c0392b' }}>{pct(r.rto, r.total)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}
              </div>

              <div className="ofd-div" />

              {/* ── Section 2: Returns ── */}
              <div className="ofd-sec">
                <div className="ofd-sec-title">Returns</div>
                <div className="ofd-funnel">
                  <Pill label="Requested" value={rf.requested} total={0} className="grey" />
                  <Pill label="Picked Up" value={rf.picked_up} total={rf.requested} className="intx" />
                  <Pill label="Refunded" value={rf.refund_processed} total={rf.requested} className="del" />
                  <Pill label="Refund Initiated" value={rf.refund_initiated} total={rf.requested} className="grey" />
                </div>
                {d.returnReasons?.length > 0 && (
                  <>
                    <div style={{ marginTop: 14, marginBottom: 6, fontSize: 11, fontWeight: 700, color: '#76807b', letterSpacing: '.04em', textTransform: 'uppercase' }}>Top Return Reasons</div>
                    {d.returnReasons.slice(0, 10).map(r => <RBar key={r.reason} label={r.reason} cnt={r.cnt} max={rMax} />)}
                  </>
                )}
              </div>

              <div className="ofd-div" />

              {/* ── Section 3: Exchanges ── */}
              <div className="ofd-sec">
                <div className="ofd-sec-title">Exchanges</div>
                <div className="ofd-funnel">
                  <Pill label="Requested" value={ef.requested} total={0} className="grey" />
                  {d.exchangeReplacement && (
                    <>
                      <Pill label="Linked Orders" value={d.exchangeReplacement.linked_requests} total={ef.requested} className="intx" />
                      <Pill label="Replacement Del." value={d.exchangeReplacement.replacement_delivered} total={d.exchangeReplacement.linked_requests} className="del" />
                    </>
                  )}
                </div>
                {d.exchangeStatus?.length > 0 && (
                  <>
                    <div style={{ marginTop: 14, marginBottom: 6, fontSize: 11, fontWeight: 700, color: '#76807b', letterSpacing: '.04em', textTransform: 'uppercase' }}>Exchange Status Pipeline</div>
                    <table className="ofd-tbl">
                      <thead><tr><th>Status</th><th className="num">Count</th></tr></thead>
                      <tbody>
                        {d.exchangeStatus.map(r => (
                          <tr key={r.status}><td>{r.status}</td><td className="num">{nf(r.cnt)}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}
                {d.exchangeReasons?.length > 0 && (
                  <>
                    <div style={{ marginTop: 14, marginBottom: 6, fontSize: 11, fontWeight: 700, color: '#76807b', letterSpacing: '.04em', textTransform: 'uppercase' }}>Top Exchange Reasons</div>
                    {d.exchangeReasons.slice(0, 8).map(r => <RBar key={r.reason} label={r.reason} cnt={r.cnt} max={eMax} />)}
                  </>
                )}
              </div>

              <div className="ofd-div" />

              {/* ── Section 4: Customer Support ── */}
              <div className="ofd-sec">
                <div className="ofd-sec-title">Customer Support</div>
                <div className="ofd-krow">
                  <div className="ofd-kbox"><div className="kv">{nf(cs.total_interactions)}</div><div className="kk">Total Interactions</div></div>
                  <div className="ofd-kbox"><div className="kv">{mins(cs.avg_frt_min)}</div><div className="kk">Avg First Response</div></div>
                  <div className="ofd-kbox"><div className="kv">{hrs(cs.avg_resolution_hr)}</div><div className="kk">Avg Resolution Time</div></div>
                </div>
                {(cs.n_sla_met != null || cs.n_resolved != null) && (
                  <div className="ofd-krow">
                    <div className="ofd-kbox">
                      <div className="kv" style={{ color: '#1a7a46' }}>{pct(cs.n_resolved, cs.total_interactions)}</div>
                      <div className="kk">Resolved</div>
                    </div>
                    <div className="ofd-kbox">
                      <div className="kv" style={{ color: '#1a7a46' }}>{pct(cs.n_sla_met, (cs.n_sla_met || 0) + (cs.n_sla_breached || 0))}</div>
                      <div className="kk">SLA Met</div>
                    </div>
                    <div className="ofd-kbox">
                      <div className="kv" style={{ color: cs.n_escalated > 0 ? '#c0392b' : '#18221d' }}>{pct(cs.n_escalated, cs.total_interactions)}</div>
                      <div className="kk">Escalated</div>
                    </div>
                  </div>
                )}
                {d.csChannels?.length > 0 && (
                  <>
                    <div style={{ marginTop: 6, marginBottom: 6, fontSize: 11, fontWeight: 700, color: '#76807b', letterSpacing: '.04em', textTransform: 'uppercase' }}>By Channel</div>
                    <ChannelTable rows={d.csChannels} />
                  </>
                )}
                {d.csCategories?.length > 0 && (
                  <>
                    <div style={{ marginTop: 14, marginBottom: 6, fontSize: 11, fontWeight: 700, color: '#76807b', letterSpacing: '.04em', textTransform: 'uppercase' }}>Top Issues</div>
                    {d.csCategories.slice(0, 10).map(r => <RBar key={r.category} label={r.category} cnt={r.cnt} max={csMax} />)}
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </aside>
    </>
  )
}
