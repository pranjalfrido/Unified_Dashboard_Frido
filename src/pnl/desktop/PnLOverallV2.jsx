// New desktop layout, P&L "Overall": headline over the channels that run ads, the channel comparison table, where the profit
// comes from, and margin vs size. Every figure is a channel's own kpiSummary (the same one its tab shows); totals add only the
// channels that have the figure and the table says so.
import { useMemo, useState } from 'react'
import { useBoxSize } from '../../shell/useBoxSize.js'
import { fmt, fmtN } from '../../overview/desktop/money.js'
import { rsTotal, rsTotalCol } from '../../shell/rupees.js'
import ViewAllModal from '../../shell/ViewAllModal.jsx'
import { useViewAll } from '../../shell/useViewAll.js'
import { fmtDateRangeHuman } from '../../responsive/format.js'
import { prevRange } from '../../overview/usePrevPeriod.js'
import PnLHeadlineV2, { PnLBridgeV2 } from './PnLHeadlineV2.jsx'
import { SV2_CSS, Seg } from '../../sales/desktop/ui.jsx'
import { bridgeSteps, bridgeBars, overallRoom, comparisonTotals, pctChange, chartRowsOf } from './pnlV2Data.js'

const CSS = `
.pvo{display:flex;flex-direction:column;gap:16px}
.pvo .dottip{position:absolute;z-index:5;pointer-events:none;background:#17211c;color:#fff;border-radius:10px;padding:7px 11px;font-size:11px;white-space:nowrap;box-shadow:0 8px 20px rgba(0,0,0,.2);display:flex;flex-direction:column;gap:1px}.pvo .dottip b{font-size:12.5px}.pvo .dottip span{color:#b9c2bd}
.pvo .card{background:#fff;border:1px solid #e3e9e5;border-radius:18px;padding:18px 20px}
.pvo h3{margin:0 0 2px;font-size:15.5px;font-weight:700;color:#18221d}
.pvo .sub{font-size:12.5px;color:#76807b;margin-bottom:12px}
.pvo .note{display:flex;gap:10px;align-items:center;padding:10px 14px;border-radius:12px;background:#fff;border:1px solid #e3e9e5;font-size:13px;color:#4a5750}
.pvo .note b{font-size:11px;color:#b45309;border:1px solid #b45309;border-radius:999px;padding:1px 8px}
.pvo .wrap{overflow-x:auto;scrollbar-width:thin}
.pvo table{width:100%;border-collapse:separate;border-spacing:0;font-size:13px;font-variant-numeric:tabular-nums}
.pvo th{background:#f4f7f5;text-align:right;padding:9px 10px;font-size:11.5px;font-weight:700;color:#76807b;border-bottom:1px solid #e3e9e5;white-space:nowrap;z-index:1}
.pvo th:first-child,.pvo td:first-child{text-align:left}
.pvo td{padding:9px 10px;text-align:right;border-bottom:1px solid #eef2f0;white-space:nowrap}
.pvo td.nm{font-weight:600;color:#18221d}
.pvo td.na{color:#9aa3a0}
.pvo tr.tot td{background:#f4f7f5;font-weight:700;border-top:1px solid #e3e9e5}
.pvo tr.sep td{background:#fafbfa;font-size:11.5px;font-weight:700;color:#76807b;text-align:left;text-transform:uppercase;letter-spacing:.04em}
.pvo .neg{color:#c0392b}.pvo .chg{font-size:11px;font-weight:700;margin-left:6px}.pvo .up{color:#1f8a4c}.pvo .dn{color:#c0392b}
.pvo .bars{display:flex;flex-direction:column;gap:8px}
.pvo .pbr{display:grid;grid-template-columns:130px 1fr 150px;gap:12px;align-items:center;font-size:13px}
.pvo .pbr .tr{height:12px;background:#eef2f0;border-radius:6px;overflow:hidden}.pvo .pbr .fl{height:100%;background:#1f5a3d;border-radius:6px}
.pvo .pbr .fl.neg{background:#c0392b}
.pvo .two{display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:stretch}.pvo .two>.card{display:flex;flex-direction:column}.pvo .two .bars{flex:1 1 auto;justify-content:space-between;max-height:460px}.pvo .two svg{margin-top:auto;margin-bottom:auto}
@media (max-width:1280px){.pvo .two{grid-template-columns:1fr}}
.pvo .foot{font-size:12px;color:#76807b;margin-top:10px}
`

