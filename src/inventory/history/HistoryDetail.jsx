// Historical inventory, expanded (laptop / desktop). Lazy chunk: loaded and fetched only after Expand. Every number comes
// from historyData.js (the phone panel reads the same functions). Look: Health's own pieces — KpiTile cards, GlassCard,
// Seg / PillToggle toggles, the Location-wise table's header / cell styles, IC colours.
import { useMemo, useState } from 'react'
import { IC, KpiTile, PillToggle, fmtNum, fmtInt } from '../theme.jsx'
import Seg from '../Seg.jsx'
import HistoryChart from './HistoryChart.jsx'
import {
  useHistory, resolveRange, buildView, stuckStock, footnote, ignoredFilters, scopeLabel, downloadExcel,
  fmtDay, fmtIstTime, HISTORY_START, istToday, MAX_DAYS, dayDiff, addDays, dayHeader, dayWiseRows, cell, DESK_COLORS,
} from './historyData.js'

const PAGE_ROWS = 300
const TABLE_MAX_H = 460

// Same header / cell look as Health's Location-wise inventory table.
const th = { textAlign: 'right', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.05em', color: IC.t3, padding: '6px 10px', borderRight: `1px solid ${IC.border}`, borderBottom: `1px solid ${IC.border}`, background: IC.surface, whiteSpace: 'nowrap', position: 'sticky', top: 0, zIndex: 2 }
const thFirst = { ...th, textAlign: 'left', left: 0, zIndex: 3 }
const td = { padding: '8px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: IC.t1, borderRight: `1px solid ${IC.border}`, borderBottom: `1px solid ${IC.border}`, whiteSpace: 'nowrap' }
const tdFirst = { ...td, textAlign: 'left', position: 'sticky', left: 0, background: IC.surface, zIndex: 1, minWidth: 180, maxWidth: 260, whiteSpace: 'normal', overflowWrap: 'anywhere' }
const inputStyle = { background: IC.surface, border: `1px solid ${IC.border2}`, borderRadius: 8, padding: '5px 8px', color: IC.t1, fontSize: 12, colorScheme: 'light' }
const btn = { fontSize: 11, fontWeight: 600, color: IC.t2, background: IC.surface, border: `1px solid ${IC.border2}`, borderRadius: 8, padding: '5px 10px', cursor: 'pointer', whiteSpace: 'nowrap' }

function Table({ head, cols, rows, empty }) {
  const [all, setAll] = useState(false)
  const shown = all ? rows : rows.slice(0, PAGE_ROWS)
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ maxHeight: TABLE_MAX_H, overflow: 'auto' }}>
        <table style={{ borderCollapse: 'separate', borderSpacing: 0, fontSize: 12, minWidth: '100%' }}>
          <thead><tr>
            <th style={thFirst}>{head}</th>
            {cols.map((c, i) => (
              <th key={i} title={c.title || undefined} style={{ ...th, textAlign: c.align || 'right', color: c.dim ? IC.t3 : th.color }}>
                {c.label}{c.sub && <span style={{ display: 'block', fontSize: 10.5, fontWeight: 600, textTransform: 'none', letterSpacing: 0, color: c.warn ? IC.status.Low.c : IC.t3 }}>{c.sub}</span>}
              </th>
            ))}
          </tr></thead>
          <tbody>
            {shown.map(r => (
              <tr key={r.key}>
                <td style={{ ...tdFirst, fontWeight: r.strong ? 700 : 500 }} title={r.title || r.label}>{r.label}{r.sub && <span style={{ display: 'block', fontSize: 11, color: IC.t3, fontWeight: 400 }}>{r.sub}</span>}</td>
                {r.cells.map((c, i) => <td key={i} style={{ ...td, textAlign: cols[i]?.align || 'right', fontWeight: r.strong ? 700 : 400, color: c.color || td.color }}>{c.text}</td>)}
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={cols.length + 1} style={{ ...td, textAlign: 'center', color: IC.t3 }}>{empty}</td></tr>}
          </tbody>
        </table>
      </div>
      {rows.length > PAGE_ROWS && (
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 8 }}>
          <button type="button" style={btn} onClick={() => setAll(v => !v)}>{all ? `Show first ${PAGE_ROWS}` : `Show all ${fmtInt(rows.length)} rows`}</button>
        </div>
      )}
    </div>
  )
}

