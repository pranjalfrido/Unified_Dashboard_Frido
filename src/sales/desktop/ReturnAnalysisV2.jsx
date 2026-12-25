import ViewAllModal from '../../shell/ViewAllModal.jsx'
import { useViewAll } from '../../shell/useViewAll.js'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LabelList, LineChart, Line, CartesianGrid, Legend } from 'recharts'
import { fmt, fmtN } from '../../overview/desktop/money.js'
import { exportCSV, PROVISIONAL_MATURITY_CUTOFF_DAYS } from '../../utils.js'
import { fmtDateRangeHuman } from '../../responsive/format.js'
import { returnPctByChannel } from '../../config/metricTargets.js'
import { OWNERS } from '../../config/returnReasonOwners.js'
import { SV2_CSS, Delta, Seg } from './ui.jsx'
import {
  useReturnAnalysis, exportExchangeCsv, REASON_KINDS, reasonProducts,
  immatureSince, maturityText, sizeSwapPct, exchTone,
} from '../returnAnalysisData.js'
import {
  enrich, totalsOf, headlineNumbers, prevRange, settledCutoff, groupTrend, groupReasons, ownerTotals, reasonLabel, reasonByCategory, reasonTakeaways,
  actFirstRows, paymentTakeaways, heatInk, cancelShares, BUCKETS, alignPrev, reasonShareChange, reasonsForProducts, pickBySub,
} from './returnAnalysisAgg.js'
import ReturnChartV2 from './ReturnChartV2.jsx'
import SectionHeading from '../../shell/SectionHeading.jsx'
import { CardError, SkeletonStack } from '../../shell/Skeleton.jsx'
import SalesActions from '../SalesActions.jsx'
import { useReturnAnalysisActions } from '../useSalesActions.js'

// D2C · Return analysis for the new desktop layout (redesign, Dec 2026). Same request, same data and the same helpers as the existing page
// (useReturnAnalysis → /api/return-analysis); everything is aggregated on the client (returnAnalysisAgg.js). Phone / tablet use ReturnAnalysisMobile.
// Total return % = Cancel % + RTO % + CIR %. Exchange is shown on its own. Retained revenue = Gross − Cancel − RTO − CIR value.

const CSS = `
.ra.page{padding:0;display:flex;flex-direction:column;gap:16px}
.ra .hd{display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding-top:6px}
.ra .back{font:inherit;font-size:13px;font-weight:600;color:#1f5a3d;background:#fff;border:1px solid #cfe0d6;border-radius:999px;padding:6px 14px;cursor:pointer}.ra .back:hover{background:#f2f7f4}
.ra .hd h2{margin:0;font-size:20px;font-weight:700;letter-spacing:-.015em}.ra .hd .sp{flex:1}
.ra .l{font-size:10.5px;font-weight:600;color:#76807b;letter-spacing:.03em;text-transform:uppercase;display:flex;align-items:center;gap:6px}
.ra .mu2{color:#76807b}
.ra .htop{display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,440px);gap:24px}@media (max-width:1180px){.ra .htop{grid-template-columns:minmax(0,1fr)}}
.ra .bigrow,.ra .vrow{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ra .big{font-size:clamp(34px,3vw,40px);font-weight:600;color:#2b3430;letter-spacing:-.02em;line-height:1.15}
.ra .v{font-size:clamp(16px,1.5vw,20px);font-weight:600;color:#2b3430;white-space:nowrap}
.ra .lim{max-width:520px;margin-top:10px}.ra .limb{position:relative;height:8px;background:#edf1ef;border-radius:4px}.ra .limb span{display:block;height:8px;border-radius:4px;background:#1f5a3d}.ra .limb i{position:absolute;top:-4px;width:2px;height:16px;background:#b5483b}
.ra .lim .cap{font-size:11.5px;display:flex;justify-content:space-between;margin-top:4px;color:#76807b}
.ra .box{background:#f4f7f5;border-radius:12px;padding:12px 14px;align-self:start}
.ra .bb{height:10px;display:flex;border-radius:4px;overflow:hidden;background:#edf1ef;margin:8px 0}.ra .bb.s{height:14px;margin:0}.ra .bb span{display:block;height:100%}
.ra .lg2{display:grid;grid-template-columns:1fr 1fr;gap:3px 18px;font-size:12px}.ra .lg2 div{display:flex;justify-content:space-between}.ra .lg2 i,.ra .lg i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:6px}
.ra .lg{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:11.5px;color:#42504a;margin-top:6px;align-items:center}
.ra .kp{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));border-top:1px solid #e6ebe8;margin-top:14px;padding-top:12px}
.ra .kp>div{padding:0 14px;border-left:1px solid #e6ebe8;min-width:0}.ra .kp>div:first-child{border:0;padding-left:0}
.ra .kp .sm{font-size:11.5px;margin-top:2px;color:#76807b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ra .kp .sm.over{color:#b5483b}
.ra .chh{display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:12px;color:#76807b;margin:14px 0 4px}.ra .chh b{color:#18221d}.ra .chh .nseg{margin-left:auto}
.ra .ha{background:#fbf0dc;color:#9a6a12;border-radius:4px;padding:1px 5px}.ra .hb{background:#f8e5e1;color:#b5483b;border-radius:4px;padding:1px 5px}
.ra .lk2{font:inherit;font-size:12.5px;font-weight:600;color:#1f5a3d;background:none;border:0;cursor:pointer;padding:0}.ra .lk2:hover{text-decoration:underline}
.ra .g2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px;align-items:stretch}@media (max-width:1180px){.ra .g2{grid-template-columns:minmax(0,1fr)}}
.ra .tw{overflow:auto;scrollbar-width:thin}
.ra .tw::-webkit-scrollbar{width:4px;height:4px}.ra .tw::-webkit-scrollbar-thumb{background:#cfd8d3;border-radius:4px}
.ra table.t{width:100%;border-collapse:collapse;font-size:12.5px}
.ra .t th{font-size:10.5px;color:#76807b;font-weight:600;text-align:right;padding:6px;border-bottom:1px solid #e6ebe8;letter-spacing:.02em;white-space:nowrap;text-transform:none;background:#fff}
.ra .t th.s{cursor:pointer;user-select:none;position:sticky;top:0;z-index:3}.ra .t th.s:hover{color:#18221d}
.ra .t td{padding:7px 6px;border-bottom:1px solid #f1f4f2;text-align:right;white-space:nowrap;color:#3b4540;font-size:12.5px}
.ra .t th.tl,.ra .t td.tl{text-align:left}
.ra .t td.nm{font-weight:600;color:#2b3430}.ra .t td.cat{color:#76807b}
.ra .t td.nm span.t1{display:inline-block;max-width:360px;overflow:hidden;text-overflow:ellipsis;vertical-align:bottom}
.ra .t tr.tot td{font-weight:700;background:#f6f8f7;border-top:1px solid #e6ebe8;color:#2b3430}
.ra .t tr.sub td{background:#fafbfa;color:#5d6762;font-size:12px}
.ra .t tbody tr:hover td{background:#f8faf9}
.ra .chev{display:inline-block;font-size:9px;color:#76807b;margin-right:6px;transition:transform .15s}.ra .chev.o{transform:rotate(90deg)}
.ra .ft{margin-top:8px;display:flex;justify-content:space-between;gap:12px;font-size:12px;color:#76807b;flex-wrap:wrap;align-items:center}
.ra .own{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:12px}.ra .own>div{border:1px solid #e6ebe8;border-radius:10px;padding:10px 12px;min-width:0}
.ra .own .ovl{font-size:clamp(16px,1.5vw,20px);font-weight:600;color:#2b3430}
.ra .tag{display:inline-block;font-size:11px;padding:1px 7px;border-radius:999px;background:#eef2f0;color:#42504a;font-weight:500}.ra .tag.un{background:#f6f1e6;color:#9a6a12}
.ra .tb{height:6px;background:#edf1ef;border-radius:3px;min-width:30px}.ra .tb span{display:block;height:6px;border-radius:3px;background:#1f5a3d}
.ra .hm td.c{text-align:center;font-size:12px;padding:6px 4px}.ra .hm th{text-align:center}.ra .hm th.tl,.ra .hm td.tl{text-align:left}
.ra .ins{display:flex;gap:10px;margin-top:10px}.ra .ins>div{flex:1;min-width:0;background:#f6f8f7;border-radius:8px;padding:8px 10px;font-size:12px;color:#42504a;line-height:1.45}.ra .ins b{color:#18221d}
.ra .ph{font-size:11.5px;color:#9aa39e;font-style:italic}
.ra .pp{display:inline-block;padding:1px 7px;border-radius:999px;font-size:11.5px;font-weight:600;white-space:nowrap}.ra .pp.up{background:#e3f3ea;color:#1f5a3d}.ra .pp.dn{background:#f8e5e1;color:#b5483b}.ra .pp.nu{background:#eef0ef;color:#5d6762}
.ra .pc{display:flex;flex-direction:column;min-width:0}.ra .pc .bot{margin-top:auto;padding-top:10px}.ra .pc .bot .lg{margin:0 0 8px;flex-wrap:nowrap;white-space:nowrap;min-height:18px}.ra .pc .bot .ins{margin-top:0}.ra .pc .bot .ins>div{height:84px;flex:1;overflow:hidden}
.ra .pc .grow{flex:1;min-height:0;display:flex;flex-direction:column;overflow:auto;scrollbar-width:thin}.ra .pc .t th,.ra .pc .t td{padding-left:4px;padding-right:4px}.ra .why .t td.nm{min-width:130px}.ra .why .t td,.ra .why .t th{padding-left:4px;padding-right:4px}
.ra .dd{position:relative}.ra .dd .pop{position:absolute;right:0;top:calc(100% + 6px);z-index:50;background:#fff;border:1px solid #e3e9e5;border-radius:14px;box-shadow:0 12px 32px rgba(15,42,29,.14);width:290px;padding:8px}
.ra .dd .pop .opts{max-height:200px;overflow:auto;margin:6px 0;scrollbar-width:thin}
.ra .dd .opt{display:flex;gap:8px;align-items:center;padding:6px 8px;border-radius:8px;font-size:12.5px;cursor:pointer}.ra .dd .opt:hover{background:#f0f3f1}
.ra .dd .opt .bx{width:14px;height:14px;border-radius:4px;border:1.5px solid #c7d2cc;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:10px;color:#fff}.ra .dd .opt.on .bx{background:#1f5a3d;border-color:#1f5a3d}
.ra .dd .acts{display:flex;gap:6px}.ra .dd .acts button{flex:1;white-space:nowrap;padding-left:8px;padding-right:8px}
.ra .xr{display:inline-block;padding:1px 7px;border-radius:999px;background:#e6f0ea;color:#1f5a3d;font-size:11px;font-weight:600;margin-left:6px;white-space:nowrap}
.ra .ds2{display:flex;flex-wrap:wrap;gap:6px 22px;font-size:12px;color:#5d6762}.ra .ds2 b{color:#18221d}
.ra .exs th,.ra .exs td{padding-left:6px;padding-right:6px}.ra .exs td.nm{max-width:210px}.ra .exs .xr{margin-left:4px;padding:1px 5px;font-size:10.5px}
.ra .exs th.s{position:sticky;top:0;background:#fff;z-index:3;cursor:pointer;white-space:normal}.ra .exs td.nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ra .exs td.f1,.ra .exs th.f1{position:sticky;left:0;background:#fff;z-index:2;box-shadow:1px 0 0 #eef1ef}.ra .exs td.nm.f1{max-width:none;overflow:visible}.ra .exs td.nm.sw1,.ra .exs td.nm.sw2,.ra .exs td.nm.sw3{max-width:none;overflow:visible;font-size:12px}
.ra .exs .red{color:#c0392b;font-weight:700}.ra .exs .amb{color:#9a6a12;font-weight:700}
.ra .exs .tw{max-height:425px}
.ra .ri{display:inline-flex;vertical-align:middle;margin-left:4px;flex:none;text-transform:none;letter-spacing:0}.ra .ri>button{display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;padding:0;border:0;background:none;color:#8a948f;cursor:help;border-radius:50%}.ra .ri>button:hover,.ra .ri>button:focus-visible{color:#1f5a3d}
.ra .ri .tip{position:fixed;width:250px;background:#17211c;color:#fff;font-size:11.5px;font-weight:400;line-height:1.45;border-radius:10px;padding:9px 11px;z-index:2000;box-shadow:0 8px 20px rgba(0,0,0,.2);pointer-events:none;text-transform:none;letter-spacing:0;text-align:left;white-space:normal}
.ra .sc{overflow:auto;scrollbar-gutter:stable}@supports not selector(::-webkit-scrollbar){.ra .sc{scrollbar-width:thin;scrollbar-color:#9fc3ae #eef3f0}}
.ra .sc::-webkit-scrollbar{width:7px;height:7px}.ra .sc::-webkit-scrollbar-track{background:#eef3f0;border-radius:4px}.ra .sc::-webkit-scrollbar-thumb{background:#9fc3ae;border-radius:4px}.ra .sc::-webkit-scrollbar-thumb:hover{background:#2f7a55}
.ra .sc th{position:sticky;top:0;z-index:3;border-bottom:0;box-shadow:inset 0 -1px 0 #e6ebe8}
.ra .sc tr.tot td{position:sticky;bottom:0;z-index:2;border-top:0;box-shadow:inset 0 1px 0 #e6ebe8}
.ra .wc{display:flex;flex-direction:column;min-width:0;min-height:0;height:var(--wh,500px)}.ra .wc>.sc{flex:1;min-height:0}.ra .wc .t thead tr{height:30px}.ra .wc .t tr.tot{height:34px}
.ra .wc .sub1{font-size:11.5px;color:#76807b;margin:0 0 6px;text-transform:none;letter-spacing:0;font-weight:400}
.ra .hm th .cn{display:block;font-size:10.5px;font-weight:400;color:#76807b;margin-top:1px}.ra .hm td.c{font-weight:500}.ra .hm tr.tot td.c{font-weight:700}
.ra .hl{display:flex;align-items:center;gap:8px;font-size:11.5px;color:#5d6762;margin:8px 0 0;white-space:nowrap;flex:none}.ra .hl .gr{display:inline-flex;border-radius:3px;overflow:hidden;border:1px solid #e0e6e2}.ra .hl .gr i{width:22px;height:10px;margin:0;border-radius:0}
.ra .wc .ins{margin-top:10px;flex:none}.ra .wc .ins>div,.ra .own>div{padding:10px 12px;min-height:76px}.ra .wc .ins>div{display:block;border-radius:10px}
.ra .own>div{display:flex;flex-direction:column;gap:2px}.ra .own .vrow{flex-wrap:nowrap}.ra .own .vrow .mu2{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.ra .pc.fh{height:var(--fh,480px);overflow:hidden}.ra .pc .cbox{flex:1;min-height:230px;position:relative}.ra .pc .cbox>div{position:absolute;inset:0}
@media (min-width:1024px) and (max-width:1439px){.ra .big{font-size:36px}.ra .kp .v{font-size:17px}.ra .t th,.ra .t td{padding-left:4px;padding-right:4px}.ra .t td.nm span.t1{max-width:270px}.ra .why .t td.nm{min-width:84px}.ra .why .tb{min-width:24px}.ra .kp .sm{font-size:11px}.ra .kp .vrow{flex-wrap:nowrap;gap:5px}.ra .kp>div{padding:0 10px}.ra .ins>div{font-size:11.5px}}`

