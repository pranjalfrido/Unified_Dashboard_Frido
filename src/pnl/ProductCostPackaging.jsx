import { useEffect, useMemo, useState } from 'react'
import { monthLabel } from './productCostViews.js'
import { unit, total, fmtDate, signedPct } from './productCostFmt.js'
import { TK, NUM, GAP_COLS } from './pcDefs.jsx'
import { Drawer, GapList } from './pcParts.jsx'
import { SecondBar, DeskSkeleton, DeskMessage, DCard, DRow, Seg, KpiTiles, DataHealth } from './pcDesk.jsx'
import { ReviewBar, SignoffBox, AdjustmentLog } from './pcReviewDesk.jsx'
import { packagingTiles, componentsText, bookedAs } from './packagingViews.js'
import { PkgDetail, MaterialsTable, ProductsTable, BoughtUsedTable, VendorsTable } from './pkgShared.jsx'
import { usePkgPage, windowText, noBomText } from './pkgPage.js'

// P&L → Product Cost Analysis → Packaging (laptop / desktop ≥ 1024 px). docs/product-cost/PACKAGING_TAB_PLAN.md.
// Same frame as the other tabs: source tabs + filters + search + Download Excel, KPI tiles, Review bar (reviewers),
// cards, Data health (admins + reviewers). Display only: every number comes from /api/product-cost (source 'packaging').
const H2 = { margin: 0, fontFamily: TK.display, fontWeight: 700, fontSize: 16, color: TK.ink }
const muted = { fontSize: 12, color: TK.muted }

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
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0, background: TK.bg, color: TK.ink, fontFamily: TK.text, fontSize: 13 }}>
      <SecondBar tab={tab} onSub={onSub} counts={counts} slicers={slicers} onExport={p.exportAll} />
      <div className="page-scroll pc-scroll" style={{ padding: 0, background: TK.bg }}>
        <div className="pkg-page" style={{ padding: '20px 24px 40px', display: 'flex', flexDirection: 'column', gap: 16, width: '100%', boxSizing: 'border-box', minWidth: 0 }}>
          {p.filtered && <div className="pc-filtered" style={{ fontSize: 12, color: TK.muted, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span>Filtered: {[p.f.type.length && `Type: ${p.f.type.join(', ')}`, p.f.vendor.length && `Vendor: ${p.f.vendor.join(', ')}`, p.f.search.trim() && `Search: ${p.f.search.trim()}`].filter(Boolean).join(' · ')}</span>
            <button type="button" onClick={p.clear} style={{ border: 'none', background: 'none', color: TK.green, fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }}>Clear</button>
            <span style={{ color: TK.faint }}>KPI tiles cover all packaging; the tables follow the filters</span>
          </div>}
          <KpiTiles tiles={packagingTiles(d)} />
          <ReviewBar rv={p.rv} />
          <Materials p={p} />
          <DRow cols="minmax(0, 1fr) minmax(0, 1fr)" className="pc-row2">
            <Movement p={p} />
            <Vendors p={p} />
          </DRow>
          <ByProduct p={p} />
          <BoughtUsed p={p} />
          {!d.gapsHidden && cards.length > 0 && <DataHealth cards={cards} atStake={atStake} onOpen={p.openGap} />}
        </div>
      </div>
      <Drawer open={!!p.sel && !p.rv.open} onClose={() => p.setSel(null)} title={p.sel ? (x.matBy.get(p.sel)?.sku || p.sel) : ''} sub={p.sel ? [x.matBy.get(p.sel)?.type, x.matBy.get(p.sel)?.name].filter(Boolean).join(' · ') || '—' : ''}>
        {p.sel && <PkgDetail k={p.sel} month={d.endMonth} months={d.range} rv={p.rv} d={d} />}
      </Drawer>
      <Drawer open={!!p.gap} onClose={() => p.setGap(null)} title={p.gap?.title || ''} sub={p.gap ? `${p.gap.count.toLocaleString('en-IN')} items · fix in ${p.gap.fix}` : ''}>
        {p.gap && (!d.gaps ? <div style={{ fontSize: 12.5, color: p.gapsError ? TK.red : TK.muted }}>{p.gapsError ? `Couldn't load: ${p.gapsError}` : 'Loading the list…'}</div>
          : <GapList list={d.gaps[p.gap.key] || []} cols={def[0]} toRow={def[1]} name={p.gap.key} />)}
      </Drawer>
      {p.rv.can && <PkgReviewDrawer p={p} />}
    </div>
  )
}

