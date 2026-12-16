import { useEffect, useMemo, useState } from 'react'
import MasterTrendCard from '../responsive/MasterTrendCard.jsx'
import CompactRankRow from '../responsive/CompactRankRow.jsx'
import FullScreenList from '../responsive/FullScreenList.jsx'
import BottomSheet from '../responsive/BottomSheet.jsx'
import FilterSheet from '../responsive/FilterSheet.jsx'
import InfoStrip from '../responsive/InfoStrip.jsx'
import SegmentToggle from '../responsive/SegmentToggle.jsx'
import FilteredStrip from '../responsive/FilteredStrip.jsx'
import Skeleton from '../responsive/Skeleton.jsx'
import { Card } from '../responsive/CardKit.jsx'
import { rankItems } from '../responsive/rankSort.js'
import { groupSumTrend } from '../responsive/trend.js'
import { monthLabel, addMonths, whereOf, asList, groupTree, movementAll, movementBySub, savingsBySub, sourceOf, valueBought, units60, grossProfit60 } from './productCostViews.js'
import { unit, total, pctTxt, signedPct, fmtDate, fmtQty } from './productCostFmt.js'
import { usePcPage } from './usePcPage.js'
import { usePcSources } from './pcAccess.js'
import { useCostSummary, useImportSummary } from './pcSummary.js'
import { ShipmentDetail } from './ProductCostDetail.jsx'
import { QUICK, PREVIEW_INFO } from './pcDefs.jsx'
import { Chip, Row, Tile, SectionHead, ShowAll, BuildUp, Codes } from './pcPhoneKit.jsx'
import { CostRow, SkuPath, SkuPhoneDetail } from './pcPhoneSku.jsx'
import { SignoffBox, AdjustmentLog } from './pcReviewDesk.jsx'
import { M, AMBER, AMBER_BG, AMBER_INK, GOOD, GOOD_BG, BAD, BAD_BG, NUMS, nSkus, signedTotal, pctColor, itemOfGroup, itemOfSku, buildUpOf } from './pcPhoneData.js'
import { PkgDetail } from './pkgShared.jsx'
import { usePkgPage } from './pkgPage.js'
import { packagingTiles, pkgAttention, rangeShortOf, checkWhyText } from './packagingViews.js'
import { PCard, PRow, PkgReviewRow, MaterialsSection, MovementSection, ProductsSection, ComponentsBody, BoughtUsedSection } from './pcPhonePkg.jsx'

// P&L → Product Cost Analysis on phones and tablets (< 1024 px): docs/PRODUCT_COST_MOBILE_PROMPT.md, mockups
// docs/product-cost/mockup/mobile-1…4, MOBILE_DESIGN_SYSTEM.md. The green header (App.jsx) carries "Product Cost ▾", the
// month pill, the filter icon, ⋯, the source chips and the "Filtered:" strip; tablets (769–1023 px) keep the laptop top
// bar, so the source toggle / filter button / strip sit in a bar at the top of the page. Top to bottom: Preview strip,
// MasterTrendCard, Needs attention, SKU cost, Cost movement, Vendor savings (Import: Shipments + Duty by sub-category),
// Data health. Display only: KPIs and Needs attention come from pcSummary.js (the laptop's own computation); list figures
// from the same helpers as the laptop table (groupTree / groupStats, movementBySub, savingsBySub).
const TOP_SKU = 7, TOP_ATT = 4, TOP_MOVE = 4, TOP_SAVE = 3, TOP_SHIP = 4, TOP_DUTY = 6
const PC_SOURCES = [{ id: 'overall', label: 'Overall' }, { id: 'domestic', label: 'Domestic' }, { id: 'import', label: 'Import' }, { id: 'inhouse', label: 'In-house' }, { id: 'packaging', label: 'Packaging' }]
const SRC_OPTS = [{ id: 'D', label: 'Dom' }, { id: 'I', label: 'Imp' }, { id: 'DI', label: 'Dom, Imp' }, { id: 'carried', label: 'Carried' }]
const CHIPS = [['all', 'All'], ['over50', 'COGS > 50%'], ['rising', 'Rising'], ['nobom', 'No BOM']]
const FAINT = '#9aa29e'
const TONE_DOT = { red: BAD, green: M.up, amber: AMBER }
const scrollToId = id => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
const mon3 = m => monthLabel(m).split(' ')[0]
const fullFooter = { background: M.green, color: '#fff', padding: '10px 14px calc(10px + var(--safe-bottom))' }

// Gap list → full-screen list rows: name, a grey line, the ₹ (or count) that ranks it.
const GAP_VAL = {
  unmappedDomestic: x => x.value, unmappedPackaging: x => x.value, unmappedImport: x => x.value, soldNoCost: x => x.revenue60, noBom: x => x.revenue60,
  pkgNotInMaster: x => x.spend, rateOutliers: x => x.rate * x.qty, stockistExcluded: x => x.value, unallocated: x => x.value, flagged: x => x.value,
  partial: x => x.value - x.linked, zeroDuty: x => x.goods, pending: x => x.goods, pkgNoCost: () => 0, multiSku: () => 0,
  productAsPackaging: x => x.value, packagingAsProduct: x => x.value, pkgOddRate: x => x.rate * x.qty, pkgMixedItems: x => x.ratio,
  pkgHighShare: x => x.revenue60, pkgMasterOnly: x => x.cost * (x.units60 || 0), debitReversals: x => x.value, sampleShipments: x => x.charges,
}
const gapName = x => x.sku || x.pkgSku || x.name || x.voucher || '—'
const gapSub = x => [x.vendor, x.ledger, x.date && fmtDate(x.date), [x.sub, x.cat].filter(Boolean).join(' · '), x.reason].filter(Boolean).join(' · ')

export default function PhoneView(props) {
  if (props.source === 'inhouse') return <InhousePhone {...props} />
  if (props.source === 'packaging') return <PackagingPhone {...props} />
  return props.source === 'import' ? <ImportPhone {...props} /> : <CostPhone {...props} />
}

// ── Page frame: tablet bar, scroll area, skeleton / error ─────────────────────
function Frame({ shell, tablet, children }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0 }}>
      {tablet && <TabletBar {...tablet} />}
      <div className="page-scroll pc-scroll pcm" style={{ padding: 0, background: M.bg }}>
        <div style={{ padding: '12px 12px calc(84px + var(--safe-bottom))', display: 'grid', gap: 12, gridTemplateColumns: 'minmax(0, 1fr)', color: M.ink, fontFamily: 'var(--font)' }}>
          {children}
        </div>
      </div>
      {shell}
    </div>
  )
}
// Tablets keep the laptop top bar (month range there), so the source toggle, filter button and strip sit here.
function TabletBar({ source, onSub, filterCount = 0, onFilters, strip }) {
  const allowed = usePcSources()
  return (
    <div className="pcm-tablet-bar" style={{ background: M.bg, padding: '12px 16px 0' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <SegmentToggle label="Product cost source" options={PC_SOURCES.filter(o => allowed.includes(o.id))} value={source} onChange={onSub} />
        <span style={{ flex: 1 }} />
        {onFilters && <button type="button" onClick={onFilters} aria-label={filterCount ? `Filters (${filterCount} active)` : 'Filters'}
          style={{ minHeight: 36, padding: '0 14px', borderRadius: 10, border: `1px solid ${filterCount ? M.green : M.line}`, background: '#fff', color: filterCount ? M.green : M.ink, fontSize: 13, fontWeight: 600, fontFamily: 'var(--font)', cursor: 'pointer' }}>
          Filters{filterCount ? ` · ${filterCount}` : ''}</button>}
      </div>
      {strip?.items?.length > 0 && <div style={{ margin: '8px -16px 0' }}><FilteredStrip {...strip} tone="light" /></div>}
    </div>
  )
}
function PhoneSkeleton({ tablet }) {
  const card = { background: M.card, borderRadius: M.radius.card, padding: 16, display: 'grid', gap: 10 }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0 }}>
      {tablet && <TabletBar {...tablet} />}
      <div className="page-scroll pc-scroll pcm" style={{ padding: 0, background: M.bg }}>
        <div role="status" aria-label="Loading product costs" className="pc-skeleton" style={{ padding: '12px 12px 84px', display: 'grid', gap: 12, pointerEvents: 'none' }}>
          <Skeleton width="100%" height={32} radius={12} label="" />
          <div style={{ ...card, height: 470, alignContent: 'start' }}>
            <Skeleton width="45%" height={12} label="" /><Skeleton width="55%" height={26} label="" /><Skeleton width="100%" height={120} radius={10} label="" />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} width="100%" height={56} radius={12} label="" />)}</div>
          </div>
          <div style={{ ...card, height: 300, alignContent: 'start' }}>
            <Skeleton width="40%" height={16} label="" />
            {Array.from({ length: 4 }, (_, i) => <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><Skeleton width="62%" height={34} label="" /><Skeleton width={56} height={14} label="" /></div>)}
          </div>
        </div>
      </div>
    </div>
  )
}

function InhousePhone({ tabletBar, onSub }) {
  return (
    <Frame tablet={tabletBar ? { source: 'inhouse', onSub } : null}>
      <Card title="In-house" sub="Phase 3">
        <div style={{ fontSize: 13.5, lineHeight: 1.5, color: M.ink }}><b>Not available yet.</b> Products made in-house (raw material + conversion cost) come in Phase 3.</div>
        <div style={{ fontSize: 12.5, color: M.muted, marginTop: 8 }}>Overall, Domestic and Import are ready: pick one above.</div>
      </Card>
    </Frame>
  )
}

