// View 2: Order planner (buyers). Global controls, filters, editable virtualised table (product > variants > warehouses), PO draft export.
import { useMemo, useState } from 'react'
import { STATUS_ORDER, filterRows, poDraftRows, poSummary, coverText, backlogText } from '../index.js'
import { exportCSV } from '../../utils.js'
import { Card, Seg, TableSearch, Info, StatusPill, SourceChip, PoBadge, VirtualRows, SkelCard, ProductLink, Sheet, useLazyCompute, inrShort, n0, n1, dateShort } from './kit.jsx'
import { effQty, flatItems, groupCover, sortProducts, plannerCols, rowName, breakdownOf, LEGEND_TEXT, searchFilter, productFields } from './plannerModel.js'
import { COL_INFO, CONTROL_INFO, STATUS_INFO } from './infoText.js'
import MarketingTag from './MarketingTag.jsx'

const METHODS = [['now', 'Now'], ['normal', 'Normal'], ['best', 'Best'], ['forecast', 'Forecast'], ['custom', 'Custom']]
const METHOD_LABEL = Object.fromEntries(METHODS)
const BUCKET_LABEL = { critical: 'Critical', watch: 'Watch', healthy: 'Healthy', fallenStar: 'Fallen stars', stable: 'Stable sellers', overstock: 'Overstock / dormant' }
const SORTABLE = { product: 'name', status: 'status', gap: 'gapDays', gapLoss: 'gapLoss', qty: 'qty' }