const f1 = v => (v == null ? null : `${v.toFixed(1)}%`)
// Why a channel's P&L net can differ from the Sales page (checked in the code, see PNL_P1_REPORT.md). Shown only when the gap is more than rounding.
const NET_REASON = {}
const NET_REASON_DEFAULT = 'The returns total that scales net revenue is read from the P&L detail data, which can be a little older or newer than the figure Sales uses.'
const NET_TOL = 100 // ₹; anything smaller is rounding
const Cell = ({ v, why, neg }) => (v == null ? <td className="na" title={why || 'Not available'}>—</td> : <td className={neg ? 'neg' : ''}>{v}</td>)

// entries: [{ id, label, gross, net, kpi, allocated, why:{gm,cm1,spend,cm2}, prevGross, prevNet, partial }]
export default function PnLOverallV2({ model }) {
  const { returnPct, entries, gross, net, units, orders, daily, prevDaily, prevGrossAll, prevSummary, startDate, endDate, cogs, onPickTab } = model
  const [mode, setMode] = useState('profit')
  const [dotBoxRef, dotBox] = useBoxSize({ w: 460, h: 270 }) // the scatter is drawn 1:1 in screen pixels (text stays 10.5–11.5 px at any card width)
  const SW = Math.max(300, dotBox.w), PX = SW - 70 // plot width; right edge = 46 + PX
  const chAll = useViewAll()
  const [dotTip, setDotTip] = useState(null) // floating hover detail of the margin-vs-size dots (never in the page flow)
  const prevReady = prevSummary?.status === 'ready'
  const pr = prevRange(startDate, endDate)
  const prevLabel = pr ? fmtDateRangeHuman(pr.start, pr.end, { withYear: false }) : 'last period'
  const curLabel = fmtDateRangeHuman(startDate, endDate)
  const tot = useMemo(() => comparisonTotals(entries), [entries])
  const loadingCogs = !!cogs?.loading
  const M = v => (loadingCogs ? '…' : v) // cost sheet still loading: gross, net and ad spend show at once, margins wait (never show the ASP estimate first)
  const room = useMemo(() => (loadingCogs ? { mode: 'none', channels: [] } : overallRoom(entries.filter(e => !e.allocated))), [entries, loadingCogs])
  // Table: every channel that has at least a gross margin (Myntra has GM but no CM1); the rest sit under "Not in the margin totals".
  const inTable = entries.filter(e => e.kpi?.gm != null || e.kpi?.cm1 != null)
  const without = entries.filter(e => e.kpi?.gm == null && e.kpi?.cm1 == null)
  const TOP = 10
  const sortedIn = useMemo(() => [...inTable].sort((a, b) => (b.gross || 0) - (a.gross || 0)), [inTable])
  // Totals in Cr / L / K, one unit per column (rows and the Total row together)
  const fG = rsTotalCol([...entries.map(e => e.gross), tot.gross, gross]), fN = rsTotalCol([...entries.map(e => e.net), tot.net, net])
  const fS = rsTotalCol([...entries.map(e => (e.allocated ? null : e.kpi?.spend)), tot.spend.value]), fC = rsTotalCol([...entries.map(e => e.kpi?.cm2), tot.cm2.value])
  const gcell = e => <>{fG(e.gross)}{e.prevGross > 0 && (() => { const c = pctChange(e.gross, e.prevGross); return c == null ? null : <span className={`chg ${c >= 0 ? 'up' : 'dn'}`} style={{ marginLeft: 6, fontSize: 11, fontWeight: 700, color: c >= 0 ? '#1f8a4c' : '#c0392b' }}>{c >= 0 ? '▲' : '▼'} {Math.abs(c).toFixed(1)}%</span> })()}</>
  const withCost = entries.filter(e => e.kpi?.cm1 != null) // charts below need CM1
  const chartRows = useMemo(() => {
    const rows = chartRowsOf({ daily, prevDaily: prevReady ? prevDaily : null, net })
    const pn = prevReady ? prevSummary.net : null, sumP = (prevReady && prevDaily ? prevDaily : []).reduce((s, d) => s + (d.excRev || 0), 0)
    const sc = pn != null && sumP > 0 ? pn / sumP : 0
    return rows.map(r => ({ date: r.date, gross: r.gross, net: r.net, prevGross: r.prevGross, prevNet: r.prevExc != null ? r.prevExc * sc : null }))
  }, [daily, prevDaily, net, prevReady, prevSummary])
  const spendEntries = entries.filter(e => !e.allocated && e.kpi?.spend != null && e.kpi.spend > 0)
  const adSpend = spendEntries.reduce((s, e) => s + e.kpi.spend, 0)
  const h = {
    label: 'Gross revenue · all channels · incl. GST', tip: 'Total sales value including GST across every channel, before returns. COGS, margins and marketing aren’t complete for every channel yet, so a channel without them shows — and is left out of the margin totals. Revenue and units are final.', gross, grossChange: pctChange(gross, prevGrossAll), grossNeutral: false,
    ctx: `${fmtN(units)} units · ${fmtN(orders)} orders${returnPct != null ? ` · return ${returnPct.toFixed(1)}%` : ''} · ${curLabel}`,
    room, roomNote: room.mode === 'ads' && room.channels?.length ? `ROAS and breakeven are over ${room.channels.join(', ')} (the channels with real ad spend).` : null,
    kpis: [
      { key: 'net', label: 'Net revenue', tip: 'Gross revenue minus returns and GST.', value: fmt(net), change: prevReady ? pctChange(net, prevSummary.net) : null, unit: '%', inverse: false, sub: gross > 0 ? `${(net / gross * 100).toFixed(1)}% of gross` : '', chartable: true },
      { key: 'returns', label: 'Expected return %', tip: 'Cancellations + RTO + customer returns as % of gross, all channels. Same as Expected return % on the Sales Overview. Last 15 days use each SKU\'s own 30-day rate, because returns take about 2 weeks to post.', value: returnPct != null ? `${returnPct.toFixed(1)}%` : null, na: returnPct == null, naText: 'Not available', change: null, unit: 'pt', inverse: true, sub: '' },
      { key: 'gm', label: 'Gross margin', tip: `Over the ${tot.gm.n} channels that have COGS.`, value: M(f1(tot.gm.pct)), na: !loadingCogs && tot.gm.value == null, change: null, unit: 'pt', sub: tot.gm.value != null ? fmt(tot.gm.value) : '' },
      { key: 'cm1', label: 'CM1', tip: `Over the ${tot.cm1.n} channels that have CM1.`, value: M(f1(tot.cm1.pct)), na: !loadingCogs && tot.cm1.value == null, change: null, unit: 'pt', sub: tot.cm1.value != null ? fmt(tot.cm1.value) : '' },
      { key: 'spend', label: 'Ad spend', tip: 'Real ad spend on the 6 channels with ad data and a CM1. Myntra’s ad spend is not included here (Myntra has no CM1), so the Ads page total, which includes Myntra, is a little higher. EBO’s allocated marketing is shown separately.', value: tot.spend.value != null ? fmt(tot.spend.value) : null, na: tot.spend.value == null, change: null, unit: '%', inverse: true, sub: `${tot.spend.n} channels, excl. Myntra` },
      { key: 'roas', label: 'ROAS', tip: 'Gross revenue ex GST ÷ ad spend over the channels with real ad spend.', value: loadingCogs ? '…' : room.mode === 'ads' ? `${room.roas.toFixed(2)}x` : null, na: !loadingCogs && room.mode !== 'ads', change: null, unit: '%', sub: '' },
      { key: 'cm2', label: 'CM2', tip: `Over the ${tot.cm2.n} channels that have CM2 (incl. EBO’s allocated marketing).`, value: M(f1(tot.cm2.pct)), na: !loadingCogs && tot.cm2.value == null, change: null, unit: 'pt', sub: tot.cm2.value != null ? fmt(tot.cm2.value) : '' },
    ],
    chart: { rows: chartRows, curLabel, prevLabel }, banner: cogs?.failed ? 'Cost sheet couldn’t be loaded: COGS and margins are estimates from ASP. Refresh to retry.' : null,
  }
  const steps = useMemo(() => bridgeBars(bridgeSteps({ gross, returnRev: null, net, kpi: { gm: tot.gm.value, gmPct: tot.gm.pct, cm1: tot.cm1.value, cm1Pct: tot.cm1.pct, cm2: tot.cm2.value, cm2Pct: tot.cm2.pct, spend: adSpend || null, spendPct: net > 0 && adSpend ? adSpend / net * 100 : null }, prev: null, prevGross: prevGrossAll, flags: { returnsNotCaptured: true, showMarketing: false } })), [gross, net, tot, adSpend, prevGrossAll])
  const maxProfit = Math.max(1, ...withCost.map(e => Math.abs(mode === 'profit' ? (e.kpi.cm2 ?? e.kpi.cm1) : e.gross)))
  const sizeMax = Math.max(1, ...withCost.map(e => e.gross))
  // only the three biggest channels carry a printed label (the rest are named on hover), so labels never overlap
  const bigThree = new Set([...withCost].sort((p, q) => q.gross - p.gross).slice(0, 3).map(e => e.id))
  return (
    <div className="sv2 pv2 pvo" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <style>{SV2_CSS}{CSS}</style>
      <PnLHeadlineV2 h={h} />
      <PnLBridgeV2 steps={steps} prevLabel={prevLabel} />
      <section className="card" aria-label="Channels">
        <h3>Channels</h3>
        <div className="sub">gross and net are each channel’s own; margins only where costs exist · click a channel to open its tab</div>
        <div className="wrap">
          <table>
            <thead><tr><th>Channel</th><th>Gross</th><th>Net</th><th>GM %</th><th>CM1 %</th><th>Ad spend</th><th>ROAS</th><th>CM2</th><th>CM2 %</th></tr></thead>
            <tbody>
              {sortedIn.slice(0, TOP).map(e => {
                const k = e.kpi
                return (
                  <tr key={e.id}>
                    <td className="nm"><button type="button" onClick={() => onPickTab(e.id)} style={{ all: 'unset', cursor: 'pointer', color: '#1f5a3d', fontWeight: 700 }}>{e.label}</button></td>
                    <td>{gcell(e)}</td>
                    <td>{fN(e.net)}{e.salesNet != null && Math.abs(e.net - e.salesNet) > NET_TOL && <sup title={`Differs from Sales by ${fmt(Math.abs(e.net - e.salesNet))}: ${NET_REASON[e.id] || NET_REASON_DEFAULT}`} style={{ color: '#b7791f', marginLeft: 3, cursor: 'help' }}>†</sup>}</td>
                    <Cell v={M(f1(k.gmPct))} why={e.why?.gm} />
                    <Cell v={M(f1(k.cm1Pct))} why={e.why?.cm1} neg={k.cm1 < 0} />
                    <Cell v={e.allocated ? null : (k.spend != null ? fS(k.spend) : null)} why={e.allocated ? 'EBO’s marketing is a flat 1.5% allocation, not ad spend' : e.why?.spend} />
                    <Cell v={e.allocated || k.roas == null ? null : M(`${k.roas.toFixed(2)}x`)} why={e.why?.spend} />
                    <Cell v={k.cm2 != null ? M(fC(k.cm2)) : null} why={e.why?.cm2} neg={k.cm2 < 0} />
                    <Cell v={M(f1(k.cm2Pct))} why={e.why?.cm2} neg={k.cm2 < 0} />
                  </tr>
                )
              })}
              <tr className="tot">
                <td>Total</td>
                <td>{fG(gross)}</td><td>{fN(net)}</td>
                <td>{M(f1(tot.gm.pct) || '—')}</td><td>{M(f1(tot.cm1.pct) || '—')}</td>
                <td>{tot.spend.value != null ? fS(tot.spend.value) : '—'}</td>
                <td>{loadingCogs ? '…' : room.mode === 'ads' ? `${room.roas.toFixed(2)}x` : '—'}</td>
                <td>{M(tot.cm2.value != null ? fC(tot.cm2.value) : '—')}</td><td>{M(f1(tot.cm2.pct) || '—')}</td>
              </tr>
              {Math.abs(tot.gross - gross) > 0.5 && <tr className="sep"><td colSpan={9} title="Channels' own gross adds to a slightly different figure than the Sales total">Not in the page total: {rsTotal(tot.gross - gross)} gross, {rsTotal(tot.net - net)} net (channel rows add to {fG(tot.gross)} / {fN(tot.net)})</td></tr>}
              {without.length > 0 && <tr className="sep"><td colSpan={9}>Not in the margin totals (no cost data yet)</td></tr>}
              {without.map(e => (
                <tr key={e.id}>
                  <td className="nm"><button type="button" onClick={() => onPickTab(e.id)} style={{ all: 'unset', cursor: 'pointer', color: '#1f5a3d', fontWeight: 700 }}>{e.label}</button></td>
                  <td>{fG(e.gross)}</td><td>{fN(e.net)}</td>
                  <td className="na" colSpan={6} style={{ textAlign: 'left' }}>{e.why?.gm || 'No cost data for this channel yet'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {sortedIn.length > TOP && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, fontSize: 12, color: '#76807b' }}>
            <span>Top {TOP} of {sortedIn.length} channels by gross · the Total row covers all of them</span>
            <button type="button" onClick={chAll.show} style={{ border: 'none', background: 'none', color: '#1f5a3d', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', fontFamily: 'var(--font)', padding: '2px 0' }}>View all {sortedIn.length} →</button>
          </div>
        )}
        {chAll.open && <ViewAllModal title="Channels" sub="Sorted by gross revenue" noun="channels" rows={sortedIn} rowKey={e => e.id} fileName="pnl_channels" onClose={chAll.close} columns={[
          { key: 'ch', label: 'Channel', value: e => e.label, render: e => e.label },
          { key: 'gross', label: 'Gross', num: true, value: e => e.gross, render: e => gcell(e), text: e => fG(e.gross) },
          { key: 'net', label: 'Net', num: true, value: e => e.net, render: e => fN(e.net), text: e => fN(e.net) },
          { key: 'gm', label: 'GM %', num: true, value: e => e.kpi.gmPct, render: e => M(f1(e.kpi.gmPct) || '—'), text: e => f1(e.kpi.gmPct) || '' },
          { key: 'cm1', label: 'CM1 %', num: true, value: e => e.kpi.cm1Pct, render: e => M(f1(e.kpi.cm1Pct) || '—'), text: e => f1(e.kpi.cm1Pct) || '' },
          { key: 'sp', label: 'Ad spend', num: true, value: e => (e.allocated ? null : e.kpi.spend), render: e => (e.allocated || e.kpi.spend == null ? '—' : fS(e.kpi.spend)), text: e => (e.allocated || e.kpi.spend == null ? '' : fS(e.kpi.spend)) },
          { key: 'roas', label: 'ROAS', num: true, value: e => (e.allocated ? null : e.kpi.roas), render: e => (e.allocated || e.kpi.roas == null ? '—' : M(`${e.kpi.roas.toFixed(2)}x`)), text: e => (e.allocated || e.kpi.roas == null ? '' : `${e.kpi.roas.toFixed(2)}x`) },
          { key: 'cm2', label: 'CM2', num: true, value: e => e.kpi.cm2, render: e => (e.kpi.cm2 == null ? '—' : M(fC(e.kpi.cm2))), text: e => (e.kpi.cm2 == null ? '' : fC(e.kpi.cm2)) },
          { key: 'cm2p', label: 'CM2 %', num: true, value: e => e.kpi.cm2Pct, render: e => M(f1(e.kpi.cm2Pct) || '—'), text: e => f1(e.kpi.cm2Pct) || '' },
        ]} />}
        {inTable.concat(without).filter(e => e.salesNet != null && Math.abs(e.net - e.salesNet) > NET_TOL).map(e => (
          <div className="foot" key={'fn' + e.id}>† {e.label}: Differs from Sales by {fmt(Math.abs(e.net - e.salesNet))} ({e.net > e.salesNet ? 'P&L higher' : 'P&L lower'}): {NET_REASON[e.id] || NET_REASON_DEFAULT}</div>
        ))}
        <div className="foot">Total gross and net add every channel; margin figures add only the channels that have them (GM {tot.gm.n}, CM1 {tot.cm1.n}). Ad spend is real ad spend on {tot.spend.n} channels; EBO’s allocated marketing is inside its CM2 only.</div>
      </section>
      <div className="two">
        <section className="card" aria-label="Where the profit comes from">
          <h3>Where the profit comes from</h3>
          <div className="sub">each channel’s {mode === 'profit' ? 'CM2 (CM1 when it has no ad cost)' : 'gross revenue'}</div>
          <div style={{ marginBottom: 10 }}><Seg label="Basis" value={mode} onChange={setMode} options={[['profit', 'Profit'], ['size', 'Size']]} /></div>
          <div className="bars">
            {[...withCost].sort((a, b) => (mode === 'profit' ? (b.kpi.cm2 ?? b.kpi.cm1) - (a.kpi.cm2 ?? a.kpi.cm1) : b.gross - a.gross)).map(e => {
              const v = mode === 'profit' ? (e.kpi.cm2 ?? e.kpi.cm1) : e.gross
              return <div className="pbr" key={e.id}><span>{e.label}</span><div className="tr"><div className={`fl${v < 0 ? ' neg' : ''}`} style={{ width: `${Math.max(2, Math.abs(v) / maxProfit * 100)}%` }} /></div><span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmt(v)}</span></div>
            })}
          </div>
        </section>
        <section className="card" aria-label="Margin vs size">
          <h3>Margin vs size</h3>
          <div className="sub">each dot is a channel · the three biggest are named, hover any dot for its figures</div>
          <div ref={dotBoxRef} style={{ position: 'relative' }} onMouseLeave={() => setDotTip(null)}>
          <svg width={SW} height="270" role="img" aria-label="Margin vs size: CM1 % against gross revenue, one dot per channel">
            {[0, 10, 20, 30, 40, 50].map(t => { const y = 220 - (t + 10) / 60 * 200; return <g key={t}><line x1="46" y1={y} x2={46 + PX + 14} y2={y} stroke={t === 0 ? '#c9d3ce' : '#eef2f0'} /><text x="40" y={y + 3.5} fontSize="10.5" fill="#76807b" textAnchor="end">{t}%</text></g> })}
            {[0.1, 0.25, 0.5, 1].map(f => { const x = 46 + Math.sqrt(f) * PX; return <g key={f}><line x1={x} y1="20" x2={x} y2="220" stroke="#f3f6f4" /><text x={x} y="236" fontSize="10.5" fill="#76807b" textAnchor="middle">{fmt(sizeMax * f)}</text></g> })}
            <text x={(SW + 46) / 2} y="262" fontSize="10.5" fill="#76807b" textAnchor="middle">Gross revenue (spacing is square-root scale) →</text>
            <text x="10" y="120" fontSize="10.5" fill="#76807b" textAnchor="middle" transform="rotate(-90 10 120)">CM1 % →</text>
            {withCost.filter(e => e.kpi.cm1Pct != null).map(e => {
              const x = 46 + Math.sqrt(e.gross / sizeMax) * PX, y = 220 - Math.max(0, Math.min(1, (e.kpi.cm1Pct + 10) / 60)) * 200
              const labelled = bigThree.has(e.id), right = x > SW * 0.7
              return <g key={e.id} onMouseMove={ev => { const b = ev.currentTarget.closest('div').getBoundingClientRect(); setDotTip({ x: Math.min(Math.max(ev.clientX - b.left + 12, 4), Math.max(4, b.width - 200)), y: Math.max(ev.clientY - b.top - 48, 2), head: e.label, val: `gross ${fmt(e.gross)}, CM1 ${e.kpi.cm1Pct.toFixed(1)}%` }) }}><circle cx={x} cy={y} r={labelled ? 7 : 5} fill={e.kpi.cm1Pct < 0 ? '#c0392b' : '#1f5a3d'} fillOpacity=".75" />{labelled && <text x={right ? x - 11 : x + 11} y={y + 4} fontSize="11.5" fontWeight="700" fill="#18221d" textAnchor={right ? 'end' : 'start'}>{e.label} {e.kpi.cm1Pct.toFixed(1)}%</text>}</g>
            })}
          </svg>
          {dotTip && <div className="dottip" style={{ left: dotTip.x, top: dotTip.y }}><b>{dotTip.head}</b><span>{dotTip.val}</span></div>}
          </div>
        </section>
      </div>
    </div>
  )
}