// ── Shared page state: filters (FilterSheet + header strip), sheets, full-screen lists ──
function useShell(p, source, { onHeader }) {
  const isAll = source === 'overall'
  const [srcF, setSrcF] = useState('') // Overall: source filter of the SKU cost list ('' = all)
  const [sheet, setSheet] = useState(null) // { type: 'sub' | 'sku' | 'mvsub' | 'save' | 'ship' | 'att' | 'level', ... }
  const [full, setFull] = useState(null) // 'skus' | 'skus-search' | 'moves' | 'saves' | 'gapTypes' | 'ships' | 'duty'
  const [gapOpen, setGapOpen] = useState(null)
  const act = {
    tableTo: chip => { p.setMonth(p.d.endMonth); p.setChip(chip); scrollToId('pc-skus') },
    openSku: row => setSheet({ type: 'sku', row }),
    scrollTo: scrollToId,
    openGap: c => { p.openGap(c); setGapOpen(c) },
  }
  // Header: filter count and the "Filtered:" strip (Category · Sub-category · Vendor · Source).
  const sumOf = list => (list.length === 1 ? list[0] : `${list.length} selected`)
  const items = [
    ...['category', 'sub', 'vendor'].map(k => [k, asList(p.f[k])]).filter(([, l]) => l.length).map(([k, l]) => ({ key: k, label: { category: 'Category', sub: 'Sub-category', vendor: 'Vendor' }[k], text: sumOf(l) })),
    ...(isAll && srcF ? [{ key: 'source', label: 'Source', text: SRC_OPTS.find(o => o.id === srcF)?.label || srcF }] : []),
  ]
  const stripKey = JSON.stringify(items)
  const strip = { items, onRemove: k => (k === 'source' ? setSrcF('') : p.setFilter(k, [])), onClear: () => { p.clearFilters(); setSrcF('') } }
  useEffect(() => { onHeader?.({ count: items.length, strip }) }, [stripKey]) // eslint-disable-line react-hooks/exhaustive-deps -- the key covers the items
  useEffect(() => () => onHeader?.(null), [onHeader])
  const filterRows = [
    { key: 'category', label: 'Category', noun: 'categories', options: p.cats.map(v => ({ value: v })) },
    { key: 'sub', label: 'Sub-category', noun: 'sub-categories', options: p.subs.map(v => ({ value: v })) },
    { key: 'vendor', label: 'Vendor', noun: 'vendors', options: p.vendors.map(v => ({ value: v })) },
  ].map(r => { const sel = asList(p.f[r.key]); return { ...r, multi: true, selected: sel, set: sel.length > 0, summary: !sel.length ? 'All' : sumOf(sel), onApply: v => p.setFilter(r.key, v || []) } })
  if (isAll) filterRows.push({ key: 'source', label: 'Source', noun: 'sources', multi: false, options: SRC_OPTS.map(o => ({ value: o.id, label: o.label })), selected: srcF ? [srcF] : [], set: !!srcF,
    summary: srcF ? SRC_OPTS.find(o => o.id === srcF)?.label : 'All sources', onApply: v => setSrcF(v?.[0] || '') })
  return { isAll, srcF, setSrcF, sheet, setSheet, full, setFull, gapOpen, setGapOpen, act, strip, filterRows, filterCount: items.length }
}

// ── Overall and Domestic ──────────────────────────────────────────────────────
function CostPhone({ source, range, onEnd, filtersOpen, setFiltersOpen, onHeader, onSub, tabletBar, layout }) {
  const p = usePcPage(source, range, onEnd)
  const sh = useShell(p, source, { onHeader })
  const sm = useCostSummary(p, source, sh.act)
  const tablet = tabletBar ? { source, onSub, filterCount: sh.filterCount, onFilters: () => setFiltersOpen(true), strip: sh.strip } : null
  if (p.loading && !p.d) return <PhoneSkeleton tablet={tablet} />
  if (p.error && !p.d) return <Frame tablet={tablet}><Card title="Product cost"><div style={{ color: BAD, fontSize: 13 }}>Couldn't load Product Cost Analysis: {p.error}</div></Card></Frame>
  if (!p.d || !sm) return null
  const { d } = p
  const nf = p.filtered
  const t = Object.fromEntries(sm.tiles.map(x => [x.key, x]))
  const pc = x => (x.raw?.v == null ? null : x.raw.v * 100)
  const sub = x => [x.partial, x.sub].filter(Boolean).join(' · ')
  const series = (sm.series || []).filter(x => x.m <= d.endMonth)
  const rows = series.map(x => ({ date: `${x.m}-01`, spend: x.spend, avgCogs: x.avgCogs, cogsPct: x.cogsPct, skus: x.skus, mapped: x.mapped }))
  const skusD = t.skus.raw?.v
  const notF = { deltaText: 'not filtered', deltaColor: M.muted, valueColor: FAINT }
  const metrics = [
    { key: 'spend', label: t.spend.label, tileLabel: 'Spend', value: t.spend.value, delta: pc(t.spend), deltaNeutral: true, sub: sub(t.spend), def: t.spend.title, point: x => x.spend, fmtPoint: total },
    { key: 'avgCogs', label: t.avgCogs.label, tileLabel: 'COGS/unit Δ', value: t.avgCogs.value, deltasHidden: true, sub: sub(t.avgCogs), point: x => x.avgCogs, fmtPoint: v => signedPct(v) },
    { key: 'cogsPct', label: t.cogsPct.label, tileLabel: 'COGS % price', value: t.cogsPct.value, delta: pc(t.cogsPct), deltaPts: true, lowerIsBetter: true, sub: sub(t.cogsPct), point: x => x.cogsPct, fmtPoint: v => pctTxt(v) },
    { key: 'skus', label: t.skus.label, tileLabel: 'SKUs costed', value: t.skus.value, ...(skusD == null ? { deltasHidden: true } : { deltaText: `${skusD >= 0 ? '▲' : '▼'}${Math.abs(skusD).toLocaleString('en-IN')}`, deltaColor: M.muted, deltaTextSuffix: ' vs prev' }), sub: sub(t.skus), point: x => x.skus, fmtPoint: v => Math.round(v).toLocaleString('en-IN') },
    { key: 'mapped', label: t.mapped.label, tileLabel: 'Mapped', value: t.mapped.value, ...(nf ? notF : { delta: pc(t.mapped), deltaPts: true }), sub: sub(t.mapped), point: x => x.mapped, fmtPoint: v => pctTxt(v) },
    { key: 'notInCogs', label: t.notInCogs.label, tileLabel: 'Not in COGS', value: t.notInCogs.value, ...(nf ? notF : { deltaText: t.notInCogs.delta, deltaColor: sm.cards.length ? M.down : M.muted }), sub: sub(t.notInCogs) },
  ]
  const ctx = { p, sh, source, isAll: sh.isAll, d, att: sm.att, openFilters: () => setFiltersOpen(true) }
  return (
    <Frame tablet={tablet} shell={<Shell ctx={ctx} filtersOpen={filtersOpen} setFiltersOpen={setFiltersOpen} />}>
      <PreviewStrip />
      <ReviewCard ctx={ctx} />
      <MasterTrendCard key={`${source}|${nf}`} metrics={metrics} rawRows={rows} groupTrend={groupSumTrend} start={`${d.startMonth}-01`} end={`${d.endMonth}-28`} granularity="monthly" layout={layout} />
      <Attention att={sm.att} endM={sm.endM} setSheet={sh.setSheet} />
      <SkuCost ctx={ctx} />
      <Movement ctx={ctx} />
      <Savings ctx={ctx} list={sm.mvList} saving={sm.saving} rangeL={sm.rangeL} />
      {!d.gapsHidden && <Health ctx={ctx} cards={sm.cards} atStake={sm.atStake} />}
    </Frame>
  )
}