const p1 = v => (v == null || isNaN(v) ? '—' : `${v.toFixed(1)}%`)
const monthLabel = (m, star) => { const [y, mo] = (m || '').split('-'); const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; return (y && mo ? `${M[parseInt(mo, 10) - 1]} ${y.slice(2)}` : m) + (star ? '*' : '') }
// amber above the first number, red above the second (SALES_INTERACTIONS.md, D2C Return analysis)
const LIMITS = { cancelPct: [3, 4], rtoPct: [9, 12], cirPct: [9, 12], exchangePct: [6, 8], totalReturnPct: [23, 25] }
const tone = (key, v) => { const l = LIMITS[key]; return !l || v == null ? '' : v > l[1] ? 'red' : v > l[0] ? 'amb' : '' }
const D2C_LIMIT = returnPctByChannel.Shopify?.red ?? 25
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const Pill = ({ k, v }) => { const t = tone(k, v); return <span className={t === 'red' ? 'hb' : t === 'amb' ? 'ha' : ''}>{p1(v)}</span> }
const OwnerTag = ({ owner }) => (owner ? <span className="tag">{OWNERS[owner]?.label || owner}</span> : <span className="tag un" title="Not in src/config/returnReasonOwners.js">Unmapped</span>)
const Placeholder = ({ children, title }) => <span className="ph" title={title}>{children}</span>
const NEEDS = {
  prevReasons: 'Needs data: return reasons for the previous period (same /api/return-analysis query run for the previous date range, or a prev block in the response).',
  trend6: 'Needs data: per-product monthly total return % for the last 6 months (grain: sub-category x month; columns revenue, cancel/rto/cir value).',
}

// ⓘ with a definition: a drawn icon (no letter), tip is position:fixed so a card's overflow never clips it and it never affects layout
function Info({ text, label }) {
  const [pos, setPos] = useState(null)
  const show = e => { const r = e.currentTarget.getBoundingClientRect(); setPos({ left: Math.max(8, Math.min(r.left - 8, window.innerWidth - 262)), bottom: window.innerHeight - r.top + 8 }) }
  return (
    <span className="ri">
      <button type="button" aria-label={label} onMouseEnter={show} onFocus={show} onMouseLeave={() => setPos(null)} onBlur={() => setPos(null)}>
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" strokeWidth="1.4" /><circle cx="8" cy="4.9" r="1" fill="currentColor" /><rect x="7.25" y="7" width="1.5" height="4.6" rx=".75" fill="currentColor" /></svg>
      </button>
      {pos && <span className="tip" role="tooltip" style={{ left: pos.left, bottom: pos.bottom }}>{text}</span>}
    </span>
  )
}

