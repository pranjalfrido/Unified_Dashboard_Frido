import { useEffect, useRef, useState } from 'react'
import { Seg } from '../../shell/Seg.jsx'
import { rsTotalCol } from '../../shell/rupees.js'
import { fmtN } from '../../overview/desktop/money.js'
import { CT2_CSS, Delta } from '../../overview/desktop/ChannelsTable.jsx'
import { pctChange } from '../../responsive/format.js'
import Info, { INFO_CSS } from '../../overview/desktop/InfoTip.jsx'

const CSS = `
.et2 .nm b{font-weight:600;overflow:hidden;text-overflow:ellipsis}
.et2 .ty{color:#76807b;font-size:12px}
/* z-index above the body rows' first cells, which the shared sticky-first-column rule (index.css, data-stk) lifts to 2 */
.et2 tr.tot td{position:sticky;bottom:0;background:#f6f8f7;font-weight:700;border-top:1px solid #d6e3db;z-index:3}.et2 tr.tot td:first-child{z-index:5}
.et2 tr.um td{color:#76807b;font-size:12.5px;background:#fbfcfb}.et2 tr.um .ph{background:#eef1ef;color:#76807b}
.et2 .empty{padding:18px 4px;color:#76807b;font-size:13px}
`
// The table under the headline on a channel tab: D2C sub-channels, Amazon accounts, Offline sub-channels, EBO stores, others' categories.
// rows: [{ key, name, type?, value, net?, prev?, orders?, units?, returnPct? }]. status(returnPct) → 'good'|'warn'|'bad'|null.
export default function EntityTable({ title, rows, hasType: wantType = false, returnLabel = 'Return %', returnTip = '', netTip = '', netLabel = '', recon = null, status, sub = '', note = '', partialLabel = 'partial', emptyNote = '' }) {
  const ref = useRef(null)
  const [w, setW] = useState(1000)
  const [mode, setMode] = useState('gross')
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(([e]) => setW(e.contentRect.width)); ro.observe(el); return () => ro.disconnect() }, [])
  const hasType = wantType && w >= 760
  const canNet = rows.length > 0 && rows.every(r => r.net != null)
  const net = canNet && mode === 'net'
  const val = r => (net ? r.net : r.value)
  const sorted = rows.slice().sort((a, b) => (a.muted ? 1 : 0) - (b.muted ? 1 : 0) || val(b) - val(a))
  const reconNet = recon && canNet ? recon.net : 0
  const total = sorted.reduce((s, r) => s + val(r), 0) + (net ? reconNet : 0)
  const hasOrders = sorted.some(r => r.orders != null), hasNet = sorted.some(r => r.net != null), hasRet = sorted.some(r => r.returnPct != null)
  const cols = { orders: hasOrders && w >= 640, aov: hasOrders && w >= 760, net: hasNet && w >= 700 }
  // A total is only shown when every row has the value. Orders / AOV with some rows missing (Amazon: Vendor Central has no orders) show the rows that have them, marked.
  const full = k => sorted.every(r => r[k] != null)
  const withO = sorted.filter(r => r.orders != null), partialO = withO.length > 0 && withO.length < sorted.length
  const totGross = sorted.reduce((s, r) => s + r.value, 0)
  // 'vs prev' column: only when at least one row has a previous-period figure (no column of dashes). Total: the whole table's change, only when every row has one.
  const hasPrev = sorted.some(r => r.prev != null && r.prev > 0)
  const allPrev = hasPrev && sorted.every(r => r.prev != null && r.prev > 0)
  const totPrev = allPrev ? sorted.reduce((s, r) => s + r.prev, 0) : null
  // Total row Return % = revenue-weighted (sum of each row's returns ÷ sum of their revenue), over the rows that have a figure.
  const retRows = sorted.filter(r => r.returnPct != null)
  const retW = retRows.reduce((s, r) => s + r.value, 0)
  const totRet = retW > 0 ? retRows.reduce((s, r) => s + r.returnPct * r.value, 0) / retW : null
  const partialR = retRows.length > 0 && retRows.length < sorted.length
  const totNet = sorted.reduce((s, r) => s + (r.net || 0), 0) + reconNet, totOrders = withO.reduce((s, r) => s + r.orders, 0), totOrdVal = withO.reduce((s, r) => s + r.value, 0)
  // totals in Cr / L / K, one unit per column (revenue column; the other-basis column)
  const fV = rsTotalCol([...sorted.map(val), total, net ? recon?.net : null]), fN = rsTotalCol([...sorted.map(r => (r.net != null ? (net ? r.value : r.net) : null)), net ? null : recon?.net, net ? totGross : totNet])
  return (
    <section className="ct2 et2" aria-label={title} ref={ref} style={{ margin: 0 }}>
      <style>{CT2_CSS}{INFO_CSS}{CSS}</style>
      <div className="ct2-h"><h3>{title}{!hasPrev && sorted.length > 0 && <> <Info text={`Previous period not available for ${title.toLowerCase()} yet`} label={`About the change column of ${title}`} /></>}<span>{sorted.length} {sorted.length === 1 ? 'row' : 'rows'}{sub ? ` · ${sub}` : ''}</span></h3>{canNet && <div className="r"><Seg as="div" label="Revenue basis" value={net ? 'net' : 'gross'} onChange={setMode} options={[['gross', 'Gross'], ['net', 'Net']]} /></div>}</div>
      {emptyNote ? <div className="empty">{emptyNote}</div> : sorted.length === 0 ? <div className="empty">Nothing sold here in this range.</div> : (
        <div className="ct2sc">
          <table>
            <colgroup><col style={{ width: hasType ? '29%' : '31%' }} />{hasType && <col style={{ width: '12%' }} />}<col style={{ width: '13%' }} /><col />{hasPrev && <col style={{ width: '10%' }} />}{cols.orders && <col style={{ width: '9%' }} />}{cols.aov && <col style={{ width: '9%' }} />}{cols.net && <col style={{ width: '12%' }} />}{hasRet && <col style={{ width: returnTip ? '16%' : '11%' }} />}</colgroup>
            <thead><tr><th>{title.replace(/s$/, '')}</th>{hasType && <th>Type</th>}<th className="r">{net ? 'Net revenue' : 'Revenue'}</th><th>Share</th>{hasPrev && <th className="r">vs prev</th>}{cols.orders && <th className="r">Orders</th>}{cols.aov && <th className="r">AOV</th>}{cols.net && <th className="r">{net ? 'Gross rev' : netLabel || 'Net rev'}{!net && netTip && <> <Info text={netTip} label={`About ${netLabel || 'Net rev'}`} /></>}</th>}{hasRet && <th className="r">{returnLabel}{returnTip && <> <Info text={returnTip} label={`About ${returnLabel}`} /></>}</th>}</tr></thead>
            <tbody>
              {sorted.map(r => {
                const share = total > 0 ? val(r) / total * 100 : 0
                const st = status ? status(r.returnPct) : null
                return (
                  <tr key={r.key} className={r.muted ? 'um' : undefined}>
                    <td title={r.name}><span className="nm"><i className="dt" aria-hidden="true" /><b>{r.name}</b></span></td>
                    {hasType && <td className="ty">{r.type}</td>}
                    <td className="r"><b>{fV(val(r))}</b></td>
                    <td><span className="sh"><span className="b"><i style={{ width: `${Math.min(100, share)}%` }} /></span><span>{share.toFixed(1)}%</span></span></td>
                    {hasPrev && <td className="r">{r.prev != null && r.prev > 0 ? <Delta value={pctChange(r.value, r.prev)} /> : <span className="m" title="No previous-period figure for this row">—</span>}</td>}
                    {cols.orders && <td className="r">{r.orders != null ? fmtN(r.orders) : <span className="m">—</span>}</td>}
                    {cols.aov && <td className="r">{r.orders > 0 ? `₹${Math.round(r.value / r.orders).toLocaleString('en-IN')}` : <span className="m">—</span>}</td>}
                    {cols.net && <td className="r">{r.net != null ? fN(net ? r.value : r.net) : <span className="m">—</span>}</td>}
                    {hasRet && <td className="r">{r.returnPct == null ? <span className="m">—</span> : st ? <span className={`pl ${st}`}>{r.returnPct.toFixed(1)}%</span> : `${r.returnPct.toFixed(1)}%`}</td>}
                  </tr>
                )
              })}
              {recon && canNet && (
                <tr className="um" title={recon.tip}>
                  <td title={recon.name}><span className="nm"><i className="dt" aria-hidden="true" /><b>{recon.name}</b></span></td>{hasType && <td />}
                  <td className="r">{net ? fV(recon.net) : <span className="m">—</span>}</td><td><span className="sh"><span className="b"><i style={{ width: 0 }} /></span><span>{net && total > 0 ? (recon.net / total * 100).toFixed(1) : '—'}{net ? '%' : ''}</span></span></td>
                  {hasPrev && <td className="r"><span className="m">—</span></td>}{cols.orders && <td className="r"><span className="m">—</span></td>}{cols.aov && <td className="r"><span className="m">—</span></td>}
                  {cols.net && <td className="r">{net ? <span className="m">—</span> : fN(recon.net)}</td>}{hasRet && <td className="r"><span className="m">—</span></td>}
                </tr>
              )}
              <tr className="tot">
                <td>Total</td>{hasType && <td />}<td className="r">{fV(total)}</td><td><span className="sh"><span className="b" /><span>100%</span></span></td>{hasPrev && <td className="r">{totPrev > 0 ? <Delta value={pctChange(totGross, totPrev)} /> : <span className="m" title="Not every row has a previous-period figure">—</span>}</td>}
                {cols.orders && <td className="r">{hasOrders ? fmtN(totOrders) : '—'}{partialO && <div className="m" style={{ fontWeight: 500, fontSize: 11, lineHeight: 1.2 }}>{partialLabel}</div>}</td>}{cols.aov && <td className="r">{totOrders > 0 ? `₹${Math.round((partialO ? totOrdVal : totGross) / totOrders).toLocaleString('en-IN')}` : '—'}{partialO && <div className="m" style={{ fontWeight: 500, fontSize: 11, lineHeight: 1.2 }}>{partialLabel}</div>}</td>}{cols.net && <td className="r">{full('net') ? fN(net ? totGross : totNet) : <span className="m">—</span>}</td>}{hasRet && <td className="r">{totRet == null ? <span className="m">—</span> : <>{`${totRet.toFixed(1)}%`}{partialR && <div className="m" style={{ fontWeight: 500, fontSize: 11, lineHeight: 1.2 }} title="Revenue-weighted over the rows that have a return figure">rows with data</div>}</>}</td>}
              </tr>
            </tbody>
          </table>
        </div>
      )}
      {note && <div className="ct2-note">{note}</div>}
    </section>
  )
}
