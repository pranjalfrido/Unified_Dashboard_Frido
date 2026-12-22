import { useState } from 'react'
import ViewAllModal from '../../shell/ViewAllModal.jsx'
import { useViewAll } from '../../shell/useViewAll.js'
import CardNotes from '../../shell/CardNotes.jsx'
import { Seg } from '../../shell/Seg.jsx'
import { SERIES, BAR_ONE, BAR_UNDER } from '../../shell/seriesPalette.js'
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts'
import { PERF_RULES as R } from './perfInsightRules.js'
import { BrandName, ExpandAll } from './BrandUi.jsx'
import { groupByBrand, mergeRows, ndrMerge } from '../brandList.js'
import { tatCallouts, tatRed, weightCallouts, ageingCallouts, reasonSplit, reasonActions, ndrCallouts } from './perfInsights.js'

// Logistics › Performance, new layout: the designed analysis cards (TAT buckets, weight slabs, RTO ageing, why RTO, NDR). Display only: every
// number is read from the same arrays today's sections read, with today's aggregation. Callouts come from perfInsights.js (rules in perfInsightRules.js).
const GREEN = '#1f5a3d', RED = '#b5483b', DARK = '#2b3430'
const nIN = v => (v || 0).toLocaleString('en-IN')
const f1 = v => (v == null || !Number.isFinite(v) ? '—' : `${(+v).toFixed(1)}%`)
const pcn = (a, b) => (b ? (a / b) * 100 : null)
const rich = t => String(t).split('**').map((s, i) => (i % 2 ? <b key={i}>{s}</b> : s))

export function Callout({ items, line = false }) {
  return (
    <div className={line ? 'xg-call xg-one' : 'xg-call'}>{(items || []).map(c => <span key={c.label}><i className={c.tone}>{c.label}</i>{c.text}</span>)}</div>
  )
}
export function Bullets({ items, title }) {
  if (!items || !items.length) return null
  return (
    <div className="xg-insight" role="note" aria-label={title}>
      <div className="xg-it">{title}</div>
      {items.map((l, i) => <div key={i} className="xg-il"><i className={`xg-dot ${l.tone}`} /><span>{rich(l.text)}</span></div>)}
    </div>
  )
}
const Toggle = ({ opts, value, onChange, label }) => <Seg className="xg-seg" options={opts} value={value} onChange={onChange} label={label} as="div" />

