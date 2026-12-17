import { useEffect, useRef, useState } from 'react'
import { fmt, fmtN } from './money.js'
import { DetailGate } from '../../DetailGate.jsx'
import { useDetailReady } from '../../detailPhase.js'
import { CT2_CSS, Delta } from './ChannelsTable.jsx'
import { productRows, stateRows, returnStatus, TOP_N } from './productsStatesData.js'
import { todayIST } from './salesTrendData.js'

const CSS = `
.ps2{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:16px;align-items:stretch;margin:0 0 16px}
.ps2 .ct2{margin:0;display:flex;flex-direction:column;min-width:0}
.ps2 .lst{overflow-y:auto;overflow-x:hidden}.ps2 .lst.all{max-height:var(--lh,470px)}
.ps2 .more-r{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:auto;padding-top:8px;border-top:1px solid #eef1ef;font-size:12px;color:#76807b}
.ps2 th.stk,.ps2 td.stk{position:sticky;top:0;background:#fff}
.ps2 td.cg{color:#76807b;font-size:12px}
.ps2 .sh .b{max-width:52px;min-width:24px}.ps2 .sh span:last-child{min-width:34px}
.ps2 td.pn{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ps2 .rk{color:#9aa39e;font-size:11.5px;width:22px;text-align:left}
.ps2 .sbody{display:flex;gap:14px;min-height:0;flex:1}.ps2 .sbody.stack{flex-direction:column}
.ps2 .smap{flex:0 0 44%;min-width:0;display:flex;align-items:flex-start;justify-content:center}.ps2 .sbody.stack .smap{flex:none;max-width:150px;align-self:center}
.ps2 .slist{flex:1;min-width:0;display:flex;flex-direction:column}.ps2 .slist .lst{flex:1 1 auto}.ps2 > .ct2 > .lst{flex:1 1 auto}.ps2 > .ct2 > .lst:not(.all) table{height:100%}
@media (min-width:1024px) and (max-width:1439px){.ps2 > .ct2:first-child colgroup col:nth-child(2){width:84px!important}.ps2 > .ct2:first-child colgroup col:nth-child(3){width:64px!important}.ps2 > .ct2:first-child colgroup col:nth-child(4){width:94px!important}.ps2 > .ct2:first-child colgroup col:nth-child(5){width:74px!important}.ps2 > .ct2:first-child colgroup col:nth-child(6){width:80px!important}.ps2 > .ct2:first-child .sh .b{display:none}}
.ps2 tr.adj td{color:#76807b;font-size:12.5px}.ps2 tr.adj .ph{background:#eef1ef;color:#76807b}
.ps2 .basis{font-size:11.5px;color:#76807b;margin:0 0 6px}
@media (max-width:1180px){.ps2{grid-template-columns:minmax(0,1fr)}}
`

const money = v => fmt(v)

function Toggle({ total, open, onToggle, noun }) {
  if (total <= TOP_N) return <div className="more-r"><span>{total} {noun}</span></div>
  return (
    <div className="more-r">
      <span>{open ? `All ${total} ${noun}` : `Top ${TOP_N} of ${total} ${noun}`}</span>
      <button type="button" className="lk" aria-expanded={open} onClick={onToggle}>{open ? 'Show top 10' : `Show all ${total}`}</button>
    </div>
  )
}

function ProductsCard({ data, partial, onOpenSales }) {
  const ref = useRef(null)
  const [w, setW] = useState(700)
  const [open, setOpen] = useState(false)
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(([e]) => setW(e.contentRect.width)); ro.observe(el); return () => ro.disconnect() }, [])
  const showCat = w >= 820, showUnits = w >= 700
  const p = productRows({ skuRows: data.skuRows, subCatMap: data.subCatMap, subCatPrevMap: data.subCatPrevMap, totalRev: data.totalRev })
  const rows = open ? p.rows : p.rows.slice(0, TOP_N)
  const max = p.rows[0]?.value || 1
  const pct = r => (r.returnPct == null ? <span className="m">—</span> : returnStatus(r.returnPct) ? <span className={`pl ${returnStatus(r.returnPct)}`}>{r.returnPct.toFixed(1)}%</span> : `${r.returnPct.toFixed(1)}%`)
  return (
    <section className="ct2" aria-label="Product performance" ref={ref}>
      <div className="ct2-h">
        <h3>Products<span>by sub-category · gross revenue incl. GST</span></h3>
        <div className="r"><button type="button" className="lk" onClick={onOpenSales}>Open Sales →</button></div>
      </div>
      <div className={`lst${open ? ' all' : ''}`}>
        <table>
          <colgroup><col />{showCat && <col style={{ width: 104 }} />}<col style={{ width: 100 }} /><col style={{ width: 112 }} /><col style={{ width: 84 }} />{showUnits && <col style={{ width: 62 }} />}<col style={{ width: 72 }} /><col style={{ width: 90 }} /></colgroup>
          <thead><tr>
            <th className="stk">Sub-category</th>{showCat && <th className="stk">Category</th>}<th className="stk r">Revenue</th><th className="stk">Share</th><th className="stk r">vs prev</th>{showUnits && <th className="stk r">Units</th>}<th className="stk r">Return %</th><th className="stk r">Net rev</th>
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
                <td className="r">{r.netRev != null ? money(r.netRev) : '—'}</td>
              </tr>
            ))}
            {p.unmapped !== 0 && (
              <tr className="adj" title="Sales with no sub-category (credit notes, unmapped SKUs). Included so the rows add up to the Gross tile.">
                <td className="pn" title="Not mapped to a sub-category">Not mapped to a sub-category</td>{showCat && <td />}<td className="r"><b>{money(p.unmapped)}</b></td>
                <td><span className="sh"><span className="b" /><span>{p.unmappedShare.toFixed(1)}%</span></span></td><td />{showUnits && <td />}<td /><td />
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Toggle total={p.count} open={open} onToggle={() => setOpen(o => !o)} noun="sub-categories" />
    </section>
  )
}

