// Inventory history (laptop): the section at the end of Inventory Health, after dead stock. Admin only. Loaded only
// when the section scrolls into view (InventoryHealthPage: LazyOnView + React.lazy). Built only from Health's own
// pieces: GlassCard, KpiTile, Seg, PillToggle, the dead-stock table header/rows, the Inventory Detail table cells,
// StatusChip, the search box and Export button styles, ChartFrame + Recharts.
import React, { useMemo, useState } from 'react'
import { IC, GlassCard, KpiTile, PillToggle, SortableTh, StatusChip } from '../theme.jsx'
import Seg from '../Seg.jsx'
import Sparkline from '../../responsive/Sparkline.jsx'
import { TrendLine, ProductLines } from './Charts.jsx'
import DateField from './DateField.jsx'
import { useHistory, useHistoryFetch, downloadTrend, downloadProduct, downloadDay, productParams, dateParams, defaultProduct } from './api.js'
import {
  num, big, signed, fmtDay, fmtTime, trendCards, movers, productHistory, subSkus, searchAll, resolveDate, compareRows,
  footnotes, scopeLabel, HISTORY_FROM, MAX_DAYS, addDays, dayDiff,
} from './model.js'

const TABS = [{ value: 'trend', label: 'Trend' }, { value: 'product', label: 'Product history' }, { value: 'date', label: 'Stock on a date' }]
const RANGES = [{ value: 7, label: '7d' }, { value: 15, label: '15d' }, { value: 30, label: '30d' }, { value: 'custom', label: 'Custom' }]
const TOP = 20

