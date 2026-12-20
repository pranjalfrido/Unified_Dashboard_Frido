import { useMemo, useState } from 'react'
import { istTodayStr } from '../../shell/partialDay.js'
import { Chart } from '../../overview/desktop/SalesTrend.jsx'
import Info from '../../overview/desktop/InfoTip.jsx'
import { RATE_KEYS, returnsModel, reasonGroups } from './channelView.js'
import { Delta } from './ui.jsx'
import ViewAllModal from '../../shell/ViewAllModal.jsx'

const CSS = `
.rc .rt{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:0;margin-top:6px}
.rc .rtile{font:inherit;text-align:left;background:none;border:0;border-left:1px solid #e6ebe8;padding:2px 14px 12px 18px;cursor:pointer;position:relative;min-width:0;color:inherit}
.rc .rtile:first-child{border-left:0;padding-left:0}
.rc .rtile .l,.rc .rtile .v,.rc .rtile .f{display:block}.rc .rtile .l{font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:#76807b;white-space:nowrap}
.rc .rtile .v{font-size:clamp(20px,1.6vw,24px);font-weight:700;letter-spacing:-.02em;margin-top:4px;white-space:nowrap}
.rc .rtile .f{font-size:12px;color:#76807b;margin-top:6px;min-height:16px}
.rc .rtile[aria-pressed=true] .l{color:#1f5a3d}.rc .rtile[aria-pressed=true]:after{content:'';position:absolute;left:18px;bottom:0;width:34px;height:3px;border-radius:3px;background:#1f5a3d}.rc .rtile:first-child[aria-pressed=true]:after{left:0}
.rc .rtile.bad .v{color:#c0392b}.rc .rtile.warn .v{color:#9a6a12}
.rc .rg{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);gap:28px;margin-top:6px}@media (max-width:1180px){.rc .rg{grid-template-columns:minmax(0,1fr)}}
.rc .why{border-left:1px solid #eef1ef;padding-left:24px}@media (max-width:1180px){.rc .why{border-left:0;padding-left:0;border-top:1px solid #eef1ef;padding-top:14px}}
.rc .why h4{margin:0 0 8px;font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#42504a}
.rc .wr{display:grid;grid-template-columns:minmax(120px,220px) minmax(0,1fr) 56px 56px;gap:10px;align-items:center;padding:6px 0;font-size:13px}
.rc .wr .bar{height:8px;border-radius:5px;background:#eef1ef;position:relative}.rc .wr .bar i{position:absolute;left:0;top:0;bottom:0;background:#d0675b;border-radius:5px}
.rc .wr .n{color:#76807b;text-align:right;font-variant-numeric:tabular-nums}
.rc .lk2{font:inherit;font-size:12.5px;font-weight:600;color:#1f5a3d;background:none;border:0;cursor:pointer;padding:0}.rc .lk2:hover{text-decoration:underline}
`
const pct1 = v => (v == null ? '—' : `${v.toFixed(1)}%`)

// Returns card for D2C and EBO: the five rates (each charts daily; the Return % chart carries the channel's limit line)
// and "Why customers return". Numbers come from resolvedAgg (the same sums the Overview channel row uses).
export default function ReturnsCard({ data, id, ret, prevRet, reasons = [], onOpenAnalysis, d2cSub = null }) {
  const [sel, setSel] = useState('total')
  const rm = useMemo(() => returnsModel(data, id, { d2cSub }), [data, id, d2cSub])
  const why = useMemo(() => reasonGroups(reasons), [reasons])
  const [showAll, setShowAll] = useState(false)
  if (!rm) return null
  const lab = RATE_KEYS.find(([k]) => k === sel)?.[1] || 'Expected return %'
  const metric = { key: sel, label: lab, cur: r => r[sel], prev: () => null, fmt: pct1, axis: v => `${Math.round(v * 10) / 10}%` }
  const status = sel === 'total' ? ret?.status : null
  return (
    <section className="card rc" aria-label="Returns">
      <style>{CSS}</style>
      <div className="ct"><div><h3>Returns <Info label="What is in Expected return %?" text="Cancellations + RTO + customer returns as % of gross, for this channel. Last 15 days use each SKU's own 30-day rate, because returns take ~2 weeks to post. Same as the Expected return % in the headline and the Return % in the Channels table on the Overview. Exchange % is shown for reference and is not part of Return %." /></h3><span className="s">click a rate to chart it day by day</span></div>
        {onOpenAnalysis && <button type="button" className="lk2" onClick={onOpenAnalysis}>Open return analysis →</button>}
      </div>
      <div className="rg"><div style={{ minWidth: 0 }}>
      <div className="rt" role="group" aria-label="Click a rate to chart it">
        {RATE_KEYS.map(([k, l]) => {
          const st = k === 'total' ? ret?.status : null
          return (
            <button key={k} type="button" className={`rtile ${st === 'bad' ? 'bad' : st === 'warn' ? 'warn' : ''}`} aria-pressed={sel === k} onClick={() => setSel(k)}>
              <span className="l">{l}</span>
              <span className="v">{pct1(rm.tiles[k])}</span>
              <span className="f">{k === 'total' ? (<>{prevRet != null && ret?.value != null && <Delta value={ret.value - prevRet} unit="pts" lowerIsBetter />}{ret?.limit != null ? <span> limit {ret.limit}%</span> : null}</>) : ''}</span>
            </button>
          )
        })}
      </div>
      <div style={{ marginTop: 10, fontSize: 12, color: '#76807b' }}>Charting <b style={{ color: '#1f5a3d' }}>{lab}</b> by day{sel === 'total' && ret?.limit != null ? ` · red line = the ${ret.limit}% limit` : ''}</div>
      <Chart rows={rm.days} metric={metric} groupBy="daily" partialLast={rm.days.length > 1 && rm.days.at(-1)?.date === istTodayStr()} prevStart={null} height={200} shade={false} limit={sel === 'total' ? ret?.limit ?? null : null} />
      {status === 'bad' && <div style={{ fontSize: 11.5, color: '#c0392b', marginTop: 4 }}>Above the limit.</div>}
      </div>
      <div className="why">
        <h4>Why customers return{d2cSub ? <span style={{ fontWeight: 500, color: '#76807b', fontSize: 11.5 }}> · all of D2C (not split by sub-channel yet)</span> : null}</h4>
        {why.length === 0 ? <div className="empty">No return reasons were recorded for this channel in this range.</div> : (
          <>
            {why.slice(0, 6).map(w => (
              <div className="wr" key={w.name}><span title={w.name} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{w.name}</span><div className="bar"><i style={{ width: `${Math.max(2, w.share)}%` }} /></div><span className="n">{w.orders.toLocaleString('en-IN')}</span><span className="n">{w.share.toFixed(0)}%</span></div>
            ))}
            {why.length > 6 && <button type="button" className="lk2" onClick={() => setShowAll(true)}>{`Show all ${why.length} reasons`}</button>}
            {showAll && <ViewAllModal title="Why customers return" sub={`${why.length} reasons`} noun="reasons" rows={why} rowKey={w => w.name} columns={[{ key: 'name', label: 'Reason' }, { key: 'orders', label: 'Orders', num: true }, { key: 'share', label: 'Share', num: true, render: w => `${w.share.toFixed(1)}%`, text: w => w.share.toFixed(1) + '%' }]} defaultSort={{ key: 'orders', dir: -1 }} fileName="return_reasons" onClose={() => setShowAll(false)} />}
          </>
        )}
      </div></div>
    </section>
  )
}
