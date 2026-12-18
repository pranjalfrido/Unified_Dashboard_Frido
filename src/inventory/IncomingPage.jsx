// Inventory → Incoming: what is still due from vendors on open purchase orders.
// Data: POST /api/inward { mode: 'incoming' } (rules in api/_inward_core.js, INCOMING_SQL) + Inventory
// Health's own feed for current stock / Avg sale / DOI (invData), so those match Health exactly.
// One vendor order appears many times in Unicommerce (per warehouse, per carton lot, -RTD); the server
// already folds those into one order line, so every number here counts each order once.
import { useMemo, useState } from 'react'
import { IC } from './theme.jsx'
import Seg from './Seg.jsx'
import { C } from '../utils.js'
import { usePhone } from './useInward.js'
import { Card, InwardTable } from './InwardPage.jsx'
import { stockIndex, attachStock, fmtUnits, fmtDayYear } from './inwardUtils.js'

const M = C.m

// Status colours: fixed status tiers (not theme accents) — see theme-token rules.
const STATUS_COLOR = { due30: '#0D9E68', later: '#6B7280', arriving: '#D97706', stale: '#B91C1C', noeta: '#6B7280', full: '#2563EB' }
const STATUS_HELP = {
  due30: 'Expected date is today or within the next 30 days.',
  later: 'Expected date is more than 30 days away.',
  arriving: 'Past the expected date, but a GRN came in within the last 30 days — stock is still arriving.',
  stale: 'Past the expected date and no GRN in the last 30 days (or none ever). Chase the vendor or close the PO.',
  noeta: 'No expected delivery date on the PO.',
  full: 'Everything ordered has been received, but the PO is still open in Unicommerce. Close it.',
}

function StatusTag({ status, label }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: IC.t2 }}>
      <span style={{ width: 7, height: 7, borderRadius: 4, background: STATUS_COLOR[status] || IC.t3, flexShrink: 0 }} />{label}
    </span>
  )
}

