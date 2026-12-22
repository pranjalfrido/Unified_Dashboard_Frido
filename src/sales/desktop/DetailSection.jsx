import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useViewAll } from '../../shell/useViewAll.js'
import { fmt, fmtN } from '../../overview/desktop/money.js'
import { isWeekend } from '../../overview/desktop/salesTrendData.js'
import { fmtDateRangeHuman } from '../../responsive/format.js'
import { heatTable } from './overallV2Data.js'
import { DETAIL_TABLE_CSS } from '../../shell/detailTableCss.js'
import ExportButton from '../../shell/ExportButton.jsx'
import { exportFileName } from '../../shell/exportTable.js'
import { catHeatTable } from './channelView.js'
import { Seg } from './ui.jsx'
import { CardState } from '../../shell/Skeleton.jsx'
import SectionHeading from '../../shell/SectionHeading.jsx'

const CSS = DETAIL_TABLE_CSS + `
.dt .dtx .tg{display:inline-block;width:14px;border:0;background:none;padding:0;cursor:pointer;color:#4a5550;font-size:13px;text-align:left;flex:none}
.dt .ls{display:flex;align-items:center;gap:6px;min-width:0}.dt .ls img{width:20px;height:20px;border-radius:5px;object-fit:contain;flex:none}.dt .ls span.nm{overflow:hidden;text-overflow:ellipsis}
.dt .dtx th.we{color:#1f5a3d}
.dt select.inp{font-weight:600}
.dt .dtx.dtx-cap{max-height:none;overflow-y:visible}
.dt .dtx.dtx-cap th{position:static}
.dtm-ov{position:fixed;inset:0;z-index:1000;background:rgba(24,34,29,.42);display:flex;align-items:center;justify-content:center;padding:24px;border:none;box-shadow:none}
.dtm{background:#fff;border-radius:16px;box-shadow:0 18px 60px rgba(24,34,29,.28);width:min(1300px,96vw);height:min(84vh,780px);display:flex;flex-direction:column;overflow:hidden;padding:16px 20px;font-family:var(--font,inherit)}
.dtm-h{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:10px}
.dtm-h h3{margin:0;font-size:16px;font-weight:700}.dtm-h .n{color:#76807b;font-weight:600;font-size:13px}.dtm-h .s{font-size:12px;color:#76807b}
.dtm .dtx{flex:1;min-height:0;max-height:none}
`
// cat (opt-in, channel tabs): { fetch(): Promise<subCatDateMap>, ratio, extra } — the heat table is by category and loads when it scrolls into view.
// extra (opt-in): another card rendered after the matrix (D2C / EBO return reasons).
export default function DetailSection({ data, logos = {}, renderMatrix, cat = null, extra = null }) {
  const [mode, setMode] = useState('net')
  const [group, setGroup] = useState('daily')
  const [cdAll, setCd] = useState({ key: null, state: 'idle', map: null })
  const holder = useRef(null)
  const [tries, setTry] = useState(0)   // Try again on the failed day-by-day categories card
  const [open, setOpen] = useState({})
  const va = useViewAll()
  const TOP = 10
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
  }, [catKey, tries])
  const t = useMemo(() => cat
    ? catHeatTable({ subCatDateMap: cd.map || {}, dates: (data.dailyArr || []).map(d => d.date), mode, group, ratio: cat.ratio ?? 1 })
    : heatTable({ dailyArr: data.dailyArr, chMap: data.chMap, mode, group }), [data, mode, group, cat, cd.map])
  const f = mode === 'units' ? v => fmtN(Math.round(v)) : v => fmt(v)
  const head = c => group === 'daily' ? fmtDateRangeHuman(c.key, c.key, { withYear: false }) : group === 'weekly' ? `Wk ${fmtDateRangeHuman(c.key, c.key, { withYear: false })}` : c.key
  const capped = t.rows.length > 12   // up to 12 rows (all channels) show whole; longer lists show the top 10 and View all
  const first = cat ? 'Category' : 'Channel'
  const unit = mode === 'units' ? v => Math.round(v) : v => Math.round(v)
  // Export = exactly the rows on screen (expanded categories included), numbers as plain values.
  const getExport = () => {
    const rows = []
    t.rows.forEach(r => {
      rows.push([r.name, ...r.cells.map(unit), unit(r.total)])
      if (cat && r.subs && r.subs.length && open[r.key]) r.subs.forEach(sx => rows.push([`${r.name} › ${sx.name}`, ...sx.cells.map(unit), unit(sx.total)]))
    })
    rows.push(['Total', ...t.totals.map(unit), unit(t.grand)])
    return { headers: [first, ...t.cols.map(head), 'Total'], rows }
  }
  const dates = (data.dailyArr || []).map(d => d.date)
  const fileName = () => exportFileName(cat ? 'sales_revenue_by_category' : 'sales_revenue_by_channel', [mode, group, dates.length ? `${dates[0]}_to_${dates[dates.length - 1]}` : ''])
  const matrix = (limit, card = false) => (
          <div className={card ? 'dtx scr dtx-cap' : 'dtx scr'} style={cat && cd.state !== 'ok' ? { display: 'none' } : undefined}>
            <table>
              <thead><tr><th>{first}</th>{t.cols.map(c => <th key={c.key} className={group === 'daily' && isWeekend(c.key) ? 'we' : ''}>{head(c)}</th>)}<th className="tot">Total</th></tr></thead>
              <tbody>
                {(limit ? t.rows.slice(0, limit) : t.rows).flatMap(r => {
                  const rowEl = (x, cls, label) => <tr key={x.key} className={cls}><td title={x.name}>{label}</td>{x.cells.map((v, i) => <td key={i}>{v > 0 ? f(v) : <span className="mut">—</span>}</td>)}<td className="tot">{f(x.total)}</td></tr>
                  const can = cat && r.subs && r.subs.length > 0, isOpen = can && open[r.key]
                  const lab = <span className="ls">{can ? <button type="button" className="tg" aria-expanded={!!isOpen} aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${r.name}`} onClick={() => setOpen(o => ({ ...o, [r.key]: !o[r.key] }))}>{isOpen ? '▾' : '▸'}</button> : null}{logos[r.key] && <img src={logos[r.key]} alt="" />}<span className="nm">{r.name}</span></span>
                  return [rowEl(r, '', lab), ...(isOpen ? r.subs.map(sx => rowEl(sx, 'sub', sx.name)) : [])]
                })}
                <tr className="sum"><td title="Total">Total</td>{t.totals.map((v, i) => <td key={i}>{f(v)}</td>)}<td className="tot">{f(t.grand)}</td></tr>
              </tbody>
            </table>
          </div>
  )
  return (
    <>
      <SectionHeading title="Detail tables" note="full tables for checking and export" />
      <section className="card dt" aria-label={cat ? 'Revenue by category, day by day' : 'Revenue by channel, day by day'} ref={holder}>
        <style>{CSS}</style>
        <div className="ct"><div><h3>{cat ? 'Revenue by category, day by day' : 'Revenue by channel, day by day'}</h3><span className="s">{mode === 'units' ? 'Units' : mode === 'gross' ? 'Gross revenue' : 'Net revenue'} · {group}</span></div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <Seg label="Measure" value={mode} onChange={setMode} options={[['net', 'Net'], ['gross', 'Gross'], ['units', 'Units']]} />
            <select className="inp" aria-label="Group by" value={group} onChange={e => setGroup(e.target.value)}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option></select>
            <ExportButton get={getExport} fileName={fileName} sheet={cat ? 'By category' : 'By channel'} disabled={cat && cd.state !== 'ok'} />
          </div>
        </div>
        {cat && cd.state !== 'ok' && <CardState loading={cd.state !== 'fail'} error={cd.state === 'fail' ? true : null} retry={() => setTry(n => n + 1)} shape="table" height={200} label="Loading the day-by-day categories" keepHeight={false} />}
        {matrix(capped ? TOP : 0, true)}
        {capped && (cd.state === 'ok' || !cat) && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 4px 0', fontSize: 12, color: '#76807b' }}>
            <span>Top {TOP} of {t.rows.length} {cat ? 'categories' : 'channels'} · the Total row covers all of them</span>
            <button type="button" onClick={va.show} style={{ border: 'none', background: 'none', color: '#1f5a3d', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', fontFamily: 'var(--font)', padding: '2px 0' }}>View all {t.rows.length} →</button>
          </div>
        )}
        {va.open && createPortal(
          <div className="dt dtm-ov" onMouseDown={e => { if (e.target === e.currentTarget) va.close() }}>
            <style>{CSS}</style>
            <div className="dtm" role="dialog" aria-modal="true" aria-label="All rows">
              <div className="dtm-h"><div><h3>{cat ? 'Revenue by category, day by day' : 'Revenue by channel, day by day'}<span className="n"> · {t.rows.length}</span></h3><span className="s">{mode === 'units' ? 'Units' : mode === 'gross' ? 'Gross revenue' : 'Net revenue'} · {group}</span></div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><ExportButton get={getExport} fileName={fileName} sheet={cat ? 'By category' : 'By channel'} /><button type="button" className="inp" onClick={va.close} aria-label="Close" style={{ cursor: 'pointer' }}>✕</button></div></div>
              {matrix(0)}
            </div>
          </div>, document.body)}
        {mode === 'net' && <p className="foot">Net per day is each channel's gross for the day × that channel's net ÷ gross for the range, so the row adds up to the Net column of the Channels table.</p>}
      </section>
      {renderMatrix && <section className="card" aria-label="Category revenue matrix" style={{ overflow: 'hidden' }}>{renderMatrix()}</section>}
      {extra}
    </>
  )
}
