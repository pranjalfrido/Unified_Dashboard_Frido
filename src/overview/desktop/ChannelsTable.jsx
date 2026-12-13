import { useEffect, useRef, useState } from 'react'
import { fmt, fmtN } from './money.js'
import { deltaView } from './delta.js'
import Spark from './Spark.jsx'
import { channelRows } from './channelsData.js'
import { channelReturnPcts } from './overviewDesktopData.js'
import { todayIST } from './salesTrendData.js'
import { salesMetrics } from '../overviewMetrics.js'
import Info, { INFO_CSS } from './InfoTip.jsx'

export const CT2_CSS = `
.ov-sec{display:block;margin:10px 0 12px}
.ov-sec h2{margin:0;font-size:20px;font-weight:700;letter-spacing:-.015em;color:#18221d}
.ov-sec .ln{display:none}
.ct2{background:#fff;border:1px solid #e3e9e5;border-radius:18px;box-shadow:0 1px 2px rgba(15,42,29,.03),0 8px 24px rgba(15,42,29,.04);padding:16px 20px 12px;margin:0 0 20px;font-variant-numeric:tabular-nums}
.ct2-h{display:flex;align-items:center;gap:12px;margin-bottom:10px}
.ct2-h h3{margin:0;font-size:15px;font-weight:700;color:#18221d}.ct2-h h3 span{font-size:12px;font-weight:500;color:#76807b;margin-left:10px}
.ct2-h .r{margin-left:auto;display:flex;align-items:center;gap:14px}
.ct2-seg{display:inline-flex;background:#f1f4f2;border-radius:9px;padding:3px;gap:2px}
.ct2-seg button{font:inherit;font-size:12px;font-weight:600;color:#76807b;background:none;border:0;border-radius:7px;padding:5px 11px;cursor:pointer;white-space:nowrap}
.ct2-seg button[aria-pressed=true]{background:#fff;color:#18221d;box-shadow:0 1px 2px rgba(0,0,0,.08)}
.ct2 ::-webkit-scrollbar,.rc-c::-webkit-scrollbar{width:4px;height:4px}.ct2 ::-webkit-scrollbar-thumb,.rc-c::-webkit-scrollbar-thumb{background:#cfd8d3;border-radius:4px}.ct2,.rc-c{scrollbar-width:thin}
.ct2 button:focus-visible{outline:2px solid #1f5a3d;outline-offset:1px}
.ct2 .lk{font:inherit;font-size:12.5px;font-weight:600;color:#1f5a3d;background:none;border:0;cursor:pointer;padding:0}.ct2 .lk:hover{text-decoration:underline}
.ct2 table{width:100%;border-collapse:collapse;table-layout:fixed}
.ct2 th{font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#76807b;text-align:left;padding:6px 8px;border-bottom:1px solid #eef1ef;white-space:nowrap}
.ct2 td{padding:9px 8px;border-bottom:1px solid #f3f5f4;font-size:13px;color:#18221d;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ct2 .r{text-align:right}
.ct2 th.r{text-align:right}
.ct2 tr:last-child td{border-bottom:0}
.ct2 .ct2sc{max-height:425px;overflow:auto;scrollbar-width:thin}.ct2 .ct2sc::-webkit-scrollbar{width:4px}.ct2 .ct2sc::-webkit-scrollbar-thumb{background:#cfd8d3;border-radius:4px}
.ct2 .ct2sc th{position:sticky;top:0;background:#fff;z-index:2}.ct2 .ct2sc tr.adj td{position:sticky;bottom:0;background:#fff;border-top:1px solid #eef1ef;z-index:1}
.ct2 .nm{display:flex;align-items:center;gap:9px;font-weight:600}.ct2 .nm img{width:20px;height:20px;object-fit:contain;border-radius:5px;background:#f5f5f5;flex:none}
.ct2 .nm .ph{width:20px;height:20px;border-radius:5px;background:#e6f0ea;color:#1f5a3d;font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center;flex:none}
.ct2 .sh{display:flex;align-items:center;gap:8px}.ct2 .sh .b{flex:1;max-width:180px;height:6px;border-radius:4px;background:#eef2f0;overflow:hidden;min-width:30px}.ct2 .sh .b i{display:block;height:100%;background:#1f5a3d;border-radius:4px}.ct2 .sh span{color:#5d6762;font-size:12px;min-width:38px;text-align:right}
.ct2 .pl{display:inline-block;font-size:11.5px;font-weight:700;border-radius:999px;padding:1px 8px;line-height:18px}
.pl.up{background:#e3f3ea;color:#1f8a4c}.pl.dn{background:#fbe5e2;color:#c0392b}.pl.zero{background:#eef1ef;color:#76807b;font-weight:600}.pl.warn{background:#fbf0d9;color:#9a6a12}.pl.good{background:#e3f3ea;color:#1f8a4c}.pl.bad{background:#fbe5e2;color:#c0392b}
.ct2 .m{color:#9aa39e}
.ct2 tr.more td{color:#1f5a3d;font-weight:600;cursor:pointer;background:#f8faf9;font-size:12.5px;white-space:normal}
.ct2 tr.more:hover td{background:#eff5f1}
.ct2 tr.more button{font:inherit;color:inherit;font-weight:inherit;background:none;border:0;cursor:pointer;padding:0;text-align:left}
.ct2 tr.sub td{background:#fcfdfc}
.ct2 tr.adj td{color:#76807b;font-size:12.5px}.ct2 tr.adj .ph{background:#eef1ef;color:#76807b}
.ct2-note{font-size:11.5px;color:#9a6a12;margin:6px 0 0}
`