// ───────── TAT buckets ─────────
// Fixed semantic bucket colours (not the series palette): fastest -> slowest.
// Fastest % = first bucket's share; slow tail % = last two buckets' share (mockup I). Both from the same bucket counts as the table.
const BUCKET = ['#1f5a3d', '#6f9f84', '#b9d0c1', '#e3e8e5'] // one calm green ramp, fastest -> slowest (no amber / red segments)
function StkRow({ r, labels, bands, tot, lvl, open, onToggle }) {
  const p = r.p, fast = p[0], tail = p[2] == null && p[3] == null ? null : (p[2] || 0) + (p[3] || 0)
  return (
    <div className={`xg-tr${tot ? ' xg-tot' : ''}${lvl === 'brand' ? ' xg-bnd' : lvl === 'acc' ? ' xg-acc' : ''}`}>
      <span className="xg-nm" title={r.name}>{lvl === 'brand' ? <BrandName name={r.name} many={r.many} open={open} onToggle={onToggle} count={r.kids?.length} /> : r.name}</span>
      <span className="xg-stkbar">{p.map((x, i) => <span key={i} title={`${labels[i]}: ${f1(x)}`} style={{ width: `${Math.max(0, x || 0)}%`, background: BUCKET[i] }} />)}</span>
      <span className="xg-n"><b className="g1" style={{ color: DARK }}>{f1(fast)}</b></span>
      <span className="xg-n"><b style={{ fontWeight: tot ? 700 : 500, color: p[3] != null && tatRed(p[3], bands, 3) ? RED : DARK }}>{f1(tail)}</b></span>
    </div>
  )
}
function TatCard({ spec }) {
  const [mode, setMode] = useState('bars')
  const { rows, total, bands, labels } = spec
  const withPct = r => ({ ...r, p: r.v.map(x => pcn(x, r.tot)) })
  const grouped = rows.some(r => r.kids)   // courier cards: brand rows that open into their courier groups
  const [open, setOpen] = useState({})
  const rs = rows.map(withPct), tt = withPct(total)
  const flat = grouped ? rs.flatMap(r => [{ ...r, lvl: 'brand' }, ...(r.many && open[r.name] ? r.kids.map(k => ({ ...withPct(k), lvl: 'acc' })) : [])]) : rs.map(r => ({ ...r, lvl: null }))
  const tg = r => () => setOpen(o => ({ ...o, [r.name]: !o[r.name] }))
  return (
    <div className="xg-tcard">
      <div className="xg-ch"><div><h3>{spec.title}</h3><span>{spec.by} · {spec.flow}</span></div><div className="xg-chr">{grouped && <ExpandAll brands={rs.map(r => ({ brand: r.name, many: r.many }))} open={open} setOpen={setOpen} />}<Toggle label={`${spec.title} view`} opts={[['bars', 'Bars'], ['table', 'Table']]} value={mode} onChange={setMode} /></div></div>
      <Callout items={spec.callouts} />
      {mode === 'bars' ? (
        <div className="xg-tat xg-stk">
          <div className="xg-lg">{labels.map((l, i) => <span key={l}><i style={{ background: BUCKET[i] }} />{l}</span>)}</div>
          <div className="xg-tr xg-th"><span>{spec.entity}</span><span>Share by bucket</span><span className="xg-n">Fastest</span><span className="xg-n">Slow tail</span></div>
          {flat.map((r, ri) => <StkRow key={`${r.lvl}-${r.name}-${ri}`} r={r} labels={labels} bands={bands} lvl={r.lvl} open={!!open[r.name]} onToggle={tg(r)} />)}
          <StkRow r={{ name: 'Total', p: tt.p }} labels={labels} bands={bands} tot />
        </div>
      ) : (
        <div className="xg-tat xg-ttab">
          <div className="xg-tr xg-th"><span>{spec.entity}</span>{labels.map(l => <span key={l} className="xg-n">{l}</span>)}<span className="xg-n">Total</span></div>
          {flat.map((r, ri) => <div className={`xg-tr${r.lvl === 'brand' ? ' xg-bnd' : r.lvl === 'acc' ? ' xg-acc' : ''}`} key={`${r.lvl}-${r.name}-${ri}`}><span className="xg-nm">{r.lvl === 'brand' ? <BrandName name={r.name} many={r.many} open={!!open[r.name]} onToggle={tg(r)} count={r.kids?.length} /> : r.name}</span>{r.p.map((p, i) => <span key={i} className="xg-n"><b style={{ color: p != null && tatRed(p, bands, i) ? RED : undefined, fontWeight: 500 }}>{f1(p)} <small>{nIN(r.v[i])}</small></b></span>)}<span className="xg-n">{nIN(r.tot)}</span></div>)}
          <div className="xg-tr xg-tot"><span className="xg-nm">Total</span>{tt.p.map((p, i) => <span key={i} className="xg-n"><b style={{ fontWeight: 700 }}>{f1(p)} <small>{nIN(total.v[i])}</small></b></span>)}<span className="xg-n">{nIN(total.tot)}</span></div>
        </div>
      )}
      <div className="xg-foot">fastest = first bucket · slow tail = last two buckets · hover a segment for its %</div>
    </div>
  )
}