// Existing Health styles (dead-stock search box, Export button, date input).
const inputStyle = { background: IC.surface, border: `1px solid ${IC.border2}`, borderRadius: 8, padding: '6px 10px', color: IC.t1, fontSize: 12, boxSizing: 'border-box', colorScheme: 'light' }
const btnStyle = { fontSize: 11, color: IC.t2, background: IC.surface, border: `1px solid ${IC.border2}`, borderRadius: 7, padding: '5px 10px', cursor: 'pointer', whiteSpace: 'nowrap' }
const subTitle = { fontSize: 12.5, fontWeight: 600, color: IC.t1 }
const note = { fontSize: 11.5, color: IC.t3 }
const numTd = { padding: '8px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }
const changeColor = v => (v == null || v === 0 ? IC.t2 : v > 0 ? IC.positive : IC.negative)

// Dead-stock table header cell (SubCatStockTable), sortable.
function Th({ label, k, sort, onSort, align = 'right', width }) {
  const on = !!k && sort.key === k
  return (
    <th onClick={k ? () => onSort(k) : undefined} style={{ textAlign: align, padding: '6px 8px', fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.05em', color: on ? IC.t1 : IC.t3, cursor: k ? 'pointer' : 'default', userSelect: 'none', whiteSpace: 'nowrap', background: IC.surface, width }}>
      {label}{on ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
    </th>
  )
}
const Oos = () => <span style={{ display: 'inline-block', padding: '1px 7px', borderRadius: 999, background: `${IC.negative}14`, color: IC.negative, fontWeight: 700, minWidth: 18, textAlign: 'center' }}>0</span>
const Divider = ({ cols }) => <tr style={{ height: 1 }}><td colSpan={cols} style={{ padding: 0, height: 1, background: IC.border }} /></tr>
const Msg = ({ children }) => <div style={{ ...note, padding: '24px 0', textAlign: 'center' }}>{children}</div>

function sortRows(rows, sort) {
  const sign = sort.dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const av = sort.key === 'pct' ? a.pct.v : sort.key === 'abs' ? Math.abs(a.change) : a[sort.key]
    const bv = sort.key === 'pct' ? b.pct.v : sort.key === 'abs' ? Math.abs(b.change) : b[sort.key]
    if (typeof av === 'string') return sign * av.localeCompare(bv)
    return sign * ((av ?? -Infinity) - (bv ?? -Infinity))
  })
}

// A download button: shows "Preparing…" while it works and the error if it fails.
function DownloadBtn({ label, run }) {
  const [state, setState] = useState(null)
  const go = async () => {
    if (state === 'busy') return
    setState('busy')
    try { await run(); setState(null) } catch (e) { console.error('[history] download', e); setState('error') }
  }
  return <button type="button" style={btnStyle} onClick={go} disabled={state === 'busy'}>{state === 'busy' ? 'Preparing…' : state === 'error' ? 'Download failed, retry' : `⭳ ${label}`}</button>
}

// ── Trend ─────────────────────────────────────────────────────────────────────
function TrendTab({ h, onOpenProduct }) {
  const { model, r, preset, custom } = h
  const [metric, setMetric] = useState('total')
  const [level, setLevel] = useState('sub')
  const [q, setQ] = useState('')
  const [sort, setSort] = useState({ key: 'abs', dir: 'desc' })
  const [all, setAll] = useState(false)
  const c = trendCards(model, r)
  const rows = useMemo(() => {
    const m = movers(model, r, level)
    const s = q.trim().toLowerCase()
    return sortRows(s ? m.filter(x => `${x.name} ${x.sub}`.toLowerCase().includes(s)) : m, sort)
  }, [model, r, level, q, sort])
  const onSort = k => setSort(p => (p.key === k ? { key: k, dir: p.dir === 'asc' ? 'desc' : 'asc' } : { key: k, dir: k === 'name' ? 'asc' : 'desc' }))
  const setFrom = v => h.setCustom(p => ({ from: v, to: dayDiff(v, p.to) + 1 > MAX_DAYS ? addDays(v, MAX_DAYS - 1) : p.to }))
  const setTo = v => h.setCustom(p => ({ to: v, from: dayDiff(p.from, v) + 1 > MAX_DAYS ? addDays(v, -(MAX_DAYS - 1)) : p.from }))
  const shown = all ? rows : rows.slice(0, TOP)
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        <PillToggle size="sm" options={RANGES} value={preset} onChange={h.setPreset} />
        {preset === 'custom' && custom && <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <DateField label="From" min={HISTORY_FROM} max={custom.to} value={custom.from} onChange={setFrom} style={{ ...inputStyle, minWidth: 104 }} />
          <span style={note}>→</span>
          <DateField label="To" min={custom.from} max={model.today} value={custom.to} onChange={setTo} style={{ ...inputStyle, minWidth: 104 }} />
        </span>}
        <span style={note}>{fmtDay(r.from)} – {fmtDay(r.to)}{c ? ` · ${c.dataDays} days with data${c.gapDays ? ` · ${c.gapDays} without` : ''}` : ''}{h.loading ? ' · updating…' : ''}</span>
        <span style={{ marginLeft: 'auto' }}><DownloadBtn label="Excel (full range, 3 sheets)" run={() => downloadTrend(model, r, h.params)} /></span>
      </div>

      {!c ? <Msg>No data in this range.</Msg> : <>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10, marginBottom: 14 }}>
          <KpiTile compact label={`Opening · ${fmtDay(c.open.date)}`} value={big(c.open.total)} unit="units" sub={c.open.date !== r.from ? `nearest day with data to ${fmtDay(r.from)}` : 'RTD + RAW + RAW blocked'} />
          <KpiTile compact label={`Closing · ${fmtDay(c.close.date)}`} value={big(c.close.total)} unit="units" sub={c.close.isToday ? `today, as of ${fmtTime(c.close.cutoff)}` : 'at day close'} />
          <KpiTile compact label="Change" value={c.changePct.text} accent={changeColor(c.change)} sub={`${signed(c.change)} units`} />
          <KpiTile compact label="Went OOS in range" value={num(c.wentOos)} unit="SKUs" sub={`${num(c.outAll)} out of stock all period · ${num(c.neverStocked)} never stocked since 20 Oct`} />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <span style={subTitle}>Daily inventory</span>
          <Seg label="Measure" options={[{ value: 'total', label: 'Total' }, { value: 'rtd', label: 'RTD' }, { value: 'raw', label: 'RAW' }]} value={metric} onChange={setMetric} />
        </div>
        <TrendLine days={r.days} metric={metric} />

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', margin: '18px 0 8px' }}>
          <span style={subTitle}>Biggest movers</span>
          <span style={note}>{fmtDay(r.from)} – {fmtDay(r.to)} · click a row for its product history</span>
          <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Seg label="Level" options={[{ value: 'sub', label: 'Sub-category' }, { value: 'sku', label: 'SKU' }]} value={level} onChange={v => { setLevel(v); setAll(false) }} />
            <input placeholder={level === 'sku' ? 'Search SKU / sub-category…' : 'Search sub-category…'} value={q} onChange={e => setQ(e.target.value)} style={{ ...inputStyle, width: 238 }} />
          </span>
        </div>
        <div style={{ maxHeight: 460, overflowY: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, tableLayout: 'fixed' }}>
            <colgroup><col /><col style={{ width: 110 }} /><col style={{ width: 110 }} /><col style={{ width: 110 }} /><col style={{ width: 96 }} /><col style={{ width: 110 }} /><col style={{ width: 120 }} /></colgroup>
            <thead style={{ position: 'sticky', top: 0, background: IC.surface, zIndex: 1 }}>
              <tr>
                <Th label={level === 'sku' ? 'SKU' : 'Sub-category'} k="name" sort={sort} onSort={onSort} align="left" />
                <Th label={`Opening · ${fmtDay(c.open.date)}`} k="open" sort={sort} onSort={onSort} />
                <Th label={`Closing · ${fmtDay(c.close.date)}`} k="close" sort={sort} onSort={onSort} />
                <Th label="Change" k="abs" sort={sort} onSort={onSort} />
                <Th label="Change %" k="pct" sort={sort} onSort={onSort} />
                <Th label="Trend" align="center" sort={sort} />
                {level === 'sku' ? <Th label="OOS days" k="oosDays" sort={sort} onSort={onSort} /> : <Th label="SKUs went OOS" k="wentOos" sort={sort} onSort={onSort} />}
              </tr>
              <Divider cols={7} />
            </thead>
            <tbody>
              {shown.map(m => (
                <tr key={m.key} onClick={() => onOpenProduct(level === 'sku' ? { ms: m.ms } : { cat: m.cat, sub: m.name })} className="inv-sku-row" style={{ borderBottom: `1px solid ${IC.border}`, cursor: 'pointer', height: 30 }}>
                  <td style={{ padding: '8px 12px', fontWeight: 600, color: IC.t1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={`${m.name} (${m.sub})`}>
                    {m.name}<span style={{ marginLeft: 6, fontSize: 10.5, color: IC.t3, fontWeight: 500 }}>({m.sub})</span>
                  </td>
                  <td style={{ ...numTd, color: IC.t2 }}>{num(m.open)}</td>
                  <td style={{ ...numTd, fontWeight: 700 }}>{num(m.close)}</td>
                  <td style={{ ...numTd, color: changeColor(m.change) }}>{m.change > 0 ? '+' : ''}{num(m.change)}</td>
                  <td style={{ ...numTd, fontWeight: 700, color: changeColor(m.change) }}>{m.pct.text}</td>
                  <td style={{ padding: '4px 12px' }}><span style={{ display: 'flex', justifyContent: 'center' }}><Sparkline values={m.spark} width={72} height={18} color={IC.acc} label={`${m.name} trend`} /></span></td>
                  {(() => { const v = level === 'sku' ? m.oosDays : m.wentOos; return <td style={{ ...numTd, color: v ? IC.negative : IC.t2, fontWeight: v ? 700 : 400 }}>{num(v)}</td> })()}
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <Msg>No rows match.</Msg>}
        </div>
        {rows.length > TOP && <div style={{ display: 'flex', justifyContent: 'center', marginTop: 10 }}><button type="button" style={btnStyle} onClick={() => setAll(v => !v)}>{all ? `Show top ${TOP}` : `Show all ${num(rows.length)}`}</button></div>}
      </>}
    </>
  )
}

// ── Product history ───────────────────────────────────────────────────────────
function SkuSearch({ index, value, onPick }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const hits = searchAll(index, q)
  return (
    <div style={{ position: 'relative' }}>
      <input placeholder="Search SKU code or sub-category…" value={q} onChange={e => { setQ(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        role="combobox" aria-expanded={open && hits.length > 0} aria-label="Search SKU" style={{ ...inputStyle, width: 320 }} />
      {open && hits.length > 0 && (
        <div role="listbox" style={{ position: 'absolute', top: '100%', left: 0, marginTop: 4, width: 360, background: IC.surface, border: `1px solid ${IC.border2}`, borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,.08)', zIndex: 5, padding: 4 }}>
          {hits.map(x => (
            <button key={x.type + (x.ms || x.cat + x.sub)} type="button" role="option" aria-selected={x.type === 'sku' ? x.ms === value?.ms : x.sub === value?.sub && !value?.ms} onMouseDown={() => { onPick(x.type === 'sku' ? { ms: x.ms } : { cat: x.cat, sub: x.sub }); setQ(''); setOpen(false) }}
              style={{ display: 'block', width: '100%', textAlign: 'left', padding: '6px 10px', border: 'none', borderRadius: 7, background: 'transparent', cursor: 'pointer', fontSize: 12, color: IC.t1 }}
              onMouseEnter={e => { e.currentTarget.style.background = IC.hoverBg }} onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}>
              {x.type === 'sub' ? <><b style={{ fontWeight: 600 }}>{x.sub}</b><span style={{ color: IC.t3, marginLeft: 8 }}>sub-category · {x.cat} · {x.n} SKUs</span></> : <><b style={{ fontWeight: 600 }}>{x.ms}</b><span style={{ color: IC.t3, marginLeft: 8 }}>{x.sub} · {x.cat}</span></>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function SubSkuList({ h, sel, onPick }) {
  const { rows, noStock } = subSkus(h.model, sel, h.r, h.index.subCount.get(`${sel.cat}|${sel.sub}`))
  return (
    <div style={{ margin: '6px 0 14px' }}>
      <div style={{ ...subTitle, marginBottom: 4 }}>SKUs in {sel.sub} <span style={{ ...note, fontWeight: 400 }}>· click one for its own history{noStock ? ` · ${noStock} more with no stock in range` : ''}</span></div>
      <div style={{ maxHeight: 260, overflowY: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, tableLayout: 'fixed' }}>
          <colgroup><col /><col style={{ width: 110 }} /><col style={{ width: 110 }} /><col style={{ width: 110 }} /><col style={{ width: 90 }} /></colgroup>
          <thead style={{ position: 'sticky', top: 0, background: IC.surface, zIndex: 1 }}>
            <tr><Th label="SKU" align="left" sort={{}} /><Th label={`Opening · ${fmtDay(h.r.from)}`} sort={{}} /><Th label={`Closing · ${fmtDay(h.r.to)}`} sort={{}} /><Th label="Trend" align="center" sort={{}} /><Th label="OOS days" sort={{}} /></tr>
            <Divider cols={5} />
          </thead>
          <tbody>{rows.map(x => (
            <tr key={x.ms} onClick={() => onPick({ ms: x.ms })} className="inv-sku-row" style={{ borderBottom: `1px solid ${IC.border}`, cursor: 'pointer', height: 30 }}>
              <td style={{ padding: '8px 12px', fontWeight: 600, color: IC.t1 }}><span style={{ color: IC.t3, marginRight: 6 }}>›</span>{x.ms}</td>
              <td style={{ ...numTd, color: IC.t2 }}>{num(x.open)}</td><td style={{ ...numTd, fontWeight: 700 }}>{num(x.close)}</td>
              <td style={{ padding: '4px 12px' }}><span style={{ display: 'flex', justifyContent: 'center' }}><Sparkline values={x.spark} width={72} height={18} color={IC.acc} label={`${x.ms} trend`} /></span></td>
              <td style={{ ...numTd, color: x.oosDays ? IC.negative : IC.t2, fontWeight: x.oosDays ? 700 : 400 }}>{num(x.oosDays)}</td>
            </tr>))}</tbody>
        </table>
      </div>
    </div>
  )
}

function ProductTab({ h, sel, setSel }) {
  const r = h.r
  const [allFacs, setAllFacs] = useState(false)
  const res = useHistoryFetch(productParams(h, sel))
  const hist = useMemo(() => productHistory(res.data, r, { allFacilities: allFacs, allList: h.model.facilities, meta: sel?.ms ? h.index.byMs.get(sel.ms) : null }), [res.data, r, allFacs, h.model, h.index, sel])
  const name = sel ? sel.ms || sel.sub : ''
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        <SkuSearch index={h.index} value={sel} onPick={setSel} />
        <span style={note}>{fmtDay(r.from)} – {fmtDay(r.to)} (the Trend range){res.loading ? ' · loading…' : ''}</span>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
          <Seg label="Facilities" options={[{ value: false, label: 'Facilities with stock' }, { value: true, label: `All facilities (${hist?.allCount ?? h.model.facilities.length})` }]} value={allFacs} onChange={setAllFacs} />
          {hist && !hist.empty && <DownloadBtn label={`Download ${name} history`} run={() => downloadProduct(hist, res.data, r)} />}
        </span>
      </div>
      {!sel ? <Msg>Search a SKU or sub-category, or click a row in Biggest movers.</Msg>
        : res.error ? <Msg>History unavailable for {name}. Try again in a minute.</Msg>
        : !hist ? <Msg>Loading {name}…</Msg>
        : hist.empty ? <Msg>No history for {name} in {fmtDay(r.from)} – {fmtDay(r.to)}{h.filtered ? ' with these filters' : ''}.</Msg> : <>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 4 }}>
          <span style={{ fontSize: 15, fontWeight: 700, color: IC.t1 }}>{hist.title}</span>
          <span style={note}>{hist.isSub ? `sub-category · ${hist.cat} · ${hist.skuCount} SKUs summed per facility` : [hist.sub, hist.cat].filter(Boolean).join(' · ')} · {fmtDay(r.from)} – {fmtDay(r.to)} · <span style={{ color: hist.oosDays ? IC.negative : IC.t3, fontWeight: hist.oosDays ? 600 : 400 }}>{hist.oosDays} OOS days (all facilities)</span></span>
        </div>
        <ProductLines hist={hist} />
        <div style={{ ...note, margin: '4px 0 10px' }}>Red 0 / red dot = out of stock at that facility that day (missing = 0, same rule as Health).{!allFacs && hist.stockedCount < hist.allCount ? ` Showing the ${hist.stockedCount} facilities with stock in range.` : ''}</div>
        {hist.isSub && <SubSkuList h={h} sel={sel} onPick={setSel} />}
        <div style={{ maxHeight: 420, overflow: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, tableLayout: 'fixed', minWidth: 140 + 110 * (hist.facilities.length + 1) }}>
            <colgroup><col style={{ width: 150 }} />{hist.facilities.map(f => <col key={f} />)}<col style={{ width: 120 }} /></colgroup>
            <thead style={{ position: 'sticky', top: 0, background: IC.surface, zIndex: 1 }}>
              <tr><Th label="Date" align="left" sort={{}} />{hist.facilities.map(f => <Th key={f} label={f} sort={{}} />)}<Th label="Total" sort={{}} /></tr>
              <Divider cols={hist.facilities.length + 2} />
            </thead>
            <tbody>
              {[...hist.days].reverse().map(d => !d.cells ? (
                <tr key={d.date} style={{ borderBottom: `1px solid ${IC.border}`, height: 30, background: IC.page }}>
                  <td style={{ padding: '8px 12px', color: IC.t2 }}>{fmtDay(d.date)}</td>
                  <td colSpan={hist.facilities.length + 1} style={{ padding: '8px 12px', color: IC.t3, fontStyle: 'italic' }}>No data (sync down)</td>
                </tr>
              ) : (
                <tr key={d.date} style={{ borderBottom: `1px solid ${IC.border}`, height: 30 }}>
                  <td style={{ padding: '8px 12px', color: IC.t1, fontWeight: 600, whiteSpace: 'nowrap' }}>{fmtDay(d.date)}{d.closedEarly && <span style={{ ...note, fontWeight: 400, marginLeft: 6 }}>closed {fmtTime(d.cutoff)}</span>}{d.isToday && <span style={{ ...note, fontWeight: 400, marginLeft: 6 }}>as of {fmtTime(d.cutoff)}</span>}</td>
                  {d.cells.map((v, i) => <td key={i} style={{ ...numTd, color: IC.t2 }}>{v === 0 ? <Oos /> : num(v)}</td>)}
                  <td style={{ ...numTd, fontWeight: 700 }}>{d.total === 0 ? <Oos /> : num(d.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>}
    </>
  )
}

// ── Stock on a date ───────────────────────────────────────────────────────────
const DATE_COLS = [
  ['cat', 'Category', 'left', 92], ['sub', 'Sub-category', 'left', 170], ['ms', 'Product ID', 'left', 160],
  ['rtd', 'RTD Invt', 'right', 96], ['raw', 'RAW Invt', 'right', 96], ['rb', 'RAW Blocked', 'right', 96], ['total', 'Total Invt', 'right', 96], ['status', 'Status', 'right', 118],
]
function DateTab({ h, date, setDate, cmp, setCmp }) {
  const [q, setQ] = useState('')
  const [sort, setSort] = useState({ key: 'total', dir: 'desc' })
  const [openSku, setOpenSku] = useState(null)
  const [all, setAll] = useState(false)
  const a = resolveDate(h.model, date), b = cmp ? resolveDate(h.model, cmp) : null
  const res = useHistoryFetch(dateParams(h, a, b))
  const ready = res.data && res.data.dates[0] === a.shown
  const rows = useMemo(() => {
    if (!ready) return []
    let out = compareRows(res.data, a.shown, b && b.shown !== a.shown ? b.shown : null)
    if (b && b.shown === a.shown) out = out.map(x => ({ ...x, change: 0 }))
    const s = q.trim().toLowerCase()
    if (s) out = out.filter(x => `${x.ms} ${x.sub} ${x.cat}`.toLowerCase().includes(s))
    const sign = sort.dir === 'asc' ? 1 : -1
    return out.sort((p, n) => (typeof p[sort.key] === 'string' ? sign * p[sort.key].localeCompare(n[sort.key]) : sign * ((p[sort.key] ?? -Infinity) - (n[sort.key] ?? -Infinity))))
  }, [ready, res.data, a.shown, b?.shown, q, sort]) // eslint-disable-line react-hooks/exhaustive-deps
  const tot = rows.reduce((s, x) => ({ rtd: s.rtd + x.rtd, raw: s.raw + x.raw, rb: s.rb + x.rb, total: s.total + x.total, change: s.change + (x.change || 0) }), { rtd: 0, raw: 0, rb: 0, total: 0, change: 0 })
  const cols = b ? [...DATE_COLS, ['change', `Change → ${fmtDay(b.shown)}`, 'right', 120]] : DATE_COLS
  const onSort = k => setSort(p => (p.key === k ? { key: k, dir: p.dir === 'asc' ? 'desc' : 'asc' } : { key: k, dir: ['cat', 'sub', 'ms'].includes(k) ? 'asc' : 'desc' }))
  const shown = all ? rows : rows.slice(0, 200)
  const cell = { padding: '7px 10px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
        <label style={{ ...note, display: 'flex', alignItems: 'center', gap: 6 }} onClick={e => e.preventDefault()}>As of close on<DateField label="As of close on" min={HISTORY_FROM} max={h.model.today} value={date} onChange={setDate} style={{ ...inputStyle, minWidth: 104 }} /></label>
        <label style={{ ...note, display: 'flex', alignItems: 'center', gap: 6 }} onClick={e => e.preventDefault()}>Compare with<DateField label="Compare with" min={HISTORY_FROM} max={h.model.today} value={cmp} onChange={setCmp} style={{ ...inputStyle, minWidth: 104 }} /></label>
        {cmp && <button type="button" style={btnStyle} onClick={() => setCmp('')}>✕ No compare</button>}
        {res.loading && <span style={note}>loading…</span>}
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <input placeholder="Search…" value={q} onChange={e => setQ(e.target.value)} style={{ ...inputStyle, width: 238 }} />
          {ready && <DownloadBtn label="Download this day" run={() => downloadDay(rows, a.shown, b?.shown)} />}
        </span>
      </div>
      {(a.fellBack || b?.fellBack) && (
        <div style={{ fontSize: 12, color: IC.t2, background: IC.page, border: `1px solid ${IC.border}`, borderRadius: 8, padding: '7px 10px', marginBottom: 10 }}>
          {a.fellBack && <div><b>{fmtDay(a.asked)}</b> has no data (sync down). Showing <b>{fmtDay(a.shown)}</b>, the nearest earlier day{a.closedEarly ? ` (closed early, ${a.closedAt})` : ''}.</div>}
          {b?.fellBack && <div><b>{fmtDay(b.asked)}</b> has no data. Comparing with <b>{fmtDay(b.shown)}</b>.</div>}
        </div>
      )}
      {res.error ? <Msg>History unavailable for this date. Try again in a minute.</Msg> : !ready ? <Msg>Loading {fmtDay(a.shown)}…</Msg> : <>
        <div style={{ maxHeight: 520, overflow: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, tableLayout: 'fixed' }}>
            <thead style={{ position: 'sticky', top: 0, zIndex: 2, background: IC.surface }}>
              <tr>{cols.map(([k, l, al, w]) => <SortableTh key={k} label={l} sortKey={k} sortState={sort} onSort={k === 'status' ? undefined : onSort} align={al} width={w} />)}</tr>
              <Divider cols={cols.length} />
            </thead>
            <tbody>
              {shown.map(s => (
                <React.Fragment key={s.ms}>
                  <tr onClick={() => setOpenSku(p => (p === s.ms ? null : s.ms))} className="inv-sku-row" style={{ borderBottom: `1px solid ${IC.border}`, height: 34, cursor: 'pointer' }}>
                    <td style={{ ...cell, color: IC.t2 }}>{s.cat}</td>
                    <td style={{ ...cell, color: IC.t2 }} title={s.sub}>{s.sub}</td>
                    <td style={{ ...cell, fontWeight: 600, color: IC.t1 }}><span style={{ color: IC.t3, marginRight: 6, display: 'inline-block', transform: openSku === s.ms ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }}>›</span>{s.ms}</td>
                    <td style={{ ...cell, textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: IC.t1 }}>{num(s.rtd)}</td>
                    <td style={{ ...cell, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{num(s.raw)}</td>
                    <td style={{ ...cell, textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: IC.status.Low.c }}>{num(s.rb)}</td>
                    <td style={{ ...cell, textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{num(s.total)}</td>
                    <td style={{ ...cell, textAlign: 'right' }}>{s.total === 0 && !s.notInMaster ? <StatusChip status="Out of Stock" /> : null}</td>
                    {b && <td style={{ ...cell, textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 700, color: changeColor(s.change) }}>{s.change > 0 ? '+' : ''}{num(s.change)}</td>}
                  </tr>
                  {openSku === s.ms && (s.facs.length ? s.facs : [null]).map((l, i) => (
                    <tr key={s.ms + i} style={{ background: 'rgba(0,0,0,0.02)', borderBottom: `1px solid ${IC.border}`, height: 30, fontSize: 11.5 }}>
                      <td style={cell} /><td style={cell} />
                      <td style={{ ...cell, color: IC.t3, paddingLeft: 24 }}>{l ? `↳ ${l.f}` : 'No facility-level stock.'}</td>
                      <td style={{ ...cell, textAlign: 'right', color: IC.t1 }}>{l && num(l.rtd)}</td><td style={{ ...cell, textAlign: 'right', color: IC.t2 }}>{l && num(l.raw)}</td>
                      <td style={{ ...cell, textAlign: 'right', color: IC.status.Low.c }}>{l && num(l.rb)}</td><td style={{ ...cell, textAlign: 'right', fontWeight: 700 }}>{l && num(l.t)}</td>
                      <td style={cell} />{b && <td style={cell} />}
                    </tr>
                  ))}
                </React.Fragment>
              ))}
            </tbody>
            <tfoot>
              <Divider cols={cols.length} />
              <tr style={{ position: 'sticky', bottom: 0, zIndex: 1, background: IC.surface, height: 34 }}>
                <td style={{ ...cell, fontWeight: 700 }}>Total</td><td style={cell} /><td style={{ ...cell, fontSize: 11, color: IC.t3 }}>{num(rows.length)} SKUs</td>
                {['rtd', 'raw', 'rb', 'total'].map(k => <td key={k} style={{ ...cell, textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{num(tot[k])}</td>)}
                <td style={cell} />{b && <td style={{ ...cell, textAlign: 'right', fontWeight: 700, color: changeColor(tot.change) }}>{tot.change > 0 ? '+' : ''}{num(tot.change)}</td>}
              </tr>
            </tfoot>
          </table>
        </div>
        {rows.length > 200 && <div style={{ display: 'flex', justifyContent: 'center', marginTop: 10 }}><button type="button" style={btnStyle} onClick={() => setAll(v => !v)}>{all ? 'Show first 200' : `Show all ${num(rows.length)}`}</button></div>}
      </>}
      <div style={{ ...note, marginTop: 8 }}>Avg sale, DOI and website status aren't stored per day, so this table shows stock columns only. Status shows Out of Stock (total 0, same rule as Health).</div>
    </>
  )
}

export default function HistoryDesktop({ filters, search, skus }) {
  const h = useHistory({ filters, search, skus })
  const [tab, setTab] = useState('trend')
  const [sel, setSel] = useState(null)
  const [date, setDate] = useState(null)
  const [cmp, setCmp] = useState('')
  const card = body => (
    <div className="inv-history" style={{ paddingBottom: 20 }}>
      <GlassCard title="Inventory history · data from 20 Oct" note={`${scopeLabel(filters)} · Health filters apply; stock-status filter doesn't`}
        action={h.model ? <Seg label="History view" options={TABS} value={tab} onChange={v => { if (v === 'product' && !sel) setSel(defaultProduct(h)); setTab(v) }} /> : null}>
        {body}
      </GlassCard>
    </div>
  )
  if (!h.model) return card(h.error ? <Msg>History unavailable. Inventory Health above is not affected; try again in a few minutes.</Msg> : <Msg>Loading history…</Msg>)
  return card(<>
    {tab === 'trend' && <TrendTab h={h} onOpenProduct={s => { setSel(s); setTab('product') }} />}
    {tab === 'product' && <ProductTab h={h} sel={sel} setSel={setSel} />}
    {tab === 'date' && <DateTab h={h} date={date || h.model.today} setDate={setDate} cmp={cmp} setCmp={setCmp} />}
    <div style={{ ...note, lineHeight: 1.6, marginTop: 14, borderTop: `1px solid ${IC.border}`, paddingTop: 10 }}>{footnotes(h.model).map(t => <div key={t}>{t}</div>)}</div>
  </>)
}