export default function HistoryDetail({ filters, hf, range, setRange }) {
  const today = istToday()
  const r = useMemo(() => resolveRange(range, today), [range, today])
  const body = useMemo(() => ({ ...hf, from: r.from, to: r.to }), [hf, r.from, r.to])
  const detail = useHistory({ kind: 'detail', ...body }, true, { debounce: 250 })
  const view = useMemo(() => (detail.data ? buildView(detail.data, r, today) : null), [detail.data, r, today])
  const [tab, setTab] = useState('day')
  const [mode, setMode] = useState('sub')
  const [stuckN, setStuckN] = useState(15)
  const [busy, setBusy] = useState(false)
  const [xlsErr, setXlsErr] = useState(null)
  const stuck = useMemo(() => (detail.data ? stuckStock(detail.data, stuckN, r.to, today) : null), [detail.data, stuckN, r.to, today])
  const ignored = ignoredFilters(filters)
  const custom = !range.preset
  const setPreset = v => setRange(v === 'custom' ? { from: r.from, to: r.to } : { preset: v })
  const setCustom = (k, v) => {
    if (!v) return
    const next = { from: r.from, to: r.to, [k]: v }
    if (next.from > next.to) next[k === 'from' ? 'to' : 'from'] = v
    if (dayDiff(next.from, next.to) + 1 > MAX_DAYS) next[k === 'from' ? 'to' : 'from'] = k === 'from' ? addDays(next.from, MAX_DAYS - 1) : addDays(next.to, -(MAX_DAYS - 1))
    setRange(next)
  }
  const excel = async () => {
    setBusy(true); setXlsErr(null)
    try { await downloadExcel(view, body) } catch { setXlsErr('Excel failed, try again') } finally { setBusy(false) }
  }

  const toolbar = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
      <PillToggle value={custom ? 'custom' : range.preset} onChange={setPreset}
        options={[{ value: 7, label: '7d' }, { value: 15, label: '15d' }, { value: 30, label: '30d' }, { value: 'custom', label: 'Custom' }]} />
      {custom && (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <input type="date" aria-label="From" value={r.from} min={HISTORY_START} max={today} onChange={e => setCustom('from', e.target.value)} style={inputStyle} />
          <span style={{ color: IC.t3, fontSize: 12 }}>→</span>
          <input type="date" aria-label="To" value={r.to} min={HISTORY_START} max={today} onChange={e => setCustom('to', e.target.value)} style={inputStyle} />
        </span>
      )}
      <span style={{ fontSize: 11.5, color: IC.t3 }}>{scopeLabel(hf)}{hf.search ? ` · search "${hf.search}"` : ''}</span>
      {ignored.length > 0 && <span style={{ fontSize: 11.5, color: IC.t3 }}>· {ignored.join(', ')} filter{ignored.length > 1 ? 's' : ''} not applied here (today-only)</span>}
      <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
        {xlsErr && <span style={{ fontSize: 11.5, color: IC.negative }}>{xlsErr}</span>}
        <button type="button" style={{ ...btn, opacity: view ? 1 : 0.5 }} disabled={!view || busy} onClick={excel} title={`Excel: master SKU × day, facility × day, long format (max ${MAX_DAYS} days)`}>{busy ? 'Building…' : '↓ Excel'}</button>
      </span>
    </div>
  )

  if (detail.error) return <div>{toolbar}<div style={{ fontSize: 12.5, color: IC.t3, padding: '24px 0', textAlign: 'center' }}>History unavailable</div></div>

  const h = view?.head
  const changeColor = h ? (h.change >= 0 ? IC.positive : IC.negative) : undefined
  const sign = v => (v > 0 ? '+' : v < 0 ? '−' : '')
  const flags = view ? view.rows.filter(x => x.hasData && x.closedEarly) : []
  const gaps = view ? view.rows.filter(x => !x.hasData) : []
  const dayCols = view ? view.rows.map(x => { const d = dayHeader(x); return { label: d.label, sub: d.sub, title: d.title, dim: !x.hasData, warn: x.closedEarly } }) : []

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div>{toolbar}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10, alignItems: 'stretch' }}>
          <KpiTile compact label={`Opening · ${h ? fmtDay(h.open.date) : '—'}`} value={h ? fmtNum(h.open.total) : '—'} unit="units" sub={h && h.open.date !== r.from ? `nearest day with data to ${fmtDay(r.from)}` : undefined} />
          <KpiTile compact label={`Closing · ${h ? fmtDay(h.close.date) : '—'}`} value={h ? fmtNum(h.close.total) : '—'} unit="units" sub={h ? (h.close.isToday ? `today, as of ${fmtIstTime(h.close.cutoff)}` : h.close.date !== r.to ? `nearest day with data to ${fmtDay(r.to)}` : undefined) : undefined} />
          <KpiTile compact label="Change" value={h ? `${sign(h.change)}${fmtNum(Math.abs(h.change)) === '—' ? '0' : fmtNum(Math.abs(h.change))}` : '—'} unit="units" accent={changeColor}
            sub={h && h.changePct != null ? `${sign(h.change)}${Math.abs(h.changePct).toFixed(1)}%` : undefined} />
          <KpiTile compact label="SKUs with ≥1 OOS day" value={view ? (fmtInt(view.oos.length) === '—' ? '0' : fmtInt(view.oos.length)) : '—'} unit="master SKUs"
            sub={view ? `${view.oosClose ? `${fmtInt(view.oosClose.count) === '—' ? '0' : fmtInt(view.oosClose.count)} out of stock on ${fmtDay(view.oosClose.date)} · ` : ''}${view.dataDays} days with data` : undefined} />
        </div>
      </div>

      <HistoryChart rows={view?.rows || []} colors={DESK_COLORS} loading={!view} />

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Seg label="History view" value={tab} onChange={setTab} options={[{ value: 'day', label: 'Day-wise' }, { value: 'oos', label: 'OOS days' }, { value: 'stuck', label: 'Stuck stock' }]} />
        {tab === 'day' && <Seg label="Rows" value={mode} onChange={setMode} options={[{ value: 'sub', label: 'Sub-category' }, { value: 'sku', label: 'Master SKU' }]} />}
        {tab === 'stuck' && <Seg label="Window" value={stuckN} onChange={setStuckN} options={[{ value: 15, label: '15 days' }, { value: 30, label: '30 days' }]} />}
        <span style={{ fontSize: 11.5, color: IC.t3 }}>
          {tab === 'day' && 'Units at day close (RTD + RAW + RAW blocked). Blank = no data that day.'}
          {tab === 'oos' && view && `Days at 0 in ${scopeLabel(hf)}, counting only the ${view.dataDays} days with data${gaps.length ? ` · ${gaps.length} day${gaps.length > 1 ? 's' : ''} without data in range` : ''}`}
          {tab === 'stuck' && stuck && `Stock on every day with data and never lower than the day before, ${fmtDay(stuck.from)} – ${fmtDay(r.to)}${stuck.gapDays ? ` · ${stuck.gapDays} day${stuck.gapDays > 1 ? 's' : ''} without data in window` : ''}`}
        </span>
      </div>

      {!view ? <div style={{ height: 200 }} /> : tab === 'day' ? (
        <Table head={mode === 'sku' ? 'Product ID' : 'Sub-category'} cols={dayCols} rows={dayWiseRows(view, mode)} empty="No stock in this range" />
      ) : tab === 'oos' ? (
        <Table head="Product ID" empty="No SKU went out of stock in this range"
          cols={[{ label: 'Sub-category', align: 'left' }, { label: 'OOS days' }, { label: 'Days counted' }, { label: 'Last in stock' }, { label: 'Closing stock' }, { label: 'Stock in range at (any facility)', align: 'left' }]}
          rows={view.oos.map(s => ({ key: s.ms, label: s.sku, title: `${s.sku} · master ${s.ms}`, cells: [
            { text: s.sub || '—' }, { text: String(s.oosDays), color: s.oosDays >= 7 ? IC.negative : undefined }, { text: String(s.counted) },
            { text: s.lastIn ? fmtDay(s.lastIn) : 'not in range' }, { text: cell(s.closing) }, { text: s.facs.join(', ') || (s.everLast ? `none · last stocked ${fmtDay(s.everLast)}` : 'none since 20 Oct') },
          ] }))} />
      ) : (
        <Table head="Product ID" empty="No stuck stock in this window"
          cols={[{ label: 'Sub-category', align: 'left' }, { label: `Stock ${fmtDay(stuck.from)}` }, { label: 'Stock now' }, { label: 'Change' }, { label: 'Stock at (any facility)', align: 'left' }]}
          rows={stuck.rows.map(s => ({ key: s.ms, label: s.sku, title: `${s.sku} · master ${s.ms}`, cells: [
            { text: s.sub || '—' }, { text: cell(s.start) }, { text: cell(s.now) }, { text: s.change ? `+${fmtInt(s.change)}` : '—' }, { text: s.facs.join(', ') || '—' },
          ] }))} />
      )}

      <div style={{ fontSize: 11, color: IC.t3, lineHeight: 1.5 }}>
        {gaps.length > 0 && <div>No data: {gaps.map(g => fmtDay(g.date) + (g.isToday ? ' (today, not written yet)' : '')).join(', ')}{gaps.some(g => !g.isToday) ? ' (sync down)' : ''}.</div>}
        {flags.length > 0 && <div>Closed before 23:00: {flags.map(f => `${fmtDay(f.date)} (${fmtIstTime(f.cutoff)})`).join(', ')}.</div>}
        <div>{footnote(detail.data?.days)}</div>
      </div>
    </div>
  )
}