function Dd({ children, onClose }) {
  const ref = useRef(null)
  useEffect(() => { const h = e => { if (ref.current && !ref.current.contains(e.target)) onClose() }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h) }, [onClose])
  return <div className="dd" ref={ref}><div className="pop" role="dialog">{children}</div></div>
}

// Searchable pick list shared by every product / category / payment dropdown on this page (same look as the Cancellations sub-category picker):
// search box, checkboxes, Select all / Clear, Apply, "n selected". multi=false keeps one value (the payment filter: the API takes one value).
function MultiPick({ options, value, onChange, allLabel, noun, multi = true, counts = null, width }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [pending, setPending] = useState([])
  const shown = options.filter(o => o.toLowerCase().includes(q.toLowerCase()))
  const label = value.length === 0 ? allLabel : value.length === 1 ? value[0] : `${value.length} selected`
  const close = () => { setOpen(false); setQ('') }
  const flip = o => setPending(p => (p.includes(o) ? p.filter(x => x !== o) : multi ? [...p, o] : [o]))
  return (
    <div style={{ position: 'relative' }}>
      <button type="button" className="btn ghost" aria-haspopup="true" aria-expanded={open} aria-label={noun} onClick={() => { setPending(value); setOpen(o => !o) }} style={width ? { maxWidth: width, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } : undefined}>{label} ▾</button>
      {open && (
        <Dd onClose={close}>
          <input className="inp" style={{ width: '100%' }} autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={`Search ${noun}…`} aria-label={`Search ${noun}`} />
          <div className="mu2" style={{ fontSize: 11.5, margin: '6px 2px 0' }}>{pending.length === 0 ? `All ${noun}` : `${pending.length} selected`}</div>
          <div className="opts">{shown.map(o => { const on = pending.includes(o); return <div key={o} className={`opt ${on ? 'on' : ''}`} role="checkbox" aria-checked={on} tabIndex={0} onClick={() => flip(o)} onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(o) } }}><span className="bx">{on ? '✓' : ''}</span><span style={{ flex: 1 }}>{o}</span>{counts && counts[o] != null && <span className="mu2">{fmtN(counts[o])}</span>}</div> })}{shown.length === 0 && <div className="empty" style={{ padding: 12 }}>No results</div>}</div>
          <div className="acts">{multi && <button type="button" className="btn ghost" onClick={() => setPending(shown.length === options.length ? options : [...new Set([...pending, ...shown])])}>Select all</button>}<button type="button" className="btn ghost" onClick={() => setPending([])}>Clear</button><button type="button" className="btn" onClick={() => { onChange(pending); close() }}>Apply</button></div>
        </Dd>
      )}
    </div>
  )
}

const MATURING = 'Still maturing: returns for the latest days have not all been recorded yet, so this change is shown in grey, not as better or worse.'
const Tile = ({ label, value, delta, sub, over }) => (
  <div><div className="l">{label}</div><div className="vrow"><span className="v">{value}</span>{delta}</div><div className={`sm${over ? ' over' : ''}`} title={sub}>{sub}</div></div>
)

// ── 1. Headline ──
function Headline({ data, filters, expectedPct }) {
  const k = data.kpis
  const [grp, setGrp] = useState('daily')
  const since = immatureSince(filters.end)
  const qty = useMemo(() => (data.categoryTable || []).reduce((s, r) => s + (r.qty || 0), 0), [data.categoryTable])
  const h = headlineNumbers(k, qty)
  const prev = prevRange(filters.start, filters.end)
  const prevTxt = prev ? fmtDateRangeHuman(prev.start, prev.end, { withYear: false }) : 'previous period'
  const cutoff = settledCutoff(todayIso(), PROVISIONAL_MATURITY_CUTOFF_DAYS)
  const rows = useMemo(() => groupTrend(data.dailyTrend || [], grp, cutoff), [data.dailyTrend, grp, cutoff])
  const prevSeries = useMemo(() => alignPrev(rows, data.prevDailyTrend, grp), [rows, data.prevDailyTrend, grp])
  const retDelta = k.prevReturnPct != null ? k.returnPct - k.prevReturnPct : null
  const head = D2C_LIMIT - k.returnPct
  const revChg = k.prevTotalRevenue > 0 ? (k.totalRevenue - k.prevTotalRevenue) / k.prevTotalRevenue * 100 : null
  const lim = key => LIMITS[key][1]
  const rate = (key, l, v, pv) => {
    const over = v > lim(key)
    return <Tile key={key} label={l} value={p1(v)} over={over}
      delta={pv != null ? <Delta value={v - pv} unit="pts" lowerIsBetter neutral={!!since && key !== 'cancelPct'} /> : null}
      sub={over ? `over the ${lim(key)}% limit` : `limit ${lim(key)}%${key === 'exchangePct' ? ' · not in total' : ''}`} />
  }
  const note = `Cancel + RTO + CIR (customer returns) as a share of gross revenue incl. GST. Exchanges are not in the total. Only returns already recorded are counted.${since ? ` ${maturityText(since)} RTO and customer returns take up to about 2 weeks to arrive, so the last days of the range read low. ${MATURING}` : ''} Change is in points against ${prevTxt}.`
  const bar = [['retained', '#1f5a3d', 'Retained', h.per100.retained], ['cancel', '#c9cfcb', 'Cancelled', h.per100.cancel], ['rto', '#c9826f', 'RTO', h.per100.rto], ['cir', '#e2b8ab', 'Customer returns', h.per100.cir]]
  return (
    <section className="card" aria-label="Headline">
      <div className="htop">
        <div style={{ minWidth: 0 }}>
          <div className="l">Total return % · booked so far <Info label="What is Total return %?" text={note} /></div>
          <div className="bigrow"><span className="big">{p1(k.returnPct)}</span>{retDelta != null && <Delta value={retDelta} unit="pts" lowerIsBetter neutral={!!since} />}<span className="mu2">vs {prevTxt}</span></div>
          <div className="mu2">{fmt(h.lost)} lost of {fmt(h.gross)} gross · <b style={{ color: '#2b3430' }}>{fmt(h.retained)} retained ({p1(h.retainedPct)})</b>
            {expectedPct != null && <> · Expected {p1(expectedPct)} <Info label="What is Expected return %?" text="Cancellations + RTO + customer returns as % of gross. Last 15 days use each SKU's own 30-day rate, because returns take ~2 weeks to post. Same number as the D2C tab for this range and scope." /></>}</div>
          <div className="lim">
            <div className="limb"><span style={{ width: `${Math.min(100, k.returnPct / D2C_LIMIT * 100)}%`, background: k.returnPct > D2C_LIMIT ? '#b5483b' : '#1f5a3d' }} /><i style={{ left: 'calc(100% - 1px)' }} /></div>
            <div className="cap"><span>{p1(k.returnPct)} of the {D2C_LIMIT}% limit</span><span>{head >= 0 ? `${head.toFixed(1)} pt headroom` : `${Math.abs(head).toFixed(1)} pt over`}</span></div>
          </div>
        </div>
        <div className="box">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}><span className="l">Of every ₹100 ordered</span><b>{fmt(h.gross)}</b></div>
          <div className="bb">{bar.map(([key, c, , v]) => <span key={key} style={{ width: `${Math.max(0, v)}%`, background: c }} />)}</div>
          <div className="lg2">{bar.map(([key, c, l, v]) => <div key={key}><span><i style={{ background: c }} />{l}</span><b>₹{v.toFixed(1)}</b></div>)}</div>
        </div>
      </div>
      <div className="kp">
        {rate('cancelPct', 'Cancel %', k.cancelPct, k.prevCancelPct)}
        {rate('rtoPct', 'RTO %', k.rtoPct, k.prevRtoPct)}
        {rate('cirPct', 'CIR %', k.cirPct, k.prevCirPct)}
        {rate('exchangePct', 'Exchange %', k.exchangePct, k.prevExchangePct)}
        <Tile label="Retained revenue" value={fmt(h.retained)} delta={h.retainedChg != null ? <Delta value={h.retainedChg} /> : null} sub={`${p1(h.retainedPct)} of gross`} />
        {h.orders != null
          ? <Tile label="Orders" value={fmtN(h.orders)} delta={h.ordersChg != null ? <Delta value={h.ordersChg} /> : null} sub={`${fmtN(h.qty)} units · ${fmt(h.gross)} gross`} />
          : <Tile label="Units" value={fmtN(h.qty)} delta={null} sub={`${fmt(h.gross)} gross${revChg != null ? ` · ${revChg >= 0 ? '▲' : '▼'} ${Math.abs(revChg).toFixed(1)}%` : ''}`} />}
      </div>
      <div className="chh"><span>Charting <b>total return % by {grp === 'daily' ? 'day' : grp === 'weekly' ? 'week' : 'month'}</b>: cancel, RTO and CIR stacked</span>
        <Seg label="Group by" value={grp} onChange={setGrp} options={[['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']]} /></div>
      <ReturnChartV2 rows={rows} groupBy={grp} limit={D2C_LIMIT} prevPct={k.prevReturnPct} prevSeries={prevSeries} prevLabel={prevSeries ? prevTxt : `${prevTxt} (whole period)`} fmtMoney={fmt} />
      <div className="lg">
        <span><i style={{ background: '#2f7a55' }} />Cancel</span><span><i style={{ background: '#5e9a78' }} />RTO</span><span><i style={{ background: '#8fb8a0' }} />CIR</span>
        <span><svg width="22" height="8" style={{ display: 'inline-block', verticalAlign: 'middle', marginRight: 4 }}><line x1="0" y1="4" x2="22" y2="4" stroke="#1f5a3d" strokeWidth="2" /></svg>Total return %</span>
        {k.prevReturnPct != null && <span><svg width="22" height="8" style={{ display: 'inline-block', verticalAlign: 'middle', marginRight: 4 }}><line x1="0" y1="4" x2="22" y2="4" stroke="#9aa59f" strokeWidth="1.5" strokeDasharray="4 4" /></svg>{prevSeries ? prevTxt : `${prevTxt} (whole period, ${p1(k.prevReturnPct)})`}</span>}
        {since && <span className="mu2">lighter bars and dotted line = still coming in, will rise</span>}
      </div>
    </section>
  )
}