// ── Import ────────────────────────────────────────────────────────────────────
function ImportPhone({ range, onEnd, filtersOpen, setFiltersOpen, onHeader, onSub, tabletBar, layout }) {
  const source = 'import'
  const p = usePcPage(source, range, onEnd)
  const sh = useShell(p, source, { onHeader })
  const sm = useImportSummary(p, sh.act)
  const tablet = tabletBar ? { source, onSub, filterCount: sh.filterCount, onFilters: () => setFiltersOpen(true), strip: sh.strip } : null
  if (p.loading && !p.d) return <PhoneSkeleton tablet={tablet} />
  if (p.error && !p.d) return <Frame tablet={tablet}><Card title="Import"><div style={{ color: BAD, fontSize: 13 }}>Couldn't load the Import view: {p.error}</div></Card></Frame>
  if (!p.d || !sm) return null
  const { d } = p
  const t = Object.fromEntries(sm.tiles.map(x => [x.key, x]))
  const pc = x => (x.raw?.v == null ? null : x.raw.v * 100)
  const sub = x => [x.partial, x.sub].filter(Boolean).join(' · ')
  const r = (a, b) => (a != null && b ? a / b : null)
  const rows = sm.lbmList.filter(x => x.m <= d.endMonth).map(x => ({ date: `${x.m}-01`, goods: x.goods, mult: r(x.landed, x.goods), duty: r(x.duty, x.goods), fc: r((x.freight || 0) + (x.cha || 0), x.goods), pending: x.pending, flagged: x.flagged }))
  const metrics = [
    { key: 'goods', label: t.goods.label, tileLabel: 'Goods', value: t.goods.value, delta: pc(t.goods), deltaNeutral: true, sub: sub(t.goods), point: x => x.goods, fmtPoint: total },
    { key: 'mult', label: t.mult.label, tileLabel: 'Landed ÷ goods', value: t.mult.value, delta: pc(t.mult), lowerIsBetter: true, sub: sub(t.mult), point: x => x.mult, fmtPoint: v => `${v.toFixed(3)}×` },
    { key: 'duty', label: t.duty.label, tileLabel: 'Duty %', value: t.duty.value, delta: pc(t.duty), deltaPts: true, lowerIsBetter: true, sub: sub(t.duty), def: t.duty.title, point: x => x.duty, fmtPoint: v => pctTxt(v) },
    { key: 'fc', label: t.fc.label, tileLabel: 'Frt + CHA %', value: t.fc.value, delta: pc(t.fc), deltaPts: true, lowerIsBetter: true, sub: sub(t.fc), point: x => x.fc, fmtPoint: v => pctTxt(v) },
    { key: 'pending', label: t.pending.label, tileLabel: 'Pending', value: t.pending.value, deltasHidden: true, sub: sub(t.pending), point: x => x.pending, fmtPoint: v => String(Math.round(v)) },
    { key: 'flagged', label: t.flagged.label, tileLabel: 'Flagged', value: t.flagged.value, deltasHidden: true, sub: sub(t.flagged), def: t.flagged.title, point: x => x.flagged, fmtPoint: v => String(Math.round(v)) },
  ]
  const ctx = { p, sh, source, isAll: false, d, att: sm.att, openFilters: () => setFiltersOpen(true) }
  const q = (p.f.search || '').trim().toLowerCase()
  const subRows = (d.bySub || []).filter(x => x.sub && !x.sub.startsWith('(')) // '(unmapped names)' is in Data health
    .filter(x => (!asList(p.f.category).length || asList(p.f.category).includes(x.cat)) && (!asList(p.f.sub).length || asList(p.f.sub).includes(x.sub)) && (!q || `${x.sub} ${x.cat}`.toLowerCase().includes(q)))
  return (
    <Frame tablet={tablet} shell={<Shell ctx={ctx} filtersOpen={filtersOpen} setFiltersOpen={setFiltersOpen} />}>
      <PreviewStrip />
      <ReviewCard ctx={ctx} />
      <MasterTrendCard key={`${source}|${p.filtered}`} metrics={metrics} rawRows={rows} groupTrend={groupSumTrend} start={`${d.startMonth}-01`} end={`${d.endMonth}-28`} granularity="monthly" layout={layout} />
      <Attention att={sm.att} endM={sm.endM} setSheet={sh.setSheet} />
      <SkuCost ctx={ctx} />
      <Movement ctx={ctx} />
      <Shipments ctx={ctx} ships={sm.ships} />
      <Duty ctx={ctx} subRows={subRows} rangeL={sm.rangeL} />
      {!d.gapsHidden && <Health ctx={ctx} cards={sm.cards} atStake={sm.atStake} />}
    </Frame>
  )
}

// ── Review & sign-off (reviewers only) ────────────────────────────────────────
// Progress, Start review (full-screen list → SKU sheet with Approve & next), the adjustment log and the sign-off.
function ReviewCard({ ctx }) {
  const { p, sh } = ctx
  const rv = p.rv, s = rv.summary
  if (!s?.canReview) return null
  if (s.error) return <Card title="Review & sign-off"><div style={{ fontSize: 13, color: M.muted }}>Not switched on yet (its database tables are not set up).</div></Card>
  const c = s.counts || { total: 0, open: 0, approved: 0, adjusted: 0 }
  const pct = c.approved + c.open ? Math.round((c.approved / (c.approved + c.open)) * 100) : 100
  const big = (primary = false) => ({ minHeight: 48, width: '100%', borderRadius: 12, fontSize: 15, fontWeight: 700, fontFamily: 'var(--font)', cursor: 'pointer', border: primary ? 'none' : `1px solid ${M.line}`, background: primary ? M.green : '#fff', color: primary ? '#fff' : M.ink })
  const linkB = { minHeight: 44, border: 'none', background: 'none', color: M.green, fontSize: 13.5, fontWeight: 600, fontFamily: 'var(--font)', cursor: 'pointer', padding: 0, textAlign: 'left' }
  return (
    <Card id="pc-review" title={`Review · ${monthLabel(s.month)}`} right={s.signoff ? <span style={{ fontSize: 12.5, fontWeight: 700, color: GOOD }}>✓ Signed off</span> : <span style={{ fontSize: 12.5, fontWeight: 700, color: c.open ? AMBER : GOOD, ...NUMS }}>{c.open ? `${c.open} to review` : 'All reviewed'}</span>}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ flex: 1, height: 8, borderRadius: 99, background: M.line, overflow: 'hidden' }}><div style={{ width: `${pct}%`, height: '100%', background: M.green }} /></div>
        <span style={{ fontSize: 12.5, fontWeight: 700, ...NUMS }}>{c.approved} of {c.approved + c.open}</span>
      </div>
      <div style={{ fontSize: 12.5, color: M.muted, margin: '6px 0 10px' }}>
        {s.signoff ? `Signed off by ${String(s.signoff.by || '').split('@')[0]} on ${fmtDate(String(s.signoff.at).slice(0, 10))}${s.signoff.openItems ? ` · ${s.signoff.openItems} left open` : ''}` : 'Check each SKU in the list: approve it, or exclude a wrong purchase line / override a rate (with a reason).'}
        {c.info ? ` · ${c.info} also flagged (optional)` : ''}{c.adjusted ? ` · ${c.adjusted} adjusted` : ''}
      </div>
      {s.changedCount > 0 && <button type="button" onClick={() => { rv.ensure(); sh.setSheet({ type: 'rvchanged' }) }} style={{ ...linkB, color: BAD }}>⚠ {s.changedCount} SKU{s.changedCount === 1 ? '' : 's'} changed since sign-off ›</button>}
      {s.stale > 0 && <button type="button" onClick={() => { rv.ensure(); sh.setSheet({ type: 'rvlog' }) }} style={{ ...linkB, color: AMBER }}>{s.stale} exclusion{s.stale === 1 ? '' : 's'} fixed in Tally? ›</button>}
      <div style={{ display: 'grid', gap: 8 }}>
        <button type="button" onClick={() => rv.setOpen('phone')} style={big(c.open > 0)}>{c.open ? 'Start review' : 'Open review list'}</button>
        <SignoffBox rv={rv} phone />
      </div>
      <button type="button" onClick={() => { rv.ensure(); sh.setSheet({ type: 'rvlog' }) }} style={linkB}>Adjustment log{s.adjustments ? ` · ${s.adjustments} active` : ''} ›</button>
    </Card>
  )
}

// ── Sections ──────────────────────────────────────────────────────────────────
function PreviewStrip({ tall = false }) {
  return <InfoStrip icon="ⓘ" text={<><b style={{ fontWeight: 700 }}>Preview</b> · Not used in P&amp;L yet · tap for details</>} detail={PREVIEW_INFO}
    style={{ background: AMBER_BG, border: 'none', color: AMBER_INK, borderRadius: 12, padding: '8px 12px', minHeight: tall ? 44 : 36 }} />
}

