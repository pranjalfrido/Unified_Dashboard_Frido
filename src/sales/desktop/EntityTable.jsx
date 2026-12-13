import { useEffect, useRef, useState } from 'react'
import { fmt, fmtN } from '../../overview/desktop/money.js'
import { CT2_CSS, Delta } from '../../overview/desktop/ChannelsTable.jsx'
import { pctChange } from '../../responsive/format.js'

const CSS = `
.et2 .nm b{font-weight:600;overflow:hidden;text-overflow:ellipsis}
.et2 .ty{color:#76807b;font-size:12px}
.et2 tr.tot td{position:sticky;bottom:0;background:#f6f8f7;font-weight:700;border-top:1px solid #d6e3db;z-index:1}
.et2 tr.um td{color:#76807b;font-size:12.5px;background:#fbfcfb}.et2 tr.um .ph{background:#eef1ef;color:#76807b}
.et2 .empty{padding:18px 4px;color:#76807b;font-size:13px}
`
// The table under the headline on a channel tab: D2C sub-channels, Amazon accounts, Offline sub-channels, EBO stores, others' categories.
// rows: [{ key, name, type?, value, net?, prev?, orders?, units?, returnPct? }]. status(returnPct) → 'good'|'warn'|'bad'|null.
export default function EntityTable({ title, rows, hasType: wantType = false, returnLabel = 'Return %', status, sub = '', note = '', partialLabel = 'partial' }) {
  const ref = useRef(null)
  const [w, setW] = useState(1000)
  const [mode, setMode] = useState('gross')
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(([e]) => setW(e.contentRect.width)); ro.observe(el); return () => ro.disconnect() }, [])
  const hasType = wantType && w >= 760
  const canNet = rows.length > 0 && rows.every(r => r.net != null)
  const net = canNet && mode === 'net'
  const val = r => (net ? r.net : r.value)
  const sorted = rows.slice().sort((a, b) => (a.muted ? 1 : 0) - (b.muted ? 1 : 0) || val(b) - val(a))
  const total = sorted.reduce((s, r) => s + val(r), 0)
  const hasOrders = sorted.some(r => r.orders != null), hasNet = sorted.some(r => r.net != null), hasRet = sorted.some(r => r.returnPct != null)
  const cols = { orders: hasOrders && w >= 640, aov: hasOrders && w >= 760, net: hasNet && w >= 700 }
  // A total is only shown when every row has the value. Orders / AOV with some rows missing (Amazon: Vendor Central has no orders) show the rows that have them, marked.
  const full = k => sorted.every(r => r[k] != null)
  const withO = sorted.filter(r => r.orders != null), partialO = withO.length > 0 && withO.length < sorted.length
  const totGross = sorted.reduce((s, r) => s + r.value, 0)
  const totNet = sorted.reduce((s, r) => s + (r.net || 0), 0), totOrders = withO.reduce((s, r) => s + r.orders, 0), totOrdVal = withO.reduce((s, r) => s + r.value, 0)
  return (
    <section className="ct2 et2" aria-label={title} ref={ref} style={{ margin: 0 }}>
      <style>{CT2_CSS}{CSS}</style>
      <div className="ct2-h"><h3>{title}<span>{sorted.length} {sorted.length === 1 ? 'row' : 'rows'}{sub ? ` · ${sub}` : ''}</span></h3>{canNet && <div className="r"><div className="ct2-seg" role="group" aria-label="Revenue basis"><button type="button" aria-pressed={!net} onClick={() => setMode('gross')}>Gross</button><button type="button" aria-pressed={net} onClick={() => setMode('net')}>Net</button></div></div>}</div>
      {sorted.length === 0 ? <div className="empty">Nothing sold here in this range.</div> : (
        <div className="ct2sc">
          <table>
            <colgroup><col style={{ width: hasType ? '24%' : '26%' }} />{hasType && <col style={{ width: '12%' }} />}<col style={{ width: '13%' }} /><col /><col style={{ width: '10%' }} />{cols.orders && <col style={{ width: '9%' }} />}{cols.aov && <col style={{ width: '9%' }} />}{cols.net && <col style={{ width: '12%' }} />}{hasRet && <col style={{ width: '11%' }} />}</colgroup>
            <thead><tr><th>{title.replace(/s$/, '')}</th>{hasType && <th>Type</th>}<th className="r">{net ? 'Net revenue' : 'Revenue'}</th><th>Share</th><th className="r">vs prev</th>{cols.orders && <th className="r">Orders</th>}{cols.aov && <th className="r">AOV</th>}{cols.net && <th className="r">{net ? 'Gross rev' : 'Net rev'}</th>}{hasRet && <th className="r">{returnLabel}</th>}</tr></thead>
            <tbody>
              {sorted.map(r => {
                const share = total > 0 ? val(r) / total * 100 : 0
                const st = status ? status(r.returnPct) : null
                return (
                  <tr key={r.key} className={r.muted ? 'um' : undefined}>
                    <td title={r.name}><span className="nm"><span className="ph">{(r.name || '?').slice(0, 2).toUpperCase()}</span><b>{r.name}</b></span></td>
                    {hasType && <td className="ty">{r.type}</td>}
                    <td className="r"><b>{fmt(val(r))}</b></td>
                    <td><span className="sh"><span className="b"><i style={{ width: `${Math.min(100, share)}%` }} /></span><span>{share.toFixed(1)}%</span></span></td>
                    <td className="r">{r.prev != null && r.prev > 0 ? <Delta value={pctChange(r.value, r.prev)} /> : <span className="m" title="No previous-period figure for this row">—</span>}</td>
                    {cols.orders && <td className="r">{r.orders != null ? fmtN(r.orders) : <span className="m">—</span>}</td>}
                    {cols.aov && <td className="r">{r.orders > 0 ? `₹${Math.round(r.value / r.orders).toLocaleString('en-IN')}` : <span className="m">—</span>}</td>}
                    {cols.net && <td className="r">{r.net != null ? fmt(net ? r.value : r.net) : <span className="m">—</span>}</td>}
                    {hasRet && <td className="r">{r.returnPct == null ? <span className="m">—</span> : st ? <span className={`pl ${st}`}>{r.returnPct.toFixed(1)}%</span> : `${r.returnPct.toFixed(1)}%`}</td>}
                  </tr>
                )
              })}
              <tr className="tot">
                <td>Total</td>{hasType && <td />}<td className="r">{fmt(total)}</td><td><span className="sh"><span className="b" /><span>100%</span></span></td><td className="r"><span className="m">—</span></td>
                {cols.orders && <td className="r">{hasOrders ? fmtN(totOrders) : '—'}{partialO && <span className="m" style={{ fontWeight: 500, fontSize: 11, marginLeft: 4 }}>{partialLabel}</span>}</td>}{cols.aov && <td className="r">{totOrders > 0 ? `₹${Math.round((partialO ? totOrdVal : totGross) / totOrders).toLocaleString('en-IN')}` : '—'}{partialO && <span className="m" style={{ fontWeight: 500, fontSize: 11, marginLeft: 4 }}>{partialLabel}</span>}</td>}{cols.net && <td className="r">{full('net') ? fmt(net ? totGross : totNet) : <span className="m">—</span>}</td>}{hasRet && <td />}
              </tr>
            </tbody>
          </table>
        </div>
      )}
      {note && <div className="ct2-note">{note}</div>}
    </section>
  )
}