// ── Generic sortable table: cols = [{ key, label, left, name, v(row), f(value,row), bold }]; the totals row uses the same v() on the totals object ──
function RTable({ cols, rows, total, defaultSort, defaultDir = 'desc', getSub, limitRows = 0, scrollH = 0, minW = 0, maxH = 480, foot = null, title = 'All rows' }) {
  const [sort, setSort] = useState({ key: defaultSort, dir: defaultDir })
  const [open, setOpen] = useState({})
  const va = useViewAll()   // "Show all N" opens the shared modal; the card keeps its height
  const sc = cols.find(c => c.key === sort.key) || cols[0]
  const sorted = useMemo(() => [...rows].sort((a, b) => {
    const av = sc.v(a), bv = sc.v(b), s = sort.dir === 'asc' ? 1 : -1
    return typeof av === 'string' ? s * av.localeCompare(bv || '') : s * ((av ?? -Infinity) - (bv ?? -Infinity))
  }), [rows, sc, sort.dir])
  const shown = limitRows && !scrollH ? sorted.slice(0, limitRows) : sorted   // scrollH: every row is in the card and scrolls inside (fixed height); limitRows is then the 'Show all' threshold
  const nameCol = cols.findIndex(c => c.name)
  return (
    <>
      <div className={scrollH ? 'tw sc' : 'tw'} style={scrollH ? { height: scrollH } : !limitRows ? { maxHeight: maxH } : null}>
        <table className="t" style={minW ? { minWidth: minW } : null}>
          <thead><tr>{cols.map(c => (
            <th key={c.key} className={`s ${c.left ? 'tl' : ''}`} aria-sort={sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
              onClick={() => setSort(s => (s.key === c.key ? { key: c.key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key: c.key, dir: c.left ? 'asc' : 'desc' }))}>{c.label}{sort.key === c.key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</th>
          ))}</tr></thead>
          <tbody>
            {shown.map(r => {
              const id = r._id
              const vs = getSub ? getSub(r) : null
              const has = vs && vs.length > 0
              return (
                <Fragment key={id}>
                  <tr>{cols.map((c, ci) => {
                    const val = c.f ? c.f(c.v(r), r) : c.v(r)
                    return (
                      <td key={c.key} className={`${c.left ? 'tl' : ''} ${c.name ? 'nm' : ''} ${c.cat ? 'cat' : ''}`} style={c.bold ? { fontWeight: 700, color: '#2b3430' } : null}>
                        {ci === nameCol && has
                          ? <span style={{ cursor: 'pointer' }} role="button" tabIndex={0} aria-expanded={!!open[id]} onClick={() => setOpen(o => ({ ...o, [id]: !o[id] }))} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(o => ({ ...o, [id]: !o[id] })) } }}><span className={`chev ${open[id] ? 'o' : ''}`}>▶</span><span className="t1" title={String(c.v(r))}>{val}</span></span>
                          : c.name ? <span className="t1" title={String(c.v(r))}>{val}</span> : val}
                      </td>
                    )
                  })}</tr>
                  {open[id] && has && vs.map((v, vi) => (
                    <tr className="sub" key={`${v.sku}-${vi}`}>{cols.map((c, ci) => (
                      <td key={c.key} className={c.left ? 'tl' : ''} style={ci === nameCol ? { paddingLeft: 26 } : null}>
                        {ci === nameCol ? `↳ ${v.sku}` : c.left ? '' : (c.f ? c.f(c.v(v), v) : c.v(v))}
                      </td>
                    ))}</tr>
                  ))}
                </Fragment>
              )
            })}
            {rows.length === 0 && <tr><td colSpan={cols.length} className="tl" style={{ textAlign: 'center', color: '#76807b', padding: 24 }}>No data</td></tr>}
            {rows.length > 0 && total && (
              <tr className="tot">{cols.map((c, ci) => (
                <td key={c.key} className={c.left ? 'tl' : ''}>{ci === 0 ? 'Total' : c.left ? '' : (c.f ? c.f(c.v(total), total) : c.v(total))}</td>
              ))}</tr>
            )}
          </tbody>
        </table>
      </div>
      {(() => {
        const more = limitRows > 0 && rows.length > limitRows && <button type="button" className="lk2" style={{ marginLeft: 'auto', flex: 'none' }} onClick={va.show}>{`Show all ${rows.length}`}</button>
        if (!foot && !more) return null
        return <div className="ft" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>{foot ? <span>{foot}</span> : null}{more}</div>
      })()}
      {va.open && <ViewAllModal title={title} sub="Sorted as the table; SKU rows are in the card (expand a product)" noun="rows" rows={rows} rowKey={r => r._id}
        columns={cols.map(c => ({ key: c.key, label: c.label, num: !c.left, value: c.v, render: c.f ? r => c.f(c.v(r), r) : undefined, text: r => { const v = c.v(r); return v == null ? '' : typeof v === 'number' ? String(Math.round(v * 100) / 100) : String(v) } }))}
        defaultSort={{ key: sort.key, dir: sort.dir === 'asc' ? 1 : -1 }} fileName={`return_analysis_${title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`} onClose={va.close} />}
    </>
  )
}

const Basis = ({ value, onChange }) => <Seg label="Show by" value={value} onChange={onChange} options={[['revenue', 'Revenue'], ['qty', 'Qty']]} />
const Search = ({ value, onChange, placeholder }) => <input className="inp" style={{ minWidth: 170 }} type="search" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
const money = v => fmt(v)
const rateCols = () => [
  { key: 'cancel', label: 'Cancel %', v: r => r.cancel, f: v => <Pill k="cancelPct" v={v} /> },
  { key: 'rto', label: 'RTO %', v: r => r.rto, f: v => <Pill k="rtoPct" v={v} /> },
  { key: 'cir', label: 'CIR %', v: r => r.cir, f: v => <Pill k="cirPct" v={v} /> },
  { key: 'total', label: 'Total return %', v: r => r.total, f: v => <Pill k="totalReturnPct" v={v} />, bold: true },
  { key: 'exch', label: 'Exchange %', v: r => r.exch, f: v => <Pill k="exchangePct" v={v} /> },
]