const ADJ_TIP = "The Gross tile is one all-channel total. Myntra's row also includes an estimate for days its report has not arrived yet; the total does not (Flipkart's estimate is in both). This row takes that estimate out so the rows add up to the tile. For 1–11 Dec the whole gap was Myntra's estimate (₹6,78,410), found by splitting the period by channel in BigQuery; Offline credit notes were not the cause. Shown only when the gap is more than ₹1."

export const Delta = ({ value, blank }) => {
  if (blank) return <span className="m" title="Today is partial, so the change is hidden">—</span>
  const v = deltaView(value)
  if (!v) return <span className="m">—</span>
  return <span className={`pl ${v.zero ? 'zero' : v.good ? 'up' : 'dn'}`}>{v.arrow && `${v.arrow} `}{v.text}</span>
}

function Row({ r, mode, cols, partial, logos, sub, onOpen }) {
  const rp = r.returnPct
  return (
    <tr className={sub ? 'sub' : undefined} style={onOpen ? { cursor: 'pointer' } : undefined} onClick={onOpen ? () => onOpen(r.key) : undefined} tabIndex={onOpen ? 0 : undefined} onKeyDown={onOpen ? e => { if (e.key === 'Enter') onOpen(r.key) } : undefined}>
      <td><span className="nm">{logos[r.key] ? <img src={logos[r.key]} alt="" /> : <span className="ph">{r.name.slice(0, 2).toUpperCase()}</span>}{r.name}</span></td>
      <td className="r"><b>{fmt(r.value)}</b></td>
      <td><span className="sh"><span className="b"><i style={{ width: `${Math.min(100, r.share)}%` }} /></span><span>{r.share.toFixed(1)}%</span></span></td>
      <td className="r"><Delta value={r.delta} blank={partial} /></td>
      {cols.orders && <td className="r">{fmtN(r.orders)}</td>}
      {cols.aov && <td className="r">{r.aov != null ? `₹${Math.round(r.aov).toLocaleString('en-IN')}` : '—'}</td>}
      <td className="r">{r.other != null ? fmt(r.other) : '—'}</td>
      <td className="r">{rp == null ? <span className="m" title="No return data for this channel">—</span> : r.returnStatus ? <span className={`pl ${r.returnStatus}`}>{rp.toFixed(1)}%</span> : `${rp.toFixed(1)}%`}</td>
      {cols.spark && <td className="r"><Spark values={r.spark} color={mode === 'net' ? '#0D9E68' : '#1f5a3d'} width={84} height={22} /></td>}
    </tr>
  )
}

