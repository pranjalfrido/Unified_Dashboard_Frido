import ViewAllModal from '../../shell/ViewAllModal.jsx'
import { useEffect, useRef, useState } from 'react'
import { Seg } from '../../shell/Seg.jsx'
import { fmt, fmtN } from './money.js'
import { DetailGate } from '../../DetailGate.jsx'
import { useDetailReady } from '../../detailPhase.js'
import { CT2_CSS, Delta } from './ChannelsTable.jsx'
import { productRows, stateRows, stateGrowthRows, returnStatus, TOP_N } from './productsStatesData.js'
import { regionTotals, REGIONS } from './stateRegions.js'
import { todayIST } from './salesTrendData.js'
import SectionHeading from '../../shell/SectionHeading.jsx'

const TOP_STATES = 9 // the region bar takes one row's worth of height
const REGION_COLOR = { west: '#1f5a3d', south: '#2f7a55', north: '#5e9a78', east: '#8fb8a0', none: '#e3e8e5' }

const CSS = `
.ps2{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:16px;align-items:stretch;margin:0 0 16px}
.ps2 .ct2{margin:0;display:flex;flex-direction:column;min-width:0}
.ps2 .ct2-h{min-height:34px}
.ps2 .ct2.nar .sh .b{max-width:26px;min-width:14px}
.ps2 .lst{overflow-y:auto;overflow-x:hidden}.ps2 .lst.all{max-height:var(--lh,470px)}
.ps2 .more-r{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:auto;padding-top:10px;border-top:1px solid #eef1ef;font-size:12px;color:#76807b}
.ps2 .more-r>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ps2 .more-r .lk{flex:none}
.ps2 th.stk,.ps2 td.stk{position:sticky;top:0;background:#fff}
.ps2 td.cg{color:#76807b;font-size:12px}
.ps2 .sh .b{max-width:52px;min-width:24px}.ps2 .sh span:last-child{min-width:34px}
.ps2 .ps-st .sh .b{max-width:38px;min-width:20px}
.ps2 td.pn{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ps2 .slist{flex:1;min-width:0;display:flex;flex-direction:column}.ps2 .slist .lst{flex:1 1 auto}.ps2 > .ct2 > .lst{flex:1 1 auto}
.ps2 .lst:not(.all) table{height:100%}
.ps2 .rg-t{font-size:11.5px;color:#76807b;margin:0 0 4px}
.ps2 .rg{display:flex;gap:2px;height:12px;border-radius:6px;overflow:hidden;background:#eef2f0}.ps2 .rg span{display:block;height:100%;min-width:2px}
.ps2 .rg-l{display:flex;flex-wrap:wrap;gap:4px 14px;margin:8px 0 10px;font-size:12px;color:#42504a}.ps2 .rg-l i{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:6px}.ps2 .rg-l b{color:#18221d}
.ps2 .chg{font-weight:600}.ps2 .chg.up{color:#1f8a4c}.ps2 .chg.dn{color:#c0392b}
@media (max-width:1180px){.ps2{grid-template-columns:minmax(0,1fr)}}
`

const money = v => fmt(v)
const signedMoney = v => `${v < 0 ? '−' : '+'}${fmt(Math.abs(v))}`

// Footer: what the list shows, the revenue that has no row (moved here from a table row), and the Show all link (opens the shared modal).
function Footer({ total, onToggle, noun, shown, extra, extraTip }) {
  const nn = extra && noun === 'states' ? '' : ` ${noun}`
  const lead = total <= shown ? `${total}${nn}` : `Top ${shown} of ${total}${nn}`
  const text = extra ? `${lead} · ${extra}` : lead
  return (
    <div className="more-r">
      <span title={extraTip ? `${text}. ${extraTip}` : text}>{text}</span>
      {total > shown && <button type="button" className="lk" aria-haspopup="dialog" onClick={onToggle}>{`Show all ${total}`}</button>}
    </div>
  )
}