function Materials({ p }) {
  const { d, x } = p
  return (
    <DCard id="pkg-materials" title={<div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}><h2 style={H2}>Packaging materials</h2><span style={{ ...NUM, ...muted, fontSize: 13, fontWeight: 600 }}>{x.materials.length.toLocaleString('en-IN')} packaging SKUs</span></div>}
      note={`Bought ${monthLabel(d.startMonth)} – ${monthLabel(d.endMonth)} · rate = what Product Cost uses (Tally weighted rate, carried forward, else the master) · click a row for its lines, rate history and products`}>
      <MaterialsTable d={d} rows={x.materials} onRow={r => p.setSel(r.k)} picked={p.sel} />
    </DCard>
  )
}

function Movement({ p }) {
  const { d, x } = p
  const [dir, setDir] = useState('up')
  const list = x.movers[dir]
  const prev = monthLabel(d.range.at(-2) || d.endMonth)
  return (
    <DCard id="pkg-movement" title="Rate movement" note={`${monthLabel(d.endMonth)} vs ${prev} · ${x.movers.n} packaging SKUs moved · click for the monthly trend`} action={<Seg value={dir} onChange={setDir} options={[['up', 'Increases'], ['down', 'Decreases']]} />}>
      <div className="pkg-movers" style={{ display: 'flex', flexDirection: 'column', marginTop: 8 }}>
        {!list.length && <div style={{ ...muted, padding: '10px 0' }}>No {dir === 'up' ? 'increases' : 'decreases'} this month.</div>}
        {list.map(m => (
          <button key={m.k} type="button" onClick={() => p.setSel(m.k)} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto auto', gap: 12, alignItems: 'center', padding: '9px 0', border: 'none', borderTop: `1px solid ${TK.line}`, background: 'none', textAlign: 'left', cursor: 'pointer', fontFamily: TK.text, color: TK.ink }}>
            <span style={{ minWidth: 0 }}><b style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.sku}</b><span style={{ ...muted, display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name || m.type || '—'}</span></span>
            <span style={{ ...NUM, fontSize: 12.5, color: TK.muted, whiteSpace: 'nowrap' }}>{unit(m.prevRate)} → <b style={{ color: TK.ink }}>{unit(m.rate)}</b></span>
            <span style={{ ...NUM, fontWeight: 700, color: m.chg > 0 ? TK.red : TK.good, whiteSpace: 'nowrap', minWidth: 64, textAlign: 'right' }}>{m.chg > 0 ? '▲' : '▼'} {signedPct(Math.abs(m.chg)).replace('+', '')}</span>
          </button>))}
      </div>
    </DCard>
  )
}

