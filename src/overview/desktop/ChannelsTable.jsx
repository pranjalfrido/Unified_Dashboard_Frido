import { useEffect, useRef, useState } from 'react'
import { Seg } from '../../shell/Seg.jsx'
import { fmt, fmtN } from './money.js'
import { rsTotalCol } from '../../shell/rupees.js'
import { fmtUnit } from '../../utils.js'
import { deltaView } from './delta.js'
import Spark from './Spark.jsx'
import { channelRows, channelGroups } from './channelsData.js'
import { channelReturnPcts, channelReturnParts } from './overviewDesktopData.js'
import { todayIST } from './salesTrendData.js'
import { salesMetrics } from '../overviewMetrics.js'
import Info, { INFO_CSS } from './InfoTip.jsx'
import HourlyLink from '../../sales/d2c/hourly/HourlyLink.jsx'
import { UNITS_AS_ORDERS_TIP } from '../../unitsAsOrders.js'
import SectionHeading from '../../shell/SectionHeading.jsx'

export const CT2_CSS = `
.ct2{background:#fff;border:1px solid #e3e9e5;border-radius:18px;box-shadow:0 1px 2px rgba(15,42,29,.03),0 8px 24px rgba(15,42,29,.04);padding:var(--card-pad,16px 20px 12px);margin:0 0 16px;font-variant-numeric:tabular-nums}
.ct2-h{display:flex;align-items:center;gap:12px;margin-bottom:10px}
.ct2-h h3{margin:0;font-size:15px;font-weight:700;color:#18221d}.ct2-h h3 span{font-size:12px;font-weight:500;color:#76807b;margin-left:10px}
.ct2-h .r{margin-left:auto;display:flex;align-items:center;gap:14px}
.ct2 ::-webkit-scrollbar,.rc-c::-webkit-scrollbar{width:4px;height:4px}.ct2 ::-webkit-scrollbar-thumb,.rc-c::-webkit-scrollbar-thumb{background:#cfd8d3;border-radius:4px}.ct2,.rc-c{scrollbar-width:thin}
.ct2 button:focus-visible{outline:2px solid #1f5a3d;outline-offset:1px}
.ct2 .lk{font:inherit;font-size:12.5px;font-weight:600;color:#1f5a3d;background:none;border:0;cursor:pointer;padding:0}.ct2 .lk:hover{text-decoration:underline}
.ct2 table{width:100%;border-collapse:collapse;table-layout:fixed}
.ct2 th{font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#76807b;text-align:left;padding:6px 8px;border-bottom:1px solid #eef1ef;white-space:nowrap}
.ct2 td{padding:9px 8px;border-bottom:1px solid #f3f5f4;font-size:13px;color:#18221d;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ct2 .r{text-align:right}
.ct2 th.r{text-align:right}
.ct2 tr:last-child td{border-bottom:0}
.ct2 .ct2sc{max-height:640px;overflow:auto;scrollbar-width:thin}.ct2 .ct2sc::-webkit-scrollbar{width:4px}.ct2 .ct2sc::-webkit-scrollbar-thumb{background:#cfd8d3;border-radius:4px}
.ct2 .ct2sc th{position:sticky;top:0;background:#fff;z-index:3}.ct2 .ct2sc tr.adj td{position:sticky;bottom:0;background:#fff;border-top:1px solid #eef1ef;z-index:3}
.ct2 .ct2sc th:first-child,.ct2 .ct2sc tr.adj td:first-child{z-index:5}
.ct2 .nm{display:flex;align-items:center;gap:9px;font-weight:600}.ct2 .nm img{width:20px;height:20px;object-fit:contain;border-radius:5px;background:#f5f5f5;flex:none}
.ct2 .nm i.dt{width:8px;height:8px;border-radius:50%;background:#1f5a3d;flex:none;margin:0 6px 0 4px}.ct2 tr.um .nm i.dt{background:#6b7c86}
.ct2 .nm .ph{width:20px;height:20px;border-radius:5px;background:#e6f0ea;color:#1f5a3d;font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center;flex:none}
.ct2 .sh{display:flex;align-items:center;gap:8px}.ct2 .sh .b{flex:1;max-width:180px;height:6px;border-radius:4px;background:#eef2f0;overflow:hidden;min-width:30px}.ct2 .sh .b i{display:block;height:100%;background:#1f5a3d;border-radius:4px}.ct2 .sh span{color:#5d6762;font-size:12px;min-width:38px;text-align:right}
.ct2 .pl{display:inline-block;font-size:11.5px;font-weight:700;border-radius:999px;padding:1px 8px;line-height:18px}
.pl.up{background:#e3f3ea;color:#1f8a4c}.pl.dn{background:#fbe5e2;color:#c0392b}.pl.zero{background:#eef1ef;color:#76807b;font-weight:600}.pl.warn{background:#fbf0d9;color:#9a6a12}.pl.good{background:#e3f3ea;color:#1f8a4c}.pl.bad{background:#fbe5e2;color:#c0392b}
.ct2 .m{color:#9aa39e}
.ct2 tr.more td{color:#1f5a3d;font-weight:600;cursor:pointer;background:#f8faf9;font-size:12.5px;white-space:normal}
.ct2 tr.more:hover td{background:#eff5f1}
.ct2 tr.more button{font:inherit;color:inherit;font-weight:inherit;background:none;border:0;cursor:pointer;padding:0;text-align:left}
.ct2 tr.sub td{background:#fcfdfc}
.ct2 tr.grp td{cursor:pointer}.ct2 tr.grp:hover td{background:#f8faf9}.ct2 tr.grp.open td{background:#f4f8f6}
.ct2 tr.grp:focus-visible{outline:2px solid #1f5a3d;outline-offset:-2px}
.ct2 .nm .gi{width:20px;height:20px;border-radius:5px;background:#e6f0ea;color:#1f5a3d;display:flex;align-items:center;justify-content:center;flex:none}
.ct2 .nm .cv{color:#76807b;font-size:9px;margin-left:2px;display:inline-block;transition:transform .15s}
.ct2 tr.grp.open .nm .cv{transform:rotate(90deg)}
.ct2 tr.sub td{background:#f7faf8;font-weight:500}.ct2 tr.sub td b{font-weight:500}
.ct2 tr.sub .nm{padding-left:28px;font-weight:500}
.ct2 .sh .og{color:#9aa39e;font-size:11px;min-width:0;text-align:left;white-space:nowrap;flex:none}
.ct2 tr.sub .sh .b{min-width:14px}
.ct2-h .xa{font:inherit;font-size:12px;font-weight:600;color:#1f5a3d;background:none;border:0;cursor:pointer;padding:0}.ct2-h .xa:hover{text-decoration:underline}
.ct2 tr.adj td{color:#76807b;font-size:12.5px}.ct2 tr.adj .ph{background:#eef1ef;color:#76807b}
.ct2-note{font-size:11.5px;color:#9a6a12;margin:6px 0 0}
`

