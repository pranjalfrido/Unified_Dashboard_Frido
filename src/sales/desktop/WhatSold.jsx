import { useEffect, useMemo, useRef, useState } from 'react'
import { SERIES } from '../../shell/seriesPalette.js'
import { fmt } from '../../overview/desktop/money.js'
import { fmtDateRangeHuman } from '../../responsive/format.js'
import { categoryMix, bestSellers } from './overallV2Data.js'
import { Delta, Seg } from './ui.jsx'
import { useNeedPrevDetail } from './useNeedPrevDetail.js'
import { CardFootNote } from '../../shell/EstimatePieces.jsx'
import SectionHeading from '../../shell/SectionHeading.jsx'

const SHADES = SERIES
const CSS = `
.ws{display:flex;flex-direction:column}.ws .stk{display:grid;flex:1}.ws .pane{grid-area:1/1;min-width:0;display:flex;flex-direction:column}.ws .pane.off{display:none}
.ws .stk{overflow-x:hidden}
.ws .stk thead th{position:sticky;top:0;z-index:2;background:#fff}
.ws .pane>table{table-layout:fixed;width:100%}
.ws .pane>table tbody tr{height:50px}.ws .pane>table tbody td{padding-top:0;padding-bottom:0}.ws .pane>table tbody tr.fold{height:40px}
.ws .cn{display:flex;align-items:center;min-width:0;white-space:nowrap}.ws .cn .dot{flex:none}.ws .cn .cl{min-width:0;flex:1;display:flex;flex-direction:column;gap:1px;line-height:1.25}.ws .cn b,.ws .cn .m{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis}.ws .cn .m{font-size:11.5px}
.ws td,.ws th{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ws .mixr{display:grid;grid-template-columns:78px minmax(0,1fr);gap:10px;align-items:center;margin-bottom:8px;font-size:12px;color:#76807b}
.ws .mixb{display:flex;height:30px;border-radius:8px;overflow:hidden;gap:1px;background:#fff}.ws .mixb span{display:flex;align-items:center;padding:0 8px;font-size:11px;font-weight:700;color:#fff;overflow:hidden;white-space:nowrap;min-width:2px}
.ws .why{margin:10px 0 12px;font-size:12px;color:#76807b}
.ws .dot{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:9px;vertical-align:-1px}
.ws tr.fold td{background:#fafbfa;color:#76807b;font-size:12px}
.ws .bs{display:grid;grid-template-columns:22px minmax(0,1fr) auto;gap:2px 12px;align-items:center;padding:3px 0;min-height:50px;line-height:1.25;box-sizing:border-box;border-bottom:1px solid #f0f3f1}.ws .bs:last-child{border-bottom:0}
.ws .bs .rk{color:#76807b;font-weight:600;text-align:center}.ws .bs .nm{min-width:0}.ws .bs .nm b{display:block;font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ws .bs .nm span{display:block;font-size:11.5px;color:#76807b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}
.ws .bs .bar{grid-column:2;height:4px;background:#eef1ef;border-radius:4px;position:relative}.ws .bs .bar i{position:absolute;left:0;top:0;bottom:0;background:#2f7a55;border-radius:4px}
.ws .bs .vv{text-align:right;display:flex;flex-direction:column;gap:1px;align-items:flex-end;grid-row:1/3;grid-column:3}.ws .bs .vv b{font-size:13px}
.ws .new{font-size:11px;font-weight:700;color:#1f8a4c;background:#e3f2e9;border-radius:6px;padding:2px 7px}
.ws .lst{display:flex;flex-direction:column;min-height:0}.ws .lst .bs{flex:none}.ws .lst::-webkit-scrollbar{width:4px}.ws .lst::-webkit-scrollbar-thumb{background:#cfd8d3;border-radius:4px}
`
const pt = v => (v == null ? '—' : `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)} pt`)
// Shared with Sales > D2C > Hourly (Traffic mix, Payment mix, Best sellers): the look, the two stacked mix bars and one best-seller row.
export { CSS as WHATSOLD_CSS, SHADES as MIX_SHADES }