// ── 2. By product ──
// Exception to the no-inner-scroll rule (owner request): all rows scroll inside a fixed-height table, sticky header + Total; ~12 rows visible.
const BYP_H = 466
function ByProduct({ data }) {
  const [basis, setBasis] = useState('revenue')
  const [q, setQ] = useState('')
  const rows = useMemo(() => {
    const ql = q.trim().toLowerCase()
    return (data.categoryTable || []).filter(r => !ql || `${r.category} ${r.subCategory}`.toLowerCase().includes(ql)).map(r => ({ ...enrich(r, basis), _id: `${r.category}::${r.subCategory}` }))
  }, [data.categoryTable, q, basis])
  const hasOrders = (data.categoryTable || []).some(r => r.orders > 0)
  const total = useMemo(() => { const t = totalsOf(rows, basis); return !q.trim() && data.kpis?.orders != null ? { ...t, orders: data.kpis.orders } : t }, [rows, basis, q, data.kpis])
  const rc = rateCols()
  const cols = [
    { key: 'category', label: 'Category', left: true, cat: true, v: r => r.category || '' },
    { key: 'subCategory', label: 'Product', left: true, name: true, v: r => r.subCategory || '' },
    ...(hasOrders ? [{ key: 'orders', label: 'Orders', v: r => r.orders, f: fmtN }] : []),
    { key: 'qty', label: 'Qty', v: r => r.qty, f: fmtN },
    { key: 'revenue', label: 'Gross revenue', v: r => r.revenue, f: money },
    ...rc,
    { key: 'retained', label: 'Retained revenue', v: r => r.retained, f: money },
    { key: 'retainedPct', label: 'Retained %', v: r => r.retainedPct, f: p1 },
  ]
  const csv = () => exportCSV(rows.map(r => ({ Category: r.category, Product: r.subCategory, ...(hasOrders ? { Orders: r.orders } : {}), Qty: r.qty, 'Gross revenue': Math.round(r.revenue), 'Cancel %': r.cancel?.toFixed(2), 'RTO %': r.rto?.toFixed(2), 'CIR %': r.cir?.toFixed(2), 'Total return %': r.total?.toFixed(2), 'Exchange %': r.exch?.toFixed(2), 'Returned Rs': Math.round(r.lost), 'Retained revenue': Math.round(r.retained), 'Retained %': r.retainedPct?.toFixed(2), Basis: basis === 'qty' ? 'qty' : 'revenue' })), 'd2c_return_analysis_by_product.csv')
  return (
    <section className="card" aria-label="By product">
      <div className="ct"><div><h3>By product</h3><span className="s">expand a product for its SKUs</span></div>
        <div className="tools" style={{ margin: 0 }}><Search value={q} onChange={setQ} placeholder="Search products…" /><Basis value={basis} onChange={setBasis} />
          <button type="button" className="btn ghost" onClick={csv}>↓ CSV</button></div></div>
      <RTable title="By product" cols={cols} rows={rows} total={total} defaultSort="revenue" limitRows={12} scrollH={BYP_H} minW={0}
        foot={<>{hasOrders ? 'An order is counted once under every product it contains, so product rows can add up to more orders than the total. ' : ''}Total return = cancel + RTO + CIR · total row weighted by {basis === 'qty' ? 'units' : 'gross revenue'} · <span className="ha">amber</span> near the limit, <span className="hb">red</span> over it (Cancel 3 / 4, RTO 9 / 12, CIR 9 / 12, Exchange 6 / 8, Total 23 / 25 %)</>}
        getSub={r => (data.skuVariants?.[r._id] || []).map(v => ({ ...enrich(v, basis), sku: v.sku }))} />
    </section>
  )
}

// ── 3. Why customers return ──
function Why({ data }) {
  const [kind, setKind] = useState('all')
  const [product, setProduct] = useState([])
  const [open, setOpen] = useState({})
  const bySub = useMemo(() => data.reasonsBySubCategory || [], [data])
  const products = useMemo(() => reasonProducts(bySub), [bySub])
  const productCounts = useMemo(() => Object.fromEntries(products.map(p => [p.name, p.count])), [products])
  const list = useMemo(() => reasonsForProducts(kind, data.returnReasons || [], data.exchangeReasons || [], bySub, product), [kind, data, product, bySub])
  const groups = useMemo(() => groupReasons(list), [list])
  const { total, owners } = useMemo(() => ownerTotals(groups), [groups])
  const hasPrev = !!(data.prevReturnReasons || data.prevExchangeReasons)
  const change = useMemo(() => (hasPrev && !product.length ? reasonShareChange(groups, groupReasons(reasonsForProducts(kind, data.prevReturnReasons || [], data.prevExchangeReasons || [], [], []))) : null), [hasPrev, product, groups, kind, data.prevReturnReasons, data.prevExchangeReasons])
  const totRev = groups.reduce((s, g) => s + g.revenueImpact, 0)
  const max = Math.max(...groups.map(g => g.count), 1)
  const catOf = useMemo(() => { const m = {}; (data.categoryTable || []).forEach(r => { m[r.subCategory] = r.category }); return m }, [data.categoryTable])
  const grid = useMemo(() => reasonByCategory(pickBySub(bySub, product), kind, catOf), [bySub, kind, catOf, product])
  const tk = useMemo(() => reasonTakeaways(grid), [grid])
  return (
    <section className="card why" aria-label="Why customers return">
      <div className="ct"><div><h3>Why customers return</h3><span className="s">reasons for CIR and exchange, and who can fix them</span></div>
        <div className="tools" style={{ margin: 0 }}>
          <MultiPick options={products.map(p => p.name)} value={product} onChange={v => { setProduct(v); setOpen({}) }} allLabel="All products" noun="products" counts={productCounts} width={240} />
          <Seg label="Reason type" value={kind} onChange={v => { setKind(v); setOpen({}) }} options={REASON_KINDS.map(k => [k.id, k.label === 'Exch' ? 'Exchange' : k.label])} /></div></div>
      <div className="own">{owners.map(o => (
        <div key={o.owner}><div className="l">{OWNERS[o.owner].title}</div><div className="vrow"><span className="ovl">{o.share.toFixed(1)}%</span><span className="mu2">{fmtN(o.count)} orders · {fmt(o.revenueImpact)}</span></div><div className="mu2" style={{ fontSize: 11.5 }}>{OWNERS[o.owner].note}</div></div>
      ))}</div>
      <div className="g2" style={{ gap: 24 }}>
        <div className="wc">
          <div className="l" style={{ marginBottom: 4 }}>Reasons</div>
          <p className="sub1">click a reason for its sub-reasons</p>
          <div className="tw sc">
            <table className="t"><thead><tr><th className="tl">Reason</th><th className="tl">Owner</th><th /><th>Orders</th><th>Share</th><th>Revenue impact</th><th>vs prev <Info label="vs previous period" text={hasPrev ? 'Change in this reason\'s share of all reason orders against the previous period of the same length, in points. Not shown when products are selected: the previous period has no per-product reasons.' : NEEDS.prevReasons} /></th></tr></thead>
              <tbody>
                {groups.map(g => (
                  <Fragment key={g.reason}>
                    <tr>
                      <td className="tl nm" style={{ whiteSpace: 'normal' }}><span style={{ cursor: 'pointer' }} role="button" tabIndex={0} aria-expanded={!!open[g.reason]} onClick={() => setOpen(o => ({ ...o, [g.reason]: !o[g.reason] }))} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(o => ({ ...o, [g.reason]: !o[g.reason] })) } }}><span className={`chev ${open[g.reason] ? 'o' : ''}`}>▶</span>{reasonLabel(g.reason)}</span></td>
                      <td className="tl"><OwnerTag owner={g.owner} /></td>
                      <td style={{ width: '10%', minWidth: 30 }}><div className="tb"><span style={{ width: `${Math.max(1, g.count / max * 100)}%` }} /></div></td>
                      <td>{fmtN(g.count)}</td><td>{total ? (g.count / total * 100).toFixed(1) : 0}%</td><td>{fmt(g.revenueImpact)}</td><td>{change && change[g.reason] != null ? (Math.abs(change[g.reason]) < 0.05 ? <span className="pp nu">0.0 pt</span> : <span className={`pp ${change[g.reason] > 0 ? 'dn' : 'nu'}`}>{change[g.reason] > 0 ? '+' : '−'}{Math.abs(change[g.reason]).toFixed(1)} pt</span>) : <Placeholder title={!hasPrev ? NEEDS.prevReasons : 'Previous-period reasons are not split by product'}>—</Placeholder>}</td>
                    </tr>
                    {open[g.reason] && [...g.subs].sort((a, b) => b.count - a.count).map((s, si) => (
                      <tr className="sub" key={`${s.subReason}-${si}`}><td className="tl" style={{ paddingLeft: 26, whiteSpace: 'normal' }}>↳ {s.subReason}</td><td /><td /><td>{fmtN(s.count)}</td><td>{total ? (s.count / total * 100).toFixed(1) : 0}%</td><td>{fmt(s.revenueImpact)}</td><td /></tr>
                    ))}
                  </Fragment>
                ))}
                {groups.length === 0 && <tr><td colSpan={7} style={{ textAlign: 'center', color: '#76807b', padding: 24 }}>No data</td></tr>}
                {groups.length > 0 && <tr className="tot"><td className="tl">Total</td><td /><td /><td>{fmtN(total)}</td><td>100%</td><td>{fmt(totRev)}</td><td /></tr>}
              </tbody></table>
          </div>
        </div>
        <div className="wc">
          <div className="l" style={{ marginBottom: 4 }}>Reason mix by category <Info label="Reason mix" text="Each column adds to 100% of that category's reason rows. The order counts under each category come from the per-sub-category reason list (an order with items in two sub-categories counts in both), so use the shares, not the counts. Follows the product selection." /></div>
          <p className="sub1">each column = 100% of that category's returns</p>
          {grid.cats.length === 0 ? <div className="empty" style={{ flex: 1 }}>No reason data</div> : (
            <div className="tw sc">
              <table className="t hm" style={{ minHeight: '100%' }}><thead><tr><th className="tl">Reason</th>{grid.cats.map(c => <th key={c}>{c}<span className="cn">{fmtN(grid.totals[c])} orders</span></th>)}</tr></thead>
                <tbody>{grid.reasons.map(re => (
                  <tr key={re}><td className="tl" style={{ whiteSpace: 'normal' }}>{reasonLabel(re)}</td>{grid.cats.map(c => { const n = grid.pct(c, re), k = heatInk(grid.share(c, re)); return <td key={c} className="c" style={{ background: k.bg, color: k.color }}>{grid.share(c, re) > 0 ? `${n}%` : '–'}</td> })}</tr>
                ))}
                <tr className="tot"><td className="tl">Total</td>{grid.cats.map(c => <td key={c} className="c">100%</td>)}</tr></tbody></table>
            </div>
          )}
          <div className="hl"><span>Share of the category's returns:</span><span className="gr" aria-hidden="true">{[5, 15, 30, 45, 60].map(v => <i key={v} style={{ background: heatInk(v).bg }} />)}</span><span>darker = larger share</span></div>
          <div className="ins">{tk.length ? tk.map((t, i) => <div key={i}><b>{t.head}</b> {t.text}</div>) : <div className="mu2">Not enough reason data for takeaways.</div>}</div>
        </div>
      </div>
    </section>
  )
}