function AttRow({ a, last, onPick }) {
  const Tag = a.onClick ? 'button' : 'div'
  return (
    <Tag type={a.onClick ? 'button' : undefined} onClick={a.onClick ? () => onPick(a) : undefined} className="pcm-att"
      style={{ display: 'flex', gap: 10, alignItems: 'flex-start', width: '100%', minHeight: 56, padding: '10px 0', border: 'none', borderBottom: last ? 'none' : `1px solid ${M.line}`, background: 'none', textAlign: 'left', fontFamily: 'var(--font)', color: M.ink, cursor: a.onClick ? 'pointer' : 'default' }}>
      <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', marginTop: 6, flex: 'none', background: TONE_DOT[a.tone] || M.prev }} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: M.type.listValue, fontWeight: 600, lineHeight: 1.3 }}><Codes>{a.text}</Codes></span>
        <span style={{ display: 'block', fontSize: 12, color: M.muted, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}><Codes>{a.sub}</Codes></span>
      </span>
      {a.value && <span style={{ fontSize: M.type.listValue, fontWeight: 700, whiteSpace: 'nowrap', ...NUMS }}>{a.value}</span>}
    </Tag>
  )
}
function Attention({ att, endM, setSheet }) {
  return (
    <Card title="Needs attention" right={att.length > TOP_ATT && <button type="button" onClick={() => setSheet({ type: 'att' })} style={{ minHeight: 36, padding: '0 2px', border: 'none', background: 'none', color: M.green, fontSize: 13, fontWeight: 600, fontFamily: 'var(--font)', cursor: 'pointer' }}>All {att.length}</button>}
      sub={`${endM} · tap a line for details`}>
      {att.length ? att.slice(0, TOP_ATT).map((a, i) => <AttRow key={a.key} a={a} last={i === Math.min(att.length, TOP_ATT) - 1} onPick={x => x.onClick()} />)
        : <div style={{ fontSize: 13, color: M.muted }}>Nothing stands out this month.</div>}
    </Card>
  )
}

// SKU cost: Sub-category · SKU, three totals, quick chips (+ Source ▾ on Overall), top rows, "Show all" → full list.
// Rows, order and totals as the laptop table (default sort: sales 60 days, highest first; same chips and source filter).
function useSkuItems(ctx, view) {
  const { p, sh, isAll, d } = ctx
  const { monthRows, skus, chip } = p
  const srcF = sh.srcF, srcRange = d.srcRange
  return useMemo(() => {
    const f = (QUICK.find(q => q[0] === chip) || QUICK[0])[2]
    const okSrc = r => { if (!isAll || !srcF) return true; const x = sourceOf(r, srcRange); return srcF === 'carried' ? x.carried : !x.carried && x.codes === srcF }
    const rowsF = monthRows.filter(r => f(r, skus[r.k]) && okSrc(r))
    const items = view === 'sub' ? groupTree(rowsF, skus, 'sub').map(n => itemOfGroup(n, srcRange, isAll)) : rowsF.map(r => itemOfSku(r, skus, srcRange, isAll))
    const totals = rowsF.reduce((a, r) => { const s = skus[r.k]; return { value: a.value + valueBought(r), sales: a.sales + (s?.rev60 || 0), gp: a.gp + (grossProfit60(r, s) ?? 0), units: a.units + units60(s) } }, { value: 0, sales: 0, gp: 0, units: 0 })
    return { rowsF, items: rankItems(items, it => it.sales), totals }
  }, [monthRows, skus, chip, isAll, srcF, srcRange, view])
}
const SKU_SORTS = [
  { key: 'sales', label: 'Sales 60d', value: it => it.sales }, { key: 'pct', label: 'COGS % price', value: it => it.pct }, { key: 'cogs', label: 'COGS / unit', value: it => it.cogs },
  { key: 'd', label: 'Δ vs prev', value: it => it.d }, { key: 'value', label: 'Value bought', value: it => it.value },
].map(s => ({ ...s, format: () => '' }))

function SkuCost({ ctx }) {
  const { p, sh, isAll } = ctx
  const [view, setView] = useState('sub')
  const { items, totals, rowsF } = useSkuItems(ctx, view)
  const partial = p.cov(p.month).partial, prevLabel = mon3(addMonths(p.month, -1))
  const noun = view === 'sub' ? 'sub-categories' : 'SKUs'
  const open = it => (it.kind === 'sub' ? sh.setSheet({ type: 'sub', it }) : sh.setSheet({ type: 'sku', row: it.row }))
  const row = (it, last) => <CostRow key={it.id} it={it} partial={partial} prevLabel={prevLabel} onClick={() => open(it)} last={last} />
  const chips = (
    <div role="group" aria-label="Filter the SKU list" style={{ display: 'flex', alignItems: 'center', overflowX: 'auto', scrollbarWidth: 'none' }}>
      {CHIPS.map(([k, l]) => <Chip key={k} on={p.chip === k} onClick={() => p.setChip(k)}>{l}</Chip>)}
      {!CHIPS.some(([k]) => k === p.chip) && <Chip on onClick={() => p.setChip('all')} label="Remove this filter">{(QUICK.find(q => q[0] === p.chip) || [])[1]} ✕</Chip>}
      {isAll && <Chip on={!!sh.srcF} onClick={ctx.openFilters} label="Source filter">{sh.srcF ? `Source · ${(SRC_OPTS.find(o => o.id === sh.srcF) || {}).label}` : 'Source'} ▾</Chip>}
    </div>
  )
  const toggle = <SegmentToggle label="SKU cost level" options={[{ id: 'sub', label: 'Sub-category' }, { id: 'sku', label: 'SKU' }]} value={view} onChange={setView} />
  return (
    <Card id="pc-skus" title={<span style={{ whiteSpace: 'nowrap' }}>SKU cost</span>}
      right={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
        <button type="button" aria-label="Search SKUs and sub-categories" onClick={() => sh.setFull('skus-search')}
          style={{ width: 44, height: 44, margin: '-4px', padding: 0, border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'var(--font)' }}>
          <span style={{ width: 36, height: 36, borderRadius: 10, border: `1px solid ${M.line}`, background: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={M.ink} strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg></span>
        </button>{toggle}</span>}
      sub={`${monthLabel(p.month)}${partial ? ' (partial)' : ''} · ${items.length.toLocaleString('en-IN')} ${noun} · by sales 60d${partial ? '' : ` · Δ vs ${prevLabel}`}`}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 8, margin: '4px 0 6px' }}>
        <Tile label="Value bought" value={total(totals.value)} />
        <Tile label="Sales 60d" value={total(totals.sales)} />
        <Tile label="Gross profit" value={totals.units ? signedTotal(totals.gp) : '—'} color={totals.gp < 0 ? BAD : undefined} />
      </div>
      <div style={{ margin: '0 -16px', padding: '0 13px' }}>{chips}</div>
      {p.monthLoading && !rowsF.length ? <div style={{ padding: '16px 0', fontSize: 13, color: M.muted }}>Loading {monthLabel(p.month)}…</div>
        : !items.length ? <div style={{ padding: '16px 0', fontSize: 13, color: M.muted }}>No {noun} match.</div>
          : items.slice(0, TOP_SKU).map((it, i) => row(it, i === Math.min(items.length, TOP_SKU) - 1))}
      {items.length > TOP_SKU && <ShowAll onClick={() => sh.setFull('skus')}>Show all {items.length.toLocaleString('en-IN')} {noun}</ShowAll>}
      <FullScreenList open={sh.full === 'skus' || sh.full === 'skus-search'} onClose={() => sh.setFull(null)} title={view === 'sub' ? 'Sub-categories' : 'SKUs'} noun={noun} items={items} sorts={SKU_SORTS} initialSort="sales"
        name={it => it.name} searchText={it => `${it.name} ${it.sub || ''} ${it.cat || ''}`} autoFocusSearch={sh.full === 'skus-search'} tallChips
        extraControls={<div style={{ marginTop: 6 }}><div>{toggle}</div><div style={{ marginTop: 2 }}>{chips}</div></div>}
        renderRow={it => row(it, false)}
        footer={l => {
          const tt = l.reduce((a, it) => ({ value: a.value + (it.value || 0), sales: a.sales + (it.sales || 0), gp: a.gp + (it.gp || 0) }), { value: 0, sales: 0, gp: 0 })
          return (
            <div style={fullFooter}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: M.type.listValue, fontWeight: 700, ...NUMS }}><span>Total · {l.length.toLocaleString('en-IN')} {noun}</span><span>{total(tt.sales)} sales 60d</span></div>
              <div style={{ fontSize: 12, opacity: 0.9, marginTop: 2, ...NUMS }}>Value bought {total(tt.value)} · gross profit {signedTotal(tt.gp)}</div>
            </div>
          )
        }} />
    </Card>
  )
}

// Cost movement: Increases / Decreases, level from a small "Sub-category ▾" picker; top rows + "Show all".
function Movement({ ctx }) {
  const { p, sh } = ctx
  const [dir, setDir] = useState('up')
  const [level, setLevel] = useState('sub')
  const skuMv = useMemo(() => movementAll(p.monthRows, p.skus), [p.monthRows, p.skus])
  const subMv = useMemo(() => movementBySub(p.monthRows, p.skus), [p.monthRows, p.skus])
  const list = level === 'sub' ? subMv[dir] : skuMv[dir]
  const partial = p.cov(p.month).partial
  const cmp = p.month ? `${mon3(p.month)} vs ${mon3(addMonths(p.month, -1))}` : ''
  const noun = level === 'sub' ? 'sub-categories' : 'SKUs'
  const delta = x => <span style={{ color: x.dPct > 0 ? BAD : GOOD }}>{signedPct(x.dPct)}</span>
  const cause = c => <span style={{ display: 'inline-block', marginTop: 5, fontSize: 12, fontWeight: 600, color: '#3d4642', background: '#eceae6', borderRadius: 999, padding: '1px 8px' }}>{c}</span>
  const row = (x, last) => (level === 'sub'
    ? <Row key={x.key} name={x.sub} line1={`${nSkus(x.nMoved)} · ${unit(x.prev)} → ${unit(x.now)}`} value={delta(x)} chip={cause(x.cause)} onClick={() => sh.setSheet({ type: 'mvsub', x })} last={last} />
    : <Row key={x.k} name={x.k} line1={whereOf(x.s) || '—'} line2={`${unit(x.prev)} → ${unit(x.cogs)}`} value={delta(x)} chip={cause(x.cause)} onClick={() => sh.setSheet({ type: 'sku', row: x })} last={last} />)
  return (
    <Card title="Cost movement" right={<SegmentToggle label="Direction" options={[{ id: 'up', label: 'Increases' }, { id: 'down', label: 'Decreases' }]} value={dir} onChange={setDir} />}>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 4, fontSize: 12, color: M.muted, margin: '-6px 0 2px' }}>
        <span>{cmp} · COGS per unit ·</span>
        <button type="button" onClick={() => sh.setSheet({ type: 'level', level, setLevel })} aria-label={`Level: ${level === 'sub' ? 'Sub-category' : 'SKU'}. Change`}
          style={{ minHeight: 36, padding: '0 2px', border: 'none', background: 'none', color: M.green, fontSize: 12.5, fontWeight: 600, fontFamily: 'var(--font)', cursor: 'pointer' }}>{level === 'sub' ? 'Sub-category' : 'SKU'} ▾</button>
      </div>
      {partial ? <div style={{ fontSize: 13, color: M.muted, padding: '8px 0' }}>Not compared: {monthLabel(p.month)} is a partial month.</div>
        : !list.length ? <div style={{ fontSize: 13, color: M.muted, padding: '8px 0' }}>No {dir === 'up' ? 'increases' : 'decreases'} this month.</div>
          : list.slice(0, TOP_MOVE).map((x, i) => row(x, i === Math.min(list.length, TOP_MOVE) - 1))}
      {!partial && list.length > TOP_MOVE && <ShowAll onClick={() => sh.setFull('moves')}>Show all {list.length.toLocaleString('en-IN')} {noun}</ShowAll>}
      <FullScreenList open={sh.full === 'moves'} onClose={() => sh.setFull(null)} title={`Cost ${dir === 'up' ? 'increases' : 'decreases'}`} noun={noun} items={list}
        sorts={[{ key: 'd', label: 'Change', value: x => Math.abs(x.dPct), format: () => '' }]} initialSort="d" name={x => (level === 'sub' ? x.sub : x.k)}
        searchText={x => (level === 'sub' ? `${x.sub} ${x.cat}` : `${x.k} ${whereOf(x.s)}`)} tallChips renderRow={x => row(x, false)} />
    </Card>
  )
}