// prev: [{ name, share }] or null (no comparison) · cur: the same for this period. A label is written only when it fits its segment;
// the tooltip always carries it.
export function MixRows({ prev, prevLabel, cur, curLabel }) {
  const bref = useRef(null)
  const [bw, setBw] = useState(380)
  useEffect(() => { const el = bref.current; if (!el) return; const ro = new ResizeObserver(([x]) => setBw(x.contentRect.width)); ro.observe(el); return () => ro.disconnect() }, [])
  const bar = (list, first) => <div className="mixb" ref={first ? bref : null}>{list.map((c, i) => <span key={c.name} style={{ width: `${c.share}%`, background: SHADES[Math.min(i, SHADES.length - 1)] }} title={`${c.name} ${c.share.toFixed(1)}%`}>{c.share / 100 * bw > c.name.length * 6.8 + 18 ? c.name : ''}</span>)}</div>
  return <>
    {prev && <div className="mixr"><span>{prevLabel}</span>{bar(prev, true)}</div>}
    <div className="mixr"><span>{curLabel}</span>{bar(cur, !prev)}</div>
  </>
}

// One best-seller row: rank, name, sub line, value, change pill (or "new"), bar.
export function BestRow({ rank, name, sub, subTitle = sub, value, delta, isNew, bar, onClick = null, chip = null }) {
  const inner = <>
    <span className="rk">{rank}</span>
    <div className="nm"><b title={name}>{name}{chip}</b><span title={subTitle}>{sub}</span></div>
    <div className="vv"><b>{value}</b>{isNew ? <span className="new">new</span> : <Delta value={delta} />}</div>
    <div className="bar"><i style={{ width: `${bar * 100}%` }} /></div>
  </>
  return onClick
    ? <div className="bs click" role="button" tabIndex={0} onClick={onClick} onKeyDown={e => { if (e.key === 'Enter') onClick() }}>{inner}</div>
    : <div className="bs">{inner}</div>
}

