// A product's hourly sales (today vs yesterday, from the d2c_hourly payload) and its stock (Inventory Health's
// inv-data-7d.json, read only when the drawer opens, through the shared data cache). Modal on desktop, sheet on phones.
import { useEffect, useState } from 'react'
import { ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { C, fmt, fmtN } from '../../../utils.js'
import { loadDataFile } from '../../../dataCache.js'
import { hourLabel, hourRange, shortDate, istHour } from './hourlyModel.js'
import { Delta } from './ui.jsx'
import { GOOD, AMBER, BAD } from './theme.js'

const STATUS_COLOR = { Critical: BAD, Low: AMBER, Sufficient: GOOD, Excess: '#2563EB' }
const CSS = `
.hpd-ov{position:fixed;inset:0;background:rgba(15,25,20,.45);z-index:1200;display:flex;align-items:center;justify-content:center;padding:24px}
.hpd{background:var(--card,#fff);color:var(--t1,#16211D);border-radius:18px;width:min(760px,100%);max-height:88vh;overflow:auto;box-shadow:0 20px 60px rgba(0,0,0,.3);font-size:13px}
.hpd *{box-sizing:border-box}
.hpd .hd{display:flex;justify-content:space-between;gap:12px;padding:18px 20px 8px;position:sticky;top:0;background:var(--card,#fff);z-index:1}
.hpd h3{margin:0;font-size:16px;line-height:1.3}
.hpd .x{font:inherit;font-size:16px;border:0;background:var(--hov,#F2F6F4);border-radius:10px;width:34px;height:34px;cursor:pointer;color:var(--t1,#16211D);flex:none}
.hpd .bd{padding:4px 20px 20px;display:flex;flex-direction:column;gap:14px}
.hpd .sts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.hpd .sts div{background:var(--hov,#F2F6F4);border-radius:12px;padding:9px 11px}
.hpd .sts .t{font-size:10.5px;font-weight:700;color:var(--t3,#72847E);text-transform:uppercase;letter-spacing:.05em}
.hpd .sts .v{font-size:16px;font-weight:700;margin-top:2px;font-variant-numeric:tabular-nums}
.hpd h4{margin:0 0 6px;font-size:13.5px}
.hpd table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
.hpd th{font-size:10.5px;font-weight:700;color:var(--t3,#72847E);text-transform:uppercase;letter-spacing:.05em;text-align:left;padding:0 8px 6px;border-bottom:1px solid var(--b1,#E2E9E6)}
.hpd td{padding:6px 8px;border-bottom:1px solid var(--b1,#E2E9E6)}
.hpd .r{text-align:right}
.hpd .m{color:var(--t3,#72847E);font-size:12px}
.hpd .lk{font:inherit;font-size:12.5px;font-weight:700;color:var(--acc,#1F6F5C);background:none;border:0;padding:0;cursor:pointer}
.hpd .dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px}
@media (max-width:1023px){.hpd-ov{align-items:flex-end;padding:0}.hpd{border-radius:18px 18px 0 0;max-height:90vh;width:100%}.hpd .sts{grid-template-columns:repeat(3,minmax(0,1fr))}}
`

function useStock(sku) {
  const [st, setSt] = useState({ loading: true, row: null, error: null, asOf: null })
  useEffect(() => {
    let live = true
    loadDataFile('/inv-data-7d.json')
      .then(d => {
        if (!live) return
        const key = String(sku).trim().toLowerCase()
        const row = (d?.skus || []).find(s => String(s.sku).trim().toLowerCase() === key) || null
        setSt({ loading: false, row, error: d ? null : 'not available', asOf: d?.lastSnapshotUpdated || d?.asOf || null })
      })
      .catch(e => { if (live) setSt({ loading: false, row: null, error: String(e.message || e), asOf: null }) })
    return () => { live = false }
  }, [sku])
  return st
}

export default function ProductDrawer({ product: p, data, onClose, onOpenInventory }) {
  const stock = useStock(p.sku)
  useEffect(() => {
    const k = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  const last = data.isToday ? istHour(data.cutoff) : 23
  const rows = Array.from({ length: 24 }, (_, h) => ({
    hour: h, label: hourLabel(h),
    v: p.hours && h <= last ? p.hours.v[h] : null, u: p.hours ? p.hours.u[h] : 0,
    pv: p.hours ? p.hours.pv[h] : 0, pu: p.hours ? p.hours.pu[h] : 0,
  }))
  const pn = data.isToday ? 'Yesterday' : shortDate(data.prevDate)
  const s = stock.row
  return (
    <div className="hpd-ov" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <style>{CSS}</style>
      <div className="hpd" role="dialog" aria-modal="true" aria-label={`${p.title}: hourly sales and stock`}>
        <div className="hd">
          <div><h3>{p.title}</h3><div className="m" style={{ fontFamily: 'var(--mono,monospace)' }}>{p.sku}</div></div>
          <button type="button" className="x" aria-label="Close" autoFocus onClick={onClose}>✕</button>
        </div>
        <div className="bd">
          <div className="sts">
            <div><div className="t">Value {data.isToday ? 'today' : ''}</div><div className="v">{fmt(p.value)} <Delta cur={p.value} prev={p.prevValue} /></div></div>
            <div><div className="t">Units</div><div className="v">{fmtN(p.units)} <span className="m">vs {fmtN(p.prevUnits)}</span></div></div>
            <div><div className="t">Orders</div><div className="v">{fmtN(p.orders)}</div></div>
          </div>
          <div>
            <h4>Hourly sales <span className="m" style={{ fontWeight: 500 }}>· bars {data.isToday ? 'today' : shortDate(data.date)}, line {pn.toLowerCase()}</span></h4>
            {p.hours ? (
              <div style={{ width: '100%', height: 190 }}>
                <ResponsiveContainer>
                  <ComposedChart data={rows} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke={C.border} strokeDasharray="3 3" />
                    <XAxis dataKey="label" tick={{ fontSize: 10.5, fill: C.t3 }} interval={0} tickFormatter={(v, i) => (i % 3 === 0 ? v : '')} tickLine={false} axisLine={{ stroke: C.border2 }} />
                    <YAxis tickFormatter={v => (v ? fmt(v).replace('₹', '') : '0')} tick={{ fontSize: 10.5, fill: C.t3 }} width={44} tickLine={false} axisLine={false} />
                    <Tooltip formatter={(v, k) => [fmt(v), k === 'v' ? (data.isToday ? 'Today' : shortDate(data.date)) : pn]} labelFormatter={(l, pl) => (pl?.[0] ? hourRange(pl[0].payload.hour) : l)} />
                    <Bar dataKey="v" fill={C.acc} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
                    <Line dataKey="pv" stroke={C.t3} strokeDasharray="4 3" strokeWidth={1.5} dot={false} isAnimationActive={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            ) : <div className="m">Hourly detail is kept for today's top 25 products only.</div>}
          </div>
          <div>
            <h4>Stock <span className="m" style={{ fontWeight: 500 }}>· from Inventory Health{stock.asOf ? `, ${String(stock.asOf).slice(0, 10)}` : ''}</span></h4>
            {stock.loading ? <div className="m">Loading stock…</div>
              : !s ? <div className="m">{stock.error ? `Stock could not be loaded (${stock.error}).` : 'This SKU is not in the Inventory Health snapshot.'}</div>
              : <>
                <div className="sts" style={{ marginBottom: 10 }}>
                  <div><div className="t">Total stock</div><div className="v">{fmtN(s.totalInvt)}</div></div>
                  <div><div className="t">Days of inventory</div><div className="v">{s.doi ?? '—'}</div></div>
                  <div><div className="t">Status</div><div className="v" style={{ color: STATUS_COLOR[s.stockStatus] || C.t1 }}>{s.stockStatus || '—'}</div></div>
                </div>
                {s.locations?.length > 0 && (
                  <table>
                    <thead><tr><th>Location</th><th className="r">Stock</th><th className="r">Avg sale / day</th><th className="r">DOI</th><th>Status</th></tr></thead>
                    <tbody>{[...s.locations].sort((a, b) => b.totalInvt - a.totalInvt).map(l => (
                      <tr key={l.location}><td><b>{l.location}</b></td><td className="r">{fmtN(l.totalInvt)}</td><td className="r">{fmtN(l.avgSale)}</td><td className="r">{l.doi ?? '—'}</td>
                        <td><i className="dot" style={{ background: STATUS_COLOR[l.stockStatus] || C.t3 }} />{l.stockStatus}</td></tr>
                    ))}</tbody>
                  </table>
                )}
              </>}
            <div style={{ marginTop: 10 }}><button type="button" className="lk" onClick={onOpenInventory}>Open Inventory Health →</button></div>
          </div>
        </div>
      </div>
    </div>
  )
}