// Vendor savings (Overall / Domestic): ₹ total in the header, top sub-categories, "Show all".
function Savings({ ctx, list, saving, rangeL }) {
  const { p, sh } = ctx
  const bySub = useMemo(() => savingsBySub(list, p.skus), [list, p.skus])
  const row = (x, last) => <Row key={x.key} name={x.sub} line1={`${nSkus(x.n)} with 2+ vendors · best ${x.bestVendor}`} line2={`${unit(x.lo)} – ${unit(x.hi)} · ${x.cat || '—'}`} value={total(x.saving)} onClick={() => sh.setSheet({ type: 'save', x })} last={last} />
  return (
    <Card id="pc-vendors" title="Vendor savings" right={<span style={{ fontSize: 16, fontWeight: 700, color: GOOD, ...NUMS }}>{total(saving)}</span>}
      sub={`If every unit had been bought at the best rate · ${rangeL}`}>
      {!bySub.length ? <div style={{ fontSize: 13, color: M.muted }}>No SKU was bought from more than one vendor.</div> : bySub.slice(0, TOP_SAVE).map((x, i) => row(x, i === Math.min(bySub.length, TOP_SAVE) - 1))}
      {bySub.length > TOP_SAVE && <ShowAll onClick={() => sh.setFull('saves')}>Show all {bySub.length.toLocaleString('en-IN')}</ShowAll>}
      <FullScreenList open={sh.full === 'saves'} onClose={() => sh.setFull(null)} title="Vendor savings" noun="sub-categories" items={bySub}
        sorts={[{ key: 's', label: 'Saving', value: x => x.saving, format: () => '' }]} initialSort="s" name={x => x.sub} searchText={x => `${x.sub} ${x.cat} ${x.bestVendor}`} tallChips renderRow={x => row(x, false)}
        footer={l => <div style={fullFooter}><div style={{ display: 'flex', justifyContent: 'space-between', fontSize: M.type.listValue, fontWeight: 700, ...NUMS }}><span>Total · {l.length} sub-categories</span><span>{total(l.reduce((a, x) => a + x.saving, 0))}</span></div></div>} />
    </Card>
  )
}

const SHIP_STATUS = { complete: [GOOD, GOOD_BG, 'Complete'], pending: [AMBER, AMBER_BG, 'Charges pending'], flagged: [BAD, BAD_BG, 'Flagged'] }
function Shipments({ ctx, ships }) {
  const { sh } = ctx
  const chip = s => { const x = SHIP_STATUS[s.status] || SHIP_STATUS.complete; return <span style={{ display: 'inline-block', marginTop: 5, fontSize: 12, fontWeight: 600, color: x[0], background: x[1], borderRadius: 999, padding: '1px 8px', whiteSpace: 'nowrap' }}>{x[2]}</span> }
  const row = (s, last) => <Row key={s.id} name={s.voucher} line1={s.vendor} line2={`${fmtDate(s.date)} · landed ÷ goods ${s.mult ? `${s.mult.toFixed(3)}×` : '—'}`} value={total(s.goods)} valueSub="goods" chip={chip(s)} onClick={() => sh.setSheet({ type: 'ship', s })} last={last} />
  return (
    <Card title="Shipments" sub={`${ships.length} Import of Goods invoices · newest first`}>
      {!ships.length ? <div style={{ fontSize: 13, color: M.muted }}>No shipment matches the filters.</div> : ships.slice(0, TOP_SHIP).map((s, i) => row(s, i === Math.min(ships.length, TOP_SHIP) - 1))}
      {ships.length > TOP_SHIP && <ShowAll onClick={() => sh.setFull('ships')}>Show all {ships.length.toLocaleString('en-IN')}</ShowAll>}
      <FullScreenList open={sh.full === 'ships'} onClose={() => sh.setFull(null)} title="Shipments" noun="shipments" items={ships}
        sorts={[{ key: 'date', label: 'Newest', value: s => Date.parse(s.date) || 0, format: () => '' }, { key: 'goods', label: 'Goods', value: s => s.goods, format: () => '' }]} initialSort="date"
        name={s => `${s.voucher} ${s.id}`} searchText={s => `${s.voucher} ${s.vendor} ${(s.skus || []).join(' ')}`} tallChips renderRow={s => row(s, false)} />
    </Card>
  )
}

function Duty({ ctx, subRows, rangeL }) {
  const { sh } = ctx
  const max = Math.max(...subRows.map(x => x.dutyPct || 0), 0) || 1
  const line = (x, last) => <CompactRankRow key={x.sub} name={x.sub} value={`Duty ${pctTxt(x.dutyPct)}`} pct={x.mult ? `${x.mult.toFixed(3)}×` : '—'} barPct={((x.dutyPct || 0) / max) * 100} last={last} />
  return (
    <Card title="Duty by sub-category" sub={`${rangeL} · duty % of goods · landed ÷ goods`}>
      {!subRows.length ? <div style={{ fontSize: 13, color: M.muted }}>No sub-category matches the filters.</div> : subRows.slice(0, TOP_DUTY).map((x, i) => line(x, i === Math.min(subRows.length, TOP_DUTY) - 1))}
      {subRows.length > TOP_DUTY && <ShowAll onClick={() => sh.setFull('duty')}>Show all {subRows.length}</ShowAll>}
      <FullScreenList open={sh.full === 'duty'} onClose={() => sh.setFull(null)} title="Duty by sub-category" noun="sub-categories" items={subRows}
        sorts={[{ key: 'goods', label: 'Goods', value: x => x.goods, format: () => '' }, { key: 'duty', label: 'Duty %', value: x => x.dutyPct, format: () => '' }, { key: 'fc', label: 'Freight + CHA %', value: x => x.fcPct, format: () => '' }]} initialSort="goods"
        name={x => x.sub} searchText={x => `${x.sub} ${x.cat || ''}`} tallChips
        renderRow={x => <Row name={x.sub} line1={`Goods ${total(x.goods)} · ${nSkus(x.skus)} · ${x.cat || '—'}`} line2={`Duty ${pctTxt(x.dutyPct)} · F+CHA ${pctTxt(x.fcPct)}`} value={x.mult ? `${x.mult.toFixed(3)}×` : '—'} valueSub="landed ÷ goods" />} />
    </Card>
  )
}

// Data health: ₹ not in COGS in the header, the 4 largest gap types as cards, "All N gap types" → full list.
function Health({ ctx, cards, atStake }) {
  const { sh } = ctx
  const card = c => (
    <button key={c.key} type="button" onClick={() => sh.act.openGap(c)}
      style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, minHeight: 96, textAlign: 'left', border: 'none', borderRadius: M.radius.tile, background: M.soft, padding: 10, fontFamily: 'var(--font)', color: M.ink, cursor: 'pointer' }}>
      <span style={{ fontSize: 12.5, fontWeight: 600, lineHeight: 1.3, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{c.title}</span>
      <span style={{ fontSize: 15, fontWeight: 700, ...NUMS }}>{c.value ? total(c.value) : c.count.toLocaleString('en-IN')}</span>
      <span style={{ fontSize: 12, color: M.muted, marginTop: 'auto' }}>{/not filtered/.test(c.scope || '') ? 'not filtered · ' : ''}Fix in <b style={{ color: M.green, fontWeight: 600 }}>{c.fix}</b></span>
    </button>
  )
  return (
    <Card id="pc-gaps" title="Data health" right={atStake > 0 && <span style={{ fontSize: 13, fontWeight: 700, color: BAD, ...NUMS, whiteSpace: 'nowrap' }}>{total(atStake)} not in COGS</span>}>
      {!cards.length ? <div style={{ fontSize: 13, color: M.muted }}>No gaps.</div>
        : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 8 }}>{cards.slice(0, 4).map(card)}</div>}
      {cards.length > 4 && <ShowAll onClick={() => sh.setFull('gapTypes')}>All {cards.length} gap types</ShowAll>}
      <FullScreenList open={sh.full === 'gapTypes'} onClose={() => sh.setFull(null)} title="Data health" noun="gap types" items={cards}
        sorts={[{ key: 'v', label: '₹ at stake', value: c => c.value, format: () => '' }, { key: 'n', label: 'Count', value: c => c.count, format: () => '' }]} initialSort="v"
        name={c => c.title} searchText={c => `${c.title} ${c.fix}`} tallChips
        renderRow={c => <Row name={c.title} line1={`${c.count.toLocaleString('en-IN')} · Fix in ${c.fix}`} line2={c.scope ? c.scope[0].toUpperCase() + c.scope.slice(1) : ''} value={c.value ? total(c.value) : c.count.toLocaleString('en-IN')} onClick={() => sh.act.openGap(c)} />} />
    </Card>
  )
}