// One tile per status (desktop: same chrome as Inward's KPI tiles; phone: compact card). Click = filter.
function StatusTile({ tile, active, onClick, isPhone }) {
  const value = tile.id === 'full' ? `${fmtUnits(tile.lines)} lines` : `${fmtUnits(tile.pending)} pcs`
  const sub = tile.id === 'full' ? `${fmtUnits(tile.pos)} POs to close`
    : `${fmtUnits(tile.lines)} lines · ${fmtUnits(tile.pos)} POs${tile.unclear ? ` · ${fmtUnits(tile.unclear)} unit unclear` : ''}`
  return (
    <button type="button" aria-pressed={active} onClick={onClick} title={`${STATUS_HELP[tile.id]} Click to show only these lines.`}
      className={isPhone ? undefined : 'card-hoverable'}
      style={{ textAlign: 'left', cursor: 'pointer', fontFamily: 'var(--font)', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4,
        background: isPhone ? M.card : IC.surface, borderRadius: isPhone ? M.radius.card : 16, padding: isPhone ? '10px 12px' : '12px 16px',
        border: `1px solid ${active ? STATUS_COLOR[tile.id] : (isPhone ? M.line : IC.border)}`, boxShadow: active ? `inset 0 0 0 1px ${STATUS_COLOR[tile.id]}` : 'none' }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: isPhone ? 10 : 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.05em', color: isPhone ? M.muted : IC.t3, lineHeight: 1.25 }}>
        <span style={{ width: 7, height: 7, borderRadius: 4, background: STATUS_COLOR[tile.id], flexShrink: 0 }} />{tile.label}
      </span>
      <span style={{ fontSize: isPhone ? 18 : 24, fontWeight: 700, color: isPhone ? M.ink : IC.t1, fontVariantNumeric: 'tabular-nums', letterSpacing: '-.02em', lineHeight: 1.1 }}>{value}</span>
      <span style={{ fontSize: isPhone ? 11 : 11.5, color: isPhone ? M.muted : IC.t3, lineHeight: 1.35 }}>{sub}</span>
    </button>
  )
}

const qtyText = (l, key) => (l.unit === 'unclear' ? 'unit unclear' : fmtUnits(l[key]))
const hit = (q, ...vals) => vals.some(v => String(v || '').toLowerCase().includes(q))

export default function IncomingPage({ data, loading, error, invData, invLoading }) {
  const { isPhone, width } = usePhone()
  const [status, setStatus] = useState('all')
  const [q, setQ] = useState('')

  const statuses = useMemo(() => data?.statuses || [], [data])
  const labelOf = useMemo(() => Object.fromEntries(statuses.map(s => [s.id, s.label])), [statuses])
  const lines = useMemo(() => {
    const cols = data?.lineCols || []
    const skus = data?.skus || {}
    return (data?.lines || []).map(a => {
      const l = Object.fromEntries(cols.map((c, i) => [c, a[i]]))
      const s = skus[l.sku] || {}
      return { ...l, name: s.name || l.sku, category: s.category, subCategory: s.subCategory, _key: `${l.po}|${l.sku}` }
    })
  }, [data])

  // Search applies to every table and the tiles; the status pill only to the tables.
  const searched = useMemo(() => {
    const n = q.trim().toLowerCase()
    return n ? lines.filter(l => hit(n, l.po, l.sku, l.name, l.vendor, l.facility, l.subCategory)) : lines
  }, [lines, q])
  const shown = useMemo(() => (status === 'all' ? searched : searched.filter(l => l.status === status)), [searched, status])

  // Tiles: one per status — pending pieces (lines with a known unit), lines, POs, unit-unclear lines.
  const tiles = useMemo(() => statuses.map(s => {
    const ls = searched.filter(l => l.status === s.id)
    return {
      ...s, lines: ls.length, pos: new Set(ls.map(l => l.po)).size,
      pending: ls.reduce((a, l) => a + (l.pending || 0), 0),
      unclear: ls.filter(l => l.unit === 'unclear').length,
    }
  }), [statuses, searched])

  // SKU roll-up: incoming pieces by status + current stock / DOI from Inventory Health.
  const idx = useMemo(() => stockIndex(invData), [invData])
  const today = data?.today
  const skuRows = useMemo(() => {
    const m = new Map()
    for (const l of shown) {
      if (l.status === 'full') continue
      if (!m.has(l.sku)) m.set(l.sku, { sku: l.sku, name: l.name, subCategory: l.subCategory, due30: 0, arriving: 0, later: 0, stale: 0, unclear: 0, nextEta: null, vendors: new Set() })
      const g = m.get(l.sku)
      g.vendors.add(l.vendor)
      if (l.unit === 'unclear') g.unclear++
      else if (g[l.status] != null) g[l.status] += l.pending || 0
      if (l.eta && l.eta >= today &&(!g.nextEta || l.eta < g.nextEta)) g.nextEta = l.eta
    }
    return attachStock([...m.values()], idx).map(g => {
      const soon = g.due30 + g.arriving
      return {
        ...g, vendors: [...g.vendors].join(', '), soon,
        doiWithIncoming: g.avgSale > 0 && g.stock != null ? Math.floor((g.stock + soon) / g.avgSale) : null,
      }
    })
  }, [shown, idx, today])

  const vendorRows = useMemo(() => {
    const m = new Map()
    for (const l of shown) {
      if (!m.has(l.vendor)) m.set(l.vendor, { vendor: l.vendor, sourceType: l.sourceType, pos: new Set(), lines: 0, due30: 0, arriving: 0, stale: 0, staleLines: 0, unclear: 0, maxOverdue: 0, lastGrn: null })
      const g = m.get(l.vendor)
      g.pos.add(l.po); g.lines++
      if (l.unit === 'unclear') g.unclear++
      else if (l.status === 'due30' || l.status === 'arriving' || l.status === 'stale') g[l.status] += l.pending || 0
      if (l.status === 'stale') g.staleLines++
      if (l.status !== 'full') g.maxOverdue = Math.max(g.maxOverdue, l.overdueDays || 0)
      if (l.lastGrn && (!g.lastGrn || l.lastGrn > g.lastGrn)) g.lastGrn = l.lastGrn
    }
    return [...m.values()].map(g => ({ ...g, pos: g.pos.size, _key: g.vendor }))
  }, [shown])

  const num = (key, label, extra) => ({ key, label, num: true, text: r => fmtUnits(r[key]), csv: r => r[key] ?? '', ...extra })
  const dateCol = (key, label) => ({ key, label, text: r => fmtDayYear(r[key]), csv: r => r[key] || '' })

  const skuCols = [
    { key: 'sku', label: 'SKU' },
    { key: 'name', label: 'Product', maxWidth: 220 },
    num('stock', 'Current stock', { text: r => (r.stock == null ? (invLoading ? '…' : '—') : fmtUnits(r.stock)) }),
    num('avgSale', 'Avg sale /day', { text: r => (r.avgSale == null ? '—' : fmtUnits(r.avgSale)) }),
    // Sorting by DOI ranks only SKUs that sell (no Avg sale → DOI means nothing, so those go last);
    // equal DOI → faster seller first (ascending), so the biggest stock-outs lead the list.
    num('doi', 'DOI', { text: r => (r.doi == null || !(r.avgSale > 0) ? '—' : `${r.doi} d`), sort: r => (r.avgSale > 0 && r.doi != null ? r.doi - Math.min(r.avgSale, 1e5) / 1e6 : null) }),
    num('due30', 'Due ≤30d'),
    num('arriving', 'Overdue, arriving'),
    num('doiWithIncoming', 'DOI incl. these two', { text: r => (r.doiWithIncoming == null ? '—' : `${r.doiWithIncoming} d`) }),
    num('stale', 'Overdue, stale'),
    num('later', 'Due later'),
    dateCol('nextEta', 'Next expected'),
    num('unclear', 'Carton lines, unit unclear'),
    { key: 'vendors', label: 'Vendors', maxWidth: 220 },
  ]
  const vendorCols = [
    { key: 'vendor', label: 'Vendor', maxWidth: 240 },
    { key: 'sourceType', label: 'Type' },
    num('pos', 'Open POs'),
    num('lines', 'Order lines'),
    num('due30', 'Due ≤30d'),
    num('arriving', 'Overdue, arriving'),
    num('stale', 'Overdue, stale'),
    num('staleLines', 'Stale lines'),
    num('unclear', 'Unit-unclear lines'),
    num('maxOverdue', 'Most days overdue', { text: r => (r.maxOverdue ? `${r.maxOverdue} d` : '—') }),
    dateCol('lastGrn', 'Last GRN'),
  ]
  const lineCols = [
    { key: 'po', label: 'PO' },
    { key: 'vendor', label: 'Vendor', maxWidth: 200 },
    { key: 'sku', label: 'SKU' },
    { key: 'name', label: 'Product', maxWidth: 200 },
    { key: 'facility', label: 'Warehouse' },
    dateCol('raised', 'Raised'),
    dateCol('eta', 'Expected'),
    { key: 'status', label: 'Status', text: r => labelOf[r.status] || r.status, render: r => <StatusTag status={r.status} label={labelOf[r.status] || r.status} /> },
    num('ordered', 'Ordered', { text: r => qtyText(r, 'ordered') }),
    num('received', 'Received'),
    num('pending', 'Pending', { text: r => qtyText(r, 'pending') }),
    num('overdueDays', 'Days overdue', { text: r => (r.overdueDays ? `${r.overdueDays} d` : '—') }),
    dateCol('lastGrn', 'Last GRN'),
    num('openCopies', 'Open copies', { csv: r => r.openCopies }),
  ]

  const gap = isPhone ? 12 : 16
  const kpiCols = isPhone ? 2 : width >= 1280 ? 6 : 3
  const filterLabel = status === 'all' ? 'all open lines' : (labelOf[status] || status).toLowerCase()
  const note = data && (
    <>
      Open purchase orders in Unicommerce{data.asOf ? `, data as of ${data.asOf.slice(0, 16)}` : ''}. Each vendor order is counted once,
      however many warehouse or carton copies it has. Received = GRNs. Pending pieces are shown for plain SKUs and for carton SKUs
      whose piece count is confirmed by a second copy of the order; other carton lines are listed with status and dates only ("unit unclear").
      {data.unresolved?.lines ? ` ${fmtUnits(data.unresolved.lines)} open lines for raw material or SKUs not in the SKU master are not shown.` : ''}
    </>
  )
  const skel = h => <div aria-busy="true" style={{ height: h, borderRadius: isPhone ? M.radius.card : 16, background: isPhone ? '#ebe8e1' : IC.surface, opacity: 0.7 }} />

  return (
    <div style={{ background: isPhone ? M.bg : IC.page, flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden',
      padding: isPhone ? '12px 16px 96px' : width >= 1280 ? '0px 24px 40px' : '0px 20px 40px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: isPhone ? gap : 18 }}>
      {error && !data && <div role="alert" style={{ padding: '12px 14px', borderRadius: 12, background: C.red.bg, border: `1px solid ${C.red.bd}`, color: C.red.tx, fontSize: 12.5 }}>⚠ {error}</div>}
      {note && <div style={{ fontSize: 12, color: isPhone ? M.muted : IC.t3, lineHeight: 1.5, maxWidth: 1100 }}>{note}</div>}

      {!data && loading ? skel(isPhone ? 260 : 96) : data && (
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${kpiCols}, minmax(0, 1fr))`, gap: 10 }}>
          {tiles.map(t => (
            <StatusTile key={t.id} tile={t} isPhone={isPhone} active={status === t.id} onClick={() => setStatus(s => (s === t.id ? 'all' : t.id))} />
          ))}
        </div>
      )}

      {data && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          {isPhone ? (
            <select value={status} onChange={e => setStatus(e.target.value)} aria-label="Status"
              style={{ width: '100%', minHeight: 44, fontSize: 16, padding: '0 10px', borderRadius: 9, border: `1px solid ${M.line}`, background: '#fff', color: M.ink, fontFamily: 'var(--font)' }}>
              <option value="all">All open lines</option>
              {statuses.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          ) : (
            <Seg label="Status" value={status} onChange={setStatus}
              options={[{ value: 'all', label: 'All open' }, ...statuses.map(s => ({ value: s.id, label: s.label }))]} />
          )}
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search PO, SKU, product, vendor, warehouse" aria-label="Search incoming"
            style={{ width: isPhone ? '100%' : 300, boxSizing: 'border-box', minHeight: isPhone ? 44 : 32, fontSize: isPhone ? 16 : 12.5, padding: '0 12px', borderRadius: 9,
              border: `1px solid ${q ? IC.accBorder : (isPhone ? M.line : IC.border2)}`, background: isPhone ? '#fff' : IC.surface, color: IC.t1, fontFamily: 'var(--font)', outline: 'none' }} />
        </div>
      )}

      {data && (
        <Card isPhone={isPhone} inlineHeader title="Stock cover with incoming"
          sub={`By SKU, ${filterLabel}. Lowest DOI first (SKUs with sales). "DOI incl. these two" adds pieces due in 30 days and overdue-but-arriving to current stock.`}>
          <InwardTable columns={skuCols} rows={skuRows} isPhone={isPhone} filename="incoming_by_sku" title="Stock cover with incoming"
            defaultSort={{ key: 'doi', dir: 'asc' }} phoneKeys={['sku', 'stock', 'doi', 'due30']} />
        </Card>
      )}

      {data && (
        <Card isPhone={isPhone} inlineHeader title="By vendor" sub={`Pending pieces, ${filterLabel}. Most stale pieces first.`}>
          <InwardTable columns={vendorCols} rows={vendorRows} isPhone={isPhone} filename="incoming_by_vendor" title="Incoming by vendor"
            defaultSort={{ key: 'stale', dir: 'desc' }} phoneKeys={['vendor', 'due30', 'arriving', 'stale']} />
        </Card>
      )}

      {data && (
        <Card isPhone={isPhone} inlineHeader title="Open order lines" sub={`One row per vendor order and SKU, ${filterLabel}.`}>
          <InwardTable columns={lineCols} rows={shown} isPhone={isPhone} filename="incoming_order_lines" title="Open order lines"
            defaultSort={{ key: 'overdueDays', dir: 'desc' }} phoneKeys={['po', 'sku', 'status', 'pending']} />
        </Card>
      )}
    </div>
  )
}
