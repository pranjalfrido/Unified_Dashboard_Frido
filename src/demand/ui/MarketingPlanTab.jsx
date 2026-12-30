// Inventory > Demand planning > Marketing plan: next month's SKU projection with and without a push, stock check, marketing input, CSV in/out.
import { useMemo, useRef, useState } from 'react'
import { parseMarketingCsv, exportMarketingCsv, monthOptions } from '../marketing.js'
import { exportCSV } from '../../utils.js'
import { cleanName, Card, Kpi, Info, Sheet, SkelCard, VirtualRows, useLazyCompute, n0, inrShort } from './kit.jsx'
import { MK_INFO, MK_NOTE_SAVE, MK_NOTE_VIEW } from './marketingInfo.js'
import { LISTS, filterMk, inList, listCounts, kpisOf, normMonths, marketingControls, SupportPill, UpliftCell, xText, PushToggle, PushReadOnly, NumIn, ReportPanel, ListTag, EstUpliftTag, H, topOf, TOP_N } from './marketingUi.jsx'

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
`
const Sel = ({ value, onChange, options, label, all }) => (
  <select className={`dp-sel${value ? ' ed' : ''}`} aria-label={label} value={value} onChange={e => onChange(e.target.value)}>
    <option value="">{all}</option>{options.map(o => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o} value={o}>{o}</option>))}
  </select>
)

export default function MarketingPlanTab({ d, phone }) {
  const { marketing, access, summary, plan } = d
  const ctl = marketingControls(access)
  const margin = !!access?.margin
  const [list, setList] = useState('suggest')
  const [f, setF] = useState({ category: '', subCategory: '', source: '', search: '' })
  const [sel, setSel] = useState(() => new Set())
  const [report, setReport] = useState(null)
  const [sheet, setSheet] = useState(null)       // sku being edited (phone)
  const [fsheet, setFsheet] = useState(false)    // phone filters
  const [more, setMore] = useState(30)
  const [showAll, setShowAll] = useState(false)
  const fileRef = useRef(null)
  const rows = d.marketingRows
  const meta = useMemo(() => new Map((plan?.rows || []).map(r => [r.sku, { category: r.category, source: r.source }])), [plan])
  const months = useMemo(() => normMonths(monthOptions(d.today), marketing.month), [d.today, marketing.month])
  const opts = useMemo(() => {
    const u = fn => [...new Set((rows || []).map(fn).filter(Boolean))].sort()
    return { category: u(r => r.category ?? meta.get(r.sku)?.category), subCategory: u(r => r.subCategory), source: u(r => r.source ?? meta.get(r.sku)?.source) }
  }, [rows, meta])
  const base = useLazyCompute(() => filterMk(rows || [], f, meta), [rows, f, meta])
  const counts = useMemo(() => listCounts(base || []), [base])
  const shown = useMemo(() => inList(base || [], list), [base, list])   // full filtered list (export, bulk select)
  const ranked = list !== 'all'
  const view = useMemo(() => topOf(shown, list, showAll), [shown, list, showAll])
  const kp = useMemo(() => kpisOf(rows || [], marketing.entries), [rows, marketing.entries])
  if (!rows || !base) return <><SkelCard rows={1} title={false} /><SkelCard rows={8} /></>

  const entry = sku => marketing.entries[sku] || {}
  const toggleSel = sku => setSel(s => { const n = new Set(s); if (n.has(sku)) n.delete(sku); else n.add(sku); return n })
  const allShownSel = view.length > 0 && view.every(r => sel.has(r.sku))
  const selShown = view.filter(r => sel.has(r.sku)).map(r => r.sku)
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
  const name = r => cleanName(r.productName || r.label)
  const rankVal = r => (list === 'dont' ? r.atRisk : r.potential)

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
      <Sel value={f.source} onChange={v => setFv('source', v)} options={opts.source} label="Source" all="All sources" />
      <input className="dp-in" style={{ width: phone ? '100%' : 200, textAlign: 'left' }} type="search" placeholder="Search SKU or product" aria-label="Search" value={f.search} onChange={e => setFv('search', e.target.value)} />
    </>
  )
  const actions = (
    <span style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      {ctl.upload && <><input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={upload} aria-label="Upload CSV" /><button type="button" className="dp-btn" onClick={() => fileRef.current?.click()}>⤒ Upload CSV</button><Info text={MK_INFO.csvUpload} label="About CSV upload" /></>}
      <button type="button" className="dp-btn" onClick={exportPlan}>⤓ Export CSV</button><Info text={MK_INFO.csvExport} label="About CSV export" />
    </span>
  )
  const rankLabel = list === 'dont' ? '₹ at risk' : margin ? '₹ margin potential' : '₹ revenue potential'
  const topBar = ranked && shown.length > TOP_N && (
    <div className="dp-top" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12.5 }}>
      <span className="dp-mut">{showAll ? `Showing all ${n0(shown.length)}` : `Showing top ${TOP_N} of ${n0(shown.length)}`}, biggest {rankLabel} first</span>
      <button type="button" className="dp-btn" onClick={() => setShowAll(a => !a)}>{showAll ? `Show top ${TOP_N}` : `Show all ${n0(shown.length)}`}</button><Info text={MK_INFO.top} label="About top 25" />
    </div>
  )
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
    const open = sheet ? rows.find(r => r.sku === sheet) : null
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
          {shown.length === 0 ? <div className="dp-mut" style={{ padding: '14px 0' }}>No SKUs in this list.</div> : (
            <div>
              {view.slice(0, more).map(r => {
                const e = entry(r.sku)
                return (
                  <div key={r.sku} className="dp-mkc">
                    <div className="t">
                      <span style={{ display: 'flex', gap: 8, alignItems: 'flex-start', minWidth: 0 }}>
                        {ctl.select && <input type="checkbox" aria-label={`Select ${r.label}`} checked={sel.has(r.sku)} onChange={() => toggleSel(r.sku)} style={{ marginTop: 3 }} />}
                        <button type="button" className="dp-link" onClick={() => setSheet(r.sku)} title={name(r)} style={{ minWidth: 0 }}>{cleanName(r.label)}<div className="dp-mut" style={{ fontWeight: 400, fontSize: 11.5 }}>{name(r)}</div></button>
                      </span>
                      <SupportPill support={r.support} />
                    </div>
                    <div className="g">
                      <div><span className="k">Base → with push (units)</span><b>{n0(r.baseUnits)} → {n0(r.pushUnits)}</b></div>
                      {ranked && <div><span className="k">{rankLabel}</span><b>{inrShort(rankVal(r))}</b><EstUpliftTag row={r} /></div>}
                      <div><span className="k">Stock + inbound</span><b>{n0(r.stockPlusInbound)}</b></div>
                      <div><span className="k">Uplift</span><UpliftCell row={r} /></div>
                      <div><span className="k">Decision</span><PushReadOnly value={e.push} /></div>
                    </div>
                  </div>
                )
              })}
              {view.length > more && <button type="button" className="dp-btn" style={{ marginTop: 10 }} onClick={() => setMore(m => m + 30)}>Show more ({view.length - more})</button>}
              {topBar && <div style={{ marginTop: 10 }}>{topBar}</div>}
            </div>
          )}
        </Card>
        <Sheet open={fsheet} onClose={() => setFsheet(false)} title="Filters"><div className="dp-sf">{filters}<button type="button" className="dp-btn pri" onClick={() => setFsheet(false)}>Done</button></div></Sheet>
        <Sheet open={!!open} onClose={() => setSheet(null)} title={open ? open.label : ''}>
          {open && <RowSheet r={open} e={entry(open.sku)} ctl={ctl} margin={margin} d={d} />}
        </Sheet>
      </>
    )
  }

  // ── laptop ──
  const cols = [
    { w: '250px', h: <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>{ctl.select && <input type="checkbox" aria-label="Select all shown" checked={allShownSel} onChange={() => setSel(s => { const n = new Set(s); view.forEach(r => (allShownSel ? n.delete(r.sku) : n.add(r.sku))); return n })} />}{H('SKU · sub-category', 'sku')}</span>,
      c: r => <span title={name(r)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>{ctl.select && <input type="checkbox" aria-label={`Select ${r.label}`} checked={sel.has(r.sku)} onChange={() => toggleSel(r.sku)} />}<b>{cleanName(r.label)}</b></span> },
    ...(ranked ? [{ w: list === 'dont' ? '110px' : '190px', r: 1, h: H(rankLabel, list === 'dont' ? 'atRisk' : margin ? 'potentialMargin' : 'potentialRevenue'), c: r => <><b>{inrShort(rankVal(r))}</b><EstUpliftTag row={r} /></> }] : []),
    { w: '104px', r: 1, h: H('Base units', 'base'), c: r => n0(r.baseUnits) },
    { w: '112px', r: 1, h: H('With push', 'push'), c: r => <b>{n0(r.pushUnits)}</b> },
    { w: '170px', r: 1, h: H('₹ base / push', 'revenue'), c: r => <>{inrShort(r.baseRev)} / <b>{inrShort(r.pushRev)}</b>{r.estimated && r.xFrom !== 'entry' && <span className="dp-est">est.</span>}</> },
    { w: '136px', r: 1, h: H('Stock + inbound', 'stock'), c: r => <span title={`Inbound ${n0(r.inbound)}`}>{n0(r.stockPlusInbound)}</span> },
    { w: '180px', h: H('Can support', 'support'), c: r => <SupportPill support={r.support} /> },
    { w: '96px', r: 1, h: H('Last push', 'lastPush'), c: r => xText(r.lastPushX) },
    { w: '130px', r: 1, h: H('Uplift used', 'uplift'), c: r => <UpliftCell row={r} /> },
    ...(margin ? [{ w: '84px', r: 1, h: H('CM1 %', 'cm1'), c: r => (r.cm1Pct == null ? '–' : `${Math.round(r.cm1Pct * 100)}%`) }] : []),
    { w: '170px', h: H('Push decision', 'pushToggle'), c: r => (ctl.toggle ? <PushToggle value={entry(r.sku).push} onChange={v => setPush(r.sku, v)} /> : <PushReadOnly value={entry(r.sku).push} />) },
    { w: '116px', r: 1, h: H('Ad spend ₹', 'adSpend'), c: r => (ctl.adSpend ? <NumIn value={entry(r.sku).adSpend} onChange={v => d.setMarketingEntry(r.sku, { adSpend: v })} label={`Ad spend ${r.sku}`} w={84} /> : entry(r.sku).adSpend != null ? n0(entry(r.sku).adSpend) : '–') },
    { w: '112px', r: 1, h: H('Expected ×', 'expUplift'), c: r => (ctl.uplift ? <NumIn value={entry(r.sku).uplift} onChange={v => d.setMarketingEntry(r.sku, { uplift: v })} label={`Expected uplift ${r.sku}`} w={70} /> : entry(r.sku).uplift != null ? xText(entry(r.sku).uplift) : '–') },
  ]
  return (
    <>
      <style>{CSS}</style>
      {kpis}
      <Card title="Marketing plan" sub="SKU-wise projection with and without a push" info={MK_INFO.tab} ctl={<span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>{monthSel}<Info text={MK_INFO.month} label="About month" />{actions}</span>}>
        <div style={{ display: 'grid', gap: 10 }}>
          <div className="dp-fb">{chips}<span style={{ flex: 1 }} />{filters}</div>
          {notes}{bar}{topBar}
          {shown.length === 0 ? <div className="dp-mut" style={{ padding: '14px 0' }}>No SKUs in this list.</div> : (
            <VirtualRows rows={view} rowH={52} height={Math.min(view.length * 52 + 40, 640)} minWidth={cols.reduce((a, c) => a + parseInt(c.w, 10), 0)} noClip rowKey={r => r.sku}
              cols={cols.map(c => c.w).join(' ')} header={cols.map((c, i) => <span key={i} className={c.r ? 'dp-r' : ''} style={{ display: 'block' }}>{c.h}</span>)}
              renderRow={r => cols.map((c, i) => <span key={i} className={c.r ? 'dp-r' : ''} style={{ display: 'block' }}>{c.c(r)}</span>)} />
          )}
        </div>
      </Card>
    </>
  )
}

function RowSheet({ r, e, ctl, margin, d }) {
  const row = (k, v) => <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '6px 0', borderBottom: '1px solid #eef2ef' }}><span className="dp-mut">{k}</span><span style={{ textAlign: 'right' }}>{v}</span></div>
  return (
    <div>
      <div className="dp-mut" style={{ marginBottom: 6 }}>{r.productName}</div>
      <ListTag list={r.list} />
      {r.reasons?.length > 0 && <div className="dp-mut" style={{ fontSize: 11.5, margin: '4px 0' }}>{r.reasons.join(' · ')}</div>}
      {row(<>Base units<Info text={MK_INFO.base} /></>, n0(r.baseUnits))}
      {row(<>With-push units<Info text={MK_INFO.push} /></>, <b>{n0(r.pushUnits)}</b>)}
      {row(<>₹ base / push<Info text={MK_INFO.revenue} /></>, <>{inrShort(r.baseRev)} / {inrShort(r.pushRev)}{r.estimated && <span className="dp-est">est.</span>}</>)}
      {row(<>Stock + inbound<Info text={MK_INFO.stock} /></>, n0(r.stockPlusInbound))}
      {row(<>Can support push<Info text={MK_INFO.support} /></>, <SupportPill support={r.support} />)}
      {row(<>Last push<Info text={MK_INFO.lastPush} /></>, xText(r.lastPushX))}
      {row(<>Uplift used<Info text={MK_INFO.uplift} /></>, <UpliftCell row={r} />)}
      {margin && row(<>CM1 %<Info text={MK_INFO.cm1} /></>, r.cm1Pct == null ? '–' : `${Math.round(r.cm1Pct * 100)}%`)}
      {row(<>Push decision<Info text={MK_INFO.pushToggle} /></>, ctl.toggle ? <PushToggle value={e.push} onChange={v => d.setMarketingEntry(r.sku, { push: v })} /> : <PushReadOnly value={e.push} />)}
      {row(<>Ad spend ₹<Info text={MK_INFO.adSpend} /></>, ctl.adSpend ? <NumIn value={e.adSpend} onChange={v => d.setMarketingEntry(r.sku, { adSpend: v })} label="Ad spend" /> : e.adSpend != null ? n0(e.adSpend) : '–')}
      {row(<>Expected ×<Info text={MK_INFO.expUplift} /></>, ctl.uplift ? <NumIn value={e.uplift} onChange={v => d.setMarketingEntry(r.sku, { uplift: v })} label="Expected uplift" /> : e.uplift != null ? xText(e.uplift) : '–')}
    </div>
  )
}