export function TatSectionV2({ data, tatBands }) {
  const fac = (data.tatByFacility || []).filter(r => r.facility && r.facility.trim())
  const cg = data.tatByCourierGrouped || [], tc = data.tatByCourierAcc?.length ? data.tatByCourierAcc : data.tatByCourier || []
  const sum = (rows, keys) => keys.map(k => rows.reduce((t, r) => t + (r[k] || 0), 0))
  const vOf = (r, keys) => keys.map(k => r[k] || 0)
  const mkRows = (rows, nameKey, keys, totOf) => rows.map(r => ({ name: r[nameKey], v: vOf(r, keys), tot: totOf ? totOf(r) : vOf(r, keys).reduce((a, b) => a + b, 0) }))
  const kOp = ['op_0_1', 'op_2_3', 'op_4_5', 'op_5plus'], kPr = ['proc_0_12h', 'proc_12_24h', 'proc_24_48h', 'proc_48plus'], kBk = ['bucket_0_1', 'bucket_2_3', 'bucket_4_5', 'bucket_5plus'], kOr = ['ord_0_1', 'ord_2_3', 'ord_4_5', 'ord_5plus']
  const tot4 = v => v.reduce((a, b) => a + b, 0)
  const cfg = R.tat
  const make = (id, title, by, entity, flow, rows, totV, totT, slowBy, noun) => ({ id, title, by, entity, flow, rows, total: { v: totV, tot: totT }, bands: cfg[id].bands, labels: cfg[id].labels, callouts: tatCallouts(rows, cfg[id].bands, slowBy, noun) })
  const opT = sum(fac, kOp), prT = sum(fac, kPr), orT = sum(fac, kOr), btT = sum(tc, kBk), delT = tc.reduce((t, r) => t + (r.delivered || 0), 0)
  // courier cards: brand rows (all courier groups of a brand added up) with the groups as accounts
  const mkBrand = (rows, nameKey, keys, totOf, weight) => groupByBrand(rows, { nameOf: r => r[nameKey], merge: rs => mergeRows(rs), weight }).map(b => {
    const mk = r => ({ v: vOf(r, keys), tot: totOf ? totOf(r) : vOf(r, keys).reduce((x, y) => x + y, 0) })
    return { name: b.brand, ...mk(b.row), many: b.many, kids: b.accounts.map(a => ({ name: a._label, ...mk(a) })) }
  })
  const specs = [
    make('proc', 'Order processing time', 'by facility', 'Facility', 'order → shipment created', mkRows(fac, 'facility', kOp), opT, tot4(opT), 'first'),
    make('pick', 'Order pickup time', 'by courier', 'Courier', 'shipment created → pickup', mkBrand(cg, 'label', kPr, null, r => r.total), prT, tot4(prT), 'first'),
    make('trans', 'In-transit time', 'by courier', 'Courier', 'pickup → delivery', mkBrand(tc, 'courier_group', kBk, r => r.delivered || 0, r => r.total), btT, delT, 'last', '5+ days'),
    make('fulf', 'Fulfilment time', 'by facility', 'Facility', 'order created → delivery', mkRows(fac, 'facility', kOr), orT, tot4(orT), 'last', '5+ days'),
  ]
  if (!specs.some(s => s.rows.length)) return null
  void tatBands
  return <div className="xg-grid2">{specs.map(s => <TatCard key={s.id} spec={s} />)}</div>
}

