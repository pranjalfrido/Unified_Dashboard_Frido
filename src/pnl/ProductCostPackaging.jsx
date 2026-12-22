import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import { Dropdown } from '../components.jsx'
import { monthLabel } from './productCostViews.js'
import { unit, total, fmtDate, fmtQty, signedPct } from './productCostFmt.js'
import { TK, NUM, GAP_COLS } from './pcDefs.jsx'
import { Drawer, GapList } from './pcParts.jsx'
import { useProgressive } from './usePcPage.js'
import { useBreakpoint } from '../responsive/useBreakpoint.js'
import { SecondBar, DeskSkeleton, DeskMessage, DCard, DRow, Seg, KpiTiles, DataHealth, StackBars, DLegend, AttentionCard, ListRow, ProgList, VendorSavings } from './pcDesk.jsx'
import { sc, isDesktopNL } from '../shell/seriesPalette.js'
import { FilterPills } from '../shell/FilterPills.jsx'
import TopRows from '../shell/TopRows.jsx'
import { ReviewBar, SignoffBox, AdjustmentLog } from './pcReviewDesk.jsx'
import { unmappedText, checkWhyText, packagingTiles, componentsText, pkgAttention, PKG_QUICK, typeGroups, movementByType, coverText, covOfMonth, rangeLabelOf, rangeShortOf, prevOf, buGroup, BU_GROUPS } from './packagingViews.js'
import { PkgDetail, SrcPill } from './pkgShared.jsx'
import { usePkgPage, windowText, noBomText } from './pkgPage.js'

// P&L → Product Cost Analysis → Packaging (laptop / desktop ≥ 1024 px), laid out as the Domestic tab (12 Dec restyle) with
// Domestic's own components: KpiTiles → ReviewBar → [Where packaging money goes | Needs attention] → Packaging cost
// explorer (SkuTable pattern, grouped by packaging type) → [Rate movement | Vendor savings] → [Cost by product | Bought vs
// used] → Data health. Display only: every number comes from /api/product-cost (source 'packaging').
const F = (w, s, fam = TK.text) => ({ fontFamily: fam, fontWeight: w, fontSize: s })
const H2 = { margin: 0, fontFamily: TK.display, fontWeight: 700, fontSize: 16, color: TK.ink }
const muted = { fontSize: 12, color: TK.muted }
const mon3 = m => monthLabel(m).split(' ')[0]
const chipTxt = { fontSize: 11.5, fontWeight: 600, color: TK.ink2, background: TK.chip, borderRadius: 999, padding: '2px 8px', whiteSpace: 'nowrap' }
const allLink = { ...F(600, 12), border: 'none', background: 'none', color: TK.green, cursor: 'pointer', padding: 0, alignSelf: 'flex-start', marginTop: 8 }
const btn = { ...F(500, 12.5), border: `1px solid ${TK.line2}`, background: TK.card, borderRadius: 8, padding: '6px 10px', color: TK.ink, cursor: 'pointer' }
const drawerList = 'calc(100vh - 170px)'
const PALETTE = [TK.green, TK.green2, TK.green3, TK.green4, TK.gold, '#b9c7be', '#8aa597']
const qShare = (m, v) => { const t = m.vendors.reduce((a, y) => a + y.qty, 0); return t ? v.qty / t : 0 }
const CoverNote = ({ d }) => { const t = coverText(d); return t ? <div className="pkg-cover" style={{ fontSize: 12, color: TK.amberInk, background: TK.amberBg, borderRadius: 8, padding: '6px 10px' }}>{t}</div> : null }

