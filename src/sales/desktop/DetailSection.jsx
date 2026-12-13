import { useMemo, useState } from 'react'
import { fmt, fmtN } from '../../overview/desktop/money.js'
import { isWeekend } from '../../overview/desktop/salesTrendData.js'
import { fmtDateRangeHuman } from '../../responsive/format.js'
import { heatTable } from './overallV2Data.js'
import { Seg } from './ui.jsx'

const CSS = `
.dt .hm{max-height:560px;overflow:auto;scrollbar-width:thin}
.dt .hm table{table-layout:auto}.dt .hm th{position:sticky;top:0;z-index:2;text-align:right;padding:0 8px 10px}.dt .hm th:first-child{text-align:left;left:0;z-index:3}
.dt .hm td{text-align:right;padding:9px 8px;white-space:nowrap;font-size:12.5px}.dt .hm td:first-child{text-align:left;position:sticky;left:0;background:#fff;font-weight:600;z-index:1}
.dt .hm th.we{color:#1f5a3d}.dt .hm td.tot,.dt .hm th.tot{font-weight:700;border-left:1px solid #e6ebe8}
.dt .hm tr.sum td{font-weight:700;border-top:1px solid #d6e3db;position:sticky;bottom:0;background:#f6f8f7}
.dt .ls{display:flex;align-items:center;gap:6px}.dt .ls img{width:20px;height:20px;border-radius:5px;object-fit:contain}
.dt select.inp{font-weight:600}
`
const shade = t => `rgba(31,90,61,${0.07 + 0.43 * t})`

export default function DetailSection({ data, logos = {}, renderMatrix }) {
  const [mode, setMode] = useState('net')
  const [group, setGroup] = useState('daily')
  const t = useMemo(() => heatTable({ dailyArr: data.dailyArr, chMap: data.chMap, mode, group }), [data, mode, group])
  const f = mode === 'units' ? v => fmtN(Math.round(v)) : v => fmt(v)
  const head = c => group === 'daily' ? fmtDateRangeHuman(c.key, c.key, { withYear: false }) : group === 'weekly' ? `Wk ${fmtDateRangeHuman(c.key, c.key, { withYear: false })}` : c.key
  return (
    <>
      <h2 className="qh">The detail <span className="s">full tables for checking and export</span></h2>
      <section className="card dt" aria-label="Revenue by channel, day by day">
        <style>{CSS}</style>
        <div className="ct"><div><h3>Revenue by channel, day by day</h3><span className="s">darker = bigger day for that channel</span></div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <Seg label="Measure" value={mode} onChange={setMode} options={[['net', 'Net'], ['gross', 'Gross'], ['units', 'Units']]} />
            <select className="inp" aria-label="Group by" value={group} onChange={e => setGroup(e.target.value)}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option></select>
          </div>
        </div>
        <div className="hm scr">
          <table>
            <thead><tr><th>Channel</th>{t.cols.map(c => <th key={c.key} className={group === 'daily' && isWeekend(c.key) ? 'we' : ''}>{head(c)}</th>)}<th className="tot">Total</th></tr></thead>
            <tbody>
              {t.rows.map(r => {
                const mx = Math.max(1, ...r.cells)
                return <tr key={r.key}><td><span className="ls">{logos[r.key] && <img src={logos[r.key]} alt="" />}{r.name}</span></td>{r.cells.map((v, i) => <td key={i} style={{ background: v > 0 ? shade(v / mx) : undefined }}>{v > 0 ? f(v) : '—'}</td>)}<td className="tot">{f(r.total)}</td></tr>
              })}
              <tr className="sum"><td>Total</td>{t.totals.map((v, i) => <td key={i}>{f(v)}</td>)}<td className="tot">{f(t.grand)}</td></tr>
            </tbody>
          </table>
        </div>
        {mode === 'net' && <p className="foot">Net per day is each channel's gross for the day × that channel's net ÷ gross for the range, so the row adds up to the Net column of the Channels table.</p>}
      </section>
      {renderMatrix && <section className="card" aria-label="Category revenue matrix" style={{ overflow: 'hidden' }}>{renderMatrix()}</section>}
    </>
  )
}
