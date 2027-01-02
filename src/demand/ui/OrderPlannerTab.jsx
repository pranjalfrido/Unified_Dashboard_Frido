// View 2: Order planner (buyers). Global controls, filters, editable virtualised table (product > variants > warehouses), PO draft export.
import { useEffect, useMemo, useRef, useState } from 'react'
import { productExpedite, skuActions } from '../product.js'
import { poAssumedRows } from '../exports.js'
import { STATUS_ORDER, filterRows, poDraftRows, poSummary, coverText, backlogText } from '../index.js'
import { exportCSV } from '../../utils.js'
import { ActionLines, BestWindowSwitch, Card, Seg, SUB_H, TableSearch, TableFoot, PAGE, useMaxTableH, NameCell, OrderByText, orderByPlain, Info, StatusPill, SourceChip, PoBadge, PoAssumedBadge, VirtualRows, SkelCard, ProductLink, Sheet, cleanName as cleanNm, useLazyCompute, inrShort, n0, n1, dateShort } from './kit.jsx'
import { effQty, parseQtyInput, flatItems, groupCover, sortProducts, rowName, breakdownOf, LEGEND_TEXT, searchFilter, productFields } from './plannerModel.js'
import { COL_INFO, CONTROL_INFO, STATUS_INFO } from './infoText.js'
import MarketingTag from './MarketingTag.jsx'
import { orderNowSalesValue } from './SummaryTab.jsx'
import { ProductCard, StatusChip, CardList, OptionSheet, Field, useRegisterExport, GAPPED, CheckChip, MutedTag, InvestigateChip } from './phoneUi.jsx'
import { investigateChipFor } from '../investigate.js'
import { resolveSkuRate } from '../rateChoice.js'
import { checkChip, draftOf, draftNote, notInStock, NOT_IN_STOCK_TAG } from './checkFlags.js'

const METHODS = [['now', 'Now'], ['normal', 'Normal'], ['best', 'Best'], ['forecast', 'Forecast'], ['custom', 'Custom']]
const METHOD_LABEL = Object.fromEntries(METHODS)
const BUCKET_LABEL = { critical: 'Critical', watch: 'Watch', healthy: 'Healthy', fallenStar: 'Fallen stars', stable: 'Stable sellers', overstock: 'Overstock / dormant' }
const SORTABLE = { product: 'name', status: 'status', gap: 'gapDays', gapLoss: 'gapLoss', qty: 'qty' }

const PH_SORTS = [['gapLoss', '₹ lost'], ['gapDays', 'gap days'], ['qty', 'order qty'], ['name', 'name']]
const PH_SORT_DIR = { gapLoss: -1, gapDays: -1, qty: -1, name: 1 }
const COVER_OPTS = [['auto', 'Lead + review'], ['60', '60 days'], ['90', '90 days']]
const NO_FILTER = { category: '', abc: '', lifecycle: '', status: '' }   // a typed search is not a filter chip (it lives in the table header)
// r18 laptop v3: ten default columns, the rest under "Columns" (remembered in this browser). Privacy: no cost column for anyone.
const LCOLS = [['product', 300], ['status', 96], ['gap', 72], ['gapLoss', 112], ['qty', 128], ['orderBy', 156], ['cover', 108], ['cl', 150], ['normal', 76], ['rate', 120], ['now', 70], ['best', 70], ['forecast', 84], ['doi', 104], ['src', 84]]
const DEFAULT_LC = ['product', 'status', 'gap', 'gapLoss', 'qty', 'orderBy', 'cover', 'cl', 'normal', 'rate']
const LC_LABEL = { now: 'Now rate', best: 'Best rate', forecast: 'Forecast rate', doi: 'Target DOI', src: 'Source column' }
const LC_KEY = 'dp-planner-cols'
const loadCols = () => { try { const v = JSON.parse(localStorage.getItem(LC_KEY) || 'null'); if (Array.isArray(v)) return DEFAULT_LC.concat(v.filter(x => LC_LABEL[x])) } catch { /* private mode */ } return DEFAULT_LC }
const SORT_LABEL = { gapLoss: '₹ lost in gap', gapDays: 'gap days', qty: 'order qty', name: 'name', status: 'status' }
const sum = (a, f) => a.reduce((x, r) => x + (f(r) || 0), 0)
const expLine = rows => productExpedite(rows, dateShort)?.text || null   // r13: Critical because the inbound is late
const expActions = rows => productExpedite(rows, dateShort)?.actions || []   // r15: + 'Order N now (arrives ~date)' when the SKU also gets an order