// ───────── Weight slabs ─────────
export function WeightSectionV2({ data, metric, setMetric }) {
  const SLABS = ['0-500g', '500g-1kg', '1-2kg', '2-5kg', '5-10kg', '10-20kg', '20-50kg', '50kg+']
  const wData = (data.byWeightSlab || []).filter(r => r.slab !== 'Unknown')
  const rows = SLABS.map(s => wData.find(x => x.slab === s)).filter(Boolean)
  if (!rows.length) return null
  const k = data.kpis || {}
  const qty = metric === 'qty'
  const val = r => (qty ? r.total || 0 : r.total_value || 0)
  const grand = rows.reduce((t, r) => t + val(r), 0) || 1
  const maxShare = Math.max(...rows.map(r => val(r) / grand))
  const avgT = k.avg_intransit, avgR = pcn(k.rto, k.total_shipments), avgD = pcn(k.delivered, k.total_shipments)
  const fmtV = v => (v >= 1e7 ? `₹${(v / 1e7).toFixed(1)}Cr` : v >= 1e5 ? `₹${(v / 1e5).toFixed(1)}L` : v >= 1e3 ? `₹${(v / 1e3).toFixed(0)}K` : `₹${v}`)
  const callouts = weightCallouts(rows, k)
  return (
    <div className="xg-card">
      <div className="xg-ch"><div><h3>Weight slabs: volume, speed and RTO</h3><span>red = worse than average</span></div><Toggle label="Weight metric" opts={[['qty', 'Qty'], ['value', 'Value']]} value={metric} onChange={setMetric} /></div>
      <Callout items={callouts} />
      <div className="xg-wsplit">
        <div className="xg-wtbl">
        <table className="xg-tbl">
          <thead>
            <tr className="xg-gh"><th /><th colSpan={2}>Volume</th><th>Outcome</th><th>Speed</th><th>Problems</th></tr>
            <tr><th className="l" title="Weight slab">Slab</th><th title={qty ? 'Shipments' : 'Shipment value'}>{qty ? 'Shipments' : 'Value'}</th><th title="Share of the total">Share</th><th title="Delivered ÷ shipments">Delivered</th><th title="Average days pickup → delivery">In-transit</th><th title="RTO ÷ shipments">RTO</th></tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.slab}>
                <td className="l">{r.slab}</td>
                <td>{qty ? nIN(r.total) : fmtV(r.total_value || 0)}</td>
                <td><span className="xg-sh"><i style={{ width: `${maxShare ? (val(r) / grand / maxShare) * 100 : 0}%` }} />{f1((val(r) / grand) * 100)}</span></td>
                <td className={avgD != null && r.del_pct < avgD ? 'r' : ''}>{f1(r.del_pct)}</td>
                <td className={avgT && r.avg_tat != null && r.avg_tat > avgT * R.weight.slowMult ? 'r' : ''}>{r.avg_tat != null ? `${(+r.avg_tat).toFixed(1)}d` : '—'}</td>
                <td className={avgR != null && r.rto_pct > avgR * R.weight.rtoMult ? 'r' : ''}>{f1(r.rto_pct)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td className="l">Total</td><td>{qty ? nIN(k.total_shipments) : fmtV(k.total_value || 0)}</td><td>100%</td><td>{f1(avgD)}</td><td>{avgT != null ? `${(+avgT).toFixed(1)}d` : '—'}</td><td>{f1(avgR)}</td></tr></tfoot>
        </table>
        </div>
        <div className="xg-wchart" aria-label="Shipments and RTO by weight slab">
          <div className="xg-wcap"><span><i style={{ background: GREEN }} />{qty ? 'Shipments' : 'Value'}</span><span><i style={{ background: RED, borderRadius: 5 }} />RTO %</span></div>
          <div className="xg-wfill"><ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={rows.map(r => ({ slab: r.slab, v: val(r), rto: r.rto_pct }))} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#eef2ef" />
              <XAxis dataKey="slab" tick={{ fontSize: 10.5, fill: '#76807b' }} tickLine={false} axisLine={{ stroke: '#e3e9e5' }} interval={0} />
              <YAxis yAxisId="l" tick={{ fontSize: 10.5, fill: '#76807b' }} tickLine={false} axisLine={false} width={44} tickFormatter={v => (qty ? (v >= 1000 ? `${Math.round(v / 1000)}k` : v) : fmtV(v))} />
              <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 10.5, fill: '#76807b' }} tickLine={false} axisLine={false} width={34} tickFormatter={v => `${v}%`} />
              <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #e3e9e5', fontSize: 12 }} formatter={(v, name) => (name === 'RTO %' ? [f1(v), name] : [qty ? nIN(v) : fmtV(v), name])} />
              <Bar yAxisId="l" dataKey="v" name={qty ? 'Shipments' : 'Value'} fill={BAR_UNDER} radius={[4, 4, 0, 0]} maxBarSize={30} isAnimationActive={false} />
              <Line connectNulls yAxisId="r" dataKey="rto" name="RTO %" stroke={RED} strokeWidth={2} dot={{ r: 3, fill: RED, stroke: '#fff', strokeWidth: 1 }} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer></div>
        </div>
      </div>
      <div className="xg-foot">Total row = the headline numbers (Unknown-weight shipments are not in a slab). Averages: in-transit {avgT != null ? `${(+avgT).toFixed(1)} days` : '—'} · RTO {f1(avgR)}</div>
    </div>
  )
}