function ProductsCard({ data, partial, onOpenSales }) {
  const ref = useRef(null)
  const [w, setW] = useState(700)
  const [open, setOpen] = useState(false)
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(([e]) => setW(e.contentRect.width)); ro.observe(el); return () => ro.disconnect() }, [])
  const showCat = w >= 820, showUnits = w >= 700, showNet = w >= 700
  const p = productRows({ skuRows: data.skuRows, subCatMap: data.subCatMap, subCatPrevMap: data.subCatPrevMap, totalRev: data.totalRev })
  const rows = p.rows.slice(0, TOP_N)
  const max = p.rows[0]?.value || 1
  const pct = r => (r.returnPct == null ? <span className="m">—</span> : returnStatus(r.returnPct) ? <span className={`pl ${returnStatus(r.returnPct)}`}>{r.returnPct.toFixed(1)}%</span> : `${r.returnPct.toFixed(1)}%`)
  return (
    <section className={`ct2${showUnits ? '' : ' nar'}`} aria-label="Product performance" ref={ref}>
      <div className="ct2-h">
        <h3>Top sub-categories<span>gross revenue incl. GST</span></h3>
        <div className="r"><button type="button" className="lk" onClick={onOpenSales}>Open Sales →</button></div>
      </div>
      <div className="lst">
        <table>
          <colgroup><col />{showCat && <col style={{ width: 104 }} />}<col style={{ width: 86 }} /><col style={{ width: showUnits ? 104 : 88 }} /><col style={{ width: 98 }} />{showUnits && <col style={{ width: 62 }} />}<col style={{ width: 76 }} />{showNet && <col style={{ width: 90 }} />}</colgroup>
          <thead><tr>
            <th className="stk">Sub-category</th>{showCat && <th className="stk">Category</th>}<th className="stk r">Revenue</th><th className="stk">Share</th><th className="stk r">vs prev</th>{showUnits && <th className="stk r">Units</th>}<th className="stk r">Return %</th>{showNet && <th className="stk r">Net rev</th>}
          </tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.key}>
                <td className="pn" title={`${r.name} · ${r.category}`}>{r.name}</td>
                {showCat && <td className="cg" title={r.category}>{r.category}</td>}
                <td className="r"><b>{money(r.value)}</b></td>
                <td><span className="sh"><span className="b"><i style={{ width: `${Math.min(100, r.value / max * 100)}%` }} /></span><span>{r.share.toFixed(1)}%</span></span></td>
                <td className="r"><Delta value={r.delta} blank={partial} /></td>
                {showUnits && <td className="r">{fmtN(r.units)}</td>}
                <td className="r">{pct(r)}</td>
                {showNet && <td className="r">{r.netRev != null ? money(r.netRev) : '—'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Footer total={p.count} shown={TOP_N} onToggle={() => setOpen(true)} noun="sub-categories"
        extra={p.unmapped !== 0 ? `${money(p.unmapped)} (${p.unmappedShare.toFixed(1)}%) not mapped to a sub-category` : ''}
        extraTip="Sales with no sub-category (credit notes, unmapped SKUs). Included so the rows add up to the Gross tile." />
      {open && <ViewAllModal title="Top sub-categories" sub="Gross revenue incl. GST" noun="sub-categories" rows={p.rows} rowKey={r => r.key}
        columns={[{ key: 'name', label: 'Sub-category' }, { key: 'category', label: 'Category' }, { key: 'value', label: 'Revenue', num: true, render: r => money(r.value), text: r => String(Math.round(r.value)) },
          { key: 'share', label: 'Share', num: true, render: r => `${r.share.toFixed(1)}%`, text: r => r.share.toFixed(1) + '%' }, { key: 'delta', label: 'vs prev', num: true, value: r => (partial ? null : r.delta), render: r => (partial || r.delta == null ? '—' : <Delta value={r.delta} />), text: r => (partial || r.delta == null ? '' : r.delta.toFixed(1) + '%') },
          { key: 'units', label: 'Units', num: true }, { key: 'returnPct', label: 'Return %', num: true, render: r => (r.returnPct == null ? '—' : `${r.returnPct.toFixed(1)}%`) }, { key: 'netRev', label: 'Net revenue', num: true, render: r => (r.netRev != null ? money(r.netRev) : '—'), text: r => (r.netRev != null ? String(Math.round(r.netRev)) : '') }]}
        defaultSort={{ key: 'value', dir: -1 }} fileName="overview_top_subcategories" onClose={() => setOpen(false)} />}
    </section>
  )
}