function Vendors({ p }) {
  const { d, x } = p
  const [mode, setMode] = useState('spend')
  const flagged = x.multiVendor.filter(m => m.flag)
  return (
    <DCard id="pkg-vendors" title="Vendor spend" note={mode === 'spend' ? `${monthLabel(d.startMonth)} – ${monthLabel(d.endMonth)} · every packaging purchase in the period` : `Same packaging SKU from 2+ vendors with rates > 5% apart · ${flagged.length} items`}
      action={<Seg value={mode} onChange={setMode} options={[['spend', 'By vendor'], ['multi', `Same item, 2+ vendors (${flagged.length})`]]} />}>
      {/* The list fills the card, which takes Rate movement's height (same row); 300 px when the row stacks. */}
      <div style={{ position: 'relative', flex: 1, minHeight: 300, marginTop: 10 }}>
      {mode === 'spend' ? <VendorsTable rows={x.vendors} fill />
        : <div className="pkg-multi" style={{ position: 'absolute', inset: 0, overflow: 'auto' }}>
          {!flagged.length && <div style={muted}>No packaging SKU bought from 2+ vendors at different rates in the period.</div>}
          {flagged.map(m => (
            <button key={m.k} type="button" onClick={() => p.setSel(m.k)} style={{ display: 'block', width: '100%', textAlign: 'left', border: 'none', borderTop: `1px solid ${TK.line}`, background: 'none', padding: '8px 0', cursor: 'pointer', fontFamily: TK.text, color: TK.ink }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><b>{m.sku}</b><span style={{ ...NUM, color: TK.red, fontWeight: 700 }}>+{(m.gap * 100).toFixed(0)}% · {total(m.extra)} above lowest</span></div>
              <div style={muted}>{m.vendors.map((v, i) => <span key={v.vendor} title={bookedAs(v)}>{i ? ' · ' : ''}{v.vendor}{v.names?.length > 1 ? '*' : ''} {unit(v.rate)}</span>)}</div>
            </button>))}
          {flagged.some(m => m.vendors.some(v => v.names?.length > 1)) && <div style={{ ...muted, padding: '8px 0' }}>* booked under more than one spelling (hover for them); shown as one vendor here, ledger unchanged.</div>}
        </div>}
      </div>
    </DCard>
  )
}

function ByProduct({ p }) {
  const { d, x } = p
  const [open, setOpen] = useState(null)
  const rows = p.view === 'sub' ? x.subRows : x.products
  const over = x.products.filter(r => r.share != null && r.share > 0.3).length
  return (
    <DCard id="pkg-products" title={<div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}><h2 style={H2}>Packaging cost by product</h2><span style={{ ...NUM, ...muted, fontSize: 13, fontWeight: 600 }}>{rows.length.toLocaleString('en-IN')} {p.view === 'sub' ? 'sub-categories' : 'SKUs'} · {over} SKUs over 30% of goods ({monthLabel(d.endMonth)})</span></div>}
      note={`${monthLabel(d.endMonth)} packaging ₹ / unit (as Overall / Domestic / Import) · % of goods = packaging ÷ goods rate · sub-categories weighted by units sold in the last 60 days · ⚑ over 30%`}
      action={<Seg value={p.view} onChange={p.setView} options={[['sub', 'Sub-category'], ['sku', 'SKU']]} />}>
      <ProductsTable view={p.view} rows={rows} onRow={r => setOpen(r)} bomSets={d.bomSets} />
      <Drawer open={!!open} onClose={() => setOpen(null)} title={open ? (open.sub && p.view === 'sub' ? open.sub : open.k) : ''} sub={open ? [open.cat, p.view === 'sku' ? open.sub : `${open.n} SKUs`].filter(Boolean).join(' · ') : ''}>
        {open && <Components set={open.set != null ? d.bomSets[open.set] : null} matBy={x.matBy} row={open} onPick={k => { setOpen(null); p.setSel(k) }} />}
      </Drawer>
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

function BoughtUsed({ p }) {
  const { d, x } = p
  return (
    <DCard id="pkg-bought-used" title="Bought vs used" note={windowText(d)}>
      <div className="pkg-nobom" style={{ fontSize: 12, color: TK.amberInk, background: TK.amberBg, borderRadius: 8, padding: '6px 10px', marginTop: 8 }}>{noBomText(d)} Packaging bought per pack (e.g. a label roll) is compared in the BOM's own unit.</div>
      {d.window?.salesLoaded !== false && <BoughtUsedTable rows={x.boughtUsed} onRow={r => p.setSel(r.k)} />}
    </DCard>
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