// ── Sheets, filter sheet and the gap list (one place, so only one sheet is open at a time) ──
function Shell({ ctx, filtersOpen, setFiltersOpen }) {
  const { p, sh, d } = ctx
  const s = sh.sheet
  const close = () => sh.setSheet(null)
  const gap = sh.gapOpen
  const gl = gap && d.gaps ? p.gapList(gap.key, d.gaps[gap.key] || []) || [] : []
  const gv = gap ? GAP_VAL[gap.key] || (() => 0) : () => 0
  let title = '', subtitle = '', body = null
  if (s?.type === 'sub') ({ title, subtitle, body } = subSheet(ctx, s.it))
  else if (s?.type === 'sku') ({ title, subtitle, body } = skuSheet(ctx, s.row, s.back))
  else if (s?.type === 'rvlog') {
    title = 'Adjustment log'; subtitle = `Exclusions and overrides · ${monthLabel(p.rv.month)}`
    body = !p.rv.data ? <div style={{ fontSize: 13, color: M.muted }}>{p.rv.error ? `Couldn't load: ${p.rv.error}` : 'Loading…'}</div> : <AdjustmentLog rv={p.rv} list={p.rv.data.adjustments || []} phone />
  } else if (s?.type === 'rvchanged') {
    title = 'Changed since sign-off'; subtitle = monthLabel(p.rv.month)
    const list = p.rv.data?.changed || []
    body = !p.rv.data ? <div style={{ fontSize: 13, color: M.muted }}>Loading…</div> : !list.length ? <div style={{ fontSize: 13, color: M.muted }}>Nothing changed.</div>
      : <>{list.map((x, i) => <Row key={x.k} name={x.k} line1={`At sign-off ${x.was == null ? '—' : unit(x.was)} → now ${x.now == null ? '—' : unit(x.now)}`} value={x.was > 0 && x.now != null ? signedPct(x.now / x.was - 1) : 'new / gone'}
        onClick={() => sh.setSheet({ type: 'sku', row: p.freshRow({ k: x.k, m: p.rv.month }), back: s })} last={i === list.length - 1} />)}</>
  }
  else if (s?.type === 'mvsub') {
    const x = s.x
    title = x.sub; subtitle = `${x.cat || '—'} · ${nSkus(x.nMoved)} · ${unit(x.prev)} → ${unit(x.now)} (${signedPct(x.dPct)})`
    body = <>{x.skus.map((r, i) => <Row key={r.k} name={r.k} line1={`${unit(r.prev)} → ${unit(r.cogs)} · ${r.cause}`} value={<span style={{ color: r.dPct > 0 ? BAD : GOOD }}>{signedPct(r.dPct)}</span>} onClick={() => sh.setSheet({ type: 'sku', row: r, back: s })} last={i === x.skus.length - 1} />)}</>
  } else if (s?.type === 'save') {
    const x = s.x
    title = x.sub; subtitle = `${x.cat || '—'} · ${nSkus(x.n)} with 2+ vendors · ${total(x.saving)} at best rate`
    body = <>{x.items.map(it => (
      <div key={it.key || it.sku} style={{ borderBottom: `1px solid ${M.line}`, padding: '10px 0' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><b style={{ fontSize: M.type.listValue }}>{it.sku}</b><b style={{ fontSize: M.type.listValue, ...NUMS }}>{total(it.saving)}</b></div>
        {it.vendors.map(v => <div key={v.vendor + (v.source || '')} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto auto', gap: 8, fontSize: 12.5, color: M.ink, marginTop: 4, ...NUMS }}>
          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.vendor}{v.source ? <span style={{ color: M.muted }}> · {v.source === 'import' ? 'Imp' : 'Dom'}</span> : ''}</span>
          <b>{unit(v.rate)}</b><span style={{ width: 54, textAlign: 'right', color: v.gapPct ? BAD : GOOD }}>{v.gapPct ? `+${pctTxt(v.gapPct)}` : 'best'}</span></div>)}
      </div>))}</>
  } else if (s?.type === 'ship') {
    title = s.s.voucher; subtitle = `${s.s.vendor} · shipment of ${fmtDate(s.s.date)}`
    body = <ShipmentDetail id={s.s.id} base={{ startMonth: d.startMonth, endMonth: d.endMonth }} />
  } else if (s?.type === 'att') {
    title = 'Needs attention'; subtitle = `${ctx.att.length} lines`
    body = <>{ctx.att.map((a, i) => <AttRow key={a.key} a={a} last={i === ctx.att.length - 1} onPick={x => { close(); setTimeout(() => x.onClick(), 350) }} />)}</>
  } else if (s?.type === 'level') {
    title = 'Cost movement level'
    body = <div>{[['sub', 'Sub-category', 'Weighted by units sold'], ['sku', 'SKU', 'Each SKU on its own']].map(([id, l, dsc]) => (
      <button key={id} type="button" aria-pressed={s.level === id} onClick={() => { s.setLevel(id); close() }}
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', minHeight: 52, padding: '6px 2px', border: 'none', borderTop: `1px solid ${M.line}`, background: 'none', textAlign: 'left', fontFamily: 'var(--font)', cursor: 'pointer', color: M.ink }}>
        <span><span style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>{l}</span><span style={{ display: 'block', fontSize: 12, color: M.muted }}>{dsc}</span></span>{s.level === id && <b style={{ color: M.green }}>✓</b>}</button>))}</div>
  }
  return (
    <>
      <BottomSheet open={!!s} onClose={close} title={title} subtitle={subtitle}>{body}</BottomSheet>
      <FilterSheet open={!!filtersOpen} onClose={() => setFiltersOpen?.(false)} title="Product cost filters" rows={sh.filterRows} resetLabel="Reset all" doneLabel="Show results"
        onReset={() => { p.clearFilters(); sh.setSrcF('') }} />
      {p.rv?.can && <FullScreenList open={p.rv.open === 'phone'} onClose={() => p.rv.setOpen(false)} title={`Review · ${monthLabel(p.rv.month)}`} noun="SKUs" items={p.rv.items || []}
        sorts={[{ key: 'rev', label: 'Sales 60d', value: x => x.rev60 || 0, format: x => total(x.rev60 || 0) }, { key: 'cogs', label: 'COGS', value: x => x.cogs || 0, format: x => unit(x.cogs) }]} initialSort="rev"
        groupOf={x => (x.status === 'approved' ? 'Approved' : x.tier === 'info' ? 'Also flagged' : 'To review')} initialGroup="To review" tallChips name={x => x.k}
        sub={x => [x.status === 'approved' ? `✓ ${String(x.approvedBy || '').split('@')[0]}` : x.adjusted ? '✎ adjusted' : null, x.reasons[0]?.text, x.reasons.length > 1 ? `+${x.reasons.length - 1}` : null].filter(Boolean).join(' · ')}
        searchText={x => `${x.k} ${x.sub || ''} ${x.cat || ''}`}
        onSelect={x => sh.setSheet({ type: 'sku', row: p.freshRow({ k: x.k, m: p.rv.month }), review: true })}
        footer={() => (!p.rv.data ? <div style={{ padding: 12, fontSize: 13, color: p.rv.error ? BAD : M.muted }}>{p.rv.error ? `Couldn't load: ${p.rv.error}` : 'Loading the review list…'}</div>
          : !p.rv.items.some(x => x.status === 'open' && x.tier !== 'info') ? <div style={{ padding: 12, fontSize: 13, color: GOOD, fontWeight: 600 }}>✓ Nothing left to review — sign the month off from the Review card.</div> : null)} />}
      <FullScreenList open={!!gap} onClose={() => sh.setGapOpen(null)} title={gap?.title || ''} noun="items" items={gl}
        sorts={[{ key: 'v', label: gap?.kind === 'revenue' ? 'Revenue 60d' : '₹', value: gv, format: x => total(gv(x)) }]} initialSort="v"
        name={gapName} sub={gapSub} searchText={x => `${gapName(x)} ${gapSub(x)}`}
        footer={() => (!d.gaps ? <div style={{ padding: 12, fontSize: 13, color: M.muted }}>Loading the list…</div> : null)} />
    </>
  )
}

// Stat tiles of the sub-category and SKU sheets (3 × 2).
function statTiles(it) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 8, marginBottom: 12 }}>
      <Tile label="COGS / unit" value={unit(it.cogs)} />
      <Tile label="ASP" value={it.asp == null ? '—' : unit(it.asp)} />
      <Tile label="COGS % price" value={pctTxt(it.pct)} color={it.pct == null ? undefined : pctColor(it.pct)} />
      <Tile label="Value bought" value={it.value > 0 ? total(it.value) : '—'} />
      <Tile label="Units sold 60d" value={it.units ? fmtQty(it.units) : '—'} />
      <Tile label="Gross profit" value={it.gp == null ? '—' : signedTotal(it.gp)} color={it.gp == null ? undefined : it.gp < 0 ? BAD : GOOD} />
    </div>
  )
}
// Sub-category sheet: 6 stat tiles, COGS build-up per unit, then its SKUs (tap → SKU sheet, with ‹ back).
function subSheet(ctx, it) {
  const { p, sh, source } = ctx
  const partial = p.cov(p.month).partial, prevLabel = mon3(addMonths(p.month, -1))
  const kids = rankItems(it.node.items.map(r => itemOfSku(r, p.skus, ctx.d.srcRange, ctx.isAll)), x => x.sales)
  const rowsForBuild = source === 'import' ? it.node.items.map(r => ({ ...r, fc: (r.frt || 0) + (r.cha || 0) })) : it.node.items
  return {
    title: it.name,
    subtitle: [nSkus(it.n), it.cat, it.src, monthLabel(p.month)].filter(Boolean).join(' · '),
    body: <>
      {statTiles(it)}
      <SectionHead>COGS build-up · per unit</SectionHead>
      <div style={{ margin: '6px 0 4px' }}><BuildUp parts={buildUpOf(rowsForBuild, p.skus)} /></div>
      <SectionHead right="by sales 60d">SKUs</SectionHead>
      {kids.map((k, i) => <CostRow key={k.id} it={k} partial={partial} prevLabel={prevLabel} onClick={() => sh.setSheet({ type: 'sku', row: k.row, back: { type: 'sub', it } })} last={i === kids.length - 1} />)}
    </>,
  }
}
// SKU sheet: path line (back link), the same stat tiles, then the drawer's content as phone rows (pcPhoneSku.jsx).
function skuSheet(ctx, row0, back) {
  const { p, sh, source } = ctx
  const row = p.freshRow ? p.freshRow(row0) : row0
  const it = itemOfSku(row, p.skus, ctx.d.srcRange, ctx.isAll)
  const rv = p.rv?.can ? p.rv : null
  // Approve & next: the next SKU to review opens in the same sheet; none left → back to the list.
  const onNext = rv ? nx => (nx ? sh.setSheet({ type: 'sku', row: p.freshRow({ k: nx.k, m: rv.month }), back, review: true }) : sh.setSheet(null)) : null
  const r = source === 'import' ? { ...row, fc: (row.frt || 0) + (row.cha || 0) } : row
  const s = p.skus[row.k] || {}
  return {
    title: row.k,
    subtitle: <SkuPath cat={s.cat} sub={s.sub} src={it.src} month={monthLabel(row.m)} onBack={back ? () => sh.setSheet(back) : null} />,
    body: <>
      {statTiles(it)}
      <SkuPhoneDetail source={source} sku={row.k} month={row.m} row={r} skuInfo={s} rv={rv} months={ctx.d.range} onNext={onNext} />
    </>,
  }
}