function StatesCard({ data, partial }) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState('rev') // 'rev' | 'growth'
  const s = stateRows({ stateMap: data.stateMap, statePrevMap: data.statePrevMap, totalRev: data.totalRev })
  const growth = mode === 'growth'
  const ranked = growth ? stateGrowthRows(s, data.statePrevMap || {}) : s.rows
  const rows = ranked.slice(0, TOP_STATES)
  const max = s.rows[0]?.value || 1
  const rg = regionTotals(data.stateMap || {}, data.totalRev)
  const tot = data.totalRev > 0 ? data.totalRev : 1
  const parts = [...REGIONS.map(r => ({ key: r.key, label: r.label, v: rg[r.key], color: REGION_COLOR[r.key] })), { key: 'none', label: 'Not recorded', v: rg.notRecorded, color: REGION_COLOR.none }]
  return (
    <section className="ct2 ps-st" aria-label="Top states">
      <div className="ct2-h">
        <h3>Top states<span>gross revenue incl. GST</span></h3>
        <div className="r">
          <Seg as="div" label="Rank states by" value={growth ? 'growth' : 'rev'} onChange={setMode} options={[['rev', 'Revenue'], ['growth', 'Growth', { title: 'Largest rupee change against the previous period first' }]]} />
        </div>
      </div>
      <div className="rg-t">Share by region</div>
      <div className="rg" role="img" aria-label="Share of gross revenue by region">{parts.map(x => x.v > 0 && <span key={x.key} style={{ width: `${x.v / tot * 100}%`, background: x.color }} title={`${x.label} ${money(x.v)}`} />)}</div>
      <div className="rg-l">{parts.map(x => <span key={x.key} title={`${x.label} ${money(x.v)}`}><i style={{ background: x.color }} />{x.label} <b>{(x.v / tot * 100).toFixed(0)}%</b></span>)}</div>
      <div className="slist">
        <div className="lst" style={{ '--lh': '400px' }}>
          <table>
            <colgroup><col /><col style={{ width: 84 }} /><col style={{ width: growth ? 92 : 96 }} /><col style={{ width: 84 }} /></colgroup>
            <thead><tr><th className="stk">State</th><th className="stk r">Revenue</th><th className={`stk${growth ? ' r' : ''}`}>{growth ? 'Change' : 'Share'}</th><th className="stk r">vs prev</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.key}>
                  <td className="pn" title={r.name}>{r.name}</td>
                  <td className="r"><b>{money(r.value)}</b></td>
                  {growth
                    ? <td className={`r chg ${r.change < 0 ? 'dn' : 'up'}`} title={`${money(r.value)} now, ${money(r.value - r.change)} in the previous period`}>{partial ? <span className="m">—</span> : signedMoney(r.change)}</td>
                    : <td><span className="sh"><span className="b"><i style={{ width: `${Math.min(100, r.value / max * 100)}%` }} /></span><span>{r.share.toFixed(1)}%</span></span></td>}
                  <td className="r"><Delta value={r.delta} blank={partial} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <Footer total={s.count} shown={TOP_STATES} onToggle={() => setOpen(true)} noun="states"
        extra={s.unattributed !== 0 ? `${money(s.unattributed)} (${s.unattributedShare.toFixed(1)}%) no state recorded` : ''}
        extraTip="Sales with no state recorded (offline, B2B, international). Included so the rows add up to the Gross tile." />
      {open && <ViewAllModal title={`Top states · ranked by ${growth ? 'growth' : 'revenue'}`} sub="Gross revenue incl. GST" noun="states" rows={ranked} rowKey={r => r.key}
        columns={[{ key: 'name', label: 'State' }, { key: 'value', label: 'Revenue', num: true, render: r => money(r.value), text: r => String(Math.round(r.value)) },
          growth ? { key: 'change', label: 'Change', num: true, render: r => (partial ? '—' : signedMoney(r.change)), text: r => String(Math.round(r.change)) } : { key: 'share', label: 'Share', num: true, render: r => `${r.share.toFixed(1)}%`, text: r => r.share.toFixed(1) + '%' },
          { key: 'delta', label: 'vs prev', num: true, value: r => (partial ? null : r.delta), render: r => (partial || r.delta == null ? '—' : <Delta value={r.delta} />), text: r => (partial || r.delta == null ? '' : r.delta.toFixed(1) + '%') }]}
        defaultSort={{ key: growth ? 'change' : 'value', dir: -1 }} fileName="overview_top_states" onClose={() => setOpen(false)} />}
    </section>
  )
}

// Sub-categories + States: two equal-height cards. Both come from the staged "detail" group, so a loader shows until it lands.
// (`renderMap` is no longer used: the India map was replaced by the Share by region bar.)
export default function ProductsStates({ data, filters, onOpenSales }) {
  const ready = useDetailReady()
  const today = todayIST()
  const last = data.dailyArr?.[data.dailyArr.length - 1]?.date
  const partial = !!filters?.end && filters.end >= today && last === today
  return (
    <>
      <style>{CT2_CSS}{CSS}</style>
      <SectionHeading title="What sold and where" className="nl-sh-b" />
      {!ready
        ? <DetailGate label="Loading products and states" height={320} />
        : (
          <div className="ps2">
            <ProductsCard data={data} partial={partial} onOpenSales={onOpenSales} />
            <StatesCard data={data} partial={partial} />
          </div>
        )}
    </>
  )
}