const NO_FILTER = { category: '', abc: '', lifecycle: '', status: '' }   // a typed search is not a filter chip (it lives in the table header)
const COLS = plannerCols(false)   // privacy: no cost column for anyone
const sum = (a, f) => a.reduce((x, r) => x + (f(r) || 0), 0)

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
  const [sheet, setSheet] = useState(null)
  const [bk, setBk] = useState(null)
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

  const items = useMemo(() => (prods ? flatItems(prods, expanded, skuIdx) : []), [prods, expanded, skuIdx])
  const toggle = k => setExpanded(s => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n })
  const ov = controls.overrides || {}, pov = controls.productOverrides || {}
  const globalMethod = controls.method

  const visibleRows = useMemo(() => (prods || []).flatMap(p => p.rows), [prods])
  const exportPo = () => exportCSV(poDraftRows(visibleRows, qtyEdits), `PO_draft_${d.today}.csv`)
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
      if (single) d.setSkuOverride(r0.sku, m ? { method: m, ...(m === 'custom' ? { customRate: r0.rate } : {}) } : { method: null })
      else d.setProductOverride(key, m ? { method: m } : { method: null })
    }
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        {edited && <i className="dp-dot" title="Edited this session" />}
        <b>{n1(sum(rows, r => r.rate))}</b>
        <Sel label="Planning method" ed={edited} value={val} onChange={apply} options={[['', METHOD_LABEL[globalMethod]], ...METHODS.filter(m => m[0] !== 'custom' || single)]} style={{ width: 86 }} />
        {single && val === 'custom' && <Num label="Custom rate" w={50} ed value={ov[r0.sku]?.customRate} onChange={v => d.setSkuOverride(r0.sku, { customRate: v })} />}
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
    return <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>{edited && <i className="dp-dot" title="Edited this session" />}<Num label="Order qty" w={64} ed={edited} value={effQty(r, qtyEdits)} onChange={v => d.setQtyEdit(r.sku, v)} />
      <button type="button" className="dp-btn" style={{ padding: '1px 6px', fontSize: 11 }} aria-label="How this order quantity is worked out" title="How is this worked out?" onClick={() => setBk(r)}>how</button></span>
  }

  const rowCells = it => {
    const cellsFor = m => COLS.map(([id]) => m[id] ?? '')
    if (it.t === 'w') return cellsFor({ product: <span className="dp-mut" style={{ paddingLeft: 52 }}>↳ {it.w}</span>, orderBy: <span className="dp-mut">stock {n0(it.q)} units</span> })
    const rows = it.t === 'p' ? it.p.rows.filter(r => !r.notForSale || it.p.rows.length === 1) : [it.r]
    const single = it.t === 'v' || rows.length === 1
    const base = single ? (it.r || rows[0]) : null
    const rs = rows.length ? rows : it.p.rows
    const rate = x => sum(rs, r => skuIdx.get(r.sku)?.rates?.[x])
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
      ? <span title={fullName} style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <button type="button" className="dp-link" aria-label={expanded.has(key) ? 'Collapse' : 'Expand'} onClick={() => toggle(key)} style={{ width: 16 }}>{it.p.rows.length > 0 ? (expanded.has(key) ? '▾' : '▸') : ''}</button>
          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}><ProductLink d={d} k={key}>{it.p.name}</ProductLink><br /><span className="dp-mut" style={{ fontSize: 11 }}>{it.p.category}{it.p.rows.length > 1 ? ` · ${it.p.rows.length} variants` : ''}{it.p.why ? ` · low sales: ${it.p.why}-limited` : ''}</span>{suspect.length > 0 && <> <PoBadge /></>}{it.p.rows.some(r => r.marketingPush) && <><br /><MarketingTag rows={it.p.rows} month={mkMonth} /></>}</span>
          {it.p.effectivelyOos && <span title="Effectively out of stock" className="dp-bad">●</span>}
        </span>
      : <span title={fullName} style={{ paddingLeft: 26, display: 'flex', gap: 6, alignItems: 'center' }}>
          <button type="button" className="dp-link" onClick={() => toggle(it.r.sku)} aria-label="Warehouses" style={{ width: 14 }}>{expanded.has(it.r.sku) ? '▾' : '▸'}</button>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{rowName(it.r)}{it.r.poSuspect && <> <PoBadge qty={it.r.openPoSuspectQty} /></>}{it.r.marketingPush && <><br /><MarketingTag row={it.r} month={mkMonth} compact /></>}</span></span>
    const r0 = it.t === 'v' ? it.r : (it.p.rows.length === 1 ? it.p.rows[0] : { ...rs[0], lifecycle: it.p.lifecycle, abc: it.p.abc, xyz: rs[0].xyz })
    const bl = backlogText({ backlogDays: backlog })
    return cellsFor({
      product: first, status: <span title={STATUS_INFO[status]}><StatusPill status={status} /></span>,
      gap: gd > 0 ? <b className="dp-bad">{n0(gd)} d</b> : <span className="dp-mut">0</span>,
      gapLoss: gl > 0 ? <b className="dp-bad">{inrShort(gl)}</b> : <span className="dp-mut">–</span>,
      qty: single ? qtyCell(base || rs[0]) : <b>{n0(qty)}</b>,
      orderBy: ob ? (overdue ? <b className="dp-bad">Overdue</b> : dateShort(ob)) : '—',
      cover: <span>{cover == null ? '–' : coverText({ coverDays: cover })}{bl && <><br /><span className="dp-mut" style={{ fontSize: 11 }}>{bl}</span></>}</span>,
      src: <SourceChip source={it.p.source} />, class: <span>{r0.abc}{r0.xyz}</span>,
      lifecycle: <span style={{ color: r0.lifecycle === 'Fallen star' ? '#b5483b' : undefined }}>{r0.lifecycle}</span>,
      now: n1(rate('now')), normal: n1(rate('normal')), best: <span className="dp-mut">{n1(rate('best'))}</span>, forecast: n1(rate('forecast')),
      rate: methodCell(rs, key, single), doi: doiCell(rs, key, single),
    })
  }
  const HEAD = {
    product: ['Product', COL_INFO.product], status: ['Status', COL_INFO.status], gap: ['Gap (d)', COL_INFO.gap], gapLoss: ['₹ lost in gap', COL_INFO.gapLoss],
    qty: ['Order qty', COL_INFO.orderQty], orderBy: ['Order by', COL_INFO.orderBy], cover: ['Cover', COL_INFO.cover],
    src: ['Src', COL_INFO.src], class: ['Class', LEGEND_TEXT.class], lifecycle: ['Lifecycle', LEGEND_TEXT.lifecycle], now: ['Now', COL_INFO.now], normal: ['Normal', COL_INFO.normal],
    best: ['Best', COL_INFO.best], forecast: ['Forecast', COL_INFO.forecast], rate: ['Planning rate', COL_INFO.planningRate], doi: ['Target DOI', COL_INFO.targetDoi],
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
  const rowH = items.some(it => (it.t === 'p' ? it.p.rows.some(r => r.marketingPush) : false)) ? 68 : 54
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
  const lbl = (text, info) => <span className="dp-mut dp-clabel">{text}{info && <Info text={info} />}</span>

  return (
    <>
      <Card className="dp-ctrl">
        <div className="dp-cbar">
          <div className="dp-crow">
            <span className="dp-cgrp">{lbl('Rate method', CONTROL_INFO.method)}
              <Seg dark label="Rate method" value={controls.method} onChange={m => d.setControls({ method: m, customRate: m === 'custom' ? (controls.customRate ?? 1) : controls.customRate })} options={METHODS} />
              {controls.method === 'custom' && <Num label="Custom rate per day" w={60} ed value={controls.customRate} onChange={v => d.setControls({ customRate: v })} />}</span>
            <span className="dp-cgrp">{lbl('Days of cover', CONTROL_INFO.doi)}
              <Seg dark label="Days of cover" value={controls.doiRule === 'auto' ? 'auto' : String(controls.fixedDoi)}
                onChange={v => d.setControls(v === 'auto' ? { doiRule: 'auto' } : { doiRule: 'fixed', fixedDoi: Number(v) })}
                options={[['auto', 'Auto'], ['60', '60 d'], ['90', '90 d']]} /></span>
            <span className="dp-cgrp">{lbl('Safety rule', CONTROL_INFO.safety)}
              <Seg dark label="Safety rule" value={controls.safetyRule} onChange={v => d.setControls({ safetyRule: v })} options={[['statistical', 'By class'], ['fixed', 'Fixed days']]} />
              {controls.safetyRule === 'fixed' && <Num label="Safety days" w={50} ed value={controls.fixedSafetyDays} onChange={v => d.setControls({ fixedSafetyDays: v ?? 14 })} />}</span>
            <span className="dp-cgrp dp-cend">
              <Info text="Changes apply to this session and the export. Per-row edits (green dot) override the method. Reset returns to system values." label="About these controls" />
              {d.editedCount > 0 && <button type="button" className="dp-btn" onClick={d.clearOverrides}>Reset ({d.editedCount} edits)</button>}
            </span>
          </div>
          <div className="dp-crow">
            {lbl('Filter')}
            {filterSel('category', 'Category', opts.category)}
            {filterSel('abc', 'Class', ['A', 'B', 'C'])}
            {filterSel('lifecycle', 'Lifecycle', opts.lifecycle)}
            {filterSel('status', 'Status', STATUS_ORDER)}
          </div>
        </div>
        {chips.length > 0 && (
          <div className="dp-chips" data-testid="dp-active-filters">
            <span className="dp-mut">Active filters</span>
            {chips.map(c => <button key={c.id} type="button" className="dp-chip" title={`Remove ${c.text}`} onClick={c.clear}>{c.text} <span aria-hidden>✕</span></button>)}
            <button type="button" className="dp-link dp-good" onClick={clearAll}>Clear all</button>
          </div>
        )}
      </Card>
      <Card>
        {phone && <div className="dp-tsearch-row"><TableSearch value={q} onChange={setQ} shown={prods?.length ?? 0} total={base?.length ?? 0} label="Search order planner" /></div>}
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', marginBottom: 10 }}>
          <span><b>{n0(prods?.length)}</b> products · to order <b>{n0(totals.qty)}</b> units<Info text={`Rates are units/day. Not-for-sale items are excluded. ${LEGEND_TEXT.line}`} label="About this table" /></span>
          <span style={{ display: 'inline-flex', gap: 8 }}>
            <button type="button" className="dp-btn pri" onClick={exportPo}>PO draft CSV</button>
            <button type="button" className="dp-btn" onClick={exportSummary}>By source &amp; vendor</button>
            {!phone && <button type="button" className="dp-btn" onClick={copy}>Copy</button>}
            {!phone && <TableSearch value={q} onChange={setQ} shown={prods?.length ?? 0} total={base?.length ?? 0} label="Search order planner" />}
          </span>
        </div>
        {!prods ? <SkelCard rows={8} title={false} /> : phone ? (
          <PhoneList items={items.filter(i => i.t === 'p')} d={d} onEdit={p => setSheet(p)} mkMonth={mkMonth} />
        ) : (
          <VirtualRows noClip rows={items} rowH={rowH} height={Math.min(640, Math.max(260, items.length * rowH + 44))} minWidth={gridMin} cols={gridCols} header={header} rowKey={it => it.k}
            renderRow={rowCells} rowClass={it => (it.t === 'p' ? '' : 'dp-sub')} />
        )}
      </Card>
      <Sheet open={!!sheet && !bk} onClose={() => setSheet(null)} title={sheet?.name || ''}>
        {sheet && sheet.rows.filter(r => !r.notForSale).map(r => {
          const edited = ov[r.sku] || {}
          return (
            <div key={r.sku} style={{ borderBottom: '1px solid #eef2ef', padding: '10px 0', display: 'grid', gap: 8 }}>
              <b>{rowName(r)}</b>{r.marketingPush && <div><MarketingTag row={r} month={mkMonth} /></div>}
              <div style={{ fontSize: 12 }}>cover {coverText(r)}{backlogText(r) && ` · ${backlogText(r)}`}{r.gapDays > 0 && <> · <span className="dp-bad">{n0(r.gapDays)} d gap · {inrShort(r.gapLoss)} lost</span></>}{r.poSuspect && <> <PoBadge qty={r.openPoSuspectQty} /></>}</div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <span className="dp-mut">Rate</span>
                <Sel label="Planning method" ed={edited.method !== undefined} value={edited.method || ''} onChange={m => d.setSkuOverride(r.sku, m ? { method: m, ...(m === 'custom' ? { customRate: r.rate } : {}) } : { method: null })} options={[['', `${METHOD_LABEL[globalMethod]} (all)`], ...METHODS]} />
                {edited.method === 'custom' && <Num label="Custom rate" w={56} ed value={edited.customRate} onChange={v => d.setSkuOverride(r.sku, { customRate: v })} />}
                <b>{n1(r.rate)}/day</b>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span className="dp-mut">Target DOI</span><Num label="Target DOI" w={60} ed={edited.targetDoi !== undefined} value={r.targetDoi} onChange={v => d.setSkuOverride(r.sku, { targetDoi: v })} /> d
                <span className="dp-mut" style={{ marginLeft: 8 }}>Order qty</span><Num label="Order qty" w={76} ed={qtyEdits[r.sku]?.qty != null} value={effQty(r, qtyEdits)} onChange={v => d.setQtyEdit(r.sku, v)} />
                <button type="button" className="dp-btn" style={{ padding: '1px 8px', fontSize: 12 }} aria-label="How this order quantity is worked out" onClick={() => setBk(r)}>how</button></div>
            </div>
          )
        })}
        <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
          <button type="button" className="dp-btn pri" onClick={() => setSheet(null)}>Done</button>
          <button type="button" className="dp-btn" onClick={() => { d.openProduct(sheet.key); setSheet(null) }}>Open details</button>
        </div>
      </Sheet>
      <Sheet pop={!phone} open={!!bk} onClose={() => setBk(null)} title={bk ? `Order qty · ${rowName(bk)}` : ''}>{bk && <Breakdown r={bk} edited={qtyEdits[bk.sku]?.qty} />}</Sheet>
    </>
  )
}