// ───────── RTO ageing + delivery ageing ─────────
export function AgeingSectionV2({ data, base, setBase }) {
  const [open, setOpen] = useState({})
  const rows = (data.rtoAgeingAcc?.length ? data.rtoAgeingAcc : data.rtoAgeing || []).filter(r => r.total_rto > 0)
  if (!rows.length) return null
  const B = [['0_1'], ['2_4'], ['5_7'], ['8_10', '10plus']]
  const sumB = (r, pfx) => B.map(ks => ks.reduce((t, k) => t + (r[`${pfx}_${k}`] || 0), 0))
  // brand rows (courier groups of a brand added up) that open into the courier groups
  const brands = groupByBrand(rows, { weight: r => r.total_rto })
  const mkR = (fn) => brands.map(b => ({ ...fn(b.row, b.brand), many: b.many, kids: b.accounts.map(a => fn(a, a._label)) }))
  const rtoR = mkR((r, name) => { const v = sumB(r, base); return { name, tot: r.total_rto || 0, v } })
  const delR = mkR((r, name) => { const v = sumB(r, 'rtodel'); return { name, tot: v.reduce((a, b) => a + b, 0), v } })
  const totOf = list => { const v = [0, 1, 2, 3].map(i => list.reduce((t, r) => t + r.v[i], 0)); return { name: 'Total', v, tot: list.reduce((t, r) => t + r.tot, 0) } }
  const COLS = ['0–1D', '2–4D', '5–7D', '8D+']
  const OPT = [['order', 'Order'], ['shipment', 'Shipment'], ['pickup', 'Pickup']]
  const sub = { order: 'order created', shipment: 'shipment created', pickup: 'pickup' }[base]
  const renderT = (list, kind) => {
    const th = R.ageing[kind], t = totOf(list)
    const flat = list.flatMap(r => [{ ...r, lvl: 'brand' }, ...(r.many && open[r.name] ? r.kids.map(k => ({ ...k, lvl: 'acc' })) : [])])
    const red = (p, i) => p != null && ((i === 2 && p > th.mid) || (i === 3 && p > th.late))
    const cells = r => r.v.map((x, i) => { const p = r.tot ? pcn(x, r.tot) : null; return <td key={i} className={red(p, i) ? 'r' : ''}>{p == null ? '—' : f1(p)}</td> })
    return (
      <table className="xg-tbl">
        <thead><tr className="xg-gh"><th colSpan={2} /><th colSpan={4}>share of RTO, by days</th></tr><tr><th className="l">Courier</th><th>RTO</th>{COLS.map(c => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>{flat.map(r => <tr key={`${r.lvl}-${r.name}`} className={r.lvl === 'brand' ? 'xg-bnd' : 'xg-acc'}><td className="l">{r.lvl === 'brand' ? <BrandName name={r.name} many={r.many} open={!!open[r.name]} onToggle={() => setOpen(o => ({ ...o, [r.name]: !o[r.name] }))} count={r.kids.length} /> : r.name}</td><td>{nIN(r.tot)}</td>{cells(r)}</tr>)}</tbody>
        <tfoot><tr><td className="l">Total</td><td>{nIN(t.tot)}</td>{t.v.map((x, i) => <td key={i}>{t.tot ? f1(pcn(x, t.tot)) : '—'}</td>)}</tr></tfoot>
      </table>
    )
  }
  return (
    <div className="xg-grid2">
      <div className="xg-tcard">
        <div className="xg-ch"><div><h3>RTO ageing</h3><span>{sub} → RTO marked</span></div><div className="xg-chr"><ExpandAll brands={rtoR.map(r => ({ brand: r.name, many: r.many }))} open={open} setOpen={setOpen} /><Toggle label="Ageing date basis" opts={OPT} value={base} onChange={setBase} /></div></div>
        <Callout items={ageingCallouts(rtoR, 'rto')} />
        {renderT(rtoR, 'rto')}
      </div>
      <div className="xg-tcard">
        <div className="xg-ch"><div><h3>RTO delivery ageing</h3><span>RTO marked → delivered back</span></div><span className="xg-hint">same couriers as RTO ageing · opens with it</span></div>
        <Callout items={ageingCallouts(delR, 'del')} />
        {renderT(delR, 'del')}
      </div>
    </div>
  )
}

// ───────── Why shipments go RTO ─────────
// Side colours: three greens of the shared series palette (red stays for bad / semantic values only).
const SIDE_COL = { customer: SERIES[0], order: SERIES[2], courier: SERIES[3] }
const dtOf = x => { const v = x && typeof x === 'object' && 'value' in x ? x.value : x; const d = v ? new Date(`${String(v).slice(0, 10)}T00:00:00Z`) : null; return d && !Number.isNaN(+d) ? d : null }
const dShort = d => `${d.getUTCDate()} ${d.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })}`
// Trend under the side bar: RTO shipments per week (last 8 weeks of the range, by shipment-created week); a range under 3 weeks shows the last 14 days.
// The page's payload has no reason-by-week split, so the bars are the RTO count (one series), not stacked by side.
function rtoTrend(data) {
  const mk = (rows, week) => rows.map(r => { const d = dtOf(r.dt); return { name: d ? dShort(d) : String(r.label || ''), rto: r.rto || 0, tip: week && d ? `Week of ${dShort(d)}` : (d ? dShort(d) : String(r.label || '')) } })
  const wk = (data.byWeek || []).filter(r => r && r.dt != null)
  if (wk.length >= 3) return { week: true, rows: mk(wk.slice(-8), true) }
  return { week: false, rows: mk((data.byDay || []).filter(r => r && r.dt != null).slice(-14), false) }
}
export function ReasonsSectionV2({ data }) {
  const rsAll = useViewAll()
  const split = reasonSplit(data.rtoReasons)
  if (!split.total) return <div className="xg-card"><div className="xg-ch"><div><h3>Why shipments go RTO</h3></div></div><div className="xg-foot">No RTO reason data available.</div></div>
  const max = split.rows[0].total
  const actions = reasonActions(split)
  const sides = [['customer', 'Customer-side'], ['order', 'Order-side'], ['courier', 'Courier-side']]
  const trend = rtoTrend(data)
  return (
    <div className="xg-card xg-whyc">
      <div className="xg-ch"><div><h3>Why shipments go RTO</h3><span>{nIN(split.total)} RTO</span></div></div>
      <div className="xg-why">
        <div className="xg-wl">
          <div className="xg-sidebar" role="img" aria-label={sides.map(([id, l]) => `${l} ${f1(pcn(split[id], split.total))}`).join(', ')}>
            {sides.map(([id, l]) => split[id] > 0 && <i key={id} title={`${l}: ${nIN(split[id])} (${f1(pcn(split[id], split.total))})`} style={{ flex: `${split[id]} 0 0`, background: SIDE_COL[id] }} />)}
          </div>
          <div className="xg-sides">
            {sides.map(([id, l]) => <div key={id} className="xg-side"><span className="xg-sl"><i style={{ background: SIDE_COL[id] }} />{l}</span><span className="xg-sv">{f1(pcn(split[id], split.total))}</span><small>{nIN(split[id])}</small></div>)}
          </div>
          {trend.rows.length > 1 && (
            <div className="xg-tr8">
              <div className="xg-tr8h">RTO shipments per {trend.week ? 'week' : 'day'}<span>{trend.week ? `last ${trend.rows.length} weeks, by shipment created week` : `last ${trend.rows.length} days`}</span></div>
              <div className="xg-tr8c"><ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={trend.rows} margin={{ top: 14, right: 4, left: 0, bottom: 0 }} barCategoryGap={12}>
                  <CartesianGrid stroke="#eef2f0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 10.5, fill: "#76807b" }} tickLine={false} axisLine={false} interval={trend.rows.length > 8 ? 1 : 0} />
                  <YAxis tick={{ fontSize: 10.5, fill: '#76807b' }} tickLine={false} axisLine={false} width={34} allowDecimals={false} />
                  <Tooltip cursor={{ fill: 'rgba(31,90,61,.06)' }} contentStyle={{ borderRadius: 10, border: '1px solid #e3e9e5', fontSize: 12 }} labelFormatter={(_, pl) => pl?.[0]?.payload?.tip || ''} formatter={v => [nIN(v), 'RTO shipments']} />
                  <Bar dataKey="rto" name="RTO shipments" className="bar-hv" fill={BAR_ONE} radius={[5, 5, 0, 0]} maxBarSize={34} isAnimationActive={false} />
                </ComposedChart>
              </ResponsiveContainer></div>
            </div>
          )}
          <CardNotes lines={actions} heading="What to act on" renderText={rich} />
        </div>
        <div className="xg-wr">
          <div className="xg-wrin">
            <div className="xg-rl-h"><span>Reason · {split.rows.length}</span><span /><span>RTO</span><span>Share</span></div>
            <div className="xg-rl">{split.rows.slice(0, 10).map(r => (
              <div className="xg-rr" key={r.reason}>
                <span className="xg-rn">{r.reason}<small><i style={{ background: SIDE_COL[r.group] }} />{r.group[0].toUpperCase() + r.group.slice(1)}</small></span>
                <span className="xg-bar"><i style={{ width: `${(r.total / max) * 100}%`, background: SIDE_COL[r.group] }} /></span>
                <b>{nIN(r.total)}</b><span className="xg-mu">{f1(r.share)}</span>
              </div>))}</div>
            {split.rows.length > 10 && <div className="xg-wfoot"><span>Top 10 of {split.rows.length} reasons</span><button type="button" onClick={rsAll.show}>View all {split.rows.length} →</button></div>}
          </div>
        </div>
        {rsAll.open && <ViewAllModal title="Why shipments go RTO" sub={`${nIN(split.total)} RTO shipments · sorted by count`} noun="reasons" rows={split.rows} rowKey={r => r.reason} fileName="rto_reasons" onClose={rsAll.close} columns={[
          { key: 'reason', label: 'Reason', value: r => r.reason, render: r => r.reason },
          { key: 'side', label: 'Side', value: r => r.group[0].toUpperCase() + r.group.slice(1), render: r => r.group[0].toUpperCase() + r.group.slice(1) },
          { key: 'n', label: 'RTO', num: true, value: r => r.total, render: r => nIN(r.total), text: r => nIN(r.total) },
          { key: 'share', label: 'Share', num: true, value: r => r.share, render: r => f1(r.share), text: r => f1(r.share) },
        ]} />}
      </div>
      <div className="xg-foot">customer / order (our side) / courier</div>
    </div>
  )
}

const FUN_COL = [SERIES[2], SERIES[0], SERIES[1], '#b5483b', SERIES[3]]
// ───────── NDR ─────────  rows / totals: the page's own per-courier aggregate (payment filter applied)
export function NdrSectionV2({ rows: flatRows, totals, pay, setPay }) {
  const [bOpen, setBOpen] = useState({})
  // brand rows (courier groups of a brand added up; rates from the summed counts) that open into the courier groups
  const brands = groupByBrand(flatRows, { nameOf: r => r.courier, merge: ndrMerge, weight: r => r.ndr_count })
  const rows = brands.map(b => ({ ...b.row, courier: b.brand }))
  const callouts = ndrCallouts(rows, totals)
  const flat = brands.flatMap(b => [{ r: { ...b.row, courier: b.brand }, lvl: 'brand', b }, ...(b.many && bOpen[b.brand] ? b.accounts.map(a => ({ r: { ...a, courier: a._label }, lvl: 'acc', b })) : [])])
  const p = (a, b) => (b ? f1(pcn(a, b)) : '—')
  const nd = totals.ndr_count || 0
  const open = Math.max(0, nd - (totals.ndr_del || 0) - (totals.ndr_rto || 0))
  const flow = [['Shipments', totals.total_shipments, null], ['Hit an NDR', nd, p(nd, totals.total_shipments)], ['Delivered later', totals.ndr_del, p(totals.ndr_del, nd)], ['Went RTO', totals.ndr_rto, p(totals.ndr_rto, nd)], ['Still open', open, p(open, nd)]]
  const flowMax = Math.max(0, ...flow.map(f => f[1] || 0))
  const fw = v => Math.max(1.5, flowMax ? ((v || 0) / flowMax) * 100 : 0)
  const tN = totals
  const worse = (v, tv, hi) => v != null && tv != null && (hi ? v > tv : v < tv)
  const pv = (a, b) => pcn(a, b)
  const pill = (bad, txt) => (bad ? <span className="xg-pill">{txt}</span> : txt)
  return (
    <div className="xg-card">
      <div className="xg-ch"><div><h3>NDR: courier-wise breakdown</h3><span>non-delivery reports · what happened next</span></div><div className="xg-chr"><ExpandAll brands={brands} open={bOpen} setOpen={setBOpen} /><Toggle label="Payment mode" opts={[['All', 'All'], ['COD', 'COD'], ['PREPAID', 'Prepaid']]} value={pay} onChange={setPay} /></div></div>
      <div className="xg-fun" role="img" aria-label={flow.map(([l, v, sh]) => `${l} ${nIN(v)}${sh ? ` (${sh} ${l === 'Hit an NDR' ? 'of shipments' : 'of NDRs'})` : ''}`).join(', ')}>
        {flow.map(([l, v, sh], i) => {
          const w = fw(v), nx = flow[i + 1] ? fw(flow[i + 1][1]) : null
          return (
            <div key={l} className="xg-frow">
              <span className="xg-fl2">{l}</span>
              <span className="xg-fz" title={`${l}: ${nIN(v)}${sh ? ` (${sh} ${l === 'Hit an NDR' ? 'of shipments' : 'of NDRs'})` : ''}`}>
                <i className="xg-fb" style={{ width: `${w}%`, background: FUN_COL[i] }} />
                {nx != null && <i className="xg-fc" style={{ width: `${w}%`, background: FUN_COL[i], clipPath: `polygon(0 0,100% 0,${50 + (nx / w) * 50}% 100%,${50 - (nx / w) * 50}% 100%)` }} />}
              </span>
              <span className="xg-fn"><b>{nIN(v)}</b><em>{sh || ''}</em></span>
            </div>
          )
        })}
      </div>
      <Callout items={callouts} />
      <table className="xg-tbl xg-ndrt">
        <thead>
          <tr className="xg-gh"><th colSpan={2} /><th colSpan={2} className="g1">NDR</th><th colSpan={3} className="g2">After NDR %</th><th colSpan={3} className="g1">Delivered on attempt</th><th colSpan={3} className="g2">Avg (days)</th></tr>
          <tr><th className="l">Courier</th><th title="Shipments">Shipments</th><th className="g1" title="Shipments with an NDR">NDR</th><th className="g1" title="NDR ÷ shipments">NDR %</th><th className="g2" title="Delivered after the NDR (recovered)">Delivered</th><th className="g2" title="Share of NDRs recovered">Recovered</th><th className="g2" title="Went RTO after the NDR">RTO</th><th className="g1" title="Delivered on the 2nd attempt">2nd</th><th className="g1" title="Delivered on the 3rd attempt">3rd</th><th className="g1" title="Delivered on the 4th attempt or later">3+</th><th className="g2" title="Average attempts">Attempts</th><th className="g2" title="Average days shipped → delivered">S2D</th><th className="g2" title="Average days order → delivered">O2D</th></tr>
        </thead>
        <tbody>
          {flat.map(({ r, lvl, b }) => {
            const nr = pv(r.ndr_count, r.total_shipments), dl = pv(r.ndr_del, r.ndr_count), rt = pv(r.ndr_rto, r.ndr_count)
            return (
              <tr key={`${lvl}-${r.courier}`} className={lvl === 'brand' ? 'xg-bnd' : 'xg-acc'}>
                <td className="l">{lvl === 'brand' ? <BrandName name={r.courier} many={b.many} open={!!bOpen[b.brand]} onToggle={() => setBOpen(o => ({ ...o, [b.brand]: !o[b.brand] }))} count={b.accounts.length} /> : r.courier}</td><td>{nIN(r.total_shipments)}</td><td className="g1">{nIN(r.ndr_count)}</td>
                <td className="g1">{pill(worse(nr, pv(tN.ndr_count, tN.total_shipments), true), p(r.ndr_count, r.total_shipments))}</td>
                <td className="g2">{pill(worse(dl, pv(tN.ndr_del, tN.ndr_count), false), p(r.ndr_del, r.ndr_count))}</td>
                <td className="g2 xg-rec"><span className="xg-rb" title={dl == null ? '' : `${dl.toFixed(1)}% of NDRs delivered later`}><i style={{ width: `${Math.min(100, dl || 0)}%` }} /></span></td>
                <td className="g2">{pill(worse(rt, pv(tN.ndr_rto, tN.ndr_count), true), p(r.ndr_rto, r.ndr_count))}</td>
                <td className="g1">{nIN(r.del_att2)}</td><td className="g1">{nIN(r.del_att3)}</td><td className="g1">{nIN(r.del_att3plus)}</td>
                <td className="g2">{r.avg_att ?? '—'}</td><td className="g2">{r.avg_intransit_days ?? '—'}</td><td className="g2">{r.avg_o2d ?? '—'}</td>
              </tr>
            )
          })}
        </tbody>
        <tfoot><tr><td className="l">Total</td><td>{nIN(tN.total_shipments)}</td><td className="g1">{nIN(tN.ndr_count)}</td><td className="g1">{p(tN.ndr_count, tN.total_shipments)}</td><td className="g2">{p(tN.ndr_del, tN.ndr_count)}</td><td className="g2 xg-rec"><span className="xg-rb"><i style={{ width: `${Math.min(100, pv(tN.ndr_del, tN.ndr_count) || 0)}%` }} /></span></td><td className="g2">{p(tN.ndr_rto, tN.ndr_count)}</td><td className="g1">{nIN(tN.del_att2)}</td><td className="g1">{nIN(tN.del_att3)}</td><td className="g1">{nIN(tN.del_att3plus)}</td><td className="g2">{tN.avg_att ?? '—'}</td><td className="g2">{tN.avg_intransit_days ?? '—'}</td><td className="g2">{tN.avg_o2d ?? '—'}</td></tr></tfoot>
      </table>
      <div className="xg-foot">red pill = worse than the total · the bar is the share of NDRs recovered (delivered later)</div>
    </div>
  )
}