// ── Packaging (2026-12-11; phone redesign 2026-12-12) ──────────────────────────────────────────────────────────────
// Preview strip → KPIs (2 × 3) → Review (one compact row, reviewers) → Materials → Rate movement → Cost by product →
// Bought vs used → Vendor spend → Data health (admins + reviewers: top 4 checks + "View all"). Each list: row cards, top 8
// + "View all (N)" (search, sort chips, filter chips). Sections live in pcPhonePkg.jsx. No sideways-scrolling tables.
function PackagingPhone({ range, onEnd, filtersOpen, setFiltersOpen, onHeader, onSub, tabletBar, layout }) {
  const p = usePkgPage(range, onEnd)
  const { d, x } = p
  const [sheet, setSheet] = useState(null) // packaging SKU key
  const [prod, setProd] = useState(null) // product / sub-category row (components sheet)
  const [attAll, setAttAll] = useState(false)
  const [save, setSave] = useState(null) // Vendor savings type row
  const [full, setFull] = useState(null)
  const [gapOpen, setGapOpen] = useState(null)
  const [allChecks, setAllChecks] = useState(false)
  const [reviewOpen, setReviewOpen] = useState(false)
  const sumOf = l => (l.length === 1 ? l[0] : `${l.length} selected`)
  const items = [['type', 'Packaging type'], ['vendor', 'Vendor']].filter(([k]) => p.f[k].length).map(([k, label]) => ({ key: k, label, text: sumOf(p.f[k]) }))
  const stripKey = JSON.stringify(items)
  const strip = { items, onRemove: k => p.setFilter(k, []), onClear: p.clear }
  useEffect(() => { onHeader?.({ count: items.length, strip }) }, [stripKey]) // eslint-disable-line react-hooks/exhaustive-deps -- the key covers the items
  useEffect(() => () => onHeader?.(null), [onHeader])
  const tablet = tabletBar ? { source: 'packaging', onSub, filterCount: items.length, onFilters: () => setFiltersOpen(true), strip } : null
  if (p.loading && !d) return <PhoneSkeleton tablet={tablet} />
  if (p.error && !d) return <Frame tablet={tablet}><Card title="Packaging"><div style={{ color: BAD, fontSize: 13 }}>Couldn't load the Packaging view: {p.error}</div></Card></Frame>
  if (!d || !x) return null
  const filterRows = [['type', 'Packaging type', 'types', d.filters.types], ['vendor', 'Vendor', 'vendors', d.filters.vendors]].map(([key, label, noun, opts]) => {
    const sel = p.f[key]
    return { key, label, noun, multi: true, options: opts.map(v => ({ value: v })), selected: sel, set: sel.length > 0, summary: sel.length ? sumOf(sel) : 'All', onApply: v => p.setFilter(key, v || []) }
  })
  const rv = p.rv, rs = rv.summary
  const cards = d.gapCards || []
  const openGap = c => { p.openGap(c); setGapOpen(c) }
  const gl = gapOpen && d.gaps ? d.gaps[gapOpen.key] || [] : []
  const gv = gapOpen ? GAP_VAL[gapOpen.key] || (() => 0) : () => 0
  const pick = k => { setProd(null); setSheet(k) }
  // Needs attention (the laptop's lines): a chip on the cost explorer, a Bought vs used group, or the Data health list.
  const att = pkgAttention(d, x, {
    chip: c => { p.setMonth(d.endMonth); p.setChip(c); scrollToId('pkg-materials') },
    bu: () => scrollToId('pkg-bought-used'),
    noBom: () => { const c = cards.find(y => y.key === 'noBom'); if (c) openGap(c); else scrollToId('pkg-bought-used') },
    vcheck: () => p.setVcOpen(true),
  })
  // Trend card: Domestic's MasterTrendCard with the laptop's six tiles; points = each month of the range.
  const tiles = Object.fromEntries(packagingTiles(d).map(t => [t.key, t]))
  const pc = t => (t.raw?.v == null ? null : t.raw.v * 100)
  const tsub = t => [t.partial, t.sub].filter(Boolean).join(' · ')
  const abs = t => (t.raw?.v == null ? { deltasHidden: true } : { deltaText: `${t.raw.v >= 0 ? '▲' : '▼'}${Math.abs(t.raw.v).toLocaleString('en-IN')}`, deltaColor: M.muted, deltaTextSuffix: ' vs prev' })
  const metrics = [
    { key: 'spend', label: tiles.spend.label, tileLabel: 'Spend', value: tiles.spend.value, delta: pc(tiles.spend), deltaNeutral: true, sub: tsub(tiles.spend), point: r => r.spend, fmtPoint: total },
    { key: 'perUnit', label: tiles.perUnit.label, tileLabel: 'Per unit', value: tiles.perUnit.value, delta: pc(tiles.perUnit), lowerIsBetter: true, sub: tsub(tiles.perUnit), point: r => r.perUnit, fmtPoint: unit },
    { key: 'ofGoods', label: tiles.ofGoods.label, tileLabel: '% of goods', value: tiles.ofGoods.value, delta: pc(tiles.ofGoods), deltaPts: true, lowerIsBetter: true, sub: tsub(tiles.ofGoods), point: r => r.ofGoods, fmtPoint: v => pctTxt(v) },
    { key: 'skus', label: tiles.skus.label, tileLabel: 'SKUs bought', value: tiles.skus.value, ...abs(tiles.skus), sub: tsub(tiles.skus), point: r => r.skus, fmtPoint: v => Math.round(v).toLocaleString('en-IN') },
    { key: 'master', label: tiles.master.label, tileLabel: 'Master-priced', value: tiles.master.value, delta: pc(tiles.master), lowerIsBetter: true, sub: tsub(tiles.master), point: r => r.master, fmtPoint: total },
    { key: 'moved', label: tiles.moved.label, tileLabel: 'Rate moved', value: tiles.moved.value, ...abs(tiles.moved), sub: tsub(tiles.moved), point: r => r.moved, fmtPoint: v => Math.round(v).toLocaleString('en-IN') },
  ]
  const trendRows = (d.series || []).map(y => ({ date: `${y.m}-01`, spend: y.spend, perUnit: y.perUnit, ofGoods: y.ofGoods, skus: y.skus, master: y.master, moved: y.moved }))
  // Vendor savings: Domestic's card; "sub-category" rows are packaging types here.
  const typeOfSku = Object.fromEntries(x.multiVendor.map(m => [m.sku, { sub: m.type || 'No type', cat: 'Packaging' }]))
  const svCtx = { p: { skus: typeOfSku }, sh: { setSheet: y => setSave(y.x), full, setFull } }
  const saving = x.multiVendor.reduce((a, m) => a + (m.saving || 0), 0)
  const shell = <>
    <FilterSheet open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Packaging filters" rows={filterRows} onReset={p.clear} />
    <BottomSheet open={!!sheet} onClose={() => setSheet(null)} title={sheet ? (x.matBy.get(sheet)?.sku || sheet) : ''} subtitle={sheet ? [x.matBy.get(sheet)?.type, x.matBy.get(sheet)?.name].filter(Boolean).join(' · ') : ''}>
      {sheet && <PkgDetail k={sheet} month={d.endMonth} months={d.range} rv={rv} d={d} phone onNext={reviewOpen ? it => setSheet(it ? it.k : null) : undefined} />}
    </BottomSheet>
    <BottomSheet open={!!prod} onClose={() => setProd(null)} title={prod ? (p.view === 'sub' ? prod.sub : prod.k) : ''} subtitle={prod ? [prod.cat, p.view === 'sub' ? `${prod.n} SKUs` : prod.sub].filter(Boolean).join(' · ') : ''}>
      {prod && <ComponentsBody row={prod} d={d} matBy={x.matBy} onPick={pick} />}
    </BottomSheet>
    <BottomSheet open={attAll} onClose={() => setAttAll(false)} title="Needs attention" subtitle={`${att.length} lines`}>
      {att.map((a, i) => <AttRow key={a.key} a={a} last={i === att.length - 1} onPick={y => { setAttAll(false); setTimeout(() => y.onClick(), 350) }} />)}
    </BottomSheet>
    {/* Vendor savings: rates more than 2× apart (likely a different item or unit), listed, not counted */}
    <BottomSheet open={p.vcOpen} onClose={() => p.setVcOpen(false)} title="Check: likely a different item or unit" subtitle={`${x.vendorCheck.length} SKUs · rates more than 2× apart · not in Vendor savings · ${rangeShortOf(d)}`}>
      {x.vendorCheck.map(it => { const t = it.vendors.reduce((a, v) => a + v.qty, 0); return (
        <div key={it.key} className="pkg-vcheck-row" style={{ borderBottom: `1px solid ${M.line}`, padding: '10px 0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><b style={{ fontSize: M.type.listValue }}>{it.sku}</b><span style={{ fontSize: 12, color: M.muted, ...NUMS }}>{total(it.savingRaw)} / mo not counted</span></div>
          <div style={{ fontSize: 12, color: M.muted }}>{[it.type, checkWhyText(it)].filter(Boolean).join(' · ')}</div>
          {it.vendors.map(v => <div key={v.vendor} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto auto', gap: 8, fontSize: 12.5, color: M.ink, marginTop: 4, ...NUMS }}>
            <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.vendor}</span>
            <span style={{ color: M.muted }}>{fmtQty(v.qty)} · {t ? Math.round(v.qty / t * 100) : 0}%</span><b>{unit(v.rate)}</b></div>)}
        </div>) })}
    </BottomSheet>
    {/* Vendor savings type row → its packaging SKUs and vendors (Domestic's 'save' sheet, same layout). */}
    <BottomSheet open={!!save} onClose={() => setSave(null)} title={save?.sub || ''} subtitle={save ? `${nSkus(save.n)} with 2+ vendors · ${total(save.saving)} / month at the best rate` : ''}>
      {save && save.items.map(it => (
        <div key={it.key} style={{ borderBottom: `1px solid ${M.line}`, padding: '10px 0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><b style={{ fontSize: M.type.listValue }}>{it.sku}</b><b style={{ fontSize: M.type.listValue, ...NUMS }}>{total(it.saving)}</b></div>
          {it.name && <div style={{ fontSize: 12, color: M.muted }}>{it.name}</div>}
          {it.vendors.map(v => <div key={v.vendor} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto auto', gap: 8, fontSize: 12.5, color: M.ink, marginTop: 4, ...NUMS }}>
            <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.vendor}</span>
            <b>{unit(v.rate)}</b><span style={{ width: 54, textAlign: 'right', color: v.gapPct ? BAD : GOOD }}>{v.gapPct ? `+${pctTxt(v.gapPct)}` : 'best'}</span></div>)}
        </div>))}
    </BottomSheet>
    {!d.gapsHidden && <FullScreenList open={allChecks} onClose={() => setAllChecks(false)} title="Data health" noun="checks" items={cards}
      sorts={[{ key: 'v', label: '₹ at stake', value: c => c.value, format: () => '' }, { key: 'n', label: 'Count', value: c => c.count, format: () => '' }]} initialSort="v"
      name={c => c.title} searchText={c => `${c.title} ${c.fix}`} tallChips
      renderRow={c => <Row name={c.title} line1={`${c.count.toLocaleString('en-IN')} · Fix in ${c.fix}`} line2={c.scope ? c.scope[0].toUpperCase() + c.scope.slice(1) : ''} value={c.value ? total(c.value) : c.count.toLocaleString('en-IN')} onClick={() => openGap(c)} />} />}
    <FullScreenList open={!!gapOpen} onClose={() => setGapOpen(null)} title={gapOpen?.title || ''} noun="items" items={gl}
      sorts={[{ key: 'v', label: gapOpen?.kind === 'revenue' ? 'Revenue 60d' : '₹', value: gv, format: it => total(gv(it)) }]} initialSort="v"
      name={gapName} sub={gapSub} searchText={it => `${gapName(it)} ${gapSub(it)}`}
      renderRow={it => <PRow name={gapName(it)} right={gv(it) ? total(gv(it)) : null} mid={[it.vendor, it.ledger, it.date && fmtDate(it.date), [it.sub, it.cat].filter(Boolean).join(' · ')].filter(Boolean).join(' · ')} low={it.reason} />}
      footer={() => (!d.gaps ? <div style={{ padding: 12, fontSize: 13, color: p.gapsError ? BAD : M.muted }}>{p.gapsError ? `Couldn't load: ${p.gapsError}` : 'Loading the list…'}</div> : null)} />
    {rv.can && <FullScreenList open={reviewOpen} onClose={() => { setReviewOpen(false); rv.setOpen(false) }} title={`Review · ${monthLabel(rv.month)}`} noun="SKUs"
      items={rv.items} sorts={[{ key: 'value', label: 'Value bought', value: it => it.value || 0, format: it => total(it.value) }, { key: 'rate', label: 'Rate', value: it => it.rate || 0, format: it => unit(it.rate) }]}
      name={it => it.sku} sub={it => it.reasons.map(r => r.text).slice(0, 2).join(' · ') || 'Adjusted'} searchText={it => `${it.sku} ${it.name || ''}`}
      groupOf={it => (it.status === 'approved' ? 'Approved' : it.tier === 'info' ? 'Also flagged' : 'To review')} initialGroup="To review" tallChips
      renderRow={it => <PRow name={it.sku} right={total(it.value)} mid={[it.status === 'approved' ? `✓ ${String(it.approvedBy || '').split('@')[0]}` : it.adjusted ? '✎ adjusted' : null, it.type, it.name].filter(Boolean).join(' · ')}
        low={it.reasons.map(r => r.text).join(' · ') || 'Adjusted'} onClick={() => setSheet(it.k)} />}
      onSelect={it => setSheet(it.k)} footer={() => <div style={{ padding: '10px 14px calc(10px + var(--safe-bottom))', borderTop: `1px solid ${M.line}`, background: '#fff', display: 'grid', gap: 6 }}>
        <span style={{ fontSize: 12.5, color: M.muted }}>Sign-off is the same on every tab: {rs?.signoffCounts?.open ?? 0} items open, {rs?.signoffCounts?.pkgOpen ?? 0} of them packaging.</span><SignoffBox rv={rv} phone /></div>} />}
  </>
  const top = cards.slice(0, 4)
  return (
    <Frame tablet={tablet} shell={shell}>
      <PreviewStrip tall />
      {rv.can && rs && !rs.error && <PkgReviewRow rs={rs} onOpen={() => { setReviewOpen(true); rv.setOpen('open') }} />}
      <MasterTrendCard key="packaging" metrics={metrics} rawRows={trendRows} groupTrend={groupSumTrend} start={`${d.startMonth}-01`} end={`${d.endMonth}-28`} granularity="monthly" layout={layout} />
      <Attention att={att} endM={monthLabel(d.endMonth)} setSheet={() => setAttAll(true)} />
      <MaterialsSection x={x} p={p} d={d} onPick={setSheet} />
      <MovementSection d={d} x={x} onPick={setSheet} />
      <Savings ctx={svCtx} list={x.multiVendor} saving={saving} rangeL={`${rangeShortOf(d)}, ₹ per month`} />
      <ProductsSection d={d} x={x} view={p.view} setView={p.setView} onOpen={setProd} />
      <BoughtUsedSection d={d} x={x} onPick={setSheet} />
      {!d.gapsHidden && cards.length > 0 && <PCard id="pc-gaps" title="Data health" sub="Packaging checks · same lists as the laptop · tap one for its items">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 8 }}>
          {top.map(c => (
            <button key={c.key} type="button" onClick={() => openGap(c)}
              style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, minHeight: 104, textAlign: 'left', border: 'none', borderRadius: 12, background: '#f4f3ef', padding: 10, fontFamily: 'var(--font)', color: M.ink, cursor: 'pointer' }}>
              <span style={{ fontSize: 12.5, fontWeight: 600, lineHeight: 1.3, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{c.title}</span>
              <span style={{ fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap', ...NUMS }}>{c.value ? total(c.value) : '—'}<span style={{ fontSize: 12, fontWeight: 600, color: M.muted }}> · {c.count.toLocaleString('en-IN')}</span></span>
              <span style={{ fontSize: 12, color: M.muted, marginTop: 'auto', lineHeight: 1.3 }}>Fix in <b style={{ color: M.green, fontWeight: 600 }}>{c.fix}</b></span>
            </button>))}
        </div>
        {cards.length > 4 && <ShowAll onClick={() => setAllChecks(true)}>View all {cards.length}</ShowAll>}
      </PCard>}
    </Frame>
  )
}
