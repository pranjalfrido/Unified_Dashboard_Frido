import { useState } from 'react'
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts'
import { PERF_RULES as R } from './perfInsightRules.js'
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
const Toggle = ({ opts, value, onChange, label }) => (
  <div className="xg-seg" role="group" aria-label={label}>{opts.map(([id, l]) => <button key={id} type="button" className={value === id ? 'on' : ''} aria-pressed={value === id} onClick={() => onChange(id)}>{l}</button>)}</div>
)

// ───────── TAT buckets ─────────
// Fixed semantic bucket colours (not the series palette): fastest -> slowest.
// Fastest % = first bucket's share; slow tail % = last two buckets' share (mockup I). Both from the same bucket counts as the table.
const BUCKET = ['#1f5a3d', '#6f9f84', '#b9d0c1', '#e3e8e5'] // one calm green ramp, fastest -> slowest (no amber / red segments)
function StkRow({ r, labels, bands, tot }) {
  const p = r.p, fast = p[0], tail = p[2] == null && p[3] == null ? null : (p[2] || 0) + (p[3] || 0)
  return (
    <div className={`xg-tr${tot ? ' xg-tot' : ''}`}>
      <span className="xg-nm" title={r.name}>{r.name}</span>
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
  const rs = rows.map(withPct), tt = withPct(total)
  const cell = (p, i, strong) => <b style={{ color: p != null && tatRed(p, bands, i) ? RED : undefined, fontWeight: strong ? 700 : 500 }} className={strong ? 'g1' : 'g2'}>{p == null ? '—' : f1(p)}</b>
  return (
    <div className="xg-tcard">
      <div className="xg-ch"><div><h3>{spec.title}</h3><span>{spec.by} · {spec.flow}</span></div><Toggle label={`${spec.title} view`} opts={[['bars', 'Bars'], ['table', 'Table']]} value={mode} onChange={setMode} /></div>
      <Callout items={spec.callouts} />
      {mode === 'bars' ? (
        <div className="xg-tat xg-stk">
          <div className="xg-lg">{labels.map((l, i) => <span key={l}><i style={{ background: BUCKET[i] }} />{l}</span>)}</div>
          <div className="xg-tr xg-th"><span>{spec.entity}</span><span>Share by bucket</span><span className="xg-n">Fastest</span><span className="xg-n">Slow tail</span></div>
          {rs.map((r, ri) => <StkRow key={`${r.name}-${ri}`} r={r} labels={labels} bands={bands} />)}
          <StkRow r={{ name: 'Total', p: tt.p }} labels={labels} bands={bands} tot />
        </div>
      ) : (
        <div className="xg-tat xg-ttab">
          <div className="xg-tr xg-th"><span>{spec.entity}</span>{labels.map(l => <span key={l} className="xg-n">{l}</span>)}<span className="xg-n">Total</span></div>
          {rs.map((r, ri) => <div className="xg-tr" key={`${r.name}-${ri}`}><span className="xg-nm">{r.name}</span>{r.p.map((p, i) => <span key={i} className="xg-n"><b style={{ color: p != null && tatRed(p, bands, i) ? RED : undefined, fontWeight: 500 }}>{f1(p)} <small>{nIN(r.v[i])}</small></b></span>)}<span className="xg-n">{nIN(r.tot)}</span></div>)}
          <div className="xg-tr xg-tot"><span className="xg-nm">Total</span>{tt.p.map((p, i) => <span key={i} className="xg-n"><b style={{ fontWeight: 700 }}>{f1(p)} <small>{nIN(total.v[i])}</small></b></span>)}<span className="xg-n">{nIN(total.tot)}</span></div>
        </div>
      )}
      <div className="xg-foot">fastest = first bucket · slow tail = last two buckets · hover a segment for its %</div>
    </div>
  )
}

export function TatSectionV2({ data, tatBands }) {
  const fac = (data.tatByFacility || []).filter(r => r.facility && r.facility.trim())
  const cg = data.tatByCourierGrouped || [], tc = data.tatByCourier || []
  const sum = (rows, keys) => keys.map(k => rows.reduce((t, r) => t + (r[k] || 0), 0))
  const vOf = (r, keys) => keys.map(k => r[k] || 0)
  const mkRows = (rows, nameKey, keys, totOf) => rows.map(r => ({ name: r[nameKey], v: vOf(r, keys), tot: totOf ? totOf(r) : vOf(r, keys).reduce((a, b) => a + b, 0) }))
  const kOp = ['op_0_1', 'op_2_3', 'op_4_5', 'op_5plus'], kPr = ['proc_0_12h', 'proc_12_24h', 'proc_24_48h', 'proc_48plus'], kBk = ['bucket_0_1', 'bucket_2_3', 'bucket_4_5', 'bucket_5plus'], kOr = ['ord_0_1', 'ord_2_3', 'ord_4_5', 'ord_5plus']
  const tot4 = v => v.reduce((a, b) => a + b, 0)
  const cfg = R.tat
  const make = (id, title, by, entity, flow, rows, totV, totT, slowBy, noun) => ({ id, title, by, entity, flow, rows, total: { v: totV, tot: totT }, bands: cfg[id].bands, labels: cfg[id].labels, callouts: tatCallouts(rows, cfg[id].bands, slowBy, noun) })
  const opT = sum(fac, kOp), prT = sum(fac, kPr), orT = sum(fac, kOr), btT = sum(tc, kBk), delT = tc.reduce((t, r) => t + (r.delivered || 0), 0)
  const specs = [
    make('proc', 'Order processing time', 'by facility', 'Facility', 'order → shipment created', mkRows(fac, 'facility', kOp), opT, tot4(opT), 'first'),
    make('pick', 'Order pickup time', 'by courier', 'Courier', 'shipment created → pickup', mkRows(cg, 'label', kPr), prT, tot4(prT), 'first'),
    make('trans', 'In-transit time', 'by courier', 'Courier', 'pickup → delivery', mkRows(tc, 'courier_group', kBk, r => r.delivered || 0), btT, delT, 'last', '5+ days'),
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
              <Bar yAxisId="l" dataKey="v" name={qty ? 'Shipments' : 'Value'} fill={GREEN} radius={[4, 4, 0, 0]} maxBarSize={30} isAnimationActive={false} />
              <Line yAxisId="r" dataKey="rto" name="RTO %" stroke={RED} strokeWidth={2} dot={{ r: 3, fill: RED, stroke: '#fff', strokeWidth: 1 }} isAnimationActive={false} />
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
  const rows = (data.rtoAgeing || []).filter(r => r.total_rto > 0)
  if (!rows.length) return null
  const B = [['0_1'], ['2_4'], ['5_7'], ['8_10', '10plus']]
  const sumB = (r, pfx) => B.map(ks => ks.reduce((t, k) => t + (r[`${pfx}_${k}`] || 0), 0))
  const rtoR = rows.map(r => { const v = sumB(r, base); return { name: r.courier_group, tot: r.total_rto || 0, v } })
  const delR = rows.map(r => { const v = sumB(r, 'rtodel'); return { name: r.courier_group, tot: v.reduce((a, b) => a + b, 0), v } })
  const totOf = list => { const v = [0, 1, 2, 3].map(i => list.reduce((t, r) => t + r.v[i], 0)); return { name: 'Total', v, tot: list.reduce((t, r) => t + r.tot, 0) } }
  const COLS = ['0–1D', '2–4D', '5–7D', '8D+']
  const OPT = [['order', 'Order'], ['shipment', 'Shipment'], ['pickup', 'Pickup']]
  const sub = { order: 'order created', shipment: 'shipment created', pickup: 'pickup' }[base]
  const renderT = (list, kind) => {
    const th = R.ageing[kind], t = totOf(list)
    const red = (p, i) => p != null && ((i === 2 && p > th.mid) || (i === 3 && p > th.late))
    const cells = r => r.v.map((x, i) => { const p = r.tot ? pcn(x, r.tot) : null; return <td key={i} className={red(p, i) ? 'r' : ''}>{p == null ? '—' : f1(p)}</td> })
    return (
      <table className="xg-tbl">
        <thead><tr className="xg-gh"><th colSpan={2} /><th colSpan={4}>share of RTO, by days</th></tr><tr><th className="l">Courier</th><th>RTO</th>{COLS.map(c => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>{list.map(r => <tr key={r.name}><td className="l">{r.name}</td><td>{nIN(r.tot)}</td>{cells(r)}</tr>)}</tbody>
        <tfoot><tr><td className="l">Total</td><td>{nIN(t.tot)}</td>{t.v.map((x, i) => <td key={i}>{t.tot ? f1(pcn(x, t.tot)) : '—'}</td>)}</tr></tfoot>
      </table>
    )
  }
  return (
    <div className="xg-grid2">
      <div className="xg-tcard">
        <div className="xg-ch"><div><h3>RTO ageing</h3><span>{sub} → RTO marked</span></div><Toggle label="Ageing date basis" opts={OPT} value={base} onChange={setBase} /></div>
        <Callout items={ageingCallouts(rtoR, 'rto')} />
        {renderT(rtoR, 'rto')}
      </div>
      <div className="xg-tcard">
        <div className="xg-ch"><div><h3>RTO delivery ageing</h3><span>RTO marked → delivered back</span></div><span className="xg-hint">same couriers as RTO ageing</span></div>
        <Callout items={ageingCallouts(delR, 'del')} />
        {renderT(delR, 'del')}
      </div>
    </div>
  )
}

// ───────── Why shipments go RTO ─────────
export function ReasonsSectionV2({ data }) {
  const split = reasonSplit(data.rtoReasons)
  if (!split.total) return <div className="xg-card"><div className="xg-ch"><div><h3>Why shipments go RTO</h3></div></div><div className="xg-foot">No RTO reason data available.</div></div>
  const max = split.rows[0].total
  const actions = reasonActions(split)
  const sides = [['customer', 'Customer-side'], ['order', 'Order-side'], ['courier', 'Courier-side']]
  return (
    <div className="xg-card">
      <div className="xg-ch"><div><h3>Why shipments go RTO</h3><span>{nIN(split.total)} RTO</span></div></div>
      <div className="xg-why">
        <div>
          {sides.map(([id, l]) => <div key={id} className="xg-side"><b>{l}</b><span className="xg-sv">{f1(pcn(split[id], split.total))}</span><small>{nIN(split[id])}</small></div>)}
          <Bullets items={actions} title="What to act on" />
        </div>
        <div>
          <div className="xg-rl-h"><span>Reason · {split.rows.length}</span><span>RTO</span><span>Share</span></div>
          <div className="xg-rl">{split.rows.map(r => (
            <div className="xg-rr" key={r.reason}>
              <span className="xg-rn">{r.reason}<small>{r.group[0].toUpperCase() + r.group.slice(1)}</small></span>
              <span className="xg-bar"><i style={{ width: `${(r.total / max) * 100}%`, background: GREEN }} /></span>
              <b>{nIN(r.total)}</b><span className="xg-mu">{f1(r.share)}</span>
            </div>))}</div>
        </div>
      </div>
      <div className="xg-foot">the list scrolls · customer / order (our side) / courier</div>
    </div>
  )
}

// ───────── NDR ─────────  rows / totals: the page's own per-courier aggregate (payment filter applied)
export function NdrSectionV2({ rows, totals, pay, setPay }) {
  const callouts = ndrCallouts(rows, totals)
  const p = (a, b) => (b ? f1(pcn(a, b)) : '—')
  const nd = totals.ndr_count || 0
  const open = Math.max(0, nd - (totals.ndr_del || 0) - (totals.ndr_rto || 0))
  const flow = [['Shipments', totals.total_shipments, null], ['Hit an NDR', nd, p(nd, totals.total_shipments)], ['Delivered later', totals.ndr_del, p(totals.ndr_del, nd)], ['Went RTO', totals.ndr_rto, p(totals.ndr_rto, nd)], ['Still open', open, p(open, nd)]]
  const tN = totals
  const worse = (v, tv, hi) => v != null && tv != null && (hi ? v > tv : v < tv)
  const pv = (a, b) => pcn(a, b)
  return (
    <div className="xg-card">
      <div className="xg-ch"><div><h3>NDR: courier-wise breakdown</h3><span>non-delivery reports · what happened next</span></div><Toggle label="Payment mode" opts={[['All', 'All'], ['COD', 'COD'], ['PREPAID', 'Prepaid']]} value={pay} onChange={setPay} /></div>
      <div className="xg-flow">{flow.map(([l, v, s], i) => <div key={l} className="xg-fl"><small>{l}</small><b>{nIN(v)}</b><em>{s || ' '}</em>{i < 4 && <u>→</u>}</div>)}</div>
      <Callout items={callouts} />
      <table className="xg-tbl">
        <thead>
          <tr className="xg-gh"><th colSpan={2} /><th colSpan={2}>NDR</th><th colSpan={2}>After NDR %</th><th colSpan={3}>Delivered on attempt</th><th colSpan={3}>Avg (days)</th></tr>
          <tr><th className="l">Courier</th><th title="Shipments">Shipments</th><th title="Shipments with an NDR">NDR</th><th title="NDR ÷ shipments">NDR %</th><th title="Delivered after the NDR">Delivered</th><th title="Went RTO after the NDR">RTO</th><th title="Delivered on the 2nd attempt">2nd</th><th title="Delivered on the 3rd attempt">3rd</th><th title="Delivered on the 4th attempt or later">3+</th><th title="Average attempts">Attempts</th><th title="Average days shipped → delivered">S2D</th><th title="Average days order → delivered">O2D</th></tr>
        </thead>
        <tbody>
          {rows.map(r => {
            const nr = pv(r.ndr_count, r.total_shipments), dl = pv(r.ndr_del, r.ndr_count), rt = pv(r.ndr_rto, r.ndr_count)
            return (
              <tr key={r.courier}>
                <td className="l">{r.courier}</td><td>{nIN(r.total_shipments)}</td><td>{nIN(r.ndr_count)}</td>
                <td className={worse(nr, pv(tN.ndr_count, tN.total_shipments), true) ? 'r' : ''}>{p(r.ndr_count, r.total_shipments)}</td>
                <td className={worse(dl, pv(tN.ndr_del, tN.ndr_count), false) ? 'r' : ''}>{p(r.ndr_del, r.ndr_count)}</td>
                <td className={worse(rt, pv(tN.ndr_rto, tN.ndr_count), true) ? 'r' : ''}>{p(r.ndr_rto, r.ndr_count)}</td>
                <td>{nIN(r.del_att2)}</td><td>{nIN(r.del_att3)}</td><td>{nIN(r.del_att3plus)}</td>
                <td>{r.avg_att ?? '—'}</td><td>{r.avg_intransit_days ?? '—'}</td><td>{r.avg_o2d ?? '—'}</td>
              </tr>
            )
          })}
        </tbody>
        <tfoot><tr><td className="l">Total</td><td>{nIN(tN.total_shipments)}</td><td>{nIN(tN.ndr_count)}</td><td>{p(tN.ndr_count, tN.total_shipments)}</td><td>{p(tN.ndr_del, tN.ndr_count)}</td><td>{p(tN.ndr_rto, tN.ndr_count)}</td><td>{nIN(tN.del_att2)}</td><td>{nIN(tN.del_att3)}</td><td>{nIN(tN.del_att3plus)}</td><td>{tN.avg_att ?? '—'}</td><td>{tN.avg_intransit_days ?? '—'}</td><td>{tN.avg_o2d ?? '—'}</td></tr></tfoot>
      </table>
      <div className="xg-foot">red = worse than the total</div>
    </div>
  )
}
