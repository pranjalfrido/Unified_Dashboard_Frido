import { useEffect, useMemo, useRef, useState } from 'react'
import { fmt, fmtN } from '../../overview/desktop/money.js'
import { isWeekend } from '../../overview/desktop/salesTrendData.js'
import { fmtDateRangeHuman } from '../../responsive/format.js'
import { heatTable } from './overallV2Data.js'
import { catHeatTable } from './channelView.js'
import { Seg } from './ui.jsx'
import SectionHeading from '../../shell/SectionHeading.jsx'

const CSS = `
.dt .hm{max-height:480px;overflow:auto;scrollbar-width:thin}
.dt .hm table{table-layout:auto}.dt .hm th{position:sticky;top:0;z-index:2;text-align:right;padding:0 8px 10px}.dt .hm th:first-child{text-align:left;left:0;z-index:3}
.dt .hm td{text-align:right;padding:9px 8px;white-space:nowrap;font-size:12.5px}.dt .hm td:first-child{text-align:left;position:sticky;left:0;background:#fff;font-weight:600;z-index:1}
.dt .hm th.we{color:#1f5a3d}.dt .hm td.tot,.dt .hm th.tot{font-weight:700;border-left:1px solid #e6ebe8}
.dt .hm tr.sum td{font-weight:700;border-top:1px solid #d6e3db;position:sticky;bottom:0;background:#f6f8f7}
.dt .tg{display:inline-block;width:14px;border:0;background:none;padding:0;cursor:pointer;color:#4a5550;font-size:13px;text-align:left}.dt .sub td:first-child{font-weight:500;padding-left:26px}
.dt .ls{display:flex;align-items:center;gap:6px}.dt .ls img{width:20px;height:20px;border-radius:5px;object-fit:contain}
.dt select.inp{font-weight:600}
`
const shade = t => `rgba(31,90,61,${0.07 + 0.43 * t})`

// cat (opt-in, channel tabs): { fetch(): Promise<subCatDateMap>, ratio, extra } — the heat table is by category and loads when it scrolls into view.
// extra (opt-in): another card rendered after the matrix (D2C / EBO return reasons).
export default function DetailSection({ data, logos = {}, renderMatrix, cat = null, extra = null }) {
  const [mode, setMode] = useState('net')
  const [group, setGroup] = useState('daily')
  const [cdAll, setCd] = useState({ key: null, state: 'idle', map: null })
  const holder = useRef(null)
  const [open, setOpen] = useState({})
  const catKey = cat?.key
  const cd = cdAll.key === catKey ? cdAll : { state: 'idle', map: null }
  useEffect(() => {
    if (!cat) return
    const el = holder.current
    let off = false, started = false
    const go = () => { if (started) return; started = true; setCd({ key: catKey, state: 'loading', map: null }); cat.fetch().then(map => { if (!off) setCd({ key: catKey, state: 'ok', map }) }).catch(() => { if (!off) setCd({ key: catKey, state: 'fail', map: null }) }) }
    if (!el || typeof IntersectionObserver === 'undefined') { const h = setTimeout(go, 0); return () => { off = true; clearTimeout(h) } }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); go() } }, { rootMargin: '300px' })
    io.observe(el)
    return () => { off = true; io.disconnect() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catKey])
  const t = useMemo(() => cat
    ? catHeatTable({ subCatDateMap: cd.map || {}, dates: (data.dailyArr || []).map(d => d.date), mode, group, ratio: cat.ratio ?? 1 })
    : heatTable({ dailyArr: data.dailyArr, chMap: data.chMap, mode, group }), [data, mode, group, cat, cd.map])
  const f = mode === 'units' ? v => fmtN(Math.round(v)) : v => fmt(v)
  const head = c => group === 'daily' ? fmtDateRangeHuman(c.key, c.key, { withYear: false }) : group === 'weekly' ? `Wk ${fmtDateRangeHuman(c.key, c.key, { withYear: false })}` : c.key
  return (
    <>
      <SectionHeading title="Detail tables" note="full tables for checking and export" />
      <section className="card dt" aria-label={cat ? 'Revenue by category, day by day' : 'Revenue by channel, day by day'} ref={holder}>
        <style>{CSS}</style>
        <div className="ct"><div><h3>{cat ? 'Revenue by category, day by day' : 'Revenue by channel, day by day'}</h3><span className="s">darker = bigger day for that {cat ? 'category' : 'channel'}</span></div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <Seg label="Measure" value={mode} onChange={setMode} options={[['net', 'Net'], ['gross', 'Gross'], ['units', 'Units']]} />
            <select className="inp" aria-label="Group by" value={group} onChange={e => setGroup(e.target.value)}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option></select>
          </div>
        </div>
        {cat && cd.state !== 'ok' && <div style={{ padding: '18px 4px', color: cd.state === 'fail' ? '#c0392b' : '#76807b', fontSize: 13 }}>{cd.state === 'fail' ? 'The day-by-day categories could not be loaded. Try again in a moment.' : 'Loading the day-by-day categories…'}</div>}
        <div className="hm scr" style={cat && cd.state !== 'ok' ? { display: 'none' } : undefined}>
          <table>
            <thead><tr><th>{cat ? 'Category' : 'Channel'}</th>{t.cols.map(c => <th key={c.key} className={group === 'daily' && isWeekend(c.key) ? 'we' : ''}>{head(c)}</th>)}<th className="tot">Total</th></tr></thead>
            <tbody>
              {t.rows.flatMap(r => {
                const rowEl = (x, cls, label) => { const mx = Math.max(1, ...x.cells); return <tr key={x.key} className={cls}><td>{label}</td>{x.cells.map((v, i) => <td key={i} style={{ background: v > 0 ? shade(v / mx) : undefined }}>{v > 0 ? f(v) : '—'}</td>)}<td className="tot">{f(x.total)}</td></tr> }
                const can = cat && r.subs && r.subs.length > 0, isOpen = can && open[r.key]
                const lab = <span className="ls">{can ? <button type="button" className="tg" aria-expanded={!!isOpen} aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${r.name}`} onClick={() => setOpen(o => ({ ...o, [r.key]: !o[r.key] }))}>{isOpen ? '▾' : '▸'}</button> : null}{logos[r.key] && <img src={logos[r.key]} alt="" />}{r.name}</span>
                return [rowEl(r, '', lab), ...(isOpen ? r.subs.map(sx => rowEl(sx, 'sub', sx.name)) : [])]
              })}
              <tr className="sum"><td>Total</td>{t.totals.map((v, i) => <td key={i}>{f(v)}</td>)}<td className="tot">{f(t.grand)}</td></tr>
            </tbody>
          </table>
        </div>
        {mode === 'net' && <p className="foot">Net per day is each channel's gross for the day × that channel's net ÷ gross for the range, so the row adds up to the Net column of the Channels table.</p>}
      </section>
      {renderMatrix && <section className="card" aria-label="Category revenue matrix" style={{ overflow: 'hidden' }}>{renderMatrix()}</section>}
      {extra}
    </>
  )
}
