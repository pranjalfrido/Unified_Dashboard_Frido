// Inventory > Demand planning > Marketing plan: next month's SKU projection with and without a push, stock check, marketing input, CSV in/out.
import { useMemo, useRef, useState } from 'react'
import { parseMarketingCsv, exportMarketingCsv, monthOptions, marketingProducts, productPushState, productToggleSkus } from '../marketing.js'
import { exportCSV } from '../../utils.js'
import { cleanName, TableSearch, Card, Kpi, Info, Sheet, SkelCard, useLazyCompute, n0, inrShort } from './kit.jsx'
import { MK_INFO, MK_NOTE_SAVE, MK_NOTE_VIEW } from './marketingInfo.js'
import { LISTS, filterMk, inList, kpisOf, normMonths, marketingControls, SupportPill, UpliftCell, xText, PushToggle, ProductPush, PushReadOnly, NumIn, ReportPanel, ListTag, H, TOP_N, lastPushLift, searchProducts, searchVariants } from './marketingUi.jsx'

const CSS = `
.dp-chips{display:flex;gap:6px;flex-wrap:wrap}
.dp-ch{border:1px solid var(--ln);background:#fff;border-radius:999px;padding:5px 12px;font:inherit;font-size:12.5px;cursor:pointer;color:#4a5750;display:inline-flex;align-items:center;gap:5px}
.dp-ch.on{background:var(--g);color:#fff;border-color:var(--g);font-weight:700}
.dp-ch .c{font-size:11px;opacity:.8}
.dp-fb{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.dp-bulk{display:flex;gap:8px;flex-wrap:wrap;align-items:center;background:#eef6f1;border-radius:12px;padding:8px 12px;font-size:12.5px}
.dp-mkc{display:grid;gap:6px;padding:12px 0;border-bottom:1px solid #eef2ef;min-width:0;font-size:13px;white-space:normal}.dp-mkc .t>span:first-child{min-width:0;flex:1}.dp-mkc .t .dp-link{overflow-wrap:anywhere}
.dp-mkc .t{display:flex;justify-content:space-between;gap:8px;align-items:flex-start}
.dp-mkc .g{display:grid;grid-template-columns:1fr 1fr;gap:6px 12px;font-size:12px}
.dp-mkc .g span.k{color:var(--mu);display:block;font-size:11px}
.dp-sf{display:grid;gap:10px}
.dp-sf label{display:grid;gap:3px;font-size:12px;color:var(--mu)}
.mk-wrap{overflow-x:auto;border:1px solid var(--ln);border-radius:14px;background:#fff}
.mk-h,.mk-p,.mk-v{display:grid;align-items:center;column-gap:8px;padding:0 12px;font-size:13px}
.mk-h>div,.mk-p>div,.mk-v>div{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums}
.mk-h{height:38px;background:#f8faf9;border-bottom:1px solid var(--ln);font-size:11px;letter-spacing:.02em;text-transform:uppercase;color:var(--mu)}
.mk-h>div{overflow:visible}
.mk-p{height:54px;border-bottom:1px solid #eef2ef;background:#fff}.mk-p:hover{background:#fafcfb}.mk-p.open{background:#f4f9f6}
.mk-p>div:first-child,.mk-v>div:first-child{overflow:hidden}
.mk-p .nm{display:flex;align-items:center;gap:8px;min-width:0}.mk-p .nm b{overflow:hidden;text-overflow:ellipsis}
.mk-p .ch{width:20px;height:20px;border:0;background:none;cursor:pointer;font-size:12px;color:var(--mu);padding:0;flex:none;transition:transform .15s}.mk-p.open .ch{transform:rotate(90deg)}
.mk-p .sub{font-size:11px;color:var(--mu);font-weight:400}
.mk-var{overflow-y:auto;overflow-x:hidden;background:#fafcfb;border-bottom:1px solid var(--ln);box-shadow:inset 0 4px 6px -6px rgba(15,42,29,.25)}
.mk-vsb{position:sticky;top:0;z-index:3;background:#eef3f0}.mk-vs{height:38px;display:flex;align-items:center;padding:0 12px;border-bottom:1px solid var(--ln)}.mk-vsb .mk-vh{position:static}
.mk-vh{position:sticky;top:0;z-index:2;background:#eef3f0;height:32px;font-size:10.5px;letter-spacing:.02em;text-transform:uppercase;color:var(--mu);display:grid;align-items:center;column-gap:8px;padding:0 12px}
.mk-vh>div{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mk-v{height:42px;border-bottom:1px solid #eef2ef}.mk-v>div:not(:first-child){overflow:visible}.mk-v>div:first-child{padding-left:28px}
.dp-r{text-align:right}
.mk-pc{padding:12px 0;border-bottom:1px solid #eef2ef;display:grid;gap:8px;font-size:13px}
.mk-pc .hd{display:flex;justify-content:space-between;gap:8px;align-items:flex-start;width:100%;background:none;border:0;padding:0;font:inherit;text-align:left;cursor:pointer;color:inherit}
.mk-pc .g{display:grid;grid-template-columns:1fr 1fr;gap:6px 12px;font-size:12px}.mk-pc .g span.k{color:var(--mu);display:block;font-size:11px}
.mk-pv{max-height:320px;overflow-y:auto;border:1px solid var(--ln);border-radius:12px;background:#fafcfb}
.mk-pvh{position:sticky;top:0;background:#eef3f0;padding:6px 10px;font-size:10.5px;text-transform:uppercase;letter-spacing:.02em;color:var(--mu);display:flex;justify-content:space-between;z-index:2}
.mk-pvr{display:grid;grid-template-columns:1fr auto;gap:2px 8px;padding:8px 10px;border-bottom:1px solid #eef2ef;font-size:12px;width:100%;background:none;border-left:0;border-right:0;border-top:0;text-align:left;font-family:inherit;cursor:pointer;color:inherit}
`
const Sel = ({ value, onChange, options, label, all }) => (
  <select className={`dp-sel${value ? ' ed' : ''}`} aria-label={label} value={value} onChange={e => onChange(e.target.value)}>
    <option value="">{all}</option>{options.map(o => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o} value={o}>{o}</option>))}
  </select>
)