export default function PackagingView({ range, onEnd, tab, onSub, counts, onInfo }) {
  const p = usePkgPage(range, onEnd)
  const { d, x } = p
  useEffect(() => { if (d?.materials) onInfo?.('packaging', d.materials.length, d.loadedAt) }, [d, onInfo])
  if (p.loading && !d) return <DeskSkeleton tab={tab} onSub={onSub} counts={counts} />
  if (p.error && !d) return <DeskMessage tab={tab} onSub={onSub} counts={counts} text={`Couldn't load the Packaging view: ${p.error}`} error />
  if (!d || !x) return null
  const slicers = {
    list: [
      { label: 'Packaging type', options: d.filters.types, selected: p.f.type, onChange: v => p.setFilter('type', v), selectedText: n => `Type · ${n}` },
      { label: 'Vendor', options: d.filters.vendors, selected: p.f.vendor, onChange: v => p.setFilter('vendor', v) },
    ],
    search: p.f.search, onSearch: v => p.setFilter('search', v), placeholder: 'Search SKU', ariaLabel: 'Packaging SKU or name',
  }
  const cards = d.gapCards || []
  const atStake = cards.filter(c => c.key === 'unmappedPackaging').reduce((a, c) => a + c.value, 0)
  const def = p.gap && GAP_COLS[p.gap.key]
  // Needs attention → the part of the page it is about (the explorer at the end month with a chip, Bought vs used, a check).
  const act = {
    chip: c => { p.setMonth(d.endMonth); p.setChip(c); p.scrollTo('pkg-explorer') },
    bu: g => { p.setBuChip(g); p.scrollTo('pkg-bought-used') },
    noBom: () => { const c = cards.find(y => y.key === 'noBom'); if (c) p.openGap(c); else p.scrollTo('pkg-bought-used') },
    vcheck: () => p.setVcOpen(true),
  }
  const att = pkgAttention(d, x, act)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0, background: TK.bg, color: TK.ink, fontFamily: TK.text, fontSize: 13 }}>
      <SecondBar tab={tab} onSub={onSub} counts={counts} slicers={slicers} onExport={p.exportAll} />
      <div className="page-scroll pc-scroll" style={{ padding: 0, background: TK.bg }}>
        <div className="pkg-page" style={{ padding: '20px 24px 40px', display: 'flex', flexDirection: 'column', gap: 16, width: '100%', boxSizing: 'border-box', minWidth: 0 }}>
          {p.filtered && <div className="pc-filtered" style={{ fontSize: 12, color: TK.muted, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span>Filtered: {[p.f.type.length && `Type: ${p.f.type.join(', ')}`, p.f.vendor.length && `Vendor: ${p.f.vendor.join(', ')}`, p.f.search.trim() && `Search: ${p.f.search.trim()}`].filter(Boolean).join(' · ')}</span>
            <button type="button" onClick={p.clear} style={{ border: 'none', background: 'none', color: TK.green, fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }}>Clear</button>
            <span style={{ color: TK.faint }}>KPI tiles and the spend chart cover all packaging; the lists follow the filters</span>
          </div>}
          <CoverNote d={d} />
          <KpiTiles tiles={packagingTiles(d, { onMoved: () => p.scrollTo('pkg-movement') })} />
          <ReviewBar rv={p.rv} />
          <DRow cols="minmax(0, 2fr) minmax(0, 1fr)" className="pc-row2">
            <WhereMoney d={d} />
            <AttentionCard items={att} note={`${monthLabel(d.endMonth)} · click to filter the explorer`} />
          </DRow>
          <PkgExplorer p={p} />
          <DRow>
            <PkgMovement p={p} />
            <VendorSavings id="pkg-vendors" title="Vendor savings" list={x.multiVendor} skus={Object.fromEntries(x.multiVendor.map(m => [m.sku, { sub: m.type || 'No type', cat: 'Packaging' }]))}
              vendors={x.vendors.map(v => ({ vendor: v.names?.length > 1 ? `${v.vendor} (${v.names.length} spellings)` : v.vendor, spend: v.value, skus: v.skus, lastDate: v.lastBought ? fmtDate(v.lastBought) : null }))}
              rangeLabel={`${rangeShortOf(d)}, ₹ per month (÷ ${d.range.length})`} levels={[['sub', 'Type'], ['sku', 'SKU']]} groupNoun="types" />
          </DRow>
          <DRow>
            <ByProduct p={p} />
            <BoughtUsed p={p} />
          </DRow>
          {!d.gapsHidden && cards.length > 0 && <DataHealth cards={cards} atStake={atStake} onOpen={p.openGap} />}
        </div>
      </div>
      <Drawer open={!!p.sel && !p.rv.open} onClose={() => p.setSel(null)} title={p.sel ? (x.matBy.get(p.sel)?.sku || p.sel) : ''} sub={p.sel ? [x.matBy.get(p.sel)?.type, x.matBy.get(p.sel)?.name].filter(Boolean).join(' · ') || '—' : ''}>
        {p.sel && <PkgDetail k={p.sel} month={p.month || d.endMonth} months={d.range} rv={p.rv} d={d} />}
      </Drawer>
      <Drawer open={!!p.gap} onClose={() => p.setGap(null)} title={p.gap?.title || ''} sub={p.gap ? `${p.gap.count.toLocaleString('en-IN')} items · fix in ${p.gap.fix}` : ''}>
        {p.gap && (!d.gaps ? <div style={{ fontSize: 12.5, color: p.gapsError ? TK.red : TK.muted }}>{p.gapsError ? `Couldn't load: ${p.gapsError}` : 'Loading the list…'}</div>
          : <GapList list={d.gaps[p.gap.key] || []} cols={def[0]} toRow={def[1]} name={p.gap.key} />)}
      </Drawer>
      <Drawer open={p.vcOpen} onClose={() => p.setVcOpen(false)} title="Check: likely a different item or unit" sub={`${x.vendorCheck.length} packaging SKUs bought from 2+ vendors at rates more than 2× apart, not counted in Vendor savings · ${rangeShortOf(d)}`}>
        <ProgList className="pkg-vcheck" items={x.vendorCheck} maxHeight={drawerList} resetKey={x.vendorCheck.length} empty="Every multi-vendor item is like-for-like." render={m => (
          <div key={m.k} style={{ borderBottom: `1px solid ${TK.line}`, padding: '10px 0' }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}><button type="button" onClick={() => { p.setVcOpen(false); p.setSel(m.k) }} style={{ ...F(700, 13), all: 'unset', cursor: 'pointer', fontWeight: 700, color: TK.ink }}>{m.sku}</button>
              <span style={{ ...muted, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{[m.type, m.name].filter(Boolean).join(' · ')}</span>
              <span title="Saving / month if it were counted" style={{ ...NUM, fontSize: 12.5, color: TK.muted }}>{total(m.savingRaw)} / mo not counted</span></div>
            <div style={{ fontSize: 12, color: TK.amberInk, margin: '2px 0 4px' }}>{checkWhyText(m)}</div>
            {m.vendors.map(v => <div key={v.vendor} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 110px 60px 90px', gap: 10, fontSize: 12.5, padding: '2px 0', ...NUM }}>
              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.vendor}</span><span style={{ textAlign: 'right', color: TK.muted }}>{fmtQty(v.qty)} units</span>
              <span style={{ textAlign: 'right', color: TK.muted }}>{Math.round(qShare(m, v) * 100)}%</span><b style={{ textAlign: 'right' }}>{unit(v.rate)}</b></div>)}
          </div>)} />
      </Drawer>
      {p.rv.can && <PkgReviewDrawer p={p} />}
    </div>
  )
}

// ── Where packaging money goes (Domestic's "Where the money goes"): spend by month, by type or by vendor ──
// By type: types used in a BOM (top 5 + other types), "Not in any BOM" (mapped packaging SKUs no product uses, e.g. the
// shipment box) and "Not mapped" (purchase lines with no packaging SKU). By vendor: top 6 vendors of the range + others.
// Each bar = the month's spend (ledger less left-out lines); a month with no purchases is labelled "none".
function WhereMoney({ d }) {
  const [by, setBy] = useState('type')
  const sbm = d.spendByMonth || []
  const field = by === 'type' ? 'byType' : 'byVendor'
  const t = new Map()
  for (const s of sbm) for (const [k, v] of Object.entries(s[field] || {})) t.set(k, (t.get(k) || 0) + v)
  const keys = [...t].sort((a, b) => b[1] - a[1]).slice(0, by === 'type' ? 5 : 6).map(([k]) => k)
  const parts = [...keys.map((k, i) => [k, sc(i, PALETTE[i])]), [by === 'type' ? 'Other types' : 'Other vendors', sc(6, PALETTE[6])], ...(by === 'type' ? [['Not in any BOM', TK.beige], ['Not mapped to a packaging SKU', '#d9d4c7']] : [])]
  const label = m => { const c = covOfMonth(d, m); return `${monthLabel(m)}${c.noData ? ' · none' : c.partial || c.incomplete ? '*' : ''}` }
  const starred = sbm.filter(s => { const c = covOfMonth(d, s.m); return !c.noData && (c.partial || c.incomplete) }).map(s => { const c = covOfMonth(d, s.m); return `${monthLabel(s.m)} ${c.partial ? 'partial' : 'may be incomplete'}` })
  const rows = sbm.map(s => {
    const o = s[field] || {}, named = keys.reduce((a, k) => a + (o[k] || 0), 0), all = Object.values(o).reduce((a, v) => a + v, 0)
    const vals = [...keys.map(k => o[k] || 0), all - named, ...(by === 'type' ? [s.noBom || 0, s.unmapped || 0] : [])]
    return { key: s.m, label: label(s.m), parts: parts.map((pt, i) => [pt[0], Math.max(0, vals[i]), pt[1]]) }
  })
  const short = n => (n.length > 26 ? `${n.slice(0, 25)}…` : n)
  return (
    <DCard id="pkg-money" title="Where packaging money goes"
      note={`Packaging spend by month, ₹ Cr · ${rangeLabelOf(d)} · ledger purchases ex-GST, less left-out lines${by === 'vendor' ? ' · top 6 vendors of the range' : ' · top 5 types'}${starred.length ? ` · * ${starred.join(', ')}` : ''}`}
      action={<Seg value={by} onChange={setBy} options={[['type', 'By type'], ['vendor', 'By vendor']]} />}>
      <DLegend items={parts.filter((pt, i) => rows.some(r => r.parts[i][1] > 0)).map(pt => [short(pt[0]), pt[1]])} />
      <StackBars rows={rows} />
    </DCard>
  )
}

// ── Packaging cost explorer (Domestic's SkuTable pattern): month picker, quick chips, Columns ▾, packaging types that
// open to their packaging SKUs, sticky header + totals row, progressive rows. A SKU row opens the drill-down. ──
const dash = <span style={{ color: TK.muted }}>—</span>
const chgCell = v => (v == null ? dash : <span style={{ color: v > 0.0005 ? TK.red : v < -0.0005 ? TK.good : TK.muted }}>{signedPct(v)}</span>)
function explorerCols(prevL, wide) {
  return [
    { k: 'product', label: 'Packaging SKU', w: wide ? 'minmax(220px, 2.6fr)' : 'minmax(180px, 2.4fr)', def: true, sv: m => String(m.sku).toLowerCase() },
    { k: 'qty', label: 'Qty bought', w: '92px', right: true, def: true, sv: m => m.qty || 0, cell: m => (m.qty ? fmtQty(m.qty) : '—'), gv: g => g.qty, gcell: g => (g.qty ? fmtQty(g.qty) : '—') },
    { k: 'value', label: 'Value bought', w: '100px', right: true, def: true, sv: m => m.value || 0, cell: m => (m.value ? total(m.value) : '—'), gv: g => g.value, gcell: g => (g.value ? total(g.value) : '—') },
    { k: 'rate', label: 'Rate', w: '84px', right: true, def: true, sv: m => m.rate ?? -Infinity, cell: m => <span style={{ fontWeight: 700 }}>{unit(m.rate)}</span>, gv: () => 0, gcell: () => null },
    { k: 'chg', label: `vs ${prevL}`, w: '76px', right: true, def: true, sv: m => m.chg ?? -Infinity, cell: m => chgCell(m.chg), gv: g => g.chg ?? -Infinity, gcell: g => <span title="Weighted by 60-day use">{chgCell(g.chg)}</span> },
    { k: 'src', label: 'Rate source', w: '92px', def: true, sv: m => m.src || '', cell: m => <SrcPill s={m.src} />, gv: () => 0, gcell: () => null },
    { k: 'usedIn', label: 'Used in', w: '86px', right: true, def: true, sv: m => m.usedIn || 0, cell: m => (m.usedIn ? `${m.usedIn.toLocaleString('en-IN')} prod.` : <span style={{ color: TK.amberInk }}>no BOM</span>), gv: g => g.usedIn, gcell: g => `${g.usedIn} of ${g.n}` },
    { k: 'use60', label: 'Used 60d', w: '92px', right: true, def: wide, sv: m => m.use60 || 0, cell: m => (m.use60 ? fmtQty(m.use60) : '—'), gv: g => g.use60, gcell: g => (g.use60 ? fmtQty(g.use60) : '—') },
    { k: 'vendors', label: 'Vendors', w: 'minmax(130px, 1fr)', def: wide, sv: m => (m.vendorsM || [])[0] || '', cell: m => <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'block' }} title={(m.vendorsM || []).join(', ')}>{(m.vendorsM || []).join(', ') || '—'}</span>, gv: g => g.vendors, gcell: g => (g.vendors ? `${g.vendors} vendor${g.vendors === 1 ? '' : 's'}` : '—') },
    { k: 'lastBought', label: 'Last bought', w: '86px', def: true, sv: m => m.lastBought || '', cell: m => fmtDate(m.lastBought), gv: g => g.lastBought || '', gcell: g => fmtDate(g.lastBought) },
    { k: 'rangeValue', label: 'Range total', w: '96px', right: true, def: true, sv: m => m.rangeValue || 0, cell: m => (m.rangeValue ? <span title={`${fmtQty(m.rangeQty)} bought in the range`}>{total(m.rangeValue)}</span> : '—'), gv: g => g.rangeValue, gcell: g => (g.rangeValue ? total(g.rangeValue) : '—') },
  ]
}
const MatRow = memo(function MatRow({ m, depth, visible, grid, picked, onRow, month }) {
  const line = [m.name || (m.inMaster ? null : 'not in master'), m.src === 'ledger' && m.from && m.from < month ? `carried from ${mon3(m.from)}` : null].filter(Boolean).join(' · ')
  return (
    <div role="row" tabIndex={0} onClick={() => onRow(m)} onKeyDown={e => { if (e.key === 'Enter') onRow(m) }} className="pc-skurow"
      style={{ ...grid, paddingLeft: 14 + depth * 22 + (depth ? 22 : 0), minHeight: 50, borderBottom: `1px solid ${TK.line}`, fontSize: 13, cursor: 'pointer', background: picked ? TK.navBg : undefined }}>
      {visible.map(c => (c.k === 'product'
        ? <div key="product" style={{ minWidth: 0 }}><div className="pc-skucode" style={{ fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={m.sku}>{m.sku}</div>
          <div style={{ fontSize: 11.5, color: TK.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={line}>{line || '—'}</div></div>
        : <div key={c.k} style={{ ...(c.right ? { textAlign: 'right', ...NUM } : {}), minWidth: 0 }}>{c.cell(m)}</div>))}
    </div>
  )
})
const TypeRow = memo(function TypeRow({ g, visible, grid, isOpen, onToggle }) {
  return (
    <div role="row" tabIndex={0} aria-expanded={isOpen} onClick={() => onToggle(g.key)} onKeyDown={e => { if (e.key === 'Enter') onToggle(g.key) }} className="pc-grouprow pc-group-sub"
      style={{ ...grid, paddingLeft: 14, minHeight: 50, borderBottom: `1px solid ${TK.line}`, fontSize: 13, cursor: 'pointer' }}>
      {visible.map(c => (c.k === 'product'
        ? <div key="product" style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          <span aria-hidden="true" style={{ width: 14, flex: 'none', color: TK.muted, fontSize: 11, transform: isOpen ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }}>▶</span>
          <div style={{ minWidth: 0 }}><div style={{ fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{g.type}</div>
            <div style={{ fontSize: 11.5, color: TK.muted, ...NUM }}>{g.n.toLocaleString('en-IN')} packaging SKU{g.n === 1 ? '' : 's'}</div></div></div>
        : <div key={c.k} style={{ ...(c.right ? { textAlign: 'right', ...NUM } : {}), minWidth: 0 }}>{c.gcell(g)}</div>))}
    </div>
  )
})
function PkgExplorer({ p }) {
  const { d, x, month } = p
  const prevL = mon3(prevOf(month))
  const wide = useBreakpoint().width >= 1680
  const cols = useMemo(() => explorerCols(prevL, wide), [prevL, wide])
  const storeKey = 'pc.cols.packaging'
  const [shown, setShown] = useState(() => { try { const v = JSON.parse(localStorage.getItem(storeKey) || 'null'); if (Array.isArray(v)) return v } catch { /* */ } return null })
  const visible = useMemo(() => cols.filter(c => c.k === 'product' || (shown ? shown.includes(c.k) : c.def)), [cols, shown])
  const [view, setView] = useState('type')
  const [open, setOpen] = useState(() => new Set())
  const [sort, setSort] = useState({ k: 'value', dir: 'desc' })
  const [colsOpen, setColsOpen] = useState(false)
  const toggleCol = k => { const cur = shown || cols.filter(c => c.def).map(c => c.k); const next = cur.includes(k) ? cur.filter(y => y !== k) : [...cur, k]; setShown(next); try { localStorage.setItem(storeKey, JSON.stringify(next)) } catch { /* */ } }
  const rows = x.explorer
  const tree = useMemo(() => {
    const col = cols.find(c => c.k === sort.k) || cols[2]
    const dir = sort.dir === 'asc' ? 1 : -1
    const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0) * dir
    const skuSort = list => [...list].sort((a, b) => cmp(col.sv(a), col.sv(b)) || String(a.sku).localeCompare(String(b.sku)))
    if (view === 'sku') return skuSort(rows).map(m => ({ type: 'sku', key: m.k, m }))
    return typeGroups(rows).map(g => ({ ...g, rangeValue: g.items.reduce((a, m) => a + (m.rangeValue || 0), 0) }))
      .sort((a, b) => (col.k === 'product' ? cmp(a.type.toLowerCase(), b.type.toLowerCase()) : cmp(col.gv(a), col.gv(b))))
      .map(g => ({ type: 'group', key: g.key, g, children: skuSort(g.items) }))
  }, [rows, view, sort, cols])
  const toggle = useCallback(key => setOpen(o => { const s = new Set(o); if (s.has(key)) s.delete(key); else s.add(key); return s }), [])
  const setSel = p.setSel
  const onRow = useCallback(m => setSel(m.k), [setSel])
  const flat = useMemo(() => { const out = []; for (const n of tree) { out.push([n, 0]); if (n.type === 'group' && open.has(n.key)) for (const m of n.children) out.push([{ type: 'sku', key: m.k, m }, 1]) } return out }, [tree, open])
  const [shownN, onBoxScroll] = useProgressive(flat.length, `${view}|${p.chip}|${sort.k}|${sort.dir}|${month}|${rows.length}`)
  const grid = useMemo(() => ({ display: 'grid', gridTemplateColumns: visible.map(c => c.w).join(' '), columnGap: 12, alignItems: 'center', padding: '0 14px' }), [visible])
  const minW = visible.reduce((a, c) => a + (parseInt(c.w.replace(/^minmax\(/, ''), 10) || 0), 0) + 12 * (visible.length - 1) + 28
  const totals = rows.reduce((a, m) => ({ qty: a.qty + (m.qty || 0), value: a.value + (m.value || 0), use60: a.use60 + (m.use60 || 0), rangeValue: a.rangeValue + (m.rangeValue || 0) }), { qty: 0, value: 0, use60: 0, rangeValue: 0 })
  const allKeys = tree.filter(n => n.type === 'group').map(n => n.key)
  const anyOpen = allKeys.some(k => open.has(k))
  const quick = PKG_QUICK.filter(([k]) => k === 'all' || k === p.chip || x.chipCounts[k] > 0)
  const c = covOfMonth(d, month)
  const sortLabel = { value: 'value bought', qty: 'quantity', rate: 'rate', chg: `change vs ${prevL}`, usedIn: 'products using it', use60: '60-day use', product: 'SKU code', rangeValue: 'range total', lastBought: 'last bought', src: 'rate source', vendors: 'vendor' }[sort.k]
  return (
    <DCard id="pkg-explorer"
      title={<div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}><h2 style={H2}>Packaging cost explorer</h2><span className="pc-sku-count" style={{ ...NUM, fontSize: 13, fontWeight: 600, color: TK.muted }}>{rows.length.toLocaleString('en-IN')} packaging SKUs{view === 'type' ? ` · ${tree.length} types` : ''}</span></div>}
      note={p.monthLoading ? `Loading ${monthLabel(month)}…` : p.monthError ? `Couldn't load ${monthLabel(month)}: ${p.monthError}` : `Bought and costed in ${monthLabel(month)}${c.noData ? ' (no packaging purchases)' : c.partial ? ' (partial month)' : c.incomplete ? ' (may be incomplete)' : ''} · rate vs ${prevL} · Range total = ${rangeShortOf(d)} · sorted by ${sortLabel} · click a ${view === 'sku' ? 'row' : 'type to open it, a SKU'} for its lines, rate history and products`}
      action={<div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <Seg value={view} onChange={v => { setView(v); setOpen(new Set()) }} options={[['type', 'Type'], ['sku', 'SKU']]} />
        {view !== 'sku' && <button type="button" onClick={() => setOpen(anyOpen ? new Set() : new Set(allKeys))} style={{ ...F(600, 12), border: 'none', background: 'none', color: TK.green, cursor: 'pointer', padding: '0 4px', whiteSpace: 'nowrap' }}>{anyOpen ? 'Collapse all' : 'Expand all'}</button>}
        <Dropdown value={month} onChange={v => p.setMonth(v)} options={p.monthOptions} style={{ fontSize: 12.5, padding: '6px 10px', borderRadius: 8, minHeight: 32, border: `1px solid ${TK.line2}`, color: TK.ink }} />
        <div style={{ position: 'relative' }}>
          <button type="button" onClick={() => setColsOpen(o => !o)} style={btn}>Columns ▾</button>
          {colsOpen && <div onMouseLeave={() => setColsOpen(false)} style={{ position: 'absolute', right: 0, top: '100%', marginTop: 4, zIndex: 50, background: TK.card, border: `1px solid ${TK.line}`, borderRadius: 10, boxShadow: '0 6px 20px rgba(0,0,0,.10)', padding: 8, minWidth: 210 }}>
            {cols.filter(cc => cc.k !== 'product').map(cc => <label key={cc.k} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12.5, padding: '4px', cursor: 'pointer', color: TK.ink }}><input type="checkbox" checked={visible.some(v => v.k === cc.k)} onChange={() => toggleCol(cc.k)} />{cc.label}</label>)}
          </div>}
        </div>
      </div>}>
      {isDesktopNL()
        ? <div style={{ margin: '14px 0' }}><FilterPills label="Quick filter" options={quick.map(([k, l]) => ({ id: k, label: l, count: (x.chipCounts[k] ?? 0).toLocaleString('en-IN') }))} value={p.chip} onChange={p.setChip} /></div>
        : (
      <div style={{ display: 'flex', gap: 8, margin: '14px 0', flexWrap: 'wrap' }}>
        {quick.map(([k, l]) => { const on = p.chip === k; return (
          <button key={k} type="button" aria-pressed={on} onClick={() => p.setChip(k)} style={{ ...F(600, 12.5), borderRadius: 999, padding: '6px 12px', cursor: 'pointer', whiteSpace: 'nowrap', background: on ? TK.green : TK.card, color: on ? '#fff' : TK.ink, border: `1px solid ${on ? TK.green : TK.line2}` }}>
            {l} <span style={{ ...NUM, opacity: 0.7, marginLeft: 3 }}>{(x.chipCounts[k] ?? 0).toLocaleString('en-IN')}</span></button>) })}
      </div>
        )}
      <div className="pc-skus-box" onScroll={onBoxScroll} style={{ overflow: 'auto', maxHeight: 560, border: `1px solid ${TK.line}`, borderRadius: 10 }}>
        <div style={{ minWidth: minW }}>
          <div role="row" style={{ ...grid, position: 'sticky', top: 0, zIndex: 1, background: TK.head, height: 38, borderBottom: `1px solid ${TK.line2}` }}>
            {visible.map(cc => <button key={cc.k} type="button" onClick={() => setSort(s => ({ k: cc.k, dir: s.k === cc.k && s.dir === 'desc' ? 'asc' : 'desc' }))}
              style={{ all: 'unset', display: 'block', minWidth: 0, cursor: 'pointer', textAlign: cc.right ? 'right' : 'left', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 11.5, fontWeight: 600, letterSpacing: '.03em', textTransform: 'uppercase', color: sort.k === cc.k ? TK.ink : TK.muted }}>
              {cc.label}{sort.k === cc.k ? (sort.dir === 'desc' ? ' ▾' : ' ▴') : ''}</button>)}
          </div>
          <div role="row" className="pc-total-row" style={{ ...grid, position: 'sticky', top: 38, zIndex: 1, background: TK.card, minHeight: 36, borderBottom: `1px solid ${TK.line2}`, fontSize: 13, fontWeight: 700 }}>
            {visible.map(cc => <div key={cc.k} style={{ ...(cc.right ? { textAlign: 'right', ...NUM } : {}), minWidth: 0, whiteSpace: 'nowrap' }}>{cc.k === 'product' ? <>Total <span style={{ fontWeight: 500, color: TK.muted }}>· {rows.length.toLocaleString('en-IN')} shown</span></> : ['qty', 'value', 'use60', 'rangeValue'].includes(cc.k) ? (totals[cc.k] ? (cc.k === 'value' || cc.k === 'rangeValue' ? total(totals[cc.k]) : fmtQty(totals[cc.k])) : '—') : null}</div>)}
          </div>
          {flat.slice(0, shownN).map(([n, depth]) => (n.type === 'sku'
            ? <MatRow key={`${n.key}-${depth}`} m={n.m} depth={depth} visible={visible} grid={grid} picked={p.sel === n.m.k} onRow={onRow} month={month} />
            : <TypeRow key={n.key} g={n.g} visible={visible} grid={grid} isOpen={open.has(n.key)} onToggle={toggle} />))}
          {!tree.length && <div style={{ padding: 16, color: TK.muted }}>{p.monthLoading ? 'Loading…' : 'No packaging SKUs match.'}</div>}
        </div>
      </div>
      {unmappedText(d, month) && <div className="pkg-unmapped" style={{ marginTop: 12, fontSize: 12.5, color: TK.amberInk }}>{unmappedText(d, month)}{d.gapsHidden ? '' : <> — <button type="button" onClick={() => p.scrollTo('pc-gaps')} style={{ ...F(600, 12.5), border: 'none', background: 'none', color: TK.green, cursor: 'pointer', padding: 0 }}>see Data health</button></>}</div>}
      <div style={{ marginTop: 12, fontSize: 12, color: TK.muted }}>Rate source: <b style={{ color: TK.green }}>Ledger</b> = Tally weighted rate (carried forward when not bought) · <b style={{ color: TK.amberInk }}>Master</b> = Packaging SKU Master cost · Used 60d = BOM qty × units sold in the last 60 days · type rows: change weighted by 60-day use</div>
    </DCard>
  )
}

// ── Rate movement (Domestic's Cost movement): Type · SKU, Increases / Decreases, end month vs the month before ──
function PkgMovement({ p }) {
  const { d, x } = p
  const [dir, setDir] = useState('up')
  const [level, setLevel] = useState('type')
  const [drawer, setDrawer] = useState(null) // null | { all: true } | { group }
  const byType = useMemo(() => movementByType(x.materials), [x.materials])
  const skus = useMemo(() => { const mv = x.materials.filter(m => m.chg != null && Math.abs(m.chg) > 0.0005).map(m => ({ ...m, impact: m.rate != null && m.prevRate != null ? Math.round((m.rate - m.prevRate) * (m.useMonth || 0)) : 0 })); return { up: mv.filter(m => m.chg > 0).sort((a, b) => b.chg - a.chg), down: mv.filter(m => m.chg < 0).sort((a, b) => a.chg - b.chg) } }, [x.materials])
  const list = level === 'type' ? byType[dir] : skus[dir]
  const cmp = `${monthLabel(d.endMonth)} vs ${monthLabel(prevOf(d.endMonth))}`
  const imp = v => (v ? `${v > 0 ? '+' : '−'}${total(Math.abs(v))} / month` : 'not used')
  const skuLine = m => <ListRow key={m.k} title={m.sku} titleAttr={`${m.sku} · ${m.name || ''}`} sub={`${m.type || '—'} · ${unit(m.prevRate)} → ${unit(m.rate)}`} onClick={() => { setDrawer(null); p.setSel(m.k) }}
    mid={<span style={chipTxt} title="Rate change × units used a month (BOM × 60-day sales ÷ 2)">{imp(m.impact ?? Math.round((m.rate - m.prevRate) * (m.useMonth || 0)))}</span>} value={signedPct(m.chg)} valueColor={m.chg > 0 ? TK.red : TK.good} />
  const typeLine = g => <ListRow key={g.key} title={g.type} sub={`${g.n.toLocaleString('en-IN')} packaging SKU${g.n === 1 ? '' : 's'} moved`} onClick={() => setDrawer({ group: g })}
    mid={<span style={chipTxt}>{imp(g.impact)}</span>} value={signedPct(g.chg)} valueColor={g.chg > 0 ? TK.red : TK.good} />
  const line = level === 'type' ? typeLine : skuLine
  const noun = level === 'type' ? 'types' : 'packaging SKUs'
  const c = covOfMonth(d, d.endMonth)
  const g = drawer?.group
  return (
    <>
      <DCard id="pkg-movement" title="Rate movement" note={`${cmp} · rate per packaging SKU${level === 'type' ? ', types weighted by 60-day use' : ''} · ₹ / month = change × units used a month`}
        action={<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><Seg value={level} onChange={setLevel} options={[['type', 'Type'], ['sku', 'SKU']]} /><Seg value={dir} onChange={setDir} options={[['up', 'Increases'], ['down', 'Decreases']]} /></div>}>
        {c.partial || c.noData ? <div style={{ ...muted, marginTop: 10 }}>Not compared: {monthLabel(d.endMonth)} is {c.noData ? 'a month with no packaging purchases' : 'a partial month'}.</div> : <>
          <ProgList className="pc-list pc-moves" items={list} render={line} resetKey={`${level}|${dir}|${list.length}`} empty={`No ${dir === 'up' ? 'increases' : 'decreases'} this month.`} />
          {list.length > 0 && <button type="button" onClick={() => setDrawer({ all: true })} style={allLink}>Show all {list.length.toLocaleString('en-IN')} {noun}</button>}
        </>}
      </DCard>
      <Drawer open={!!drawer} onClose={() => setDrawer(null)} title={g ? g.type : `Rate ${dir === 'up' ? 'increases' : 'decreases'} · by ${level === 'type' ? 'type' : 'packaging SKU'}`}
        sub={g ? `${g.n} packaging SKUs · ${signedPct(g.chg)} · ${cmp}` : `${cmp} · ${list.length.toLocaleString('en-IN')} ${noun}`}>
        {g ? <ProgList className="pc-list-all" items={[...g.items].sort((a, b) => Math.abs(b.chg) - Math.abs(a.chg))} render={skuLine} maxHeight={drawerList} resetKey={g.key} />
          : drawer && <ProgList className="pc-list-all" items={list} render={line} maxHeight={drawerList} resetKey={`${level}|${dir}`} />}
      </Drawer>
    </>
  )
}

// ── Packaging cost by product (end month): Sub-category · SKU rows (Domestic's list rows); a row opens its BOM ──
function ByProduct({ p }) {
  const { d, x } = p
  const [open, setOpen] = useState(null)
  const sub = p.view === 'sub'
  const rows = sub ? x.subRows : [...x.products].sort((a, b) => b.u60 - a.u60)
  const over = x.products.filter(r => r.share != null && r.share > 0.3).length
  const pc = v => (v == null ? '—' : `${(v * 100).toFixed(1)}%`)
  const line = r => <ListRow key={sub ? r.k : r.key} title={sub ? r.sub : r.k} titleAttr={sub ? `${r.sub} · ${r.cat || ''}` : `${r.k} · ${[r.sub, r.cat].filter(Boolean).join(' · ')}`}
    sub={sub ? `${r.n} SKU${r.n === 1 ? '' : 's'} · ${r.cat || '—'} · ${fmtQty(r.u60)} sold 60d${r.flagged ? ` · ${r.flagged} > 30%` : ''}` : `${[r.sub, r.cat].filter(Boolean).join(' · ') || '—'} · ${fmtQty(r.u60)} sold 60d`}
    onClick={() => setOpen(r)} mid={<span style={{ ...NUM, fontSize: 12.5, width: 64, textAlign: 'right', whiteSpace: 'nowrap', color: r.share > 0.3 ? TK.red : TK.ink2, fontWeight: r.share > 0.3 ? 700 : 500 }} title="Packaging % of goods">{pc(r.share)}{r.share > 0.3 ? ' ⚑' : ''}</span>} value={unit(r.pack)} />
  return (
    <>
      <DCard id="pkg-products" title="Packaging cost by product" note={`${monthLabel(d.endMonth)} packaging ₹ / unit (as Overall / Domestic / Import) · % of goods · ${over} SKUs over 30% · weighted by units sold in the last 60 days`}
        action={<Seg value={p.view} onChange={p.setView} options={[['sub', 'Sub-category'], ['sku', 'SKU']]} />}>
        {isDesktopNL() ? (rows.length ? <div style={{ marginTop: 8 }}><TopRows key={p.view} items={rows} render={line} topN={10} title={`Packaging cost by ${sub ? 'sub-category' : 'SKU'}`} sub={`${monthLabel(d.endMonth)} · packaging ₹ / unit · % of goods · sorted as in the card`} noun={sub ? 'sub-categories' : 'SKUs'} fileName={sub ? 'packaging_by_subcategory' : 'packaging_by_sku'} rowKey={r => (sub ? r.k : r.key)} onRowClick={r => setOpen(r)} columns={[
          { key: 'name', label: sub ? 'Sub-category' : 'SKU', value: r => (sub ? r.sub : r.k), render: r => (sub ? r.sub : r.k) },
          ...(sub ? [] : [{ key: 'sub', label: 'Sub-category', value: r => r.sub || '', render: r => r.sub || '—' }]),
          { key: 'cat', label: 'Category', value: r => r.cat || '', render: r => r.cat || '—' },
          ...(sub ? [{ key: 'n', label: 'SKUs', num: true, value: r => r.n }] : []),
          { key: 'u60', label: 'Sold 60d', num: true, value: r => r.u60, render: r => fmtQty(r.u60), text: r => fmtQty(r.u60) },
          { key: 'share', label: '% of goods', num: true, value: r => r.share, render: r => pc(r.share), text: r => pc(r.share) },
          { key: 'pack', label: 'Packaging / unit', num: true, value: r => r.pack, render: r => unit(r.pack), text: r => unit(r.pack) },
        ]} /></div> : <div style={{ fontSize: 12.5, color: TK.muted, paddingTop: 10 }}>No product with a packaging BOM matches.</div>)
          : <ProgList className="pc-list pkg-products" items={rows} render={line} resetKey={`${p.view}|${rows.length}`} empty="No product with a packaging BOM matches." />}
      </DCard>
      <Drawer open={!!open} onClose={() => setOpen(null)} title={open ? (sub ? open.sub : open.k) : ''} sub={open ? [open.cat, sub ? `${open.n} SKUs` : open.sub].filter(Boolean).join(' · ') : ''}>
        {open && <Components set={open.set != null ? d.bomSets[open.set] : null} matBy={x.matBy} row={open} onPick={k => { setOpen(null); p.setSel(k) }} />}
      </Drawer>
    </>
  )
}

// ── Bought vs used: its own 60 days to the last ledger date; chips Over / Under / Not used / Not bought ──
function BoughtUsed({ p }) {
  const { d, x } = p
  const counts = Object.fromEntries(BU_GROUPS.map(g => [g, x.boughtUsed.filter(r => buGroup(r) === g).length]))
  const list = p.buChip === 'all' ? x.boughtUsed : x.boughtUsed.filter(r => buGroup(r) === p.buChip)
  const line = r => <ListRow key={r.k} title={r.sku} titleAttr={`${r.sku} · ${r.name || ''}`} sub={`${r.name || r.type || '—'} · used ${fmtQty(r.used)} · bought ${fmtQty(r.bought)}`} onClick={() => p.setSel(r.k)}
    mid={<span style={chipTxt}>{buGroup(r)}</span>} value={r.pct == null ? `${r.diff > 0 ? '+' : ''}${fmtQty(r.diff)}` : `${r.pct > 0 ? '+' : ''}${(r.pct * 100).toFixed(0)}%`} valueColor={r.diff < 0 ? TK.red : TK.ink} />
  const chip = (k, l, n) => { const on = p.buChip === k; return <button key={k} type="button" aria-pressed={on} onClick={() => p.setBuChip(k)} style={{ ...F(600, 12), borderRadius: 999, padding: '5px 10px', cursor: 'pointer', whiteSpace: 'nowrap', background: on ? TK.green : TK.card, color: on ? '#fff' : TK.ink, border: `1px solid ${on ? TK.green : TK.line2}` }}>{l} <span style={{ ...NUM, opacity: 0.7 }}>{n}</span></button> }
  return (
    <DCard id="pkg-bought-used" title="Bought vs used" note={windowText(d)}>
      <div className="pkg-nobom" style={{ fontSize: 12, color: TK.amberInk, background: TK.amberBg, borderRadius: 8, padding: '6px 10px', marginTop: 8 }}>{noBomText(d)} Packaging bought per pack (e.g. a label roll) is compared in the BOM's own unit.</div>
      {d.window?.salesLoaded !== false && <>
        {isDesktopNL() ? <div style={{ marginTop: 10 }}><FilterPills label="Group" options={[['all', 'All', { count: x.boughtUsed.length }], ...BU_GROUPS.map(g => [g, g.replace('-bought', ''), { count: counts[g] }])]} value={p.buChip} onChange={p.setBuChip} /></div> : <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>{chip('all', 'All', x.boughtUsed.length)}{BU_GROUPS.map(g => chip(g, g.replace('-bought', ''), counts[g]))}</div>}
        <ProgList className="pc-list pkg-bu" items={list} render={line} resetKey={`${p.buChip}|${list.length}`} empty="Nothing in this group." />
      </>}
    </DCard>
  )
}

function Components({ set, matBy, row, onPick }) {
  if (!set) return <div style={muted}>The SKUs in this sub-category use {row.sets} different packaging BOMs: switch to the SKU view to see each one.</div>
  return (
    <div style={{ display: 'grid', gap: 6, fontSize: 13 }}>
      <div style={muted}>Packaging ₹ / unit {unit(row.pack)} · {componentsText(set, matBy)}</div>
      {set.map(([k, q]) => { const m = matBy.get(k); return (
        <button key={k} type="button" onClick={() => onPick(k)} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, border: `1px solid ${TK.line}`, borderRadius: 10, padding: '8px 10px', background: TK.card, cursor: 'pointer', textAlign: 'left', fontFamily: TK.text, color: TK.ink }}>
          <span><b>{m?.sku || k}</b><div style={muted}>{m?.name || m?.type || '—'}</div></span>
          <span style={{ ...NUM, textAlign: 'right' }}>×{q} @ {unit(m?.rate)}<div style={muted}>= {unit(m?.rate != null ? m.rate * q : null)}</div></span>
        </button>) })}
    </div>
  )
}

// ── Review drawer: packaging-SKU queue → one SKU (PkgDetail with the review block) → Approve & next ──
const TABS = [['open', 'To review'], ['info', 'Also flagged'], ['approved', 'Approved'], ['all', 'All'], ['log', 'Adjustment log']]
const inTab = (it, t) => t === 'all' || (t === 'approved' ? it.status === 'approved' : it.status === 'open' && (t === 'info' ? it.tier === 'info' : it.tier !== 'info'))
function PkgReviewDrawer({ p }) {
  const { rv, d } = p
  const [sel, setSel] = useState(null)
  const [q, setQ] = useState('')
  const [err, setErr] = useState(null)
  const tab = typeof rv.open === 'string' ? rv.open : 'open'
  const data = rv.data, counts = data?.counts || rv.summary?.counts || {}
  const list = useMemo(() => { const s = q.trim().toLowerCase(); return (rv.items || []).filter(it => inTab(it, tab)).filter(it => !s || `${it.sku} ${it.name || ''} ${it.type || ''}`.toLowerCase().includes(s)) }, [rv.items, tab, q])
  const th = { textAlign: 'left', fontSize: 12, fontWeight: 700, color: TK.muted, padding: '6px 8px', borderBottom: `1px solid ${TK.line}`, position: 'sticky', top: 0, background: TK.card }
  const td = { fontSize: 12.5, padding: '8px', borderBottom: `1px solid ${TK.line}`, verticalAlign: 'top' }
  const btn = (k = 'ghost') => ({ fontSize: 12.5, fontWeight: 600, minHeight: 30, padding: '0 12px', borderRadius: 8, cursor: 'pointer', border: k === 'primary' ? 'none' : `1px solid ${TK.line2}`, background: k === 'primary' ? TK.green : TK.card, color: k === 'primary' ? '#fff' : TK.ink })
  return (
    <Drawer open={!!rv.open} onClose={() => { rv.setOpen(false); setSel(null) }} title={sel ? (rv.itemOf(sel)?.sku || sel) : `Packaging review · ${monthLabel(rv.month)}`}
      sub={sel ? [rv.itemOf(sel)?.type, rv.itemOf(sel)?.name].filter(Boolean).join(' · ') : `${counts.open ?? 0} to review · ${counts.info ?? 0} also flagged · ${counts.approved ?? 0} approved`} width="62%">
      {sel ? (
        <div style={{ display: 'grid', gap: 12 }}>
          <button type="button" onClick={() => setSel(null)} style={{ ...btn(), justifySelf: 'start' }}>‹ Back to the list</button>
          <PkgDetail k={sel} month={rv.month} months={d.range} rv={rv} d={d} onNext={it => setSel(it ? it.k : null)} />
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          <div role="tablist" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {TABS.map(([id, l]) => { const n = id === 'open' ? counts.open : id === 'info' ? counts.info : id === 'approved' ? counts.approved : id === 'all' ? counts.total : (data?.adjustments || []).filter(a => a.active).length
              return <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => { rv.setOpen(id); setSel(null) }} style={{ fontSize: 12.5, fontWeight: tab === id ? 700 : 500, minHeight: 30, padding: '0 12px', borderRadius: 999, cursor: 'pointer', border: `1px solid ${tab === id ? TK.green : TK.line2}`, background: tab === id ? TK.green : TK.card, color: tab === id ? '#fff' : TK.ink }}>{l}{n != null ? ` · ${n}` : ''}</button> })}
          </div>
          {rv.loading && <div style={muted}>Loading the review list…</div>}
          {rv.error && <div style={{ fontSize: 12.5, color: TK.red }}>Couldn't load the review list: {rv.error}</div>}
          {err && <div style={{ fontSize: 12.5, color: TK.red }}>{err}</div>}
          {data && tab !== 'log' && <>
            <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search packaging SKU or name" style={{ border: `1px solid ${TK.line2}`, borderRadius: 8, padding: '6px 10px', fontSize: 12.5, width: 260, fontFamily: TK.text }} />
            {!list.length ? <div style={{ fontSize: 13, color: TK.muted }}>{tab === 'open' ? '✓ Nothing left to review for packaging this month.' : 'Nothing here.'}</div> : (
              <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                <thead><tr><th style={th}>Packaging SKU</th><th style={th}>Why it's here</th><th style={{ ...th, textAlign: 'right' }}>Rate</th><th style={th}>Status</th><th style={th} /></tr></thead>
                <tbody>{list.map(it => (
                  <tr key={it.k} style={{ cursor: 'pointer' }} onClick={() => setSel(it.k)}>
                    <td style={td}><b>{it.sku}</b><div style={muted}>{[it.type, it.name].filter(Boolean).join(' · ')}{it.usedIn ? ` · ${it.usedIn} products` : ''}</div></td>
                    <td style={{ ...td, maxWidth: 380 }}>{it.reasons.slice(0, 3).map((r, i) => <div key={i} style={{ color: r.code === 'health' || r.code === 'changed' ? TK.red : TK.ink }}>{r.text}</div>)}{it.reasons.length > 3 && <div style={muted}>+{it.reasons.length - 3} more</div>}{!it.reasons.length && <span style={muted}>Adjusted</span>}</td>
                    <td style={{ ...td, ...NUM, textAlign: 'right', whiteSpace: 'nowrap' }}>{unit(it.rate)}{it.chg != null && <div style={muted}>{signedPct(it.chg)} vs prev</div>}</td>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>{it.status === 'approved' ? <span style={{ color: TK.good, fontWeight: 600 }}>✓ {String(it.approvedBy || '').split('@')[0]} · {fmtDate(String(it.approvedAt || '').slice(0, 10))}</span> : <span style={{ color: it.tier === 'info' ? TK.muted : TK.amberInk, fontWeight: 600 }}>{it.tier === 'info' ? 'Also flagged' : 'To review'}</span>}{it.adjusted && <div style={{ fontSize: 12, color: TK.amberInk }}>✎ adjusted</div>}</td>
                    <td style={td} onClick={e => e.stopPropagation()}>{it.status === 'open' && <button type="button" disabled={rv.busy} onClick={() => rv.approve([it.k]).catch(e => setErr(e.message))} style={btn()}>✓ Approve</button>}</td>
                  </tr>))}</tbody>
              </table>)}
          </>}
          {data && tab === 'log' && <AdjustmentLog rv={rv} list={data.adjustments || []} />}
          {data && <div style={{ borderTop: `1px solid ${TK.line}`, paddingTop: 12, display: 'grid', gap: 8 }}>
            <span style={muted}>The month's sign-off is the same on every tab: {rv.summary?.signoffCounts?.open ?? 0} items open, {rv.summary?.signoffCounts?.pkgOpen ?? 0} of them packaging. Packaging "to review" items count until the month is signed off.</span>
            <div><SignoffBox rv={rv} /></div>
          </div>}
        </div>
      )}
    </Drawer>
  )
}
