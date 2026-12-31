import { useMemo, useRef, useState } from 'react'
import { fmt } from '../../overview/desktop/money.js'
import { fmtDateRangeHuman } from '../../responsive/format.js'
import { desktopStatus } from '../../config/metricTargets.js'
import { moverItems, topMovers } from './overallV2Data.js'
import { Delta, Modal, Seg } from './ui.jsx'
import { useNeedPrevDetail } from './useNeedPrevDetail.js'
import { Skeleton } from '../../shell/Skeleton.jsx'

const CSS = `
.mv .cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px}
.mv .hd{font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;margin-bottom:4px;display:flex;justify-content:space-between}.mv .hd.g{color:#1f8a4c}.mv .hd.f{color:#c0392b}
.mv .row{display:grid;grid-template-columns:20px minmax(0,1fr) 40px 78px 64px;gap:8px;align-items:center;padding:7px 0;border-bottom:1px solid #f0f3f1}.mv .row:last-child{border-bottom:0}
.mv .rk{color:#76807b;font-weight:600}.mv .nm{min-width:0}.mv .nm b{display:block;font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.mv .nm span{display:block;font-size:11.5px;color:#76807b;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mv .bar{height:6px;border-radius:4px;background:#eef1ef;position:relative}.mv .bar i{position:absolute;left:0;top:0;bottom:0;border-radius:4px}.mv .g .bar i{background:#2f9d63}.mv .f .bar i{background:#d0675b}
.mv .amt{font-weight:700;font-size:13px;white-space:nowrap;text-align:right}.mv .pc{font-size:12px;color:#76807b;white-space:nowrap;text-align:right}.mv .row .new{justify-self:end}
.mv .foot2{display:flex;justify-content:space-between;align-items:center;margin-top:14px;gap:12px}
.mv .new{font-size:11px;font-weight:700;color:#1f8a4c;background:#e3f2e9;border-radius:6px;padding:2px 7px}
@media (max-width:1180px){.mv .cols{grid-template-columns:minmax(0,1fr)}}
.mvm table td{padding:8px 8px}.mvm .pg{display:flex;align-items:center;gap:10px;justify-content:flex-end;margin-top:12px;font-size:12px;color:#76807b}
`
const KINDS = [['products', 'Products'], ['categories', 'Categories'], ['skus', 'SKUs']]
// The Growing / Falling list and its look are also used by Sales > D2C > Hourly's Top movers.
export { CSS as MOVERS_CSS }
const cmpName = (pr, fallback) => (pr ? fmtDateRangeHuman(pr.start, pr.end, { withYear: false }) : fallback)
const signed = v => `${v >= 0 ? '+' : '−'}${fmt(Math.abs(v))}`
const pctText = v => (v == null ? '—' : `${v >= 0 ? '▲' : '▼'} ${Math.abs(v).toFixed(1)}%`)

function RetPill({ v }) {
  if (v == null) return <span className="m">—</span>
  const s = desktopStatus('returnPct', v)
  return <span className={`pill ${s === 'bad' ? 'bad' : s === 'warn' ? 'warn' : 'good'}`}>{v.toFixed(1)}%</span>
}

// rows: { key, name, sub, bar (0-1), change (₹), pct, isNew } · empty: text when there is nothing to list
export function MoversList({ tone, rows, empty = null }) {
  return (
    <div className={tone}>
      <div className={`hd ${tone}`}><span>{tone === 'g' ? 'Growing' : ''}</span><span>{tone === 'f' ? 'Falling' : ''}</span></div>
      {rows.length === 0 && <div className="empty">{empty || `Nothing ${tone === 'g' ? 'grew' : 'fell'} in this range.`}</div>}
      {rows.map((r, i) => (
        <div className="row" key={r.key}>
          <span className="rk">{i + 1}</span>
          <div className="nm"><b title={r.name}>{r.name}</b><span title={r.sub}>{r.sub || ' '}</span></div>
          <div className="bar"><i style={{ width: `${Math.max(3, r.bar * 100)}%` }} /></div>
          <span className="amt" style={{ color: tone === 'g' ? '#1f8a4c' : '#c0392b' }}>{signed(r.change)}</span>
          {r.isNew ? <span className="new">new</span> : <span className="pc">{pctText(r.pct)}</span>}
        </div>
      ))}
    </div>
  )
}