// ── 4. Where to act first ──
function ActFirst({ data, payment, setPayment }) {
  const [sortBy, setSortBy] = useState('lost')
  const va = useViewAll()
  const opts = (data.paymentTypeTable || []).map(r => r.paymentType).filter(Boolean)
  const base = useMemo(() => actFirstRows({ topProducts: data.topProducts || [], types: data.topProductsTypes || [], bySub: data.reasonsBySubCategory || [] }), [data])
  const rows = useMemo(() => [...base].sort((a, b) => (sortBy === 'pct' ? b.returnPct - a.returnPct : sortBy === 'qty' ? b.returnQtyLost - a.returnQtyLost : b.returnRevLost - a.returnRevLost)), [base, sortBy])
  const allLost = base.reduce((s, r) => s + r.returnRevLost, 0)
  const shown = rows.slice(0, 6)
  const topLost = shown.reduce((s, r) => s + r.returnRevLost, 0)
  return (
    <section className="card" aria-label="Where to act first">
      <div className="ct"><div><h3>Where to act first</h3><span className="s">products losing the most revenue to returns · ranked by {sortBy === 'lost' ? '₹ lost' : sortBy === 'pct' ? 'return %' : 'qty'}</span></div>
        <div className="tools" style={{ margin: 0 }}>
          <MultiPick options={opts} value={payment ? [payment] : []} onChange={v => setPayment(v[0] || '')} allLabel="Payment: all" noun="payment types" multi={false} />
          <Seg label="Rank by" value={sortBy} onChange={setSortBy} options={[['lost', '₹ lost'], ['pct', 'Return %'], ['qty', 'Qty']]} /></div></div>
      <div className="tw">
        <table className="t"><thead><tr><th className="tl">Product</th><th>₹ lost</th><th>Total return %</th><th>Category avg</th><th>Gap</th><th className="tl">Main type</th><th className="tl">Top reason <Info label="Top reason" text="The most common customer-return (CIR) reason for this product in the range. Cancel and RTO reasons are not in the data, so the reason may not explain the Main type." /></th>
          <th className="tl">6-month trend <Info label="6-month trend" text={NEEDS.trend6} /></th><th className="tl">Owner</th></tr></thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={`${r.category}::${r.subCategory}::${i}`}>
                <td className="tl nm" style={{ whiteSpace: 'normal' }}>{r.subCategory}<div className="mu2" style={{ fontSize: 11.5, fontWeight: 400 }}>{r.category}</div></td>
                <td><b style={{ color: '#2b3430' }}>{sortBy === 'qty' ? `${fmtN(r.returnQtyLost)} units` : fmt(r.returnRevLost)}</b>{sortBy === 'qty' && <div className="mu2" style={{ fontSize: 11.5 }}>{fmt(r.returnRevLost)}</div>}</td>
                <td><Pill k="totalReturnPct" v={r.returnPct} /></td>
                <td className="mu2">{p1(r.catAvg)}</td>
                <td>{r.gap != null && <span className={`pp ${Math.abs(r.gap) < 0.05 ? 'nu' : r.gap > 0 ? 'dn' : 'up'}`}>{r.gap > 0 ? '+' : r.gap < 0 ? '−' : ''}{Math.abs(r.gap).toFixed(1)} pt</span>}</td>
                <td className="tl">{r.main || '—'}</td>
                <td className="tl" style={{ whiteSpace: 'normal' }}>{r.reason ? reasonLabel(r.reason) : '—'}</td>
                <td className="tl"><Placeholder title={NEEDS.trend6}>needs data</Placeholder></td>
                <td className="tl">{r.reason ? <OwnerTag owner={r.owner} /> : '—'}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={9} style={{ textAlign: 'center', color: '#76807b', padding: 24 }}>No return data</td></tr>}
          </tbody></table>
      </div>
      <div className="ft"><span>Top {shown.length} of {rows.length} · these lose {fmt(topLost)}, {allLost > 0 ? (topLost / allLost * 100).toFixed(0) : 0}% of all returns</span>
        {rows.length > 6 && <button type="button" className="lk2" onClick={va.show}>{`Show all ${rows.length}`}</button>}</div>
      {va.open && <ViewAllModal title="Where to act first" sub={`Products losing the most revenue to returns · ranked by ${sortBy === 'lost' ? '₹ lost' : sortBy === 'pct' ? 'return %' : 'qty'}`} noun="products" rows={rows} rowKey={(r, i) => `${r.category}::${r.subCategory}::${i}`}
        columns={[{ key: 'subCategory', label: 'Product', text: r => `${r.subCategory} (${r.category})` }, { key: 'returnRevLost', label: '₹ lost', num: true, render: r => fmt(r.returnRevLost), text: r => String(Math.round(r.returnRevLost)) },
          { key: 'returnQtyLost', label: 'Units lost', num: true }, { key: 'returnPct', label: 'Total return %', num: true, render: r => p1(r.returnPct), text: r => String(r.returnPct) }, { key: 'catAvg', label: 'Category avg', num: true, render: r => p1(r.catAvg), text: r => String(r.catAvg) },
          { key: 'gap', label: 'Gap (pt)', num: true, render: r => (r.gap == null ? '' : `${r.gap > 0 ? '+' : ''}${r.gap.toFixed(1)}`) }, { key: 'main', label: 'Main type' }, { key: 'reason', label: 'Top reason', render: r => (r.reason ? reasonLabel(r.reason) : '—'), text: r => (r.reason ? reasonLabel(r.reason) : '') },
          { key: 'owner', label: 'Owner', value: r => (r.reason ? r.owner : ''), render: r => (r.reason ? <OwnerTag owner={r.owner} /> : '—') }]}
        defaultSort={{ key: sortBy === 'pct' ? 'returnPct' : sortBy === 'qty' ? 'returnQtyLost' : 'returnRevLost', dir: -1 }} fileName="return_analysis_where_to_act_first" onClose={va.close} />}
    </section>
  )
}

// ── 5a. By payment type ──
const BAR = { retained: '#1f5a3d', cancel: '#c9cfcb', rto: '#c9826f', cir: '#e2b8ab' }
function ByPayment({ data }) {
  const [basis, setBasis] = useState('revenue')
  const rows = useMemo(() => (data.paymentTypeTable || []).map(r => enrich(r, basis)), [data.paymentTypeTable, basis])
  const tot = useMemo(() => totalsOf(data.paymentTypeTable || [], basis), [data.paymentTypeTable, basis])
  const tk = useMemo(() => paymentTakeaways(data.paymentTypeTable || [], basis), [data.paymentTypeTable, basis])
  const bar = r => <div className="bb s" style={{ margin: 0 }}>{[['retained', r.retainedPct], ['cancel', r.cancel], ['rto', r.rto], ['cir', r.cir]].map(([k, v]) => <span key={k} style={{ width: `${Math.max(0, v || 0)}%`, background: BAR[k] }} />)}</div>
  return (
    <section className="card pc fh" aria-label="By payment type">
      <div className="ct"><div><h3>By payment type</h3><span className="s">where every ₹100 ordered ends up</span></div><Basis value={basis} onChange={setBasis} /></div>
      <div className="grow"><table className="t">
        <thead><tr><th className="tl">Payment</th><th className="tl">Where ₹100 goes</th><th>Cancel</th><th>RTO</th><th>CIR</th><th>Total</th><th>Retained</th></tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.paymentType}>
              <td className="tl"><b style={{ color: '#2b3430' }}>{r.paymentType}</b><div className="mu2" style={{ fontSize: 11.5 }}>{r.orders > 0 ? <>{fmtN(r.orders)} orders<br /></> : null}{fmtN(r.qty)} units<br />{fmt(r.revenue)}</div></td>
              <td className="tl" style={{ width: '16%', minWidth: 56 }}>{bar(r)}</td>
              <td><Pill k="cancelPct" v={r.cancel} /></td><td><Pill k="rtoPct" v={r.rto} /></td><td><Pill k="cirPct" v={r.cir} /></td>
              <td><b style={{ color: '#2b3430' }}><Pill k="totalReturnPct" v={r.total} /></b></td><td>{p1(r.retainedPct)}</td>
            </tr>
          ))}
          <tr className="tot"><td className="tl">Overall</td><td /><td>{p1(tot.cancel)}</td><td>{p1(tot.rto)}</td><td>{p1(tot.cir)}</td><td>{p1(tot.total)}</td><td>{p1(tot.retainedPct)}</td></tr>
        </tbody></table></div>
      <div className="bot">
        <div className="lg"><span><i style={{ background: BAR.retained }} />Retained</span><span><i style={{ background: BAR.cancel }} />Cancel</span><span><i style={{ background: BAR.rto }} />RTO</span><span><i style={{ background: BAR.cir }} />CIR</span></div>
        <div className="ins">{[0, 1].map(i => <div key={i}>{tk[i] ? <><b>{tk[i].head}</b> {tk[i].text}</> : null}</div>)}</div>
      </div>
    </section>
  )
}