const ADJ_TIP = "The Gross tile is one all-channel total. Myntra's row also includes an estimate for days its report has not arrived yet; the total does not (Flipkart's estimate is in both). This row takes that estimate out so the rows add up to the tile. For 1–11 Dec the whole gap was Myntra's estimate (₹6,78,410), found by splitting the period by channel in BigQuery; Offline credit notes were not the cause. Shown only when the gap is more than ₹1."

const OPEN_KEY = 'ct2.channelGroupsOpen'
const readOpenGroups = () => {
  try { const v = JSON.parse(window.localStorage.getItem(OPEN_KEY) || '[]'); return new Set(Array.isArray(v) ? v : []) } catch { return new Set() }
}
const writeOpenGroups = s => { try { window.localStorage.setItem(OPEN_KEY, JSON.stringify([...s])) } catch { /* storage off or full: the choice just isn't remembered */ } }

export const Delta = ({ value, blank }) => {
  if (blank) return <span className="m" title="Today is partial, so the change is hidden">—</span>
  const v = deltaView(value)
  if (!v) return <span className="m">—</span>
  return <span className={`pl ${v.zero ? 'zero' : v.good ? 'up' : 'dn'}`}>{v.arrow && `${v.arrow} `}{v.text}</span>
}

// A channel row, a child row inside an open group (sub + groupName), or a group row (group = { open, toggle }).
function Row({ r, mode, cols, partial, logos, sub, groupName, onOpen, fV = fmt, fO = fmt, group = null }) {
  const rp = r.returnPct
  const act = group ? group.toggle : onOpen ? () => onOpen(r.key) : null
  const cls = group ? `grp${group.open ? ' open' : ''}` : sub ? 'sub' : undefined
  const name = group
    ? <><span className="gi" aria-hidden="true"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l1.5-5h15L21 9"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12v8h14v-8"/><path d="M10 20v-5h4v5"/></svg></span>{r.name}<span className="cv" aria-hidden="true">▶</span></>
    : <>{logos[r.key] ? <img src={logos[r.key]} alt="" /> : <i className="dt" aria-hidden="true" />}{r.name}</>
  return (
    <tr className={cls} style={act && !group ? { cursor: 'pointer' } : undefined} onClick={act || undefined} tabIndex={act ? 0 : undefined}
      role={group ? 'button' : undefined} aria-expanded={group ? group.open : undefined} aria-label={group ? `${r.name}, ${r.children.length} channels, ${group.open ? 'collapse' : 'expand'}` : undefined}
      onKeyDown={act ? e => { if (e.key === 'Enter' || (group && e.key === ' ')) { e.preventDefault(); act() } } : undefined}>
      <td><span className="nm">{name}{!group && r.key === 'Shopify' && <HourlyLink style={{ marginLeft: 4, fontWeight: 600 }} />}</span></td>
      <td className="r"><b>{fV(r.value)}</b></td>
      <td><span className="sh"><span className="b"><i style={{ width: `${Math.min(100, r.share)}%` }} /></span><span>{r.share.toFixed(1)}%</span>{sub && groupName && <span className="og">· {Math.round(r.shareOfGroup)}% of {groupName}</span>}</span></td>
      <td className="r"><Delta value={r.delta} blank={partial} /></td>
      {cols.orders && <td className="r">{fmtN(r.orders)}</td>}
      {cols.aov && <td className="r">{r.aov != null ? fmtUnit(r.aov) : '—'}</td>}
      <td className="r">{r.other != null ? fO(r.other) : '—'}</td>
      <td className="r">{rp == null ? <span className="m" title="No return data for this channel">—</span> : r.returnStatus ? <span className={`pl ${r.returnStatus}`}>{rp.toFixed(1)}%</span> : group ? <span className="pl zero" title="Returned revenue ÷ gross, over the channels in this group that have return data">{rp.toFixed(1)}%</span> : `${rp.toFixed(1)}%`}</td>
      {cols.spark && <td className="r"><Spark values={r.spark} color={mode === 'net' ? '#0D9E68' : '#1f5a3d'} width={84} height={22} /></td>}
    </tr>
  )
}