function Sel({ value, onChange, options, ed, label, style }) {
  return <select className={`dp-sel${ed ? ' ed' : ''}`} aria-label={label} value={value} onChange={e => onChange(e.target.value)} style={style}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
}
function Num({ value, onChange, ed, label, w = 70, placeholder }) {
  const [txt, setTxt] = useState(null)
  return <input className={`dp-in${ed ? ' ed' : ''}`} aria-label={label} inputMode="decimal" style={{ width: w }} placeholder={placeholder}
    value={txt ?? (value == null ? '' : String(Math.round(value * 10) / 10))}
    onChange={e => setTxt(e.target.value)} onBlur={() => { if (txt != null) { onChange(txt === '' ? null : Number(txt)); setTxt(null) } }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
}

export default function OrderPlannerTab({ d, phone, marketing }) {
  const { plan, products, summary, controls, qtyEdits } = d
  const mkMonth = marketing?.month ?? d.marketing?.month ?? controls.marketing?.month
  const pf = d.plannerFilter || {}
  const [f, setF] = useState({ ...NO_FILTER })
  const [q, setQ] = useState(pf.search || '')
  const [sort, setSort] = useState({ key: 'gapLoss', dir: -1 })
  const [expanded, setExpanded] = useState(() => new Set())
  const [bk, setBk] = useState(null)
  const [ps, setPs] = useState(null)       // phone sheet: 'rate' | 'cover' | 'filter' | 'sort'
  const [draft, setDraft] = useState(NO_FILTER)
  const [colIds, setColIds] = useState(loadCols)
  const COLS = useMemo(() => LCOLS.filter(([id]) => colIds.includes(id)), [colIds])
  const setCols = ids => { setColIds(ids); try { localStorage.setItem(LC_KEY, JSON.stringify(ids.filter(x => LC_LABEL[x]))) } catch { /* private mode */ } }
  const skuIdx = useMemo(() => new Map(summary.skus.map(s => [s.sku, s])), [summary])
  const opts = useMemo(() => {
    const u = k => [...new Set(plan.rows.map(r => r[k]).filter(Boolean))].sort()
    return { category: u('category'), lifecycle: u('lifecycle') }
  }, [plan])

  // Filters (bucket chip + dropdowns) first; the table's own search then narrows that list ("N of M" = matches of the filtered list).
  const base = useLazyCompute(() => {
    const hasF = Object.values(f).some(Boolean)
    let list = products
    if (pf.bucket) list = list.filter(p => p.bucket === pf.bucket)
    if (hasF) list = list.filter(p => filterRows(p.rows, { ...f, category: f.category || undefined, abc: f.abc || undefined, lifecycle: f.lifecycle || undefined, status: f.status || undefined }).length > 0)
    return sortProducts(list, sort.key, sort.dir, sort.key === 'qty' ? qtyEdits : {})
  }, [products, f, pf.bucket, sort, qtyEdits])
  const prods = useMemo(() => (base ? searchFilter(base, q, productFields) : base), [base, q])

  const [pmore, setPmore] = useState(PAGE)
  const maxH = useMaxTableH()
  const items = useMemo(() => (prods ? flatItems(prods.slice(0, pmore), expanded, skuIdx) : []), [prods, expanded, skuIdx, pmore])
  const toggle = k => setExpanded(s => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n })
  const ov = controls.overrides || {}, pov = controls.productOverrides || {}

  const visibleRows = useMemo(() => (prods || []).flatMap(p => p.rows), [prods])
  const exportPo = () => exportCSV(poDraftRows(visibleRows, qtyEdits), `PO_draft_${d.today}.csv`)
  useRegisterExport(d, phone, 'planner', exportPo)
  const assumedSkus = useMemo(() => summary.skus.filter(s => s.poAssumed || s.poConverted > 0), [summary]), assumedN = assumedSkus.filter(s => s.poAssumed).length
  const leftLines = useMemo(() => assumedSkus.reduce((a, s) => a + (s.poAssumedLines || []).filter(l => !l.counted).length, 0), [assumedSkus])
  const chipSkus = useMemo(() => plan.rows.filter(r => r.poChip).length, [plan])
  const exportAssumed = () => exportCSV(poAssumedRows(assumedSkus), `PO_lines_check_${d.today}.csv`)
  const exportSummary = () => exportCSV(poSummary(visibleRows, qtyEdits).map(g => ({ Source: g.source, Vendor: g.vendor, Lines: g.lines, Units: g.units })), `PO_summary_${d.today}.csv`)
  const copy = () => {
    const rows = poDraftRows(visibleRows, qtyEdits)
    if (!rows.length) return
    const cols = Object.keys(rows[0])
    navigator.clipboard?.writeText([cols.join('\t'), ...rows.map(r => cols.map(c => r[c]).join('\t'))].join('\n'))
  }

  // ── row cells ──
  const methodCell = (rows, key, single) => {
    const r0 = rows[0]
    const edited = single ? ov[r0.sku]?.method !== undefined : pov[key]?.method !== undefined
    const val = edited ? (single ? ov[r0.sku].method : pov[key].method) : ''
    const apply = (m) => {
      if (single) d.setSkuOverride(r0.sku, m ? { method: m, ...(m === 'custom' ? { customRate: Math.round(r0.rate * 10) / 10 } : {}) } : { method: null })
      else if (m === 'custom') d.setProductOverride(key, { method: 'custom', customTotal: Math.round(sum(rows, r => r.rate) * 10) / 10 })   // r15: product custom total, spread over its SKUs by sales share
      else d.setProductOverride(key, m ? { method: m } : { method: null })
    }
    // r25: the method is chosen in the settings row above; a row only shows a quiet marker when it was overridden (custom rates are typed in the product drawer).
    void apply
    return (
      <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 2 }}>
        <b>{n1(sum(rows, r => r.rate))}</b>
        {edited && <span className="dp-quiet" data-testid="rate-override" title={`Overridden for this ${single ? 'SKU' : 'product'} (${(METHOD_LABEL[val] || val).toLowerCase()}); change it in the product drawer`}>{(METHOD_LABEL[val] || val).toLowerCase()}</span>}
      </span>
    )
  }
  const doiCell = (rows, key, single) => {
    const r0 = rows[0]
    const edited = single ? ov[r0.sku]?.targetDoi !== undefined : pov[key]?.targetDoi !== undefined
    const v = Math.round(rows.reduce((a, r) => a + r.targetDoi * (r.rate || 1), 0) / (sum(rows, r => r.rate || 1) || 1))
    const set = x => (single ? d.setSkuOverride(r0.sku, { targetDoi: x }) : d.setProductOverride(key, { targetDoi: x }))
    return <span>{edited && <i className="dp-dot" title="Edited this session" />}<Num label="Target DOI" w={52} ed={edited} value={v} onChange={set} /> d</span>
  }
  const qtyCell = r => {
    const edited = qtyEdits[r.sku]?.qty != null
    // r29: shown with thousands separators like every other qty; typed commas are accepted, anything unreadable puts the current value back
    const cur = effQty(r, qtyEdits)
    return <span className="dp-qty">{edited && <i className="dp-dot" title="Edited this session" />}<input className={`dp-in dp-qtyin${edited ? ' ed' : ''}`} aria-label="Order qty" inputMode="numeric" defaultValue={n0(cur)} key={`${r.sku}-${cur}`}
      onBlur={e => { const v = parseQtyInput(e.target.value); if (v === null) d.setQtyEdit(r.sku, null); else if (v === undefined || v === cur) e.target.value = n0(cur); else d.setQtyEdit(r.sku, v) }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
      <button type="button" className="dp-info" aria-label="How this order quantity is worked out" title="How is this worked out?" onClick={() => setBk(r)}>i</button></span>
  }
  // r11: admin-only Check chip, draft PO note and 'Not in stock table' tag for a set of SKU rows.
  const admin = !!d.access?.admin
  const invChip = rs => <InvestigateChip chip={investigateChipFor(skuIdx, rs, !d.access?.marketingOnly)} />
  const adminChip = rs => <><CheckChip chip={checkChip(summary, rs, admin)} />{invChip(rs)}</>
  const noteTags = (rs, sku) => {
    const dr = draftOf(skuIdx, rs)
    return <>{dr > 0 && <MutedTag testid="draft-po-note">{draftNote(dr)}</MutedTag>}{sku && rs.some(r => notInStock(skuIdx, r)) && <MutedTag testid="not-in-stock-tag">{NOT_IN_STOCK_TAG}</MutedTag>}</>
  }

  const rowCells = it => {
    const cellsFor = m => COLS.map(([id]) => m[id] ?? '')
    if (it.t === 'w') return cellsFor({ product: <span className="dp-mut" style={{ paddingLeft: 52 }}>↳ {it.w}</span>, orderBy: <span className="dp-mut">stock {n0(it.q)} units</span> })
    const rows = it.t === 'p' ? it.p.rows.filter(r => !r.notForSale || it.p.rows.length === 1) : [it.r]
    const single = it.t === 'v' || rows.length === 1
    const base = single ? (it.r || rows[0]) : null
    const rs = rows.length ? rows : it.p.rows
    const rate = x => (x === 'best' ? sum(rs, r => { const s = skuIdx.get(r.sku); return s ? resolveSkuRate(s, { ...d.rateChoice, method: 'best' }, { summary }).rate : 0 }) : sum(rs, r => skuIdx.get(r.sku)?.rates?.[x]))   // r15: Best = each SKU's own window at the page-wide window
    const qty = sum(rs, r => effQty(r, qtyEdits))
    const { cover, backlog } = groupCover(rs)
    const ob = rs.filter(r => effQty(r, qtyEdits) > 0 && r.orderBy).map(r => r.orderBy).sort()[0]
    const overdue = rs.some(r => r.overdue && effQty(r, qtyEdits) > 0)
    const status = it.t === 'p' ? it.p.status : it.r.status
    const key = it.p.key
    const suspect = rs.filter(r => r.poSuspect)
    const gd = it.t === 'p' ? it.p.gapDays : it.r.gapDays
    const gl = it.t === 'p' ? it.p.gapLoss : it.r.gapLoss
    const fullName = it.t === 'p' ? `${it.p.name} (${it.p.category || ''})` : rowName(it.r)
    const first = it.t === 'p'
      ? <span title={fullName} style={{ display: 'flex', alignItems: 'flex-start', gap: 6, minWidth: 0 }}>
          <button type="button" className="dp-link" aria-label={expanded.has(key) ? 'Collapse' : 'Expand'} onClick={() => toggle(key)} style={{ width: 16, lineHeight: '20px' }}>{it.p.rows.length > 0 ? (expanded.has(key) ? '▾' : '▸') : ''}</button>
          <NameCell name={<><ProductLink d={d} k={key}>{it.p.name}</ProductLink></>}
            meta={<><SourceChip source={it.p.source} /><span>· {it.p.category}{it.p.rows.length > 1 ? ` · ${it.p.rows.length} variants` : ''}</span>{it.p.why && <Info text={`Low sales here are ${it.p.why}-limited.`} label="Why sales are low" />}</>}
            extra={<ActionLines lines={expActions(it.p.rows)} testid="pl-expedite" size={11} />}>
            {suspect.length > 0 && <PoBadge />}{it.p.rows.some(r => r.poChip) && <PoAssumedBadge />}{adminChip(it.p.rows)}{noteTags(it.p.rows, it.p.rows.length === 1)}{it.p.rows.some(r => r.marketingPush) && <MarketingTag rows={it.p.rows} month={mkMonth} />}
          </NameCell>
        </span>
      : <span title={fullName} style={{ paddingLeft: 26, display: 'flex', gap: 6, alignItems: 'flex-start', minWidth: 0 }}>
          <button type="button" className="dp-link" onClick={() => toggle(it.r.sku)} aria-label="Warehouses" style={{ width: 14, lineHeight: '20px' }}>{expanded.has(it.r.sku) ? '▾' : '▸'}</button>
          <NameCell name={rowName(it.r)} extra={<ActionLines lines={skuActions(it.r, dateShort, effQty(it.r, qtyEdits))} testid="pl-expedite" size={11} />}>
            {adminChip([it.r])}{noteTags([it.r], true)}{it.r.poSuspect && <PoBadge qty={it.r.openPoSuspectQty} />}{it.r.poChip && <PoAssumedBadge />}{it.r.marketingPush && <MarketingTag row={it.r} month={mkMonth} compact />}
          </NameCell>
        </span>
    const r0 = it.t === 'v' ? it.r : (it.p.rows.length === 1 ? it.p.rows[0] : { ...rs[0], lifecycle: it.p.lifecycle, abc: it.p.abc, xyz: rs[0].xyz })
    const bl = backlogText({ backlogDays: backlog })
    return cellsFor({
      product: first, status: <span title={STATUS_INFO[status]}><StatusPill status={status} /></span>,
      gap: gd > 0 ? <b className={status === 'Critical' || status === 'Overdue' ? 'dp-bad' : 'dp-neutral'}>{n0(gd)} d</b> : <span className="dp-mut">0</span>,
      gapLoss: gl > 0 ? <b className={status === 'Critical' || status === 'Overdue' ? 'dp-bad' : 'dp-neutral'}>{inrShort(gl)}</b> : <span className="dp-mut">–</span>,
      qty: single ? qtyCell(base || rs[0]) : <span className="dp-qty"><span className="dp-qtyin-ro">{n0(qty)}</span><span className="how-sp" /></span>,
      orderBy: ob ? <OrderByText date={ob} today={d.today} overdue={overdue} /> : <span className="dp-mut">–</span>,
      cover: <span title={bl || undefined} style={{ whiteSpace: 'nowrap' }}>{cover == null ? '–' : coverText({ coverDays: cover })}{bl && <span className="dp-quiet" title={bl}>+backlog</span>}</span>,
      src: <SourceChip source={it.p.source} />, class: <span>{r0.abc}{r0.xyz}</span>,
      cl: <span className="cls"><b>{r0.abc}{r0.xyz}</b><span>{r0.lifecycle}</span></span>,
      lifecycle: <span>{r0.lifecycle}</span>,
      now: n1(rate('now')), normal: n1(rate('normal')), best: <span className="dp-mut" title={single && base?.rateWindow?.start ? `${base.rateWindow.size}-day window ${base.rateWindow.start} to ${base.rateWindow.end}` : undefined}>{n1(rate('best'))}</span>, forecast: n1(rate('forecast')),
      rate: methodCell(rs, key, single), doi: doiCell(rs, key, single),
    })
  }
  const HEAD = {
    product: ['Product', COL_INFO.product], status: ['Status', COL_INFO.status], gap: ['Gap (d)', COL_INFO.gap], gapLoss: ['₹ lost in gap', COL_INFO.gapLoss],
    qty: ['Order qty', COL_INFO.orderQty], orderBy: ['Order by', COL_INFO.orderBy], cover: ['Cover', COL_INFO.cover],
    src: ['Source', COL_INFO.src], cl: ['Class · lifecycle', LEGEND_TEXT.line], class: ['Class', LEGEND_TEXT.class], lifecycle: ['Lifecycle', LEGEND_TEXT.lifecycle], now: ['Now', COL_INFO.now], normal: ['Normal', COL_INFO.normal],
    best: ['Best', COL_INFO.best], forecast: ['Forecast', COL_INFO.forecast], rate: ['Plan rate', COL_INFO.planningRate], doi: ['Target DOI', COL_INFO.targetDoi],
  }
  const header = COLS.map(([id]) => {
    const [label, info] = HEAD[id], sk = SORTABLE[id]
    const on = sk && sort.key === sk
    const asc = sk === 'name' || sk === 'status' ? 1 : -1
    return (
      <span key={id}>
        {sk ? <button type="button" className="dp-link" style={{ font: 'inherit', textTransform: 'inherit', letterSpacing: 'inherit', color: on ? 'var(--g)' : 'inherit' }} aria-label={`Sort by ${label}`}
          onClick={() => setSort(x => (x.key === sk ? { key: sk, dir: -x.dir } : { key: sk, dir: asc }))}>{label}{on ? (sort.dir < 0 ? ' ↓' : ' ↑') : ''}</button> : label}
        <Info text={info} />
      </span>
    )
  })
  const tagCount = (rs, single) => (rs.some(r => r.poSuspect) ? 1 : 0) + (rs.some(r => r.poChip) ? 1 : 0) + (checkChip(summary, rs, admin) ? 1 : 0) + (investigateChipFor(skuIdx, rs, !d.access?.marketingOnly) ? 1 : 0) + (draftOf(skuIdx, rs) > 0 ? 1 : 0) + (single && rs.some(r => notInStock(skuIdx, r)) ? 1 : 0) + (rs.some(r => r.marketingPush) ? 1 : 0)
  const rowHOf = it => {
    if (it.t === 'w') return 32
    const rs = it.t === 'p' ? it.p.rows : [it.r]
    const exp = it.t === 'p' ? expActions(it.p.rows).length : skuActions(it.r, dateShort, effQty(it.r, qtyEdits)).length
    const n = tagCount(rs, it.t === 'v' || rs.length === 1)
    return (it.t === 'p' ? 48 : SUB_H) + (n > 0 ? 18 : 0) + (n > 2 ? 18 : 0) + exp * 15
  }
  const R_COLS = new Set(['gap', 'gapLoss', 'qty', 'cost', 'cover', 'now', 'normal', 'best', 'forecast', 'doi'])
  const alignR = COLS.map(([id]) => R_COLS.has(id))
  const gridCols = COLS.map(([, w]) => `${w}px`).join(' ')
  const gridMin = COLS.reduce((a, [, w]) => a + w, 0)

  const totals = useMemo(() => ({ qty: sum(visibleRows, r => (r.notForSale ? 0 : effQty(r, qtyEdits))) }), [visibleRows, qtyEdits])

  const filterSel = (k, label, options) => <Sel label={label} ed={!!f[k]} value={f[k]} onChange={v => setF(x => ({ ...x, [k]: v }))} options={[['', `${label}: all`], ...options.map(o => [o, o])]} />
  const FILTER_LABEL = { category: 'Category', abc: 'Class', lifecycle: 'Lifecycle', status: 'Status' }
  const chips = [
    ...(pf.bucket ? [{ id: 'bucket', text: `Health: ${BUCKET_LABEL[pf.bucket]}`, clear: () => d.setPlannerFilter({}) }] : []),
    ...Object.keys(FILTER_LABEL).filter(k => f[k]).map(k => ({ id: k, text: `${FILTER_LABEL[k]}: ${f[k]}`, clear: () => setF(x => ({ ...x, [k]: '' })) })),
  ]
  const clearAll = () => { setF(NO_FILTER); if (pf.bucket || pf.search) d.setPlannerFilter({}) }

  // ── phone (r8): settings row, filter sheet, sort, product cards ──
  const nFilters = Object.values(f).filter(Boolean).length + (pf.bucket ? 1 : 0)
  const rateLabel = controls.method === 'best' ? `Best ${controls.bw ?? 30}-day` : METHOD_LABEL[controls.method] || 'Forecast'
  const coverLabel = (COVER_OPTS.find(([v]) => v === (controls.doiRule === 'auto' ? 'auto' : String(controls.fixedDoi))) || COVER_OPTS[0])[1]
  const sortLabel = (PH_SORTS.find(([v]) => v === sort.key) || PH_SORTS[0])[1]
  const openFilter = () => { setDraft({ ...f, bucket: pf.bucket || '' }); setPs('filter') }
  const applyFilter = () => {
    const { bucket, ...rest } = draft
    setF({ ...NO_FILTER, ...rest })
    const nextPf = { ...pf }; if (bucket) nextPf.bucket = bucket; else delete nextPf.bucket
    d.setPlannerFilter(nextPf)
    setPs(null)
  }
  const clearFilter = () => { setF(NO_FILTER); const nextPf = { ...pf }; delete nextPf.bucket; d.setPlannerFilter(nextPf); setPs(null) }
  const renderPhoneSettings = () => (
    <div className="dp-set" data-testid="dp-settings">
      <Field label="Planning rate" value={rateLabel} info onClick={() => setPs('rate')} />
      <Field label="Order cover" value={coverLabel} info onClick={() => setPs('cover')} />
      <button type="button" className="dp-fbtn" aria-label={`Filters${nFilters ? ` (${nFilters} active)` : ''}`} onClick={openFilter}>⚙{nFilters > 0 && <span className="dp-badge">{nFilters}</span>}</button>
    </div>
  )
  const phoneCard = p => {
    const qty = sum(p.rows, r => effQty(r, qtyEdits))
    const live = p.rows.filter(r => !r.notForSale)
    const r0 = p.rows[0] || {}
    const { cover } = groupCover(live.length ? live : p.rows)
    const ob = p.rows.filter(r => effQty(r, qtyEdits) > 0 && r.orderBy).map(r => r.orderBy).sort()[0]
    const overdue = p.rows.some(r => r.overdue && effQty(r, qtyEdits) > 0)
    const gapped = GAPPED.has(p.status)
    const boxes = gapped
      ? [['Gap', p.gapDays > 0 ? `${n0(p.gapDays)} d` : '0', p.gapDays > 0 ? 'bad' : ''], ['₹ lost in gap', p.gapLoss > 0 ? inrShort(p.gapLoss) : '–', p.gapLoss > 0 ? 'bad' : ''], ['Order qty', n0(qty)]]
      : [['Order by', ob ? orderByPlain(ob, d.today, overdue) : '–', overdue || (ob && ob < d.today) ? 'bad' : ''], ['Cover', cover == null ? '–' : coverText({ coverDays: cover })], ['Order qty', n0(qty)]]
    const meta = [p.category, `${p.rows.length} SKU${p.rows.length === 1 ? '' : 's'}`, `${p.abc || r0.abc || ''}${r0.xyz || ''}`, p.lifecycle || r0.lifecycle].filter(Boolean).join(' · ')
    const dr = draftOf(skuIdx, p.rows), chk = checkChip(summary, p.rows, admin), inv = investigateChipFor(skuIdx, p.rows, !d.access?.marketingOnly)
    return <ProductCard key={p.key} name={cleanNm(p.name)} meta={meta} chip={<StatusChip status={p.status} />} boxes={boxes} onOpen={() => d.openProduct(p.key)}
      extra={(p.rows.some(r => r.poSuspect) || p.rows.some(r => r.poChip) || p.rows.some(r => r.marketingPush) || dr > 0 || chk || inv || expLine(p.rows)) ? <div><ActionLines lines={expActions(p.rows)} testid="pl-expedite" size={12} />{p.rows.some(r => r.poSuspect) && <PoBadge />}{p.rows.some(r => r.marketingPush) && <> <MarketingTag rows={p.rows} month={mkMonth} /></>}<CheckChip chip={chk} /><InvestigateChip chip={inv} />{dr > 0 && <MutedTag testid="draft-po-note">{draftNote(dr)}</MutedTag>}</div> : null} />
  }
  const renderPhoneBody = () => (
    <>
      <div className="dp-tsearch-row"><TableSearch value={q} onChange={setQ} shown={prods?.length ?? 0} total={base?.length ?? 0} label="Search order planner" placeholder="Search SKU, product or category" /></div>
      {chips.length > 0 && (
        <div className="dp-chips" data-testid="dp-active-filters" style={{ marginTop: 0, paddingTop: 0, borderTop: 0 }}>
          {chips.map(c => <button key={c.id} type="button" className="dp-chip" title={`Remove ${c.text}`} onClick={c.clear}>{c.text} <span aria-hidden>✕</span></button>)}
          <button type="button" className="dp-link dp-good" onClick={clearAll}>Clear all</button>
        </div>
      )}
      <div className="dp-lh">
        <span><b>{n0(prods?.length)}</b> products · <b>{n0(totals.qty)}</b> units to order</span>
        <button type="button" className="dp-sortbtn" aria-label={`Sort: ${sortLabel}`} onClick={() => setPs('sort')}>{sortLabel} ▾</button>
      </div>
      {!prods ? <SkelCard rows={8} title={false} /> : <CardList rows={prods} render={phoneCard} keyOf={p => p.key} empty="No product matches." />}
    </>
  )
  const renderPhoneSheets = () => (
    <>
      <OptionSheet open={ps === 'rate'} onClose={() => setPs(null)} title="Planning rate" value={controls.method} options={METHODS} stayOpen={m => m === 'custom'}
        onPick={m => d.setControls({ method: m, customRate: m === 'custom' ? (controls.customRate ?? 1) : controls.customRate })}>
        {controls.method === 'custom' && <div style={{ marginTop: 10 }}><span className="dp-mut">Custom rate per day </span><Num label="Custom rate per day" w={70} ed value={controls.customRate} onChange={v => d.setControls({ customRate: v })} /></div>}
        <div style={{ marginTop: 10 }}><BestWindowSwitch d={d} /></div>
        <p className="dp-mut" style={{ fontSize: 12 }}>{CONTROL_INFO.method}</p>
      </OptionSheet>
      <OptionSheet open={ps === 'cover'} onClose={() => setPs(null)} title="Order cover" value={controls.doiRule === 'auto' ? 'auto' : String(controls.fixedDoi)} options={COVER_OPTS}
        onPick={v => d.setControls(v === 'auto' ? { doiRule: 'auto' } : { doiRule: 'fixed', fixedDoi: Number(v) })}>
        <p className="dp-mut" style={{ fontSize: 12 }}>{CONTROL_INFO.doi}</p>
      </OptionSheet>
      <OptionSheet open={ps === 'sort'} onClose={() => setPs(null)} title="Sort by" value={sort.key} options={PH_SORTS} onPick={k => setSort({ key: k, dir: PH_SORT_DIR[k] })} />
      <Sheet open={ps === 'filter'} onClose={() => setPs(null)} title="Filters">
        {[['category', 'Category', opts.category.map(o => [o, o])], ['abc', 'Class', ['A', 'B', 'C'].map(o => [o, o])], ['lifecycle', 'Lifecycle', opts.lifecycle.map(o => [o, o])], ['status', 'Status', STATUS_ORDER.map(o => [o, o])], ['bucket', 'Health', Object.entries(BUCKET_LABEL)]].map(([k, label, os]) => (
          <label key={k} className="dp-fsel">{label}
            <select className={`dp-sel${draft[k] ? ' ed' : ''}`} aria-label={label} value={draft[k] || ''} onChange={e => setDraft(x => ({ ...x, [k]: e.target.value }))}>
              <option value="">All</option>{os.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        ))}
        <div className="dp-sheet-act"><button type="button" className="dp-btn" onClick={clearFilter}>Clear</button><button type="button" className="dp-btn pri" onClick={applyFilter}>Apply</button></div>
      </Sheet>
    </>
  )

  // ── laptop (r18 v3): ONE card = settings row, header (count + search + buttons), filter row, table, footer ──
  const c = d.rateChoice || { method: 'forecast', window: 30, excludeSale: false }
  const isBest = controls.method === 'best'
  const [colOpen, setColOpen] = useState(false)
  const colRef = useRef(null)
  useEffect(() => {
    if (!colOpen) return undefined
    const close = e => { if (!colRef.current?.contains(e.target)) setColOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [colOpen])
  const settingsRow = (
    <div className="dp-settings" data-testid="dp-settings-row">
      <div className="grp"><span className="gl">Rate<Info text={CONTROL_INFO.method} /></span>
        <Seg dark label="Rate method" value={controls.method} onChange={m => d.setControls({ method: m, customRate: m === 'custom' ? (controls.customRate ?? 1) : controls.customRate })} options={METHODS} />
        {controls.method === 'custom' && <Num label="Custom rate per day" w={60} ed value={controls.customRate} onChange={v => d.setControls({ customRate: v })} />}</div>
      <div className="grp"><span className="gl">Window</span>
        <span className={isBest ? undefined : 'dp-seg-dis'} title={isBest ? undefined : 'The window only applies when the rate is Best'}>
          <Seg label="Best window" value={c.window} onChange={w => d.setRateChoice(p => ({ ...p, window: w }))} options={[7, 15, 30].map(w => [w, `${w}d`])} dark={isBest} /></span></div>
      <span className="sep" />
      <div className="grp"><span className="gl">Cover<Info text={CONTROL_INFO.doi} /></span>
        <Seg label="Days of cover" value={controls.doiRule === 'auto' ? 'auto' : String(controls.fixedDoi)} onChange={v => d.setControls(v === 'auto' ? { doiRule: 'auto' } : { doiRule: 'fixed', fixedDoi: Number(v) })} options={[['auto', 'Auto'], ['60', '60 d'], ['90', '90 d']]} /></div>
      <div className="grp"><span className="gl">Safety<Info text={CONTROL_INFO.safety} /></span>
        <Seg label="Safety rule" value={controls.safetyRule} onChange={v => d.setControls({ safetyRule: v })} options={[['statistical', 'By class'], ['fixed', 'Fixed']]} />
        {controls.safetyRule === 'fixed' && <Num label="Safety days" w={50} ed value={controls.fixedSafetyDays} onChange={v => d.setControls({ fixedSafetyDays: v ?? 14 })} />}</div>
      <label className="ex"><input type="checkbox" aria-label="Exclude sale days" checked={!!c.excludeSale} onChange={e => { const v = e.target.checked; d.setRateChoice(p => ({ ...p, excludeSale: v })) }} />Exclude sale days</label>
      <span className="push" />
      {d.editedCount > 0 && <button type="button" className="dp-btn ghost" onClick={d.clearOverrides}>Reset ({d.editedCount})</button>}
    </div>
  )
  const orderValue = d.access?.margin ? orderNowSalesValue(visibleRows.filter(r => effQty(r, qtyEdits) > 0)) : null
  const laptopSub = `${n0(totals.qty)} units to order${orderValue ? ` · ${inrShort(orderValue)} est.` : ''}`
  const laptopCard = (
    <Card className="dp-plcard" top={settingsRow} inlineSub title={`${n0(prods?.length)} products`} sub={laptopSub} info={`Rates are units/day. Not-for-sale items are excluded. ${LEGEND_TEXT.line}`}
      ctl={<>
        <TableSearch value={q} onChange={setQ} shown={prods?.length ?? 0} total={base?.length ?? 0} label="Search order planner" />
        <button type="button" className="dp-btn" onClick={copy} title="Copy the PO draft to the clipboard">Copy</button>
        <button type="button" className="dp-btn" onClick={exportSummary} title="PO summary by source and vendor (CSV)">By vendor</button>
        {assumedSkus.length > 0 && <button type="button" className="dp-btn" onClick={exportAssumed} data-testid="po-assumed-export" title={`${n0(chipSkus)} SKUs need a check. Download every unclear PO line (counted or left out, ${n0(assumedN)} SKUs have a line left out) as CSV for the buyers`}>PO check ({n0(leftLines)} lines)</button>}
        <button type="button" className="dp-btn pri" onClick={exportPo} title="Download the PO draft (CSV)">PO draft</button>
      </>}>
      <div className="dp-frow">
        <div className="dp-fl">
          {filterSel('category', 'Category', opts.category)}{filterSel('abc', 'Class', ['A', 'B', 'C'])}{filterSel('lifecycle', 'Lifecycle', opts.lifecycle)}{filterSel('status', 'Status', STATUS_ORDER)}
        </div>
        <div className="dp-fr">
          <span className="dp-mut">Sorted by {SORT_LABEL[sort.key] || sort.key}</span>
          <span className="dp-colmenu" ref={colRef}>
            <button type="button" className="dp-btn" aria-expanded={colOpen} onClick={() => setColOpen(o => !o)}>Columns</button>
            {colOpen && <div className="dp-colpop" role="group" aria-label="Optional columns">
              {Object.entries(LC_LABEL).map(([id, label]) => <label key={id}><input type="checkbox" checked={colIds.includes(id)} onChange={e => setCols(e.target.checked ? [...colIds, id] : colIds.filter(x => x !== id))} />{label}</label>)}
              <button type="button" className="dp-link dp-good" onClick={() => setCols(DEFAULT_LC)}>Back to default</button>
            </div>}
          </span>
        </div>
      </div>
      {chips.length > 0 && (
        <div className="dp-chips" data-testid="dp-active-filters" style={{ marginTop: 0, paddingTop: 8, paddingBottom: 8 }}>
          <span className="dp-mut">Active filters</span>
          {chips.map(ch => <button key={ch.id} type="button" className="dp-chip" title={`Remove ${ch.text}`} onClick={ch.clear}>{ch.text} <span aria-hidden>✕</span></button>)}
          <button type="button" className="dp-link dp-good" onClick={clearAll}>Clear all</button>
        </div>
      )}
      {!prods ? <SkelCard rows={8} title={false} /> : (
        <VirtualRows noClip rows={items} rowHOf={rowHOf} alignR={alignR} height={Math.min(Math.round(maxH), Math.max(200, items.reduce((a, it) => a + rowHOf(it), 0) + 38))} minWidth={gridMin} cols={gridCols} header={header} rowKey={it => it.k}
          renderRow={rowCells} rowClass={it => (it.t === 'p' ? '' : 'dp-sub')} />
      )}
      {prods && prods.length > 0 && <TableFoot shown={Math.min(pmore, prods.length)} total={prods.length} onMore={() => setPmore(m => m + PAGE)} />}
    </Card>
  )
  return (
    <>
      {phone ? renderPhoneSettings() : laptopCard}
      {phone && renderPhoneBody()}
      {phone && renderPhoneSheets()}
      <Sheet pop={!phone} open={!!bk} onClose={() => setBk(null)} title={bk ? `Order qty · ${rowName(bk)}` : ''}>{bk && <Breakdown r={bk} edited={qtyEdits[bk.sku]?.qty} />}</Sheet>
    </>
  )
}

const fmtV = v => (v == null || !Number.isFinite(Number(v)) ? '–' : Math.round(Number(v)).toLocaleString('en-IN'))

// Small "how is this order quantity worked out" box: rate x days + safety + backlog - stock - inbound - suspect PO = qty (carton rounding).
function Breakdown({ r, edited }) {
  const b = breakdownOf(r)
  return (
    <div style={{ display: 'grid', gap: 6, fontSize: 13 }}>
      <div className="dp-mut" style={{ fontSize: 12 }}>rate × days + safety + backlog − stock − inbound − suspect PO = quantity (rounded up to full cartons)</div>
      {b.lines.map((l, i) => (
        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, borderBottom: '1px solid #eef2ef', padding: '3px 0' }}>
          <span>{l.sign === '-' || l.sign < 0 ? '−' : '+'} {l.label}</span><b>{fmtV(l.value)}</b>{l.ignoredQty > 0 && <span className="dp-mut" style={{ fontSize: 11 }}> (suspect {fmtV(l.ignoredQty)} left out)</span>}
        </div>
      ))}
      <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Needed (before rounding)</span><b>{fmtV(b.raw)}</b></div>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Carton size</span><b>{b.carton > 1 ? fmtV(b.carton) : 'none (round to 1)'}</b></div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 15 }}><span>Order qty</span><b>{fmtV(b.qty)}</b></div>
      {edited != null && <div className="dp-mut" style={{ fontSize: 12 }}>You changed it to {fmtV(edited)} in this session.</div>}
    </div>
  )
}
