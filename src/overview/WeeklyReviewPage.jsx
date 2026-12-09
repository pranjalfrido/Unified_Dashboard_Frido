import { useEffect, useMemo, useRef, useState } from 'react'
import { C, fmt, fmtN } from '../utils.js'
import { loadDataFile } from '../dataCache.js'
import targets from './weeklyReviewTargets.json'
import {
  todayIST, reviewWeek, weekOf, addDays, rangeLabel, monthName, daysInMonth, paceCalc, statusVs, growth,
  buildDaily, weekFigures, availableWeeks, buildAdsDaily, weekSpend, buildExcDaily, weekExc, overviewRoas, PNL_CHANNELS, REVENUE_ONLY_CHANNELS, QUICK_COM,
} from './weeklyReviewLib.js'

// Weekly review (PR 1): header, hero, month target, scorecard, Sales & profit, Marketing & customers.
// Reads only the static data files already served from the CDN (cached on the device); runs no query.
// Anything that needs a per-week pre-built file (net revenue, CM2, repeat %, YoY, matured RTO / returns,
// support) shows "-" with "coming soon" instead of a number.

const FILES = { cur: '/sales-data.json', last: '/sales-data-lastmonth.json', ads: '/ads-data.json' }
const STATUS = { on: { t: 'On track', c: '#1E7B4F', bg: '#E3F3EA' }, watch: { t: 'Watch', c: '#9A6A00', bg: '#FFF1CC' }, off: { t: 'Off track', c: '#B3261E', bg: '#FBE3E1' } }
const SECTIONS = [['hero', 'This week'], ['target', 'Target'], ['score', 'Scorecard'], ['sales', 'Sales & profit'], ['mkt', 'Marketing & customers']]

const CSS = `
.wr{max-width:1180px;margin:0 auto;padding:16px 20px 48px;color:${'var(--t1,#16211D)'};font-family:var(--font)}
.wr *{box-sizing:border-box}
.wr-card{background:#fff;border:1px solid #E2E9E6;border-radius:14px;padding:16px 18px}
.wr-h2{font-size:15px;font-weight:700;margin:0 0 10px}
.wr-sec{margin-top:22px;scroll-margin-top:12px}
.wr-muted{color:#72847E}
.wr-soon{font-size:10px;font-weight:600;color:#72847E;background:#EEF2F0;border-radius:999px;padding:2px 7px;white-space:nowrap}
.wr-head{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px}
.wr-arrow{border:1px solid #CBD8D3;background:#fff;border-radius:8px;width:30px;height:30px;cursor:pointer;font-size:16px;line-height:1}
.wr-arrow:disabled{opacity:.35;cursor:default}
.wr-chip{border:1px solid #CBD8D3;background:#fff;border-radius:999px;padding:4px 11px;font-size:12px;cursor:pointer;color:#42544E;white-space:nowrap}
.wr-chips{display:flex;gap:6px;overflow-x:auto;max-width:100%}
.wr-hero{display:grid;grid-template-columns:1.2fr 1fr;gap:16px;margin-top:14px}
.wr-big{font-size:34px;font-weight:700;letter-spacing:-.5px}
.wr-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:12px}
.wr-stat b{display:block;font-size:16px}.wr-stat span{font-size:11px;color:#72847E}
.wr-tiles{display:grid;grid-template-columns:repeat(7,1fr);gap:10px}
.wr-tile{border:1px solid #E2E9E6;border-radius:12px;padding:12px;background:#fff;min-height:104px}
.wr-tile.off{background:#F6F8F7;color:#72847E}
.wr-pill{display:inline-block;font-size:10px;font-weight:700;border-radius:999px;padding:2px 8px}
.wr-two{display:grid;grid-template-columns:1.6fr 1fr;gap:16px}
.wr-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:14px}
.wr-mk{display:grid;grid-template-columns:repeat(2,1fr);gap:16px}
.wr table{width:100%;border-collapse:collapse;font-size:13px}
.wr th{text-align:left;font-size:11px;color:#72847E;font-weight:600;padding:6px 8px;border-bottom:1px solid #E2E9E6}
.wr td{padding:7px 8px;border-bottom:1px solid #EEF2F0}
.wr .r{text-align:right}
.wr-bar{height:10px;border-radius:6px;background:#E6F2EE;position:relative;overflow:visible}
.wr-bar i{display:block;height:100%;border-radius:6px;background:#1F6F5C}
.wr-bar u{position:absolute;top:-4px;width:2px;height:18px;background:#16211D}
.wr-data{display:flex;flex-wrap:wrap;gap:8px 18px;font-size:12px}
@media (max-width:760px){
 .wr{padding:12px 12px 40px}
 .wr-hero,.wr-two,.wr-mk{grid-template-columns:1fr}
 .wr-tiles{grid-template-columns:repeat(2,1fr)}
 .wr-stats,.wr-kpis{grid-template-columns:repeat(2,1fr)}
 .wr-big{font-size:28px}
 .wr table{font-size:12px}.wr th,.wr td{padding:6px 4px}
}`