function StatesCard({ data, partial, renderMap }) {
  const ref = useRef(null)
  const [w, setW] = useState(520)
  const [open, setOpen] = useState(false)
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(([e]) => setW(e.contentRect.width)); ro.observe(el); return () => ro.disconnect() }, [])
  const s = stateRows({ stateMap: data.stateMap, statePrevMap: data.statePrevMap, totalRev: data.totalRev })
  const rows = open ? s.rows : s.rows.slice(0, TOP_N)
  const max = s.rows[0]?.value || 1
  const stack = w < 900
  return (
    <section className="ct2" aria-label="Top states" ref={ref}>
      <div className="ct2-h">
        <h3>States<span>gross revenue incl. GST · hover the map for cities</span></h3>
      </div>
      <div className={`sbody${stack ? ' stack' : ''}`}>
        <div className="smap">{renderMap?.(data.stateMap || {}, data.totalRev, data.cityRows || [])}</div>
        <div className="slist">
          <div className={`lst${open ? ' all' : ''}`} style={{ '--lh': '400px' }}>
            <table>
              <colgroup>{!stack && <col style={{ width: 36 }} />}<col /><col style={{ width: 74 }} /><col style={{ width: 86 }} /><col style={{ width: 84 }} /></colgroup>
              <thead><tr>{!stack && <th className="stk">#</th>}<th className="stk">State</th><th className="stk r">Revenue</th><th className="stk">Share</th><th className="stk r">vs prev</th></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.key}>
                    {!stack && <td className="rk">{i + 1}</td>}
                    <td className="pn" title={r.name}>{r.name}</td>
                    <td className="r"><b>{money(r.value)}</b></td>
                    <td><span className="sh"><span className="b"><i style={{ width: `${Math.min(100, r.value / max * 100)}%` }} /></span><span>{r.share.toFixed(1)}%</span></span></td>
                    <td className="r"><Delta value={r.delta} blank={partial} /></td>
                  </tr>
                ))}
                {s.unattributed !== 0 && (
                  <tr className="adj" title="Sales with no state recorded (offline, B2B, international). Included so the rows add up to the Gross tile.">
                    {!stack && <td />}<td className="pn">State not recorded</td><td className="r"><b>{money(s.unattributed)}</b></td>
                    <td><span className="sh"><span className="b" /><span>{s.unattributedShare.toFixed(1)}%</span></span></td><td />
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <Toggle total={s.count} open={open} onToggle={() => setOpen(o => !o)} noun="states" />
        </div>
      </div>
    </section>
  )
}

// Products + States: two equal-height cards. Both come from the staged "detail" group, so a loader shows until it lands.
export default function ProductsStates({ data, filters, renderMap, onOpenSales }) {
  const ready = useDetailReady()
  const today = todayIST()
  const last = data.dailyArr?.[data.dailyArr.length - 1]?.date
  const partial = !!filters?.end && filters.end >= today && last === today
  return (
    <>
      <style>{CT2_CSS}{CSS}</style>
      <div className="ov-sec"><h2>What sold, and where?</h2><div className="ln" /></div>
      {!ready
        ? <DetailGate label="Loading products and states" height={320} />
        : (
          <div className="ps2">
            <ProductsCard data={data} partial={partial} onOpenSales={onOpenSales} />
            <StatesCard data={data} partial={partial} renderMap={renderMap} />
          </div>
        )}
    </>
  )
}