const coverLine = rows => { const { cover, backlog } = groupCover(rows); return `${coverText({ coverDays: cover })} cover${backlog > 0 ? ` · ${backlogText({ backlogDays: backlog })}` : ''}` }

function PhoneList({ items, d, onEdit, mkMonth }) {
  const edits = d.qtyEdits
  const mkH = items.some(it => it.p.rows.some(r => r.marketingPush)) ? 140 : 122
  return (
    <VirtualRows rows={items} rowH={mkH} height={Math.min(620, items.length * mkH + 44)} minWidth={0} cols="1fr" header={[`Products (${items.length})`]} rowKey={it => it.k}
      renderRow={it => {
        const p = it.p
        const qty = sum(p.rows, r => effQty(r, edits))
        return [(
          <div role="button" tabIndex={0} onClick={() => onEdit(p)} onKeyDown={e => { if (e.key === 'Enter') onEdit(p) }} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', padding: '8px 0', width: '100%', whiteSpace: 'normal' }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600, lineHeight: 1.25, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', whiteSpace: 'normal' }}>{p.name}</div>
              <div className="dp-mut" style={{ fontSize: 11.5 }}><SourceChip source={p.source} /> {p.rows.length > 1 ? `${p.rows.length} variants · ` : ''}stock {n0(p.stock)} · {p.planRate > 0 ? coverLine(p.rows) : 'no demand'}</div>
              <div style={{ fontSize: 12 }}>Order <b>{n0(qty)}</b>{p.gapLoss > 0 && <> · <span className="dp-bad">{n0(p.gapDays)} d gap · {inrShort(p.gapLoss)} lost</span></>}</div>
              {p.rows.some(r => r.poSuspect) && <div><PoBadge /></div>}
              {p.rows.some(r => r.marketingPush) && <div><MarketingTag rows={p.rows} month={mkMonth} /></div>}
            </div>
            <StatusPill status={p.status} />
          </div>
        )]
      }} />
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