function Mix({ data, prevState }) {
  const [view, setView] = useState('category')
  const mix = useMemo(() => categoryMix(data), [data])
  const colour = name => SHADES[Math.min(SHADES.length - 1, mix.cur.findIndex(c => c.name === name))] || SHADES[SHADES.length - 1]
  return (
    <section className="card ws" aria-label="Category mix">
      <style>{CSS}</style>
      <div className="ct"><div><h3>Category mix</h3><span className="s">how each category's share shifted</span></div><Seg label="Category view" value={view} onChange={setView} options={[['category', 'Category'], ['sub', 'Sub-category']]} /></div>
      <div className="stk">
        <div className={`pane${view === 'category' ? '' : ' off'}`} aria-hidden={view !== 'category'}>
          <MixRows prev={data.noPrev ? null : mix.prev} prevLabel={prevState?.pr ? fmtDateRangeHuman(prevState.pr.start, prevState.pr.end, { withYear: false }) : 'Previous'} cur={mix.cur} curLabel="This period" />
          {data.noPrev && <p className="why" style={{ color: '#76807b' }}>The previous period for this sub-channel is not loaded yet (it appears after the next data refresh), so share changes are not shown.</p>}
          {mix.biggestGain && <p className="why">{mix.biggestGain.name} gained the most share ({pt(mix.biggestGain.shareChange)}){mix.biggestLoss ? `; ${mix.biggestLoss.name} lost the most (${pt(mix.biggestLoss.shareChange)})` : ''}.</p>}
          <table>
            <colgroup><col /><col style={{ width: 84 }} /><col style={{ width: 62 }} /><col style={{ width: 118 }} /><col style={{ width: 94 }} /></colgroup>
            <thead><tr><th>Category · top product</th><th className="r">Revenue</th><th className="r">Share</th><th className="r">Share change</th><th className="r">Growth</th></tr></thead>
            <tbody>
              {mix.rows.map(r => (
                <tr key={r.name}><td><div className="cn"><span className="dot" style={{ background: colour(r.name) }} /><div className="cl"><b title={r.name}>{r.name}</b><span className="m" title={r.top}>{r.top}</span></div></div></td><td className="r b">{fmt(r.rev)}</td><td className="r">{r.share.toFixed(1)}%</td>
                  <td className="r" style={{ color: r.shareChange == null ? '#76807b' : r.shareChange >= 0 ? '#1f8a4c' : '#c0392b' }}>{pt(r.shareChange)}</td><td className="r"><Delta value={r.growth} /></td></tr>
              ))}
              {mix.folded.length > 0 && <tr className="fold"><td colSpan={5}>{mix.folded.length} smaller categories · {mix.folded.map(f => f.name).join(', ')} · {fmt(mix.foldedRev)} ({mix.foldedShare.toFixed(1)}%)</td></tr>}
            </tbody>
          </table>
        </div>
        <div className={`pane${view === 'sub' ? '' : ' off'}`} aria-hidden={view !== 'sub'}>
          <table>
            <colgroup><col /><col style={{ width: '22%' }} /><col style={{ width: 84 }} /><col style={{ width: 112 }} /><col style={{ width: 94 }} /></colgroup>
            <thead><tr><th>Sub-category</th><th>Category</th><th className="r">Revenue</th><th>Share</th><th className="r">Growth</th></tr></thead>
            <tbody>
              {mix.subRows.map(r => <tr key={`${r.category}::${r.name}`}><td className="b" title={r.name}>{r.name}</td><td className="m" title={r.category}>{r.category}</td><td className="r b">{fmt(r.rev)}</td><td className="nw"><span className="sb" style={{ width: 70 }}><i style={{ width: `${Math.min(100, r.share * 4)}%` }} /></span><span className="m">{r.share.toFixed(1)}%</span></td><td className="r"><Delta value={r.growth} /></td></tr>)}
              {mix.subMore > 0 && <tr className="fold"><td colSpan={5}>{mix.subMore} more sub-categories</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  )
}

function Best({ data, prevState }) {
  const [kind, setKind] = useState('products')
  const prevSkuRev = prevState?.prev?.skuRev || null
  const sets = useMemo(() => ({ products: bestSellers('products', { ...data, prevSkuRev, noPrev: !!data.noPrev }), skus: bestSellers('skus', { ...data, prevSkuRev, noPrev: !!data.noPrev }) }), [data, prevSkuRev])
  const pane = (id, b) => (
    <div className={`pane${kind === id ? '' : ' off'}`} aria-hidden={kind !== id} key={id}>
      <div className="lst">
        {b.rows.map((r, i) => <BestRow key={r.key} rank={i + 1} name={r.name} sub={`${r.sub}${id === 'products' ? ` · ${r.share.toFixed(1)}% of gross` : ''}`} subTitle={r.sub} value={fmt(r.rev)} delta={r.delta} isNew={r.isNew} bar={r.bar} />)}
      </div>
      <div className="foot" style={{ display: 'flex', justifyContent: 'space-between' }}><span>Top 10 = <b>{b.topShare.toFixed(0)}%</b> of gross</span><span><b style={{ color: '#c0392b' }}>{b.fell}</b> fell · <b style={{ color: '#1f8a4c' }}>{b.grew}</b> grew</span></div>
    </div>
  )
  return (
    <section className="card ws" aria-label="Best sellers">
      <div className="ct"><div><h3>Best sellers</h3><span className="s">top 10</span></div><Seg label="Best sellers of" value={kind} onChange={setKind} options={[['products', 'Products'], ['skus', 'SKUs']]} /></div>
      <div className="stk">{pane('products', sets.products)}{pane('skus', sets.skus)}</div>
    </section>
  )
}

export default function WhatSold({ data, prevState, note = null, foot = null }) {
  const needRef = useNeedPrevDetail(prevState)
  return (
    <>
      <SectionHeading title="Products and categories" note={note} />
      <div className="g2" ref={needRef}><Mix data={data} prevState={prevState} /><Best data={data} prevState={prevState} /></div>
      {foot && <CardFootNote>{foot}</CardFootNote>}
    </>
  )
}