export default function ChannelsTable({ data, filters, logos = {}, onOpenSales, bare = false, onRowOpen = null }) {
  const ref = useRef(null)
  const [w, setW] = useState(1000)
  const [mode, setMode] = useState('gross')
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(([e]) => setW(e.contentRect.width)); ro.observe(el); return () => ro.disconnect() }, [])
  const cols = bare ? { spark: w >= 900, aov: w >= 800, orders: w >= 730 } : { spark: w >= 840, aov: w >= 740, orders: w >= 660 }
  const today = todayIST()
  const last = data.dailyArr?.[data.dailyArr.length - 1]?.date
  const partial = !!filters?.end && filters.end >= today && last === today
  const m = salesMetrics(data)
  const t = channelRows({ chMap: data.chMap, prevChMap: data.prevChMap, dailyArr: data.dailyArr, chReturn: channelReturnPcts(data), mode, tileTotal: mode === 'net' ? m.netRevenueCalc : m.totalRev })
  const allRows = [...t.rows, ...t.folded]
  // Grouped view (mapping: src/config/channelGroups.js). A group with one channel is that channel's own row (click opens its
  // tab); a group with several shows a subtotal row that expands to its channels. Collapsed by default; the open groups are
  // remembered in this browser.
  const groups = channelGroups(allRows, t.total, channelReturnParts(data))
  const multi = groups.filter(g => g.children.length > 1)
  const [open, setOpen] = useState(readOpenGroups)
  const saveOpen = next => { setOpen(next); writeOpenGroups(next) }
  const toggle = id => { const n = new Set(open); if (n.has(id)) n.delete(id); else n.add(id); saveOpen(n) }
  const allOpen = multi.length > 0 && multi.every(g => open.has(g.groupId))
  // one unit per column (Cr / L / K): revenue column and the other-basis column
  const fV = rsTotalCol([...allRows.map(r => r.value), ...groups.map(g => g.value), t.adjustment]), fO = rsTotalCol([...allRows.map(r => r.other), ...groups.map(g => g.other)])
  return (
    <>
      <style>{CT2_CSS}{INFO_CSS}</style>
      {!bare && <SectionHeading title="Revenue by channel" className="nl-sh-b" />}
      <section className="ct2" aria-label="Channels" ref={ref} style={bare ? { margin: 0 } : undefined}>
        <div className="ct2-h">
          <h3>Channels<span>{`${groups.length} groups · ${t.count} channels · sorted by ${mode === 'net' ? 'net revenue' : 'revenue'}`}</span></h3>
          <div className="r">
            {multi.length > 0 && <button type="button" className="xa" onClick={() => saveOpen(allOpen ? new Set() : new Set(multi.map(g => g.groupId)))}>{allOpen ? 'Collapse all' : 'Expand all'}</button>}
            <Seg as="div" label="Revenue basis" value={mode} onChange={setMode} options={[['gross', 'Gross'], ['net', 'Net']]} />
            {!bare && <button type="button" className="lk" onClick={onOpenSales}>Open Sales →</button>}
          </div>
        </div>
        <div className="ct2sc">
        <table>
          <colgroup>
            <col style={{ width: bare ? (cols.spark ? '16%' : '19%') : '17%' }} /><col style={{ width: bare ? (cols.spark ? '11%' : '14%') : '11%' }} /><col />
            <col style={{ width: bare && cols.spark ? '9%' : '10%' }} />{cols.orders && <col style={{ width: bare && cols.spark ? '8%' : '9%' }} />}{cols.aov && <col style={{ width: bare && cols.spark ? '8%' : '9%' }} />}<col style={{ width: bare && cols.spark ? '10%' : '11%' }} /><col style={{ width: bare ? (cols.spark ? '9%' : '12%') : '9%' }} />{cols.spark && <col style={{ width: '112px' }} />}
          </colgroup>
          <thead><tr>
            <th>Channel</th><th className="r">{mode === 'net' ? 'Net revenue' : 'Revenue'}</th><th>Share</th><th className="r">vs prev</th>
            {cols.orders && <th className="r">Orders <Info text={UNITS_AS_ORDERS_TIP} label="About orders" /></th>}{cols.aov && <th className="r">AOV</th>}<th className="r">{mode === 'net' ? 'Gross rev' : 'Net rev'}</th><th className="r">Return %</th>{cols.spark && <th className="r">Daily trend</th>}
          </tr></thead>
          <tbody>
            {groups.map(g => {
              const p = { mode, cols, partial, logos, onOpen: onRowOpen, fV, fO }
              if (g.children.length === 1) return <Row key={g.key} r={{ ...g.children[0], name: g.name }} {...p} />
              const isOpen = open.has(g.groupId)
              return [
                <Row key={g.key} r={g} {...p} group={{ open: isOpen, toggle: () => toggle(g.groupId) }} />,
                ...(isOpen ? g.children.map(r => <Row key={r.key} r={r} sub groupName={g.name} {...p} />) : []),
              ]
            })}
            {t.adjustment !== 0 && (
              <tr className="adj">
                <td><span className="nm"><span className="ph">±</span>Not in the page total <Info label="Why is this row here?" text={ADJ_TIP} /></span></td>
                <td className="r"><b>{fV(t.adjustment)}</b></td>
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