// ── 5b. Cancellations by days after order ──
// Cancellation timing: api/return-analysis.js sets cancelTimingAvailable when the fact table has a Cancelled_At column (dbt change in DBT_CANCELLED_AT.md).
// Without it every cancellation is in '0-1', so the legend, bucket tooltip and takeaway boxes stay hidden. The page already handles real buckets and an 'Unknown' share.
const BUCKET_COLORS = ['#1f5a3d', '#2f7a55', '#5e9a78', '#8fb8a0', '#c4dccd']
function Cancels({ rows, available: CANCEL_TIMING_AVAILABLE = false }) {
  const [subs, setSubs] = useState([])
  const options = useMemo(() => [...new Set((rows || []).map(r => r.subCategory))].sort(), [rows])
  const chart = useMemo(() => {
    const mm = {}
    ;(rows || []).forEach(r => { mm[r.monthDt] = r.month })
    return Object.entries(mm).sort((a, b) => a[0].localeCompare(b[0])).map(([, month]) => {
      const row = { month, '0-1': 0, '2-4': 0, '5-7': 0, '8-10': 0, '10+': 0, Unknown: 0 }
      ;(rows || []).filter(r => r.month === month && (subs.length === 0 || subs.includes(r.subCategory))).forEach(r => { row[r.bucket] = (row[r.bucket] || 0) + r.cancelCount })
      row.total = BUCKETS.reduce((s, k) => s + row[k], 0)
      row.unknown = rows.filter(r => r.month === month && r.bucket === 'Unknown' && (subs.length === 0 || subs.includes(r.subCategory))).reduce((s, r) => s + r.cancelCount, 0)
      return row
    })
  }, [rows, subs])
  const sh = useMemo(() => cancelShares(rows, subs), [rows, subs])
  const pc = v => (v == null ? '—' : `${v.toFixed(0)}%`)
  return (
    <section className="card pc fh" aria-label="Cancellations by days after order">
      <div className="ct"><div><h3>Cancellations by days after order</h3><span className="s">last 6 months · hover for counts</span></div>
        <MultiPick options={options} value={subs} onChange={setSubs} allLabel="All sub-categories" noun="sub-categories" />
</div>
      {chart.length === 0 ? <div className="empty grow">No cancellation data</div> : (
        <div className="cbox"><div>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chart} margin={{ top: 18, right: 4, bottom: 0, left: 0 }} barCategoryGap={12}>
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#76807b' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#76807b' }} width={42} axisLine={false} tickLine={false} />
              <Tooltip isAnimationActive={false} cursor={{ fill: '#f3f6f4' }} wrapperStyle={{ pointerEvents: 'none', zIndex: 5 }} content={({ active, payload, label: l }) => {
                if (!active || !payload?.length) return null
                const b = payload[0].payload, t = b.total
                return <div style={{ background: '#fff', border: '1px solid #e3e9e5', borderRadius: 10, padding: '8px 12px', fontSize: 12, boxShadow: '0 8px 24px rgba(15,42,29,.12)' }}><b>{l} · {fmtN(t)} cancellations</b>{CANCEL_TIMING_AVAILABLE && BUCKETS.map((k, i) => <div key={k} style={{ display: 'flex', gap: 8, marginTop: 3 }}><i style={{ width: 8, height: 8, borderRadius: 2, background: BUCKET_COLORS[i], marginTop: 4 }} /><span style={{ flex: 1 }}>{k} days</span><b>{fmtN(b[k] || 0)}</b><span style={{ color: '#76807b' }}>{t ? Math.round((b[k] || 0) / t * 100) : 0}%</span></div>)}{CANCEL_TIMING_AVAILABLE && b.unknown > 0 && <div style={{ marginTop: 4, color: '#9aa39e', fontSize: 11 }}>timing unknown: {fmtN(b.unknown)} ({Math.round(b.unknown / (t + b.unknown) * 100)}%)</div>}</div>
              }} />
              {BUCKETS.map((k, i) => (
                <Bar key={k} dataKey={k} stackId="a" fill={BUCKET_COLORS[i]} maxBarSize={34} isAnimationActive={false}>
                  {i === BUCKETS.length - 1 && <LabelList dataKey="total" position="top" formatter={fmtN} style={{ fontSize: 10.5, fontWeight: 600, fill: '#18221d' }} />}
                </Bar>
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div></div>
      )}
      <div className="bot">
        {CANCEL_TIMING_AVAILABLE
          ? <div className="lg">{BUCKETS.map((k, i) => <span key={k}><i style={{ background: BUCKET_COLORS[i] }} />{k === '10+' ? '10+ days' : k.replace('-', '–') + (i === 0 ? ' days' : '')}</span>)}</div>
          : <div className="lg"><span><i style={{ background: BUCKET_COLORS[0] }} />Cancelled orders per month</span></div>}
        {CANCEL_TIMING_AVAILABLE
          ? (
            <div className="ins">
              <div><b>{pc(sh.within1)}</b> cancel within a day, usually before dispatch: no freight lost.{sh.unknownPct > 0.5 && <span style={{ color: '#9aa39e' }}> ({sh.unknownPct.toFixed(0)}% timing unknown)</span>}</div>
              <div><b>{pc(sh.after5)}</b> cancel after 5+ days, usually once the parcel is moving: these cost both ways.</div>
            </div>
          )
          : <div className="ins"><div style={{ display: 'flex', alignItems: 'center' }}><span className="ph" style={{ fontStyle: 'normal' }}>Cancellation timing isn't available yet</span></div></div>}
      </div>
    </section>
  )
}

// ── 6. Last 12 months ──
function Months({ data }) {
  const [view, setView] = useState('table')
  const [basis, setBasis] = useState('revenue')
  const nowMonth = todayIso().slice(0, 7)
  const rows = useMemo(() => (data.monthlyTable || []).map(r => ({ ...enrich(r, basis), _id: r.month })), [data.monthlyTable, basis])
  const total = useMemo(() => totalsOf(data.monthlyTable || [], basis), [data.monthlyTable, basis])
  const rc = rateCols()
  const cols = [
    { key: 'month', label: 'Month', left: true, name: true, v: r => r.month, f: (v, r) => (r.month ? <b>{monthLabel(r.month, r.month === nowMonth)}</b> : '') },
    ...((data.monthlyTable || []).some(r => r.orders > 0) ? [{ key: 'orders', label: 'Orders', v: r => r.orders, f: fmtN }] : []),
    { key: 'qty', label: 'Qty', v: r => r.qty, f: fmtN },
    { key: 'revenue', label: 'Gross revenue', v: r => r.revenue, f: money },
    ...rc.slice(0, 4),
    { key: 'lost', label: 'Returned ₹', v: r => r.lost, f: money },
    rc[4],
    { key: 'retained', label: 'Retained revenue', v: r => r.retained, f: money, bold: true },
    { key: 'retainedPct', label: 'Retained %', v: r => r.retainedPct, f: p1 },
  ]
  const chartRows = useMemo(() => [...rows].sort((a, b) => a.month.localeCompare(b.month)).map(r => ({ m: monthLabel(r.month, r.month === nowMonth), 'Total return %': +r.total.toFixed(2), 'Retained %': +r.retainedPct.toFixed(2) })), [rows, nowMonth])
  const csv = () => exportCSV([...rows].sort((a, b) => a.month.localeCompare(b.month)).map(r => ({ Month: r.month, Qty: r.qty, 'Gross revenue': Math.round(r.revenue), 'Cancel %': r.cancel?.toFixed(2), 'RTO %': r.rto?.toFixed(2), 'CIR %': r.cir?.toFixed(2), 'Total return %': r.total?.toFixed(2), 'Returned Rs': Math.round(r.lost), 'Exchange %': r.exch?.toFixed(2), 'Retained revenue': Math.round(r.retained), 'Retained %': r.retainedPct?.toFixed(2), Basis: basis === 'qty' ? 'qty' : 'revenue' })), 'd2c_return_analysis_last_12_months.csv')
  return (
    <section className="card" aria-label="Last 12 months">
      <div className="ct"><div><h3>Last 12 months</h3><span className="s">fixed window · the date range does not change it</span></div>
        <div className="tools" style={{ margin: 0 }}><Basis value={basis} onChange={setBasis} /><Seg label="View" value={view} onChange={setView} options={[['table', 'Table'], ['chart', 'Chart']]} />
          <button type="button" className="btn ghost" onClick={csv}>↓ CSV</button></div></div>
      {view === 'table'
        ? <><RTable cols={cols} rows={rows} total={total} defaultSort="month" minW={0} maxH={560} />
          <div className="ft"><span>* {monthLabel(nowMonth)} is still coming in: RTO and customer returns for its last ~2 weeks are not all recorded yet, so it will rise.</span></div></>
        : (
          <div style={{ height: 270 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartRows} margin={{ top: 8, right: 14, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="#eef1ef" vertical={false} />
                <XAxis dataKey="m" tick={{ fontSize: 11, fill: '#76807b' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tickFormatter={v => `${v}%`} tick={{ fontSize: 11, fill: '#76807b' }} width={44} axisLine={false} tickLine={false} />
                <Tooltip isAnimationActive={false} formatter={v => `${Number(v).toFixed(1)}%`} wrapperStyle={{ pointerEvents: 'none', zIndex: 5 }} contentStyle={{ borderRadius: 10, border: '1px solid #e3e9e5', fontSize: 12 }} />
                <Legend iconType="plainline" wrapperStyle={{ fontSize: 11.5 }} />
                <Line connectNulls type="monotone" dataKey="Total return %" stroke="#18221d" strokeWidth={2} dot={{ r: 3, fill: '#fff' }} isAnimationActive={false} />
                <Line connectNulls type="monotone" dataKey="Retained %" stroke="#5e9a78" strokeWidth={2} dot={{ r: 3, fill: '#fff' }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
    </section>
  )
}

function Exchanges({ data, filters }) {
  const rows = data.exchangeSkuDetail || []
  const [q, setQ] = useState('')
  const [sort, setSort] = useState({ key: 'exchQty', dir: 'desc' })
  const ql = q.trim().toLowerCase()
  const filtered = ql ? rows.filter(r => [r.sku, r.subCategory, r.category].some(x => x?.toLowerCase().includes(ql))) : rows
  const sorted = useMemo(() => [...filtered].sort((a, b) => { const av = a[sort.key], bv = b[sort.key], s = sort.dir === 'asc' ? 1 : -1; return typeof av === 'string' ? s * av.localeCompare(bv || '') : s * ((av ?? -Infinity) - (bv ?? -Infinity)) }), [filtered, sort])
  const th = (key, label, right) => <th className={`s ${right ? 'r' : ''} ${key === 'sku' ? 'f1' : ''}`} style={right ? { textAlign: 'right' } : null} onClick={() => setSort(s => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }))}>{label}{sort.key === key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</th>
  const swap = (sku, pct) => (sku ? `${sku}${pct != null ? ` · ${pct.toFixed(1)}%` : ''}` : '')
  return (
    <section className="card" aria-label="Exchanges by SKU">
      <div className="ct"><div><h3>Exchanges by SKU</h3><span className="s">What customers swap to</span></div>
        <div className="tools" style={{ margin: 0 }}><Search value={q} onChange={setQ} placeholder="Search SKU / product…" /><button type="button" className="btn ghost" disabled={!rows.length} onClick={() => exportExchangeCsv(rows, filters.start, filters.end)}>↓ CSV</button></div></div>
      {rows.length === 0 ? <div className="empty">No exchange data for this range</div> : (
        <div className="tw">
          <table className="tb exs" style={{ minWidth: 760 }}>
            <thead><tr>{th('sku', 'SKU / product')}{th('totalQty', 'Total qty', 1)}{th('exchQty', 'Exch qty', 1)}{th('exchPct', 'Exch %', 1)}{th('exchRev', 'Exch revenue', 1)}{th('top1Pct', 'Most common swap')}{th('top2Pct', '2nd')}{th('top3Pct', '3rd')}</tr></thead>
            <tbody>
              {sorted.map((r, i) => { const t = exchTone(r.exchPct); const ss = sizeSwapPct(r); return (
                <tr key={`${r.sku}-${i}`}>
                  <td className="nm f1" title={`${r.category} · ${r.subCategory}`}><div style={{ fontWeight: 600 }}>{r.sku}</div><div className="m" style={{ fontSize: 11.5, fontWeight: 400, overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 190 }}>{r.subCategory}</div></td>
                  <td className="r m">{fmtN(r.totalQty)}</td><td className="r b">{fmtN(r.exchQty)}</td>
                  <td className={`r ${t === 'bad' ? 'red' : t === 'warn' ? 'amb' : ''}`} style={{ fontWeight: 700 }}>{p1(r.exchPct)}</td>
                  <td className="r">{fmt(r.exchRev)}</td>
                  <td className="nm sw1" title={swap(r.top1Sku, r.top1Pct)}>{swap(r.top1Sku, r.top1Pct)}{ss != null && <span className="xr">size swap</span>}</td>
                  <td className="nm m sw2" title={swap(r.top2Sku, r.top2Pct)}>{swap(r.top2Sku, r.top2Pct)}</td>
                  <td className="nm m sw3" title={swap(r.top3Sku, r.top3Pct)}>{swap(r.top3Sku, r.top3Pct)}</td>
                </tr>
              ) })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export default function ReturnAnalysisV2({ filters, setFilters, subCatFirstOrderMap, onBack, onMenuExtra, expectedPct = null }) {
  const [payment, setPayment] = useState('')
  const [view, setView] = useState('returns')
  // the sub-channel kept from the D2C tab can be 'ShopifyIndia' (Overall): the route only knows MyFrido / Mobility / all
  const raFilters = useMemo(() => ({ ...filters, subChannel: filters.subChannel === 'MyFrido' || filters.subChannel === 'Mobility' ? filters.subChannel : '' }), [filters])
  const { data, loading, error, retry } = useReturnAnalysis({ filters: raFilters, subCatFirstOrderMap, topProductsPaymentType: payment })
  const actions = useReturnAnalysisActions({ data, filters })
  const sub = filters.subChannel === 'MyFrido' ? 'MyFrido' : filters.subChannel === 'Mobility' ? 'Mobility' : 'all'
  const setSub = v => setFilters(f => ({ ...f, subChannel: v === 'all' ? '' : v }))
  const range = filters.start && filters.end ? fmtDateRangeHuman(filters.start, filters.end) : ''
  useEffect(() => {
    if (!onMenuExtra) return
    onMenuExtra(data ? [
      { id: 'ra-cat-csv', label: 'Return rates by product', group: 'Export (CSV)', onSelect: () => exportCSV(data.categoryTable, 'd2c_return_analysis_category.csv') },
      { id: 'ra-exch-csv', label: 'Exchanges by SKU', group: 'Export (CSV)', onSelect: () => exportExchangeCsv(data.exchangeSkuDetail || [], filters.start, filters.end) },
    ] : [])
  }, [onMenuExtra, data, filters.start, filters.end])
  useEffect(() => () => onMenuExtra?.(null), [onMenuExtra])
  const filt = []
  if (filters.category?.length) filt.push(`${filters.category.length} categor${filters.category.length === 1 ? 'y' : 'ies'}`)
  if (filters.subCategory?.length) filt.push(`${filters.subCategory.length} sub-categor${filters.subCategory.length === 1 ? 'y' : 'ies'}`)
  if (filters.productAge) filt.push(`launch age: ${filters.productAge === 'new' ? 'new (≤ 90 days)' : 'older'}`)
  return (
    <div className="sv2 ra page">
      <style>{SV2_CSS}{CSS}</style>
      <div className="hd">
        <button type="button" className="back" onClick={() => { onBack(); }}>← D2C</button>
        <h2>Return analysis</h2>
        <Seg label="Sub-channel" value={sub} onChange={setSub} options={[['all', 'Overall'], ['MyFrido', 'MyFrido'], ['Mobility', 'Mobility']]} />
        <span className="sp" />
        <Seg label="View" value={view} onChange={setView} options={[['returns', 'Returns'], ['exchange', 'Exchange analysis']]} />
      </div>
      {error && !loading && <CardError retry={retry} height={120} detail={error} />}
      {!data && loading && <SkeletonStack layout="sales" label="Loading return analysis" />}
      {data && (
        <>
          {view === 'returns' ? (
            <>
              <Headline data={data} filters={filters} expectedPct={expectedPct} />
              <SalesActions actions={actions} />
              <SectionHeading title="Return drivers" />
              <ByProduct data={data} />
              <Why data={data} />
              <ActFirst data={data} payment={payment} setPayment={setPayment} />
              <div className="g2"><ByPayment data={data} /><Cancels rows={data.cancelByBucket} available={!!data.cancelTimingAvailable} /></div>
              <SectionHeading title="Trend over time" />
              <Months data={data} />
            </>
          ) : <Exchanges data={data} filters={filters} />}
          <div className="card" style={{ padding: '14px 22px' }}>
            <div className="ds2"><span><b>Data</b> · {range}{filters.subChannel === 'MyFrido' || filters.subChannel === 'Mobility' ? ` · ${filters.subChannel}` : ' · all D2C'}</span>
              <span>Honoured: date range, sub-channel, category, sub-category, launch age{filt.length ? ` (now: ${filt.join(', ')})` : ''}.</span>
              <span>Not applied: SKU, payment type, voucher.</span></div>
          </div>
        </>
      )}
    </div>
  )
}