const Soon = () => <span className="wr-soon">coming soon</span>
const Dash = () => <span className="wr-muted">{'—'}</span>
const pc = (v, d = 1) => (v == null ? null : `${(v * 100).toFixed(d)}%`)
function Delta({ v }) {
  if (v == null) return <span className="wr-muted">{'—'}</span>
  return <span style={{ color: v >= 0 ? '#1E7B4F' : '#B3261E', fontWeight: 600 }}>{v >= 0 ? '▲' : '▼'} {Math.abs(v * 100).toFixed(1)}%</span>
}
const StatusPill = ({ s }) => (s ? <span className="wr-pill" style={{ color: STATUS[s].c, background: STATUS[s].bg }}>{STATUS[s].t}</span> : null)
// A value, or "-" + "coming soon" when it has no clean source yet.
const Val = ({ v, soon }) => (v != null ? v : <span><Dash /> {soon !== false && <Soon />}</span>)

export default function WeeklyReviewPage() {
  const [files, setFiles] = useState({ cur: null, last: null, ads: null })
  const [err, setErr] = useState(false)
  const [mondaySel, setMondaySel] = useState(null)
  const root = useRef(null)

  useEffect(() => {
    let live = true
    for (const [k, url] of Object.entries(FILES)) {
      const ok = j => !!j && (k === 'ads' ? !!j.ads : !!j.dailyArr)
      loadDataFile(url, { accept: ok, onFresh: j => { if (live && ok(j)) setFiles(f => ({ ...f, [k]: j })) } })
        .then(j => { if (live && ok(j)) setFiles(f => ({ ...f, [k]: j })) })
        .catch(() => { if (live) setErr(true) })
    }
    return () => { live = false }
  }, [])

  const today = todayIST()
  const daily = useMemo(() => buildDaily([files.cur, files.last]), [files.cur, files.last])
  const adsDaily = useMemo(() => buildAdsDaily(files.ads), [files.ads])
  const excDaily = useMemo(() => buildExcDaily(files.ads), [files.ads])
  const latest = reviewWeek(today)
  const weeks = useMemo(() => availableWeeks(daily, latest.monday), [daily, latest.monday])
  const wk = weeks.find(w => w.monday === mondaySel) || weeks[weeks.length - 1] || null
  const idx = wk ? weeks.findIndex(w => w.monday === wk.monday) : -1
  const loaded = !!(files.cur && files.last)

  const jump = id => root.current?.querySelector(`#wr-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  if (!loaded || !wk) {
    return (
      <div className="wr" ref={root}><style>{CSS}</style>
        <h1 style={{ fontSize: 20, margin: 0 }}>Weekly review</h1>
        <p className="wr-muted" style={{ marginTop: 12 }}>
          {err ? 'The data files could not be loaded. Please refresh.' : loaded ? `No complete week is available in the data files yet (looking for ${rangeLabel(latest.monday, latest.sunday)}).` : 'Loading the weekly numbers…'}
        </p>
      </div>
    )
  }

  const F = weekFigures(daily, wk)
  const prevWk = weekOf(addDays(wk.monday, -7))
  const P = weekFigures(daily, prevWk)
  const avg4 = (() => { const v = [1, 2, 3, 4].map(n => weekFigures(daily, weekOf(addDays(wk.monday, -7 * n))).gross); return v.every(x => x != null) ? v.reduce((a, b) => a + b, 0) / 4 : null })()
  const wow = growth(F.gross, P.gross)
  const vs4 = growth(F.gross, avg4)

  // Month target: month of the selected week's Sunday, month-to-date through that Sunday.
  const monthKey = wk.sunday.slice(0, 7)
  const monthStart = `${monthKey}-01`
  const dim = daysInMonth(monthStart)
  const dayNo = Number(wk.sunday.slice(8, 10))
  const mtdDays = Array.from({ length: dayNo }, (_, i) => addDays(monthStart, i))
  const mtd = mtdDays.every(d => daily.total[d] != null) ? mtdDays.reduce((s, d) => s + daily.total[d], 0) : null
  const target = targets.monthlyRevenue?.[monthKey] || null
  const pace = paceCalc(mtd, dayNo, dim, target)

  // Marketing
  const sp = weekSpend(adsDaily, wk)
  const spPrev = weekSpend(adsDaily, prevWk)
  const exc = weekExc(excDaily, wk)
  const excPrev = weekExc(excDaily, prevWk)
  const roas = sp ? overviewRoas(exc, sp.total) : null
  const roasPrev = spPrev ? overviewRoas(excPrev, spPrev.total) : null
  const plat = (label, keys, chs) => {
    if (!sp || !exc) return { label, spend: null, roas: null }
    const spend = keys.reduce((s, k) => s + (sp.by[k] || 0), 0)
    const rev = chs.reduce((s, k) => s + (exc[k] || 0), 0)
    return { label, spend, roas: spend > 0 ? rev / spend : null }
  }
  const platforms = [
    plat('Meta + Google', ['Meta', 'Google'], ['Shopify']),
    plat('Amazon', ['Amazon'], ['Amazon']),
    plat('Flipkart', ['Flipkart'], ['Flipkart']),
    plat('Quick-com + others', QUICK_COM, QUICK_COM),
    plat('Myntra', ['Myntra'], ['Myntra']),
  ]

  const st = {
    revenue: pace?.target ? statusVs(pace.pace, pace.target) : null,
    marketing: statusVs(roas, targets.roasMin),
  }

  const pnlRows = PNL_CHANNELS.map(c => ({ ...c, rev: F.channels[c.key] ?? null, prev: P.channels[c.key] ?? null }))
  const roRows = REVENUE_ONLY_CHANNELS.map(c => ({ ...c, rev: F.channels[c.key] ?? null, prev: P.channels[c.key] ?? null }))
  const pnlTotal = pnlRows.every(r => r.rev != null) ? pnlRows.reduce((s, r) => s + r.rev, 0) : null
  const pnlTotalPrev = pnlRows.every(r => r.prev != null) ? pnlRows.reduce((s, r) => s + r.prev, 0) : null

  // 8-week trend: the selected week and the seven before it.
  const trend = Array.from({ length: 8 }, (_, i) => { const w = weekOf(addDays(wk.monday, -7 * (7 - i))); return { w, gross: weekFigures(daily, w).gross } })
  const tMax = Math.max(1, ...trend.map(t => t.gross || 0))

  const dataAsOf = d => (d ? String(d).slice(0, 10) : null)
  const status = [
    ['Sales', dataAsOf(files.cur.asOf || files.cur.mtdEnd), 'ok'],
    ['Ads', dataAsOf(files.ads?.asOf || files.ads?.rollingEnd), files.ads ? 'ok' : 'wait'],
    ['P&L · COGS', null, 'soon'], ['Inventory', null, 'soon'], ['Logistics', null, 'soon'], ['Support', null, 'soon'],
  ]

  return (
    <div className="wr" ref={root}>
      <style>{CSS}</style>

      {/* Header */}
      <div className="wr-head">
        <h1 style={{ fontSize: 20, margin: 0 }}>Weekly review</h1>
        <button className="wr-arrow" aria-label="Previous week" disabled={idx <= 0} onClick={() => setMondaySel(weeks[idx - 1].monday)}>{'‹'}</button>
        <div style={{ fontWeight: 600 }}>Week {wk.week} {'·'} {rangeLabel(wk.monday, wk.sunday)}</div>
        <button className="wr-arrow" aria-label="Next week" disabled={idx >= weeks.length - 1} onClick={() => setMondaySel(weeks[idx + 1].monday)}>{'›'}</button>
        <span className="wr-pill" style={{ color: '#1E7B4F', background: '#E3F3EA' }}>data fresh</span>
      </div>
      <div className="wr-chips" style={{ marginTop: 10 }}>
        <span className="wr-muted" style={{ fontSize: 12, alignSelf: 'center' }}>Jump to</span>
        {SECTIONS.map(([id, l]) => <button key={id} className="wr-chip" onClick={() => jump(id)}>{l}</button>)}
      </div>

      {/* Hero */}
      <div className="wr-hero wr-sec" id="wr-hero">
        <div className="wr-card">
          <div className="wr-muted" style={{ fontSize: 12 }}>Gross revenue {'·'} week {wk.week}</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
            <div className="wr-big">{fmt(F.gross)}</div><Delta v={wow} /> <span className="wr-muted" style={{ fontSize: 12 }}>vs last week</span>
          </div>
          <div className="wr-stats">
            <div className="wr-stat"><b><Val v={F.orders != null ? fmtN(F.orders) : null} soon={false} /></b><span>Orders</span></div>
            <div className="wr-stat"><b><Val v={F.aov != null ? fmt(F.aov) : null} soon={false} /></b><span>AOV</span></div>
            <div className="wr-stat"><b><Delta v={vs4} /></b><span>vs 4-week average</span></div>
            <div className="wr-stat"><b><Dash /> <Soon /></b><span>vs same week last year</span></div>
            <div className="wr-stat"><b><Dash /> <Soon /></b><span>RTO % (matured)</span></div>
            <div className="wr-stat"><b><Dash /> <Soon /></b><span>Returns % (matured)</span></div>
          </div>
        </div>
        <div className="wr-card" style={{ minHeight: 120 }} aria-label="Summary space" />
      </div>

      {/* December target */}
      <div className="wr-sec" id="wr-target">
        <div className="wr-card">
          <div className="wr-h2">{monthName(monthStart)} target</div>
          {pace?.target ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                <div><b style={{ fontSize: 20 }}>{fmt(pace.mtd)}</b> <span className="wr-muted">of {fmt(pace.target)} {'·'} {pace.daysPassed} of {pace.daysInMo} days</span></div>
                <div className="wr-muted" style={{ fontSize: 12 }}>Expected by today {fmt(pace.expectedByToday)}</div>
              </div>
              <div className="wr-bar" style={{ margin: '12px 0' }}><i style={{ width: `${Math.min(100, pace.mtdPct * 100)}%` }} /><u style={{ left: `${Math.min(100, (pace.daysPassed / pace.daysInMo) * 100)}%` }} /></div>
              <div style={{ fontSize: 13 }}>On pace for <b>{fmt(pace.pace)}</b> ({(pace.pacePct * 100).toFixed(0)}%) {st.revenue && <StatusPill s={st.revenue} />}</div>
              <div style={{ fontSize: 13, marginTop: 4 }}>
                {pace.needPerDay != null ? <>Need <b>{fmt(pace.needPerDay)}/day</b> for the remaining {pace.remainingDays} days (now {fmt(pace.nowPerDay)}/day)</> : 'Month complete'}
              </div>
            </>
          ) : pace ? <div className="wr-muted" style={{ fontSize: 13 }}>No target set for {monthName(monthStart)}. Month to date {fmt(pace.mtd)}, on pace for {fmt(pace.pace)}.</div>
            : <div className="wr-muted" style={{ fontSize: 13 }}>Month-to-date revenue is not available yet.</div>}
        </div>
      </div>

      {/* Scorecard */}
      <div className="wr-sec" id="wr-score">
        <div className="wr-h2">Scorecard</div>
        <div className="wr-tiles">
          {[
            { n: 'Revenue', v: pace?.target ? `${(pace.pacePct * 100).toFixed(0)}% of pace` : fmt(F.gross), sub: pace?.target ? `target ${fmt(pace.target)}` : 'no target', s: st.revenue },
            { n: 'Profit', soon: true, sub: 'CM2 %' },
            { n: 'Marketing', v: roas != null ? `${roas.toFixed(1)}x` : null, sub: targets.roasMin ? `ROAS, target ≥ ${targets.roasMin}x` : 'ROAS', s: st.marketing },
            { n: 'Supply', soon: true, off: true }, { n: 'Fulfilment', soon: true, off: true }, { n: 'Logistics', soon: true, off: true },
            { n: 'Customers', soon: true, sub: 'repeat revenue %' },
          ].map(t => (
            <div key={t.n} className={`wr-tile${t.off ? ' off' : ''}`}>
              <div style={{ fontSize: 12, fontWeight: 600, display: 'flex', justifyContent: 'space-between', gap: 4 }}>{t.n}{t.s && <StatusPill s={t.s} />}</div>
              <div style={{ fontSize: 20, fontWeight: 700, margin: '8px 0 2px' }}>{t.soon || t.v == null ? <Dash /> : t.v}</div>
              <div className="wr-muted" style={{ fontSize: 11 }}>{t.soon ? <Soon /> : t.sub}</div>
              {t.soon && t.sub && !t.off && <div className="wr-muted" style={{ fontSize: 11, marginTop: 4 }}>{t.sub}</div>}
            </div>
          ))}
        </div>
      </div>

      {/* Sales & profit */}
      <div className="wr-sec" id="wr-sales">
        <div className="wr-h2">Sales & profit</div>
        <div className="wr-two">
          <div className="wr-card" style={{ overflowX: 'auto' }}>
            <table>
              <thead><tr><th>Channel</th><th className="r">Revenue</th><th className="r">Share</th><th className="r">vs last wk</th><th className="r">CM2</th></tr></thead>
              <tbody>
                {pnlRows.map(r => (
                  <tr key={r.key}><td>{r.label}</td><td className="r">{r.rev != null ? fmt(r.rev) : <Dash />}</td>
                    <td className="r">{r.rev != null && F.gross > 0 ? pc(r.rev / F.gross) : <Dash />}</td>
                    <td className="r"><Delta v={growth(r.rev, r.prev)} /></td>
                    <td className="r"><span className="wr-soon">soon</span></td></tr>
                ))}
                <tr style={{ fontWeight: 700 }}><td>7-channel total</td><td className="r">{pnlTotal != null ? fmt(pnlTotal) : <Dash />}</td>
                  <td className="r">{pnlTotal != null && F.gross > 0 ? pc(pnlTotal / F.gross) : <Dash />}</td>
                  <td className="r"><Delta v={growth(pnlTotal, pnlTotalPrev)} /></td><td className="r"><span className="wr-soon">soon</span></td></tr>
                <tr><td colSpan={5} style={{ background: '#F6F8F7', fontSize: 11, color: '#72847E', fontWeight: 600 }}>P&L not ready yet {'·'} revenue only</td></tr>
                {roRows.map(r => (
                  <tr key={r.key}><td>{r.label}</td><td className="r">{r.rev != null ? fmt(r.rev) : <Dash />}</td>
                    <td className="r">{r.rev != null && F.gross > 0 ? pc(r.rev / F.gross) : <Dash />}</td>
                    <td className="r"><Delta v={growth(r.rev, r.prev)} /></td><td className="r"><Dash /></td></tr>
                ))}
              </tbody>
            </table>
            <div className="wr-muted" style={{ fontSize: 11, marginTop: 8 }}>CM2 (contribution margin after marketing) is shown for the 7 channels with a complete P&L once the weekly profit file is built. <Soon /></div>
          </div>
          <div className="wr-card">
            <div className="wr-h2">Last 8 weeks {'·'} gross revenue</div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 150 }}>
              {trend.map(t => (
                <div key={t.w.monday} style={{ flex: 1, textAlign: 'center', fontSize: 10 }} title={`W${t.w.week}: ${fmt(t.gross)}`}>
                  <div style={{ height: `${((t.gross || 0) / tMax) * 120}px`, background: t.w.monday === wk.monday ? '#1F6F5C' : '#A8D5C8', borderRadius: 4, minHeight: 2 }} />
                  <div className="wr-muted" style={{ marginTop: 4 }}>W{t.w.week}</div>
                </div>
              ))}
            </div>
            <div className="wr-muted" style={{ fontSize: 11, marginTop: 8 }}>D2C CM2 % line <Soon /></div>
          </div>
        </div>
        <div className="wr-kpis">
          <div className="wr-card"><div className="wr-muted" style={{ fontSize: 11 }}>Net revenue</div><b><Dash /> <Soon /></b></div>
          <div className="wr-card"><div className="wr-muted" style={{ fontSize: 11 }}>Orders</div><b><Val v={F.orders != null ? fmtN(F.orders) : null} soon={false} /></b> <Delta v={growth(F.orders, P.orders)} /></div>
          <div className="wr-card"><div className="wr-muted" style={{ fontSize: 11 }}>Discount % of gross</div><b><Dash /> <Soon /></b></div>
          <div className="wr-card"><div className="wr-muted" style={{ fontSize: 11 }}>Returns % (matured)</div><b><Dash /> <Soon /></b></div>
        </div>
      </div>

      {/* Marketing & customers */}
      <div className="wr-sec" id="wr-mkt">
        <div className="wr-h2">Marketing & customers</div>
        <div className="wr-mk">
          <div className="wr-card">
            <div className="wr-stats" style={{ gridTemplateColumns: 'repeat(3,1fr)', marginTop: 0 }}>
              <div className="wr-stat"><b><Val v={sp ? fmt(sp.total) : null} soon={false} /></b><span>Ad spend</span></div>
              <div className="wr-stat"><b><Val v={roas != null ? `${roas.toFixed(1)}x` : null} soon={false} /></b><span>ROAS (sales ex-GST {'÷'} ad spend)</span></div>
              <div className="wr-stat"><b><Dash /> <Soon /></b><span>CAC</span></div>
            </div>
            <div className="wr-muted" style={{ fontSize: 11, margin: '6px 0' }}>{sp && spPrev ? <>Last week: spend {fmt(spPrev.total)}, ROAS {roasPrev != null ? `${roasPrev.toFixed(1)}x` : '—'}</> : null}</div>
            <table>
              <thead><tr><th>Platform</th><th className="r">Spend</th><th className="r">ROAS</th></tr></thead>
              <tbody>{platforms.map(p => <tr key={p.label}><td>{p.label}</td><td className="r">{p.spend != null ? fmt(p.spend) : <Dash />}</td><td className="r">{p.roas != null ? `${p.roas.toFixed(1)}x` : <Dash />}</td></tr>)}</tbody>
            </table>
          </div>
          <div className="wr-card">
            <div className="wr-stats" style={{ gridTemplateColumns: 'repeat(2,1fr)', marginTop: 0 }}>
              {['Repeat revenue %', 'Repeat customers %', 'New customers', 'Returns (CIR)', 'Contacts per 100 orders', 'WhatsApp first reply', 'Call abandonment'].map(l => (
                <div className="wr-stat" key={l}><b><Dash /> <Soon /></b><span>{l}</span></div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Data status */}
      <div className="wr-sec">
        <div className="wr-card wr-data">
          <b>Data status</b>
          {status.map(([n, d, s]) => <span key={n} className={s === 'ok' ? '' : 'wr-muted'}>{n}: {s === 'ok' ? (d ? `as of ${d}` : 'ok') : s === 'soon' ? 'coming soon' : 'waiting'}</span>)}
          {targets._note && <span className="wr-muted">Targets are examples</span>}
        </div>
      </div>
    </div>
  )
}