export default function ChannelsTable({ data, filters, logos = {}, onOpenSales, bare = false, onRowOpen = null }) {
  const ref = useRef(null)
  const [w, setW] = useState(1000)
  const [mode, setMode] = useState('gross')
  const [open, setOpen] = useState(false)
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(([e]) => setW(e.contentRect.width)); ro.observe(el); return () => ro.disconnect() }, [])
  const cols = bare ? { spark: w >= 900, aov: w >= 800, orders: w >= 730 } : { spark: w >= 840, aov: w >= 740, orders: w >= 660 }
  const today = todayIST()
  const last = data.dailyArr?.[data.dailyArr.length - 1]?.date
  const partial = !!filters?.end && filters.end >= today && last === today
  const m = salesMetrics(data)
  const t = channelRows({ chMap: data.chMap, prevChMap: data.prevChMap, dailyArr: data.dailyArr, chReturn: channelReturnPcts(data), mode, tileTotal: mode === 'net' ? m.netRevenueCalc : m.totalRev })
  const foldedNames = t.folded.map(r => r.name).join(', ')
  const span = 4 + (cols.orders ? 1 : 0) + (cols.aov ? 1 : 0) + 2 + (cols.spark ? 1 : 0)
  return (
    <>
      <style>{CT2_CSS}{INFO_CSS}</style>
      {!bare && <div className="ov-sec"><h2>Where did the revenue come from?</h2><div className="ln" /></div>}
      <section className="ct2" aria-label="Channels" ref={ref} style={bare ? { margin: 0 } : undefined}>
        <div className="ct2-h">
          <h3>Channels<span>{bare ? `all ${t.count} channels · click a row to open its tab` : `${t.count} active · sorted by ${mode === 'net' ? 'net revenue' : 'revenue'}`}</span></h3>
          <div className="r">
            <div className="ct2-seg" role="group" aria-label="Revenue basis">
              <button type="button" aria-pressed={mode === 'gross'} onClick={() => setMode('gross')}>Gross</button>
              <button type="button" aria-pressed={mode === 'net'} onClick={() => setMode('net')}>Net</button>
            </div>
            {!bare && <button type="button" className="lk" onClick={onOpenSales}>Open Sales →</button>}
          </div>
        </div>
        <div className={bare ? 'ct2sc' : undefined}>
        <table>
          <colgroup>
            <col style={{ width: bare ? (cols.spark ? '16%' : '19%') : '17%' }} /><col style={{ width: bare ? (cols.spark ? '11%' : '14%') : '11%' }} /><col />
            <col style={{ width: bare && cols.spark ? '9%' : '10%' }} />{cols.orders && <col style={{ width: bare && cols.spark ? '8%' : '9%' }} />}{cols.aov && <col style={{ width: bare && cols.spark ? '8%' : '9%' }} />}<col style={{ width: bare && cols.spark ? '10%' : '11%' }} /><col style={{ width: bare ? (cols.spark ? '9%' : '12%') : '9%' }} />{cols.spark && <col style={{ width: '112px' }} />}
          </colgroup>
          <thead><tr>
            <th>Channel</th><th className="r">{mode === 'net' ? 'Net revenue' : 'Revenue'}</th><th>Share</th><th className="r">vs prev</th>
            {cols.orders && <th className="r">Orders</th>}{cols.aov && <th className="r">AOV</th>}<th className="r">{mode === 'net' ? 'Gross rev' : 'Net rev'}</th><th className="r">Return %</th>{cols.spark && <th className="r">Daily trend</th>}
          </tr></thead>
          <tbody>
            {(bare ? [...t.rows, ...t.folded] : t.rows).map(r => <Row key={r.key} r={r} mode={mode} cols={cols} partial={partial} logos={logos} onOpen={onRowOpen} />)}
            {!bare && t.folded.length > 0 && (
              <tr className="more"><td colSpan={span}>
                <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)}>
                  {open ? '▴' : '▾'} {t.folded.length} smaller channel{t.folded.length > 1 ? 's' : ''} · {foldedNames} · {fmt(t.foldedTotal)} together ({t.foldedShare.toFixed(1)}%)
                </button>
              </td></tr>
            )}
            {open && t.folded.map(r => <Row key={r.key} r={r} mode={mode} cols={cols} partial={partial} logos={logos} sub onOpen={onRowOpen} />)}
            {t.adjustment !== 0 && (
              <tr className="adj">
                <td><span className="nm"><span className="ph">±</span>Not in the page total <Info label="Why is this row here?" text={ADJ_TIP} /></span></td>
                <td className="r"><b>{fmt(t.adjustment)}</b></td>
                <td><span className="sh"><span className="b" /><span>{t.adjustmentShare.toFixed(1)}%</span></span></td>
                <td className="r"><span className="m">—</span></td>
                {cols.orders && <td className="r"><span className="m">—</span></td>}{cols.aov && <td className="r"><span className="m">—</span></td>}
                <td className="r"><span className="m">—</span></td><td className="r"><span className="m">—</span></td>{cols.spark && <td />}
              </tr>
            )}
          </tbody>
        </table>
        </div>
        {partial && <div className="ct2-note">Today is partial, so the change vs the previous period is hidden.</div>}
      </section>
    </>
  )
}
