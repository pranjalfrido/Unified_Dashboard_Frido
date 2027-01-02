// Inventory > Demand planning > Marketing plan: next month's SKU projection with and without a push, stock check, marketing input, CSV in/out.
import { useEffect, useMemo, useRef, useState } from 'react'
import { parseMarketingCsv, exportMarketingCsv, monthOptions, marketingProducts, productPushState, productToggleSkus } from '../marketing.js'
import { exportCSV } from '../../utils.js'
import { cleanName, TableSearch, Card, Kpi, Info, Seg, Sheet, SkelCard, useLazyCompute, n0, inrShort } from './kit.jsx'
import { MK_INFO, MK_NOTE_SAVE, MK_NOTE_VIEW } from './marketingInfo.js'
import { searchActive } from '../search.js'
import { LISTS, filterMk, inList, kpisOf, normMonths, marketingControls, unitsShort, productLastPush, supportWord, runOutWarning, variantRowLabel, SupportPill, UpliftCell, xText, PushToggle, ProductPush, PushReadOnly, NumIn, ReportPanel, ListTag, H, TOP_N, lastPushLift, searchProducts, searchVariants, NoLiftTag, PushRunningTag } from './marketingUi.jsx'
import { NO_LIFT_TEXT } from '../marketing.js'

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
.mk-wrap{overflow:auto;max-height:65vh;border:1px solid var(--ln);border-radius:14px;background:#fff}
.mk-h,.mk-p,.mk-v{display:grid;align-items:center;column-gap:8px;padding:0 12px;font-size:13px}
.mk-h>div,.mk-p>div,.mk-v>div{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums}
.mk-h{position:sticky;top:0;z-index:4;height:36px;background:#f8faf9;border-bottom:1px solid var(--ln);font-size:11px;letter-spacing:.02em;text-transform:uppercase;color:var(--mu)}
.mk-h>div{overflow:visible}
.mk-p{height:40px;border-bottom:1px solid #eef2ef;background:#fff}.mk-p:hover{background:#fafcfb}.mk-p.open{background:#f4f9f6}
.mk-p>div:first-child,.mk-v>div:first-child{overflow:hidden}
.mk-p .nm{display:flex;align-items:center;gap:8px;min-width:0}.mk-p .nm b{overflow:hidden;text-overflow:ellipsis}
.mk-p .ch{width:20px;height:20px;border:0;background:none;cursor:pointer;font-size:12px;color:var(--mu);padding:0;flex:none;transition:transform .15s}.mk-p.open .ch{transform:rotate(90deg)}
.mk-p .sub{font-size:11px;color:var(--mu);font-weight:400}
.mk-var{overflow-y:auto;overflow-x:hidden;background:#fafcfb;border-bottom:1px solid var(--ln);box-shadow:inset 0 4px 6px -6px rgba(15,42,29,.25)}
.mk-vsb{position:sticky;top:0;z-index:3;background:#eef3f0}.mk-vs{height:40px;display:flex;align-items:center;padding:0 12px;border-bottom:1px solid var(--ln)}.mk-vsb .mk-vh{position:static}
.mk-vh{position:sticky;top:0;z-index:2;background:#eef3f0;height:32px;font-size:10.5px;letter-spacing:.02em;text-transform:uppercase;color:var(--mu);display:grid;align-items:center;column-gap:8px;padding:0 12px}
.mk-vh>div{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mk-v{height:40px;border-bottom:1px solid #eef2ef;background:#fafcfb}.mk-v>div:not(:first-child){overflow:visible}.mk-v>div:first-child{padding-left:28px}
.mk-h>div:first-child,.mk-p>div:first-child,.mk-v>div:first-child{position:sticky;left:0;z-index:1;background:inherit}
.mk-pc{padding:12px 0;border-bottom:1px solid #eef2ef;display:grid;gap:8px;font-size:13px}
.mk-pc .hd{display:flex;justify-content:space-between;gap:8px;align-items:flex-start;width:100%;background:none;border:0;padding:0;font:inherit;text-align:left;cursor:pointer;color:inherit}
.mk-pc .g{display:grid;grid-template-columns:1fr 1fr;gap:6px 12px;font-size:12px}.mk-pc .g span.k{color:var(--mu);display:block;font-size:11px}
.mk-pv{max-height:320px;overflow-y:auto;border:1px solid var(--ln);border-radius:12px;background:#fafcfb}
.mk-pvh{position:sticky;top:0;background:#eef3f0;padding:6px 10px;font-size:10.5px;text-transform:uppercase;letter-spacing:.02em;color:var(--mu);display:flex;justify-content:space-between;z-index:2}
.mk-pvr{display:grid;grid-template-columns:1fr auto;gap:2px 8px;padding:8px 10px;border-bottom:1px solid #eef2ef;font-size:12px;width:100%;background:none;border-left:0;border-right:0;border-top:0;text-align:left;font-family:inherit;cursor:pointer;color:inherit}

.dp:not(.phone) .mk-wrap{max-height:560px;border:0;border-top:1px solid var(--ln);border-radius:0}
.dp:not(.phone) .mk-h{text-transform:none;letter-spacing:0;font-size:11.5px;font-weight:600;height:36px}
.dp:not(.phone) .mk-p{height:56px}
.dp:not(.phone) .mk-p>div:first-child .dp-link{font-weight:600}
.dp:not(.phone) .mk-var3{height:auto;max-height:none;overflow:visible;padding:8px 16px 12px 40px;background:#fbfcfb}
.dp:not(.phone) .mk-var3 .mk-vs{height:auto;border:0;padding:0 0 8px;display:block;position:static}
.dp:not(.phone) .mk-vin{background:#fff;border:1px solid var(--ln);border-radius:8px;overflow:hidden}
.dp:not(.phone) .mk-vin .mk-vh{position:static;text-transform:none;letter-spacing:0;font-size:11.5px;font-weight:600;height:34px;background:#f8faf9}
.dp:not(.phone) .mk-vin .mk-v{height:44px;background:#fff}.dp:not(.phone) .mk-vin .mk-v>div:first-child{padding-left:0}
.dp:not(.phone) .mk-vin .mk-v>div{overflow:visible}
.dp:not(.phone) .dp-mknote{flex:none;height:20px;white-space:nowrap;line-height:1;padding:0 8px;font-size:10.5px;display:inline-flex;align-items:center}
.dp:not(.phone) .dp-frow{flex-wrap:nowrap}.dp:not(.phone) .dp-frow .dp-fl{flex-wrap:nowrap;min-width:0}.dp:not(.phone) .dp-frow .dp-sel{width:auto;max-width:200px;flex:none}
.dp:not(.phone) .dp-fb{display:inline-flex;align-items:center;gap:4px}
/* r8 C */
.mkp-set{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.mkp-fld{display:block;border:1px solid var(--ln);border-radius:10px;background:#fff;padding:6px 10px;position:relative;min-height:40px}
.mkp-fld em{display:block;font-style:normal;font-size:10.5px;color:var(--mu)}
.mkp-fld select{appearance:none;-webkit-appearance:none;border:0;background:none;font:inherit;font-size:13.5px;font-weight:700;width:100%;padding:0 18px 0 0;color:inherit;outline:0}
.mkp-fld:after{content:'▾';position:absolute;right:10px;bottom:7px;font-size:12px;color:var(--mu);pointer-events:none}
.mkp-cnt{font-size:12px;color:var(--mu);display:flex;justify-content:space-between;align-items:center}
.mkp-card{border:1px solid var(--ln);border-radius:14px;background:#fff;padding:12px;display:grid;gap:8px}
.mkp-card .top{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}
.mkp-card .top .nm{min-width:0;flex:1;background:none;border:0;padding:0;font:inherit;color:inherit;text-align:left;cursor:pointer}
.mkp-card .top .nm b{display:block;font-size:14px;overflow-wrap:anywhere}.mkp-card .top .nm em{display:block;font-style:normal;font-size:11.5px;color:var(--mu);margin-top:2px}
.mkp-sw{flex:none;width:46px;height:28px;border-radius:14px;border:0;background:#cfd8d3;position:relative;cursor:pointer;padding:0}.mkp-sw:before{content:'';position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:left .15s;box-shadow:0 1px 2px rgba(0,0,0,.25)}
.mkp-sw.on{background:var(--g)}.mkp-sw.on:before{left:21px}.mkp-sw.mix{background:#a8c4b4}.mkp-sw.mix:before{left:12px}
.mkp-g3{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.mkp-g3>div{border-radius:9px;padding:7px 8px;background:#f1f6f3}.mkp-g3>div:nth-child(2){background:#eef5ee}.mkp-g3>div:nth-child(3){background:#f6f4ea}
.mkp-g3 em{display:block;font-style:normal;font-size:10px;color:var(--mu);line-height:1.25}.mkp-g3 b{font-size:13.5px}
.mkp-warn{font-size:11.5px;color:#a8602f;font-weight:600;line-height:1.35}
.mkp-vr{display:flex;justify-content:space-between;gap:10px;align-items:center;width:100%;box-sizing:border-box;background:none;border:0;border-bottom:1px solid #eef2ef;padding:9px 0;font:inherit;color:inherit;text-align:left;cursor:pointer;min-height:40px}
.mkp-vr .l{min-width:0}.mkp-vr .l b{display:block;font-size:12.5px;overflow-wrap:anywhere}.mkp-vr .l em,.mkp-vr .r small{display:block;font-style:normal;font-size:11px;color:var(--mu)}
.mkp-vr .r{text-align:right;flex:none;font-size:12.5px;font-weight:700}.mkp-vr .r small{font-weight:400}
.mkp-more{display:block;width:100%;box-sizing:border-box;min-height:40px;margin-top:8px;border:1.5px dashed #b9c8bf;border-radius:10px;background:none;font:inherit;font-size:12.5px;font-weight:600;color:var(--g);cursor:pointer}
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
  const [allSkus, setAllSkus] = useState(() => new Set())   // phone: products showing every SKU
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
  useEffect(() => {
    if (!phone || !rows) return undefined
    const fn = () => {
      const out = exportMarketingCsv(shown, marketing.month)
      if (typeof out === 'string') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([out], { type: 'text/csv' })); a.download = `marketing_plan_${marketing.month}.csv`; a.click(); URL.revokeObjectURL(a.href) } else exportCSV(out, `marketing_plan_${marketing.month}.csv`)
    }
    d.registerExport?.('marketing', fn)
    return () => d.registerExport?.('marketing', null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone, rows, shown, marketing.month])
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
  const pState = p => productPushState(p.variants, marketing.entries)
  const estTag = p => (p.estimatedUplift ? <span className="dp-est" data-testid="est-uplift" style={{ display: 'block', margin: 0, width: 'fit-content' }} title={`Estimated uplift: ${p.estCount} of ${p.count} variants have no measured ad result of their own (30+ days with and without ads needed). Sub-category estimates are capped at 2.5x; default 1.5x.`}>estimated uplift{p.estCount < p.count ? ` · ${p.estCount} of ${p.count}` : ''}</span> : null)

  // ── pieces ──
  const monthSel = <Sel value={marketing.month} onChange={d.setMarketingMonth} options={months} label="Month" all="Month" />
  const kpis = (
    <div className="dp-kpis">
      <Kpi label="SKUs pushed" value={n0(kp.pushed)} sub={`for ${months.find(m => m[0] === marketing.month)?.[1] || marketing.month}`} info={MK_INFO.kpiPushed} />
      <Kpi label={kp.scopeIsPushed ? 'Units base → push' : 'Units base → push'} value={<span style={{ fontSize: phone ? 17 : 20 }}>{n0(kp.baseUnits)} → {n0(kp.pushUnits)}</span>} sub={kp.baseUnits ? `+${n0(kp.pushUnits - kp.baseUnits)} units` : ' '} tone="good" info={MK_INFO.kpiUnits} />
      <Kpi label="₹ sales: base → push" value={<span style={{ fontSize: phone ? 17 : 20 }}>{inrShort(kp.baseRev)} → {inrShort(kp.pushRev)}</span>} sub={kp.pushRev ? `+${inrShort(kp.pushRev - kp.baseRev)}` : ' '} info={MK_INFO.kpiRevenue} />
      <Kpi label="Stock can support" value={n0(kp.supportYes)} sub={`of ${n0(kp.pushed)} pushed SKUs`} tone="good" info={MK_INFO.kpiSupport} />
      <Kpi label="Need more stock" value={n0(kp.needMore)} sub={`${n0(kp.suggested)} SKUs suggested to push`} tone={kp.needMore ? 'bad' : ''} info={MK_INFO.kpiNeed} />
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
      <button type="button" className="dp-btn" onClick={exportPlan} title="Download the marketing plan as CSV">Export</button><Info text={MK_INFO.csvExport} label="About CSV export" />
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
    const nFilters = Object.values(f).filter(Boolean).length
    const menuExport = typeof d.registerExport === 'function'
    const tog = (set, setSet, k) => setSet(s0 => { const n = new Set(s0); if (n.has(k)) n.delete(k); else n.add(k); return n })
    return (
      <>
        <style>{CSS}</style>
        <div style={{ display: 'grid', gap: 10, paddingBottom: 90 }}>
          <div className="mkp-set">
            <label className="mkp-fld"><em>Plan for</em><select aria-label="Plan for" value={marketing.month} onChange={e => d.setMarketingMonth(e.target.value)}>{months.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            <label className="mkp-fld"><em>Show</em><select aria-label="Show" value={list} onChange={e => { setList(e.target.value); setMore(30); setShowAll(false) }}>
              {LISTS.map(([k, l]) => <option key={k} value={k}>{k === 'suggest' ? 'Suggested' : k === 'dont' ? "Don't push" : l} ({n0(counts[k])})</option>)}</select></label>
          </div>
          <div className="dp-tsearch-row" style={{ margin: 0 }}>{<TableSearch value={psearch} onChange={v => { setPsearch(v); setMore(30) }} shown={products.length} total={products0.length} label="Search products" placeholder="Search product or SKU" />}</div>
          <div className="mkp-cnt"><span>{n0(products.length)} product{products.length === 1 ? '' : 's'}{ranked ? `, biggest ${rankLabel} first` : ''}</span>
            <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <button type="button" className="dp-btn" style={{ minHeight: 36 }} onClick={() => setFsheet(true)}>Filters{nFilters ? ` (${nFilters})` : ''}</button>
              {ctl.upload && <><input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={upload} aria-label="Upload CSV" /><button type="button" className="dp-btn" style={{ minHeight: 36 }} onClick={() => fileRef.current?.click()}>Upload CSV</button></>}
              {!menuExport && <button type="button" className="dp-btn" style={{ minHeight: 36 }} onClick={exportPlan}>Export CSV</button>}
            </span></div>
          {notes}{bar}
          {products.length === 0 ? <div className="dp-mut" style={{ padding: '14px 0' }}>{searching ? 'No products match your search.' : 'No products in this list.'}</div> : (
            <>
              {view.slice(0, more).map(p => {
                const isOpen = open.has(p.key), st = pState(p), all = allSkus.has(p.key)
                const vs = searchVariants(p, vsearch[p.key])
                const warn = runOutWarning(p.support)
                const gain = p.gainRev != null ? p.gainRev : p.pushRev - p.baseRev
                return (
                  <div key={p.key} className="mkp-card">
                    <div className="top">
                      {/* r29: a div with role=button, not a <button>: the ⓘ inside is itself a button (nested buttons = React DOM-nesting error) */}
                      <div role="button" tabIndex={0} className="nm" aria-expanded={isOpen} onClick={() => tog(open, setOpen, p.key)}
                        onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); tog(open, setOpen, p.key) } }}>
                        <b title={p.name}>{cleanName(p.name)}</b>
                        <em>{n0(p.count)} SKU{p.count === 1 ? '' : 's'} · {productLastPush(p)} <Info text={MK_INFO.lastPush} label="About last push" /></em>
                      </div>
                      {ctl.toggle
                        ? <button type="button" role="switch" aria-checked={st === 'push'} aria-label={`Push ${p.name}`} className={`mkp-sw${st === 'push' ? ' on' : st === 'mixed' ? ' mix' : ''}`} onClick={() => setProductPush(p, st === 'push' ? null : true)} />
                        : <PushReadOnly value={st === 'push' ? true : st === 'no' ? false : null} />}
                    </div>
                    {st === 'mixed' && <div className="dp-mut" style={{ fontSize: 11 }}>Some SKUs are set to push, some are not. Open the SKUs to change one.</div>}
                    <div className="mkp-g3">
                      <div><em>Units: normal → push</em><b>{unitsShort(p.baseUnits)} → {unitsShort(p.pushUnits)}</b></div>
                      <div><em>Extra revenue</em>{p.noLift ? <b className="dp-mut">–</b> : <b className="dp-good">{inrShort(gain)}</b>}</div>
                      <div><em>Stock enough?<Info text={MK_INFO.support} label="About stock enough" /></em><b className={p.support?.status === 'yes' ? 'dp-good' : p.support?.status === 'no' ? 'dp-bad' : ''} style={p.support?.status === 'partly' ? { color: '#a8602f' } : undefined}>{supportWord(p.support)}</b></div>
                    </div>
                    {p.noLiftCount > 0 && <div><NoLiftTag text={p.noLift ? undefined : `${NO_LIFT_TEXT} · ${p.noLiftCount} of ${p.count} SKUs`} /></div>}
                    {p.estimatedUplift && <div>{estTag(p)}</div>}
                    {warn && <div className="mkp-warn">{warn}</div>}
                    {isOpen ? (
                      <div role="region" aria-label={`Variants of ${p.name}`}>
                        {p.count > 3 && <div className="dp-tsearch-row" style={{ margin: '0 0 4px' }}>{vsBox(p)}</div>}
                        {(all || vs.length <= 2 || searchActive(vsearch[p.key]) ? vs : vs.slice(0, 2)).map(r => (
                          <button key={r.sku} type="button" className="mkp-vr" onClick={() => setSheet(r.sku)} title={name(r)}>
                            <span className="l"><b>{variantRowLabel(r)}</b><em>stock + inbound {n0(r.stockPlusInbound)}</em>{r.estimatedUplift && <span className="dp-est" data-testid="est-uplift" style={{ margin: 0 }}>estimated uplift</span>}{r.noLift && <NoLiftTag block={false} />}</span>
                            <span className="r">{n0(r.baseUnits)} → {n0(r.pushUnits)}<small>units normal → push</small></span>
                          </button>
                        ))}
                        {vs.length === 0 && <div className="dp-mut" style={{ padding: '10px 0', fontSize: 12.5 }}>No SKU matches your search.</div>}
                        {vs.length > 2 && !searchActive(vsearch[p.key]) && <button type="button" className="mkp-more" onClick={() => tog(allSkus, setAllSkus, p.key)}>{all ? 'Show fewer SKUs' : `Show all ${n0(vs.length)} SKUs`}</button>}
                      </div>
                    ) : <button type="button" className="mkp-more" onClick={() => tog(open, setOpen, p.key)}>View {n0(p.count)} SKU{p.count === 1 ? '' : 's'}</button>}
                  </div>
                )
              })}
              {view.length > more && <button type="button" className="mkp-more" onClick={() => setMore(m => m + 30)}>Show more ({view.length - more})</button>}
              {topBar && <div>{topBar}</div>}
            </>
          )}
        </div>
        <Sheet open={fsheet} onClose={() => setFsheet(false)} title="Filters"><div className="dp-sf">{filters}<button type="button" className="dp-btn pri" onClick={() => setFsheet(false)}>Done</button></div></Sheet>
        <Sheet open={!!openRow} onClose={() => setSheet(null)} title={openRow ? openRow.label : ''}>
          {openRow && <RowSheet r={openRow} e={entry(openRow.sku)} ctl={ctl} d={d} />}
        </Sheet>
      </>
    )
  }

  // ── laptop (r18 v3): 7 columns, variants as an inner table, ad spend / expected uplift in a per-row edit sheet ──
  const cols = [
    { w: 'minmax(250px,1.7fr)', h: <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>{ctl.select && <input type="checkbox" aria-label="Select all shown" checked={allShownSel} onChange={() => toggleSel(viewSkus)} />}{H('Product', 'sku')}</span> },
    { w: '150px', r: 1, h: H('Units: base → push', 'push') },
    { w: '120px', r: 1, h: H('Extra revenue', 'revenue') },
    { w: '124px', r: 1, h: H('Stock + inbound', 'stock') },
    { w: '190px', h: H('Stock enough?', 'support') },
    { w: '190px', r: 1, h: H('Uplift used', 'uplift') },
    { w: '178px', h: H('Decision', 'pushToggle') },
  ]
  const tpl = cols.map(c => c.w).join(' ')
  const vcols = ['minmax(210px,1.5fr)', '150px', '120px', '124px', '120px', '120px', '190px', '210px']
  const vtpl = vcols.join(' ')
  const minW = 1180
  const cell = (c, i, node) => <div key={i} className={c.r ? 'dp-r' : ''}>{node}</div>
  const upSub = p => (p.estimatedUplift ? 'estimated' : productLastPush(p))
  const gainOf = r => (r.noLift ? null : (r.gainRev != null ? r.gainRev : r.pushRev - r.baseRev))
  const productRow = p => {
    const isOpen = open.has(p.key), st = pState(p), ks = p.variants.map(r => r.sku)
    const cells = [
      <span className="nm"><button type="button" className="ch" aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${p.name}`} aria-expanded={isOpen} onClick={() => toggleOpen(p.key)}>▶</button>
        {ctl.select && <input type="checkbox" aria-label={`Select ${p.name}`} checked={ks.every(k => sel.has(k))} onChange={() => toggleSel(ks)} />}
        <button type="button" className="dp-link" title={`${cleanName(p.name)} · ${p.count} variants`} onClick={() => toggleOpen(p.key)} style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cleanName(p.name)}<span className="sub" style={{ display: 'block' }}>{n0(p.count)} variant{p.count === 1 ? '' : 's'}{p.noLiftCount > 0 ? ` · ${p.noLift ? 'no lift' : `${p.noLiftCount} no lift`}` : ''}</span></button></span>,
      <>{n0(p.baseUnits)} → <b>{n0(p.pushUnits)}</b></>,
      p.noLift ? <span className="dp-mut">–</span> : <b className="dp-good">{inrShort(p.gainRev != null ? p.gainRev : p.pushRev - p.baseRev)}</b>,
      <span title={`Inbound ${n0(p.inbound)}`}>{n0(p.stockPlusInbound)}</span>, <SupportPill support={p.support} />,
      <span style={{ lineHeight: 1.25, display: 'inline-block' }}><b title="Average with-push / base across the variants in this list">{p.baseUnits ? xText(p.pushUnits / p.baseUnits) : '–'}</b><span className="dp-mut" style={{ display: 'block', fontSize: 11 }}>{upSub(p)}</span></span>,
      ctl.toggle ? <ProductPush state={st} count={p.count} onChange={v => setProductPush(p, v)} /> : <PushReadOnly value={st === 'push' ? true : st === 'no' ? false : null} />,
    ]
    const vs = isOpen ? searchVariants(p, vsearch[p.key]) : []
    return (
      <div key={p.key}>
        <div className={`mk-p${isOpen ? ' open' : ''}`} style={{ gridTemplateColumns: tpl }} role="row">{cells.map((n, i) => cell(cols[i], i, n))}</div>
        {isOpen && (
          <div className="mk-var mk-var3" role="region" aria-label={`Variants of ${p.name}`}>
            {p.count > 3 && <div className="mk-vs">{vsBox(p)}</div>}
            <div className="mk-vin">
              <div className="mk-vh" style={{ gridTemplateColumns: vtpl }}>{['SKU', 'Units: base → push', 'Extra revenue', 'Stock + inbound', 'Enough?', 'Uplift', 'Last push', 'Decision'].map((h, i) => <div key={i} className={i === 1 || i === 2 || i === 3 || i === 5 ? 'dp-r' : ''}>{h}</div>)}</div>
              {vs.map(r => {
                const e = entry(r.sku)
                const g = gainOf(r)
                const vc = [
                  <span className="nm" style={{ display: 'flex', alignItems: 'center', gap: 6 }} title={`${r.sku} · ${name(r)}${r.reasons?.length ? ` — ${r.reasons.join(' · ')}` : ''}`}>{ctl.select && <input type="checkbox" aria-label={`Select ${r.sku}`} checked={sel.has(r.sku)} onChange={() => toggleSel([r.sku])} />}<b>{variantRowLabel(r)}</b></span>,
                  <>{n0(r.baseUnits)} → <b>{n0(r.pushUnits)}</b></>,
                  g == null ? <span className="dp-mut">–</span> : <b className="dp-good">{inrShort(g)}</b>,
                  <span title={`Inbound ${n0(r.inbound)}`}>{n0(r.stockPlusInbound)}</span>, <SupportPill support={r.support} />,
                  <UpliftCell row={r} />,
                  <span title={r.lastPush ? `Ad spend ₹${n0(r.lastPush.adSpend)}` : 'No past push found'}>{r.pushRunning ? <PushRunningTag row={r} block={false} /> : r.lastPush ? <span className="dp-tag run">{lastPushLift(r)}</span> : <span className="dp-mut">–</span>}{r.noLift && <NoLiftTag text="no lift" block={false} />}</span>,
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>{ctl.toggle ? <PushToggle value={e.push} onChange={v => setPush(r.sku, v)} /> : <PushReadOnly value={e.push} />}<button type="button" className="dp-btn sm" aria-label={`Edit ad spend and expected uplift for ${r.sku}`} title="Ad spend and expected uplift" onClick={() => setSheet(r.sku)}>Edit</button></span>,
                ]
                return <div key={r.sku} className="mk-v" style={{ gridTemplateColumns: vtpl }} role="row">{vc.map((n, i) => <div key={i} className={i === 1 || i === 2 || i === 3 || i === 5 ? 'dp-r' : ''}>{n}</div>)}</div>
              })}
              {vs.length === 0 && <div className="dp-mut" style={{ padding: 10, fontSize: 12 }}>No SKU matches your search.</div>}
            </div>
          </div>
        )}
      </div>
    )
  }
  const editRow = sheet ? rows.find(r => r.sku === sheet) : null
  return (
    <>
      <style>{CSS}</style>
      {kpis}
      <Card inlineSub title="Marketing plan" sub={`· ${months.find(m => m[0] === marketing.month)?.[1] || marketing.month}`} info={MK_INFO.tab}
        ctl={<>{tsearch}{monthSel}<Info text={MK_INFO.month} label="About month" />{actions}</>}>
        <div className="dp-frow">
          <div className="dp-fl">
            <span className="dp-fb"><Seg dark label="List" value={list} onChange={k => { setList(k); setMore(30); setShowAll(false) }} options={LISTS.map(([k, l]) => [k, `${l} ${n0(counts[k])}`])} />
              <Info text={MK_INFO.listSuggested} label="About the lists" /></span>
            {filters}
          </div>
          <span className="dp-tag run dp-mknote" title={MK_NOTE_SAVE}>{phone ? MK_NOTE_SAVE : 'Saved in session'}</span>
        </div>
        {(ctl.readOnlyNote || report || bar || topBar) && <div style={{ display: 'grid', gap: 8, paddingBottom: 8 }}>
          {ctl.readOnlyNote && <div className="dp-note" role="note">{MK_NOTE_VIEW}</div>}
          <ReportPanel report={report} onClose={() => setReport(null)} />{bar}{topBar}
        </div>}
        {products.length === 0 ? <div className="dp-mut" style={{ padding: '14px 0' }}>{searching ? 'No products match your search.' : 'No products in this list.'}</div> : (
          <div className="mk-wrap dp-flush" role="table"><div style={{ minWidth: minW }}>
            <div className="mk-h" style={{ gridTemplateColumns: tpl }} role="row">{cols.map((c, i) => <div key={i} className={c.r ? 'dp-r' : ''}>{c.h}</div>)}</div>
            {view.map(productRow)}
          </div></div>
        )}
        {products.length > 0 && <div className="dp-tfoot"><span>Showing {n0(view.length)} of {n0(products.length)}{ranked && !showAll && !searching && products.length > TOP_N ? ` · biggest ${rankLabel} first` : ''}</span>{ranked && !searching && products.length > TOP_N && <button type="button" className="dp-btn" onClick={() => setShowAll(a => !a)}>{showAll ? `Show top ${TOP_N}` : `Show all ${n0(products.length)}`}</button>}</div>}
      </Card>
      <Sheet pop open={!!editRow} onClose={() => setSheet(null)} title={editRow ? editRow.label : ''}>
        {editRow && <RowSheet r={editRow} e={entry(editRow.sku)} ctl={ctl} d={d} />}
      </Sheet>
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
      {row(<>Last push lift<Info text={MK_INFO.lastPush} /></>, <>{lastPushLift(r)}<PushRunningTag row={r} />{r.noLift && <NoLiftTag />}</>)}
      {row(<>Uplift used<Info text={MK_INFO.uplift} /></>, <UpliftCell row={r} />)}
      {row(<>Push decision<Info text={MK_INFO.pushToggle} /></>, ctl.toggle ? <PushToggle value={e.push} onChange={v => d.setMarketingEntry(r.sku, { push: v })} /> : <PushReadOnly value={e.push} />)}
      {row(<>Ad spend ₹<Info text={MK_INFO.adSpend} /></>, ctl.adSpend ? <NumIn value={e.adSpend} onChange={v => d.setMarketingEntry(r.sku, { adSpend: v })} label="Ad spend" /> : e.adSpend != null ? n0(e.adSpend) : '–')}
      {row(<>Expected ×<Info text={MK_INFO.expUplift} /></>, ctl.uplift ? <NumIn value={e.uplift} onChange={v => d.setMarketingEntry(r.sku, { uplift: v })} label="Expected uplift" /> : e.uplift != null ? xText(e.uplift) : '–')}
    </div>
  )
}