export default function MarketingPlanTab({ d, phone }) {
  const { marketing, access, summary, plan } = d
  const ctl = marketingControls(access)
  const [list, setList] = useState('suggest')
  const [f, setF] = useState({ category: '', subCategory: '', search: '' })
  const [sel, setSel] = useState(() => new Set())
  const [open, setOpen] = useState(() => new Set())   // expanded product keys
  const [report, setReport] = useState(null)
  const [sheet, setSheet] = useState(null)       // sku being edited (phone)
  const [fsheet, setFsheet] = useState(false)    // phone filters
  const [more, setMore] = useState(30)
  const [showAll, setShowAll] = useState(false)
  const [psearch, setPsearch] = useState('')       // table search over the product rows
  const [vsearch, setVsearch] = useState({})       // per-product variant search
  const fileRef = useRef(null)
  const rows = d.marketingRows
  const meta = useMemo(() => new Map((plan?.rows || []).map(r => [r.sku, { category: r.category, source: r.source }])), [plan])
  const months = useMemo(() => normMonths(monthOptions(d.today), marketing.month), [d.today, marketing.month])
  const opts = useMemo(() => {
    const u = fn => [...new Set((rows || []).map(fn).filter(Boolean))].sort()
    return { category: u(r => r.category ?? meta.get(r.sku)?.category), subCategory: u(r => r.subCategory) }
  }, [rows, meta])
  const base = useLazyCompute(() => filterMk(rows || [], f, meta), [rows, f, meta])
  const counts = useMemo(() => {
    const c = {}
    for (const [k] of LISTS) c[k] = new Set(inList(base || [], k).map(r => r.subCategory || 'Other')).size
    return c
  }, [base])
  const shown0 = useMemo(() => inList(base || [], list), [base, list])
  const ranked = list !== 'all'
  const products0 = useMemo(() => marketingProducts(shown0, list), [shown0, list])
  const searching = psearch.trim() !== ''
  const products = useMemo(() => searchProducts(products0, psearch), [products0, psearch])
  const shown = useMemo(() => (searching ? products.flatMap(p => p.variants) : shown0), [searching, products, shown0])   // full filtered variant list (export, bulk select)
  const view = useMemo(() => (list === 'all' || showAll || searching ? products : products.slice(0, TOP_N)), [products, list, showAll, searching])
  const kp = useMemo(() => kpisOf(rows || [], marketing.entries), [rows, marketing.entries])
  if (!rows || !base) return <><SkelCard rows={1} title={false} /><SkelCard rows={8} /></>

  const entry = sku => marketing.entries[sku] || {}
  const toggleSel = skus => setSel(s => { const n = new Set(s); const all = skus.every(k => n.has(k)); skus.forEach(k => (all ? n.delete(k) : n.add(k))); return n })
  const toggleOpen = k => setOpen(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })
  const viewSkus = view.flatMap(p => p.variants.map(r => r.sku))
  const allShownSel = viewSkus.length > 0 && viewSkus.every(k => sel.has(k))
  const selShown = viewSkus.filter(k => sel.has(k))
  const bulk = patch => { d.setMarketingMany(selShown, patch); setSel(new Set()) }
  const upload = async e => {
    const file = e.target.files?.[0]; if (!file) return
    const text = await file.text()
    const { entries, report: rep } = parseMarketingCsv(text, { summary, month: marketing.month })
    if (Object.keys(entries || {}).length) d.replaceMarketingFromCsv(entries)
    setReport(rep); e.target.value = ''
  }
  const exportPlan = () => {
    const out = exportMarketingCsv(shown, marketing.month)
    if (typeof out === 'string') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([out], { type: 'text/csv' })); a.download = `marketing_plan_${marketing.month}.csv`; a.click(); URL.revokeObjectURL(a.href) } else exportCSV(out, `marketing_plan_${marketing.month}.csv`)
  }
  const setPush = (sku, v) => d.setMarketingEntry(sku, { push: v })
  const setProductPush = (p, v) => d.setMarketingMany(productToggleSkus(p.variants), { push: v })
  const name = r => cleanName(r.productName || r.label)
  const rankVal = r => (list === 'dont' ? r.atRisk : r.potential)
  const pState = p => productPushState(p.variants, marketing.entries)
  const adSum = p => { const v = p.variants.map(r => entry(r.sku).adSpend).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) : null }
  const estTag = p => (p.estimatedUplift ? <span className="dp-est" data-testid="est-uplift" style={{ display: 'block', margin: 0, width: 'fit-content' }} title={`Estimated uplift: ${p.estCount} of ${p.count} variants have no measured ad result of their own (30+ days with and without ads needed). Sub-category estimates are capped at 2.5x; default 1.5x.`}>estimated uplift{p.estCount < p.count ? ` · ${p.estCount} of ${p.count}` : ''}</span> : null)
  const rowEst = r => (r.estimatedUplift ? <span className="dp-est" data-testid="est-uplift" style={{ display: 'block', margin: 0, width: 'fit-content' }} title="Estimated uplift: no measured ad result of its own (30+ days with and without ads needed). Sub-category estimates are capped at 2.5x; default 1.5x.">estimated uplift</span> : null)

  // ── pieces ──
  const monthSel = <Sel value={marketing.month} onChange={d.setMarketingMonth} options={months} label="Month" all="Month" />
  const kpis = (
    <div className="dp-kpis" style={phone ? undefined : { gridTemplateColumns: 'repeat(5,1fr)' }}>
      <Kpi label="SKUs pushed" value={n0(kp.pushed)} sub={`for ${months.find(m => m[0] === marketing.month)?.[1] || marketing.month}`} info={MK_INFO.kpiPushed} />
      <Kpi label={kp.scopeIsPushed ? 'Units: base → push' : 'Units: base → push (suggested)'} value={<span style={{ fontSize: phone ? 17 : 20 }}>{n0(kp.baseUnits)} → {n0(kp.pushUnits)}</span>} sub={kp.baseUnits ? `+${n0(kp.pushUnits - kp.baseUnits)} units` : ' '} tone="good" info={MK_INFO.kpiUnits} />
      <Kpi label="₹ sales: base → push" value={<span style={{ fontSize: phone ? 17 : 20 }}>{inrShort(kp.baseRev)} → {inrShort(kp.pushRev)}</span>} sub={kp.pushRev ? `+${inrShort(kp.pushRev - kp.baseRev)}` : ' '} info={MK_INFO.kpiRevenue} />
      <Kpi label="Stock can support" value={n0(kp.supportYes)} sub={`of ${n0(kp.pushed)} pushed SKUs`} tone="good" info={MK_INFO.kpiSupport} />
      <Kpi label="Need more stock" value={n0(kp.needMore)} sub={`${n0(kp.suggested)} SKUs suggested to push`} tone={kp.needMore ? 'bad' : ''} info={MK_INFO.kpiNeed} />
    </div>
  )
  const chips = (
    <div className="dp-chips" role="group" aria-label="List">
      {LISTS.map(([k, l]) => <span key={k} style={{ display: 'inline-flex', alignItems: 'center' }}><button type="button" className={`dp-ch${list === k ? ' on' : ''}`} aria-pressed={list === k} onClick={() => { setList(k); setMore(30); setShowAll(false) }}>{l}<span className="c">{n0(counts[k])}</span></button><Info text={MK_INFO[k === 'suggest' ? 'listSuggested' : k === 'dont' ? 'listDont' : 'listAll']} label={`About ${l}`} /></span>)}
    </div>
  )
  const setFv = (k, v) => { setF(x => ({ ...x, [k]: v })); setMore(30); setShowAll(false) }
  const filters = (
    <>
      <Sel value={f.category} onChange={v => setFv('category', v)} options={opts.category} label="Category" all="All categories" />
      <Sel value={f.subCategory} onChange={v => setFv('subCategory', v)} options={opts.subCategory} label="Sub-category" all="All sub-categories" />
    </>
  )
  const actions = (
    <span style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      {ctl.upload && <><input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={upload} aria-label="Upload CSV" /><button type="button" className="dp-btn" onClick={() => fileRef.current?.click()}>⤒ Upload CSV</button><Info text={MK_INFO.csvUpload} label="About CSV upload" /></>}
      <button type="button" className="dp-btn" onClick={exportPlan}>⤓ Export CSV</button><Info text={MK_INFO.csvExport} label="About CSV export" />
    </span>
  )
  const rankLabel = list === 'dont' ? '₹ at risk' : '₹ revenue potential'
  const topBar = ranked && !searching && products.length > TOP_N && (
    <div className="dp-top" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12.5 }}>
      <span className="dp-mut">{showAll ? `Showing all ${n0(products.length)} products` : `Showing top ${TOP_N} of ${n0(products.length)} products`}, biggest {rankLabel} first</span>
      <button type="button" className="dp-btn" onClick={() => setShowAll(a => !a)}>{showAll ? `Show top ${TOP_N}` : `Show all ${n0(products.length)}`}</button><Info text={MK_INFO.top} label="About top 25" />
    </div>
  )
  const tsearch = <TableSearch value={psearch} onChange={v => { setPsearch(v); setMore(30) }} shown={products.length} total={products0.length} label="Search products" />
  const vsBox = p => <TableSearch value={vsearch[p.key] || ''} onChange={v => setVsearch(x => ({ ...x, [p.key]: v }))} shown={searchVariants(p, vsearch[p.key]).length} total={p.count} label={`Search variants of ${p.name}`} placeholder="Search SKU, colour, size" />
  const bar = ctl.bulk && selShown.length > 0 && (
    <div className="dp-bulk" role="region" aria-label="Bulk actions">
      <b>{selShown.length} selected</b>
      <button type="button" className="dp-btn pri" onClick={() => bulk({ push: true })}>Mark selected as Push</button>
      <button type="button" className="dp-btn" onClick={() => bulk({ push: false })}>Mark selected as No push</button>
      <button type="button" className="dp-btn" onClick={() => bulk({ push: null, adSpend: null, uplift: null })}>Clear</button>
      <button type="button" className="dp-link" onClick={() => setSel(new Set())}>Deselect</button>
    </div>
  )
  const notes = (
    <div style={{ display: 'grid', gap: 6 }}>
      <div className="dp-mut" style={{ fontSize: 12 }}>{MK_NOTE_SAVE}</div>
      {ctl.readOnlyNote && <div className="dp-note" role="note">{MK_NOTE_VIEW}</div>}
      <ReportPanel report={report} onClose={() => setReport(null)} />
    </div>
  )

  // ── phone ──
  if (phone) {
    const openRow = sheet ? rows.find(r => r.sku === sheet) : null
    return (
      <>
        <style>{CSS}</style>
        {kpis}
        <Card title="Marketing plan" info={MK_INFO.tab} ctl={monthSel}>
          <div style={{ display: 'grid', gap: 10 }}>
            {chips}
            <div className="dp-fb"><button type="button" className="dp-btn" onClick={() => setFsheet(true)}>Filters{Object.values(f).filter(Boolean).length ? ` (${Object.values(f).filter(Boolean).length})` : ''}</button>{actions}</div>
            {notes}{bar}
          </div>
          <div className="dp-tsearch-row">{tsearch}</div>
          {products.length === 0 ? <div className="dp-mut" style={{ padding: '14px 0' }}>{searching ? 'No products match your search.' : 'No products in this list.'}</div> : (
            <div>
              {view.slice(0, more).map(p => {
                const isOpen = open.has(p.key), st = pState(p)
                return (
                  <div key={p.key} className="mk-pc">
                    <button type="button" className="hd" aria-expanded={isOpen} onClick={() => toggleOpen(p.key)}>
                      <span style={{ minWidth: 0 }}><b title={p.name}>{isOpen ? '▾' : '▸'} {cleanName(p.name)}</b><div className="dp-mut" style={{ fontSize: 11.5 }}>{n0(p.count)} variants</div></span>
                      <SupportPill support={p.support} />
                    </button>
                    <div className="g">
                      <div><span className="k">Base → with push (units)</span><b>{n0(p.baseUnits)} → {n0(p.pushUnits)}</b></div>
                      {ranked && <div><span className="k">{rankLabel}</span><b>{inrShort(rankVal(p))}</b>{estTag(p)}</div>}
                      <div><span className="k">Stock + inbound</span><b>{n0(p.stockPlusInbound)}</b></div>
                      <div><span className="k">Push (all variants)</span>{ctl.toggle ? <ProductPush state={st} count={p.count} onChange={v => setProductPush(p, v)} /> : <PushReadOnly value={st === 'push' ? true : st === 'no' ? false : null} />}</div>
                    </div>
                    {isOpen && (
                      <div className="mk-pv" role="region" aria-label={`Variants of ${p.name}`}>
                        <div className="mk-pvh"><span>SKU</span><span>Push · can support</span></div>
                        <div className="dp-tsearch-row" style={{ margin: 0, padding: '6px 10px', position: 'sticky', top: 28, zIndex: 2, background: '#fafcfb' }}>{vsBox(p)}</div>
                        {searchVariants(p, vsearch[p.key]).map(r => (
                          <button key={r.sku} type="button" className="mk-pvr" onClick={() => setSheet(r.sku)} title={name(r)}>
                            <b style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.sku}</b><span style={{ justifySelf: 'end' }}><SupportPill support={r.support} /></span>
                            <span className="dp-mut">{n0(r.baseUnits)} → {n0(r.pushUnits)} units</span><span style={{ justifySelf: 'end' }}><PushReadOnly value={entry(r.sku).push} /></span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
              {view.length > more && <button type="button" className="dp-btn" style={{ marginTop: 10 }} onClick={() => setMore(m => m + 30)}>Show more ({view.length - more})</button>}
              {topBar && <div style={{ marginTop: 10 }}>{topBar}</div>}
            </div>
          )}
        </Card>
        <Sheet open={fsheet} onClose={() => setFsheet(false)} title="Filters"><div className="dp-sf">{filters}<button type="button" className="dp-btn pri" onClick={() => setFsheet(false)}>Done</button></div></Sheet>
        <Sheet open={!!openRow} onClose={() => setSheet(null)} title={openRow ? openRow.label : ''}>
          {openRow && <RowSheet r={openRow} e={entry(openRow.sku)} ctl={ctl} d={d} />}
        </Sheet>
      </>
    )
  }

  // ── laptop ──
  const cols = [
    { w: 'minmax(220px,1.6fr)', h: <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>{ctl.select && <input type="checkbox" aria-label="Select all shown" checked={allShownSel} onChange={() => toggleSel(viewSkus)} />}{H('Product · variants', 'sku')}</span> },
    ...(ranked ? [{ w: '150px', r: 1, h: H(rankLabel, list === 'dont' ? 'atRisk' : 'potentialRevenue') }] : []),
    { w: '84px', r: 1, h: H('Base units', 'base') },
    { w: '92px', r: 1, h: H('With push', 'push') },
    { w: '130px', r: 1, h: H('₹ base / push', 'revenue') },
    { w: '104px', r: 1, h: H('Stock + inbound', 'stock') },
    { w: '168px', h: H('Can support push', 'support') },
    { w: '118px', r: 1, h: H('Last push lift', 'lastPush') },
    { w: '132px', r: 1, h: H('Uplift used', 'uplift') },
    { w: '190px', h: H('Push decision', 'pushToggle') },
    { w: '92px', r: 1, h: H('Ad spend ₹', 'adSpend') },
    { w: '84px', r: 1, h: H('Expected ×', 'expUplift') },
  ]
  const tpl = cols.map(c => c.w).join(' ')
  const minW = cols.reduce((a, c) => a + (parseInt(c.w.replace(/^minmax\((\d+)px.*/, '$1'), 10) || 0), 0) + cols.length * 8 + 24
  const cell = (c, i, node) => <div key={i} className={c.r ? 'dp-r' : ''}>{node}</div>
  const productRow = p => {
    const isOpen = open.has(p.key), st = pState(p), ks = p.variants.map(r => r.sku)
    const cells = [
      <span className="nm"><button type="button" className="ch" aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${p.name}`} aria-expanded={isOpen} onClick={() => toggleOpen(p.key)}>▶</button>
        {ctl.select && <input type="checkbox" aria-label={`Select ${p.name}`} checked={ks.every(k => sel.has(k))} onChange={() => toggleSel(ks)} />}
        <button type="button" className="dp-link" title={`${cleanName(p.name)} · ${p.count} variants`} onClick={() => toggleOpen(p.key)} style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cleanName(p.name)}<span className="sub" style={{ display: 'block' }}>{n0(p.count)} variants</span></button></span>,
      ...(ranked ? [<><b>{inrShort(rankVal(p))}</b>{estTag(p)}</>] : []),
      n0(p.baseUnits), <b>{n0(p.pushUnits)}</b>, <>{inrShort(p.baseRev)} / <b>{inrShort(p.pushRev)}</b></>,
      <span title={`Inbound ${n0(p.inbound)}`}>{n0(p.stockPlusInbound)}</span>, <SupportPill support={p.support} />,
      <span className="dp-mut">–</span>,
      <span title="Average with-push / base across the variants in this list">{p.baseUnits ? `${xText(p.pushUnits / p.baseUnits)} avg` : '–'}</span>,
      ctl.toggle ? <ProductPush state={st} count={p.count} onChange={v => setProductPush(p, v)} /> : <PushReadOnly value={st === 'push' ? true : st === 'no' ? false : null} />,
      adSum(p) != null ? n0(adSum(p)) : '–', <span className="dp-mut">–</span>,
    ]
    return (
      <div key={p.key}>
        <div className={`mk-p${isOpen ? ' open' : ''}`} style={{ gridTemplateColumns: tpl }} role="row">{cells.map((n, i) => cell(cols[i], i, n))}</div>
        {isOpen && (
          <div className="mk-var" style={{ height: Math.min(searchVariants(p, vsearch[p.key]).length * 42 + 32 + 38, 320) }} role="region" aria-label={`Variants of ${p.name}`}>
            <div className="mk-vsb"><div className="mk-vs">{vsBox(p)}</div>
            <div className="mk-vh" style={{ gridTemplateColumns: tpl }}>{['SKU', ...(ranked ? [rankLabel] : []), 'Base units', 'With push', '₹ base / push', 'Stock + inbound', 'Can support push', 'Last push lift', 'Uplift used', 'Push decision', 'Ad spend ₹', 'Expected ×'].map((h, i) => <div key={i} className={cols[i].r ? 'dp-r' : ''}>{h}</div>)}</div></div>
            {searchVariants(p, vsearch[p.key]).map(r => {
              const e = entry(r.sku)
              const vc = [
                <span className="nm" style={{ display: 'flex', alignItems: 'center', gap: 6 }} title={`${r.sku} · ${name(r)}${r.reasons?.length ? ` — ${r.reasons.join(' · ')}` : ''}`}>{ctl.select && <input type="checkbox" aria-label={`Select ${r.sku}`} checked={sel.has(r.sku)} onChange={() => toggleSel([r.sku])} />}<b>{r.sku}</b></span>,
                ...(ranked ? [<><b>{inrShort(rankVal(r))}</b>{rowEst(r)}</>] : []),
                n0(r.baseUnits), <b>{n0(r.pushUnits)}</b>, <>{inrShort(r.baseRev)} / <b>{inrShort(r.pushRev)}</b>{r.estimated && r.xFrom !== 'entry' && <span className="dp-est">est.</span>}</>,
                <span title={`Inbound ${n0(r.inbound)}`}>{n0(r.stockPlusInbound)}</span>, <SupportPill support={r.support} />,
                <span title={r.lastPush ? `Ad spend ₹${n0(r.lastPush.adSpend)}` : 'No past push found'}>{lastPushLift(r)}</span>,
                <UpliftCell row={r} />,
                ctl.toggle ? <PushToggle value={e.push} onChange={v => setPush(r.sku, v)} /> : <PushReadOnly value={e.push} />,
                ctl.adSpend ? <NumIn value={e.adSpend} onChange={v => d.setMarketingEntry(r.sku, { adSpend: v })} label={`Ad spend ${r.sku}`} w={72} /> : e.adSpend != null ? n0(e.adSpend) : '–',
                ctl.uplift ? <NumIn value={e.uplift} onChange={v => d.setMarketingEntry(r.sku, { uplift: v })} label={`Expected uplift ${r.sku}`} w={60} /> : e.uplift != null ? xText(e.uplift) : '–',
              ]
              return <div key={r.sku} className="mk-v" style={{ gridTemplateColumns: tpl }} role="row">{vc.map((n, i) => <div key={i} className={cols[i].r ? 'dp-r' : ''}>{n}</div>)}</div>
            })}
          </div>
        )}
      </div>
    )
  }
  return (
    <>
      <style>{CSS}</style>
      {kpis}
      <Card title="Marketing plan" sub="Product-wise projection with and without a push; open a product for its variants" info={MK_INFO.tab} ctl={<span style={{ display: 'inline-flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>{tsearch}{monthSel}<Info text={MK_INFO.month} label="About month" />{actions}</span>}>
        <div style={{ display: 'grid', gap: 10 }}>
          <div className="dp-fb">{chips}<span style={{ flex: 1 }} />{filters}</div>
          {notes}{bar}{topBar}
          {products.length === 0 ? <div className="dp-mut" style={{ padding: '14px 0' }}>{searching ? 'No products match your search.' : 'No products in this list.'}</div> : (
            <div className="mk-wrap" role="table"><div style={{ minWidth: minW }}>
              <div className="mk-h" style={{ gridTemplateColumns: tpl }} role="row">{cols.map((c, i) => <div key={i} className={c.r ? 'dp-r' : ''}>{c.h}</div>)}</div>
              {view.map(productRow)}
            </div></div>
          )}
        </div>
      </Card>
    </>
  )
}

function RowSheet({ r, e, ctl, d }) {
  const row = (k, v) => <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '6px 0', borderBottom: '1px solid #eef2ef' }}><span className="dp-mut">{k}</span><span style={{ textAlign: 'right' }}>{v}</span></div>
  return (
    <div>
      <div className="dp-mut" style={{ marginBottom: 6 }}>{r.subCategory}</div>
      <ListTag list={r.list} />
      {r.reasons?.length > 0 && <div className="dp-mut" style={{ fontSize: 11.5, margin: '4px 0' }}>{r.reasons.join(' · ')}</div>}
      {row(<>Base units<Info text={MK_INFO.base} /></>, n0(r.baseUnits))}
      {row(<>With-push units<Info text={MK_INFO.push} /></>, <b>{n0(r.pushUnits)}</b>)}
      {row(<>₹ base / push<Info text={MK_INFO.revenue} /></>, <>{inrShort(r.baseRev)} / {inrShort(r.pushRev)}{r.estimated && <span className="dp-est">est.</span>}</>)}
      {row(<>Stock + inbound<Info text={MK_INFO.stock} /></>, n0(r.stockPlusInbound))}
      {row(<>Can support push<Info text={MK_INFO.support} /></>, <SupportPill support={r.support} />)}
      {row(<>Last push lift<Info text={MK_INFO.lastPush} /></>, lastPushLift(r))}
      {row(<>Uplift used<Info text={MK_INFO.uplift} /></>, <UpliftCell row={r} />)}
      {row(<>Push decision<Info text={MK_INFO.pushToggle} /></>, ctl.toggle ? <PushToggle value={e.push} onChange={v => d.setMarketingEntry(r.sku, { push: v })} /> : <PushReadOnly value={e.push} />)}
      {row(<>Ad spend ₹<Info text={MK_INFO.adSpend} /></>, ctl.adSpend ? <NumIn value={e.adSpend} onChange={v => d.setMarketingEntry(r.sku, { adSpend: v })} label="Ad spend" /> : e.adSpend != null ? n0(e.adSpend) : '–')}
      {row(<>Expected ×<Info text={MK_INFO.expUplift} /></>, ctl.uplift ? <NumIn value={e.uplift} onChange={v => d.setMarketingEntry(r.sku, { uplift: v })} label="Expected uplift" /> : e.uplift != null ? xText(e.uplift) : '–')}
    </div>
  )
}