function MoversModal({ data, prevSkuRev, pr, kind: k0, onClose }) {
  const [kind, setKind] = useState(k0)
  const [dir, setDir] = useState('growing')
  const [q, setQ] = useState('')
  const [min, setMin] = useState(100000)
  const [sort, setSort] = useState({ key: 'change', desc: true })
  const [page, setPage] = useState(0)
  const items = useMemo(() => moverItems(kind, { ...data, prevSkuRev }), [kind, data, prevSkuRev])
  const rows = useMemo(() => {
    let r = items.filter(i => (dir === 'growing' ? i.change > 0 : i.change < 0) && Math.abs(i.change) >= min && (!q || `${i.name} ${i.sub}`.toLowerCase().includes(q.toLowerCase())))
    const f = sort.key
    r = r.slice().sort((a, b) => { const x = f === 'name' ? a.name.localeCompare(b.name) : f === 'change' ? Math.abs(a.change) - Math.abs(b.change) : (a[f] ?? -Infinity) - (b[f] ?? -Infinity); return sort.desc ? -x : x })
    return r
  }, [items, dir, min, q, sort])
  const pages = Math.max(1, Math.ceil(rows.length / 25)), pg = Math.min(page, pages - 1)
  const shown = rows.slice(pg * 25, pg * 25 + 25)
  const th = (key, label, cls = '') => <th className={`th-s ${cls}`} onClick={() => { setSort(s => ({ key, desc: s.key === key ? !s.desc : true })); setPage(0) }} aria-sort={sort.key === key ? (sort.desc ? 'descending' : 'ascending') : 'none'}>{label}{sort.key === key ? (sort.desc ? ' ↓' : ' ↑') : ''}</th>
  const csv = () => {
    const head = ['Rank', 'Name', 'Category', 'This period', 'Comparison', 'Change (₹)', 'Change (%)', 'Return %']
    const lines = [head, ...rows.map((r, i) => [i + 1, r.name, r.sub, Math.round(r.rev), Math.round(r.prev), Math.round(r.change), r.pct == null ? '' : r.pct.toFixed(1), r.returnPct == null ? '' : r.returnPct.toFixed(1)])]
    const body = lines.map(l => l.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + body], { type: 'text/csv' })); a.download = `sales_movers_${kind}_${dir}.csv`; a.click(); URL.revokeObjectURL(a.href)
  }
  const cmp = cmpName(pr, 'comparison')
  return (
    <Modal title="All movers" sub={`Biggest ₹ change vs ${cmp}`} onClose={onClose}>
      <div className="mvm">
        <div className="tools">
          <Seg label="Direction" value={dir} onChange={v => { setDir(v); setPage(0) }} options={[['growing', 'Growing'], ['falling', 'Falling']]} />
          <Seg label="What" value={kind} onChange={v => { setKind(v); setPage(0) }} options={KINDS} />
          <input className="inp" type="search" placeholder="Search name or category" aria-label="Search movers" value={q} onChange={e => { setQ(e.target.value); setPage(0) }} />
          <select className="inp" aria-label="Minimum change" value={min} onChange={e => { setMin(+e.target.value); setPage(0) }}>
            <option value={100000}>Change ≥ ₹1 L</option><option value={10000}>Change ≥ ₹10,000</option><option value={0}>Any change</option>
          </select>
          <span style={{ flex: 1 }} /><button type="button" className="btn ghost" onClick={csv}>↓ CSV</button>
        </div>
        <table>
          <thead><tr><th>#</th>{th('name', 'Name')}<th>Category</th>{th('rev', 'This period', 'r')}{th('prev', cmp, 'r')}{th('change', '₹ change', 'r')}{th('pct', '% change', 'r')}{th('returnPct', 'Return %', 'r')}</tr></thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={r.key}><td className="m">{pg * 25 + i + 1}</td><td className="b">{r.name}</td><td className="m">{r.sub}</td><td className="r">{fmt(r.rev)}</td><td className="r m">{fmt(r.prev)}</td>
                <td className="r b" style={{ color: r.change >= 0 ? '#1f8a4c' : '#c0392b' }}>{signed(r.change)}</td><td className="r">{r.isNew ? <span className="new">new</span> : <Delta value={r.pct} />}</td><td className="r"><RetPill v={r.returnPct} /></td></tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={8} className="empty">No {dir} items match these filters.</td></tr>}
          </tbody>
        </table>
        <div className="pg"><span>{rows.length} item{rows.length === 1 ? '' : 's'}</span><button type="button" className="btn ghost" disabled={pg === 0} onClick={() => setPage(pg - 1)}>←</button><span>{pg + 1} / {pages}</span><button type="button" className="btn ghost" disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)}>→</button></div>
      </div>
    </Modal>
  )
}

export default function MoversCard({ data, prevState }) {
  const [kind, setKind] = useState('products')
  const [open, setOpen] = useState(false)
  const opener = useRef(null)
  const needRef = useNeedPrevDetail(prevState)
  const prevSkuRev = prevState?.prev?.skuRev || null
  const skusReady = !!prevSkuRev
  const items = useMemo(() => moverItems(kind, { ...data, prevSkuRev }), [kind, data, prevSkuRev])
  const { growing, falling } = useMemo(() => topMovers(items, 5), [items])
  const cmp = cmpName(prevState?.pr, 'the previous period')
  return (
    <section className="card mv" aria-label="Top movers" ref={needRef}>
      <style>{CSS}</style>
      <div className="ct"><div><h3>Top movers</h3><span className="s">biggest ₹ change vs {cmp}</span></div><Seg label="Movers of" value={kind} onChange={setKind} options={KINDS} /></div>
      {data.noPrev
        ? <div className="empty">Changes vs {cmp} are not available on this sub-tab yet: the previous period for this sub-channel is not loaded (it appears after the next data refresh). It is not compared with all of D2C, which would mislead.</div>
        : kind === 'skus' && !skusReady
        ? <Skeleton shape="table" rows={4} height={170} label="Loading the previous period for SKU changes" />
        : <div className="cols"><MoversList tone="g" rows={growing} /><MoversList tone="f" rows={falling} /></div>}
      {!data.noPrev && <div className="foot2"><span className="m">Ranked by ₹ change, so small items with big % swings don't crowd the list</span>
        <button type="button" className="btn" ref={opener} onClick={() => setOpen(true)}>View all movers →</button></div>}
      {open && <MoversModal data={data} prevSkuRev={prevSkuRev} pr={prevState?.pr} kind={kind} onClose={() => { setOpen(false); opener.current?.focus() }} />}
    </section>
  )
}
