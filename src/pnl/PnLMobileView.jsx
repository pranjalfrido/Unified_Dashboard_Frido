import { useEffect, useMemo, useState } from 'react'
import { C, fmtN, exportCSV } from '../utils.js'
import { rsTotal as fmt } from '../responsive/phoneMoney.js'
import { useBreakpoint } from '../responsive/useBreakpoint.js'
import MasterTrendCard from '../responsive/MasterTrendCard.jsx'
import { BAR_ONE } from '../shell/seriesPalette.js'
import { groupSumTrend } from '../responsive/trend.js'
import { Card, ShowAllButton, KV } from '../responsive/CardKit.jsx'
import InfoStrip from '../responsive/InfoStrip.jsx'
import SegmentToggle from '../responsive/SegmentToggle.jsx'
import MobileRankedList from '../responsive/MobileRankedList.jsx'
import FullScreenList from '../responsive/FullScreenList.jsx'
import BottomSheet from '../responsive/BottomSheet.jsx'
import MobilePageHeader from '../responsive/MobilePageHeader.jsx'
import WatchlistCard from '../responsive/WatchlistCard.jsx'
import MarginMatrix from '../responsive/MarginMatrix.jsx'
import { QUADRANTS } from '../responsive/marginMatrixPoints.js'
import BiggestFixes from '../responsive/BiggestFixes.jsx'
import { usePublishActions } from '../actions/useActions.js'
import { rankActions } from '../actions/actionModel.js'
import { buildPnlActions } from './pnlActionRules.js'
import FlagChips from '../responsive/FlagChips.jsx'
import DeltaBadge from '../responsive/DeltaBadge.jsx'
import { PNL_OTHERS_INFO, PNL_WATCHLIST_EXCLUDE, PNL_MATERIALITY } from '../config/metricTargets.js'
import { returnView, overallSummary, bridgeRows, roomView, roomForAds, pctChange } from './pnlParityMobile.js'
import { computeOfflinePartyRows } from './offlinePartyRows.js'

// P&L below 1024px (PNL_MASTER_PLAN.md Part B §4, mockups/pnl_mockup.html phone; PNL_MOBILE_PLAN.md §4).
// Display only: every number comes from what PnLChannelTab already has (the KPI cards' values,
// kpiSummary, the Financial View rows and the margin watchlist result), so mobile = laptop.
//   master card   MasterTrendCard (hero = gross); tiles per tab, even counts; a tile switches the chart
//                 where a daily series exists (gross / units / ASP from `daily`, net and the margin
//                 %s from `dailyPnL`); previous period dashed from prevSummary.daily, by day index
//   watchlist     WatchlistCard mobile → rule → full-screen list → product sheet (Simulate)
//   matrix/fixes  MarginMatrix mobile (quadrant tiles → list), BiggestFixes top 3 + all
//   ladder        Gross → Net → GM → CM1 → CM2 (only the steps that exist), replaces the waterfall
//   financial     Category / Product, sort chips, flag dots, product sheet with rule-breaking values red
//   stores        EBO only: store list + the full store table full-screen
//   tools         D2C: Price Simulator, Breakeven ROAS · Offline: B2B Costing, PO Approval
const M = C.m
const pctTxt = v => (v != null && isFinite(v) ? `${v.toFixed(1)}%` : '—')
const chg = (cur, prev) => (cur != null && prev != null && prev > 0 ? (cur - prev) / prev * 100 : null)
const PCT_KEYS = ['returnPct', 'cogsPct', 'gmPct', 'sndPct', 'cm1Pct', 'cm2Pct']
// Tabs whose numbers show but aren't complete yet (Part B §4 "Incomplete tabs"): an In-progress strip
// that says what's missing. Overall / International use PNL_IN_PROGRESS (numbers hidden) instead.
const PROGRESS_NOTE = {
  ebo: "Store costs (employee, CAM, software, volumetric rent) aren't available yet and marketing is a flat 1.5% of net, so CM2 here is before those costs.",
  myntra: "SnD, CM1 and ad spend aren't available for Myntra yet.",
}

// Tile lists (PNL_MOBILE_PLAN.md §4). Tiles whose value doesn't exist on the tab are left out
// (one InfoStrip names them) and the grid is kept even.
function tileKeys({ tab, amzView, showMarketing, spendAllocated, returnsNotCaptured, inProgress, overall }) {
  // Overall (desktop PnLOverallV2): Gross, Net, Expected return %, GM, CM1, Ad spend, ROAS, CM2
  if (overall) return ['gross', 'net', 'returns', 'gm', 'cm1', 'mktg', 'roas', 'cm2']
  if (inProgress) return ['gross', 'net', 'returns', 'units']
  if (tab === 'ebo') return ['gross', 'net', 'returns', 'cogs', 'gm', 'snd', 'cm1', 'units']
  // Offline: extended P&L levels (CM2/CM3/EBITDA) after CM1
  if (tab === 'offline') return ['gross', 'net', 'returns', 'cogs', 'gm', 'snd', 'cm1', 'offCm2', 'offCm3', 'offEbitda']
  if (tab === 'amazon' && amzView !== 'all') return ['gross', 'asp', 'net', 'returns', 'cogs', 'gm', 'snd', 'cm1']
  if (['cred', 'firstcry', 'myntra'].includes(tab)) return ['gross', 'net', 'returns', 'cogs', 'gm', 'units']
  const ads = showMarketing && !spendAllocated ? ['mktg', 'roas', 'cm2'] : []
  return returnsNotCaptured ? ['gross', 'net', 'units', 'cogs', 'gm', 'snd', 'cm1', ...ads] : ['gross', 'net', 'returns', 'cogs', 'gm', 'snd', 'cm1', ...ads]
}

// One product's numbers in a sheet: rule-breaking values red, flag chips by name, Simulate.
function ProductSheet({ row, flags, ruleName, derived, tabLabel, period, cols, onSimulate, simulateLabel }) {
  const bad = id => flags.includes(id)
  const red = on => (on ? M.down : undefined)
  // PNL_REVIEW_FIXES.md §1e: Units and ASP first, then the P&L steps in the chips' order
  const items = [
    { label: 'Units', value: fmtN(row.units) },
    { label: 'ASP', value: row.units > 0 ? `₹${Math.round(row.gross / row.units).toLocaleString('en-IN')}` : '—', color: red(bad('asp')) },
    { label: 'Revenue', value: fmt(row.gross) },
    { label: 'Net revenue', value: fmt(row.net) },
    cols.ret && { label: 'Returns %', value: pctTxt(row.returnPct), color: red(bad('ret') || bad('retup')) },
    cols.cogs && { label: 'COGS %', value: pctTxt(row.cogsPct), color: red(bad('cogs')) },
    cols.cogs && { label: 'GM %', value: pctTxt(row.gmPct), color: red(bad('gm')) },
    cols.snd && { label: 'SnD %', value: pctTxt(row.sndPct) },
    cols.cm1 && { label: 'CM1 %', value: pctTxt(row.cm1Pct), color: red(bad('cm1')) },
    cols.spend && { label: 'ROAS', value: row.roas != null ? `${row.roas.toFixed(2)}x` : '—', color: red(bad('loss')) },
    cols.spend && { label: 'Breakeven ROAS', value: derived?.beRoas != null ? `${derived.beRoas.toFixed(2)}x` : '—' },
    cols.spend && { label: 'CM2 %', value: pctTxt(row.cm2Pct), color: red(bad('loss')) },
  ].filter(Boolean)
  return (
    <div>
      <div style={{ fontSize: 12, color: M.muted, marginBottom: 8 }}>{row.cat} · {tabLabel} · {period}</div>
      {derived?.excluded && <div style={{ marginBottom: 10 }}><InfoStrip text={PNL_OTHERS_INFO} /></div>}
      {flags.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {flags.map(id => (
            <span key={id} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600, padding: '3px 9px', borderRadius: 999,
              background: id === 'loss' ? 'rgba(192,57,43,.1)' : 'rgba(200,134,10,.12)', color: id === 'loss' ? M.down : '#8a5a00' }}>
              <i style={{ width: 7, height: 7, borderRadius: '50%', background: id === 'loss' ? M.down : M.amber, display: 'inline-block' }} />{ruleName[id] || id}
            </span>
          ))}
        </div>
      )}
      <KV items={items} />
      {onSimulate && (
        <button type="button" onClick={onSimulate}
          style={{ marginTop: 12, width: '100%', minHeight: 44, borderRadius: 12, border: 'none', background: M.green, color: '#fff', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--font)' }}>
          Simulate this product ↗ <span style={{ fontWeight: 500, opacity: 0.85 }}>({simulateLabel})</span>
        </button>
      )}
    </div>
  )
}

// "Where each rupee goes": the desktop bridge steps (Gross, Expected returns / Credit notes, GST, Net, COGS, Gross margin, S&D, CM1, Ad spend, CM2),
// one bar per step against gross, the change vs the previous period beside it (costs: a fall is good).
function Ladder({ steps }) {
  const top = Math.max(1, ...steps.map(s => Math.abs(s.value)))
  return steps.map(s => (
    <div key={s.key} style={{ padding: '7px 0' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', columnGap: 10, alignItems: 'baseline', fontSize: 13 }}>
        <b style={{ color: M.ink, fontWeight: s.kind === 'total' ? 700 : 600 }}>{s.label}</b>
        <b style={{ color: (s.kind === 'total' && s.value < 0) ? M.down : M.ink, fontVariantNumeric: 'tabular-nums' }}>{fmt(s.value + 0)}</b>
        <span style={{ fontSize: 12, color: M.muted, fontVariantNumeric: 'tabular-nums' }}>{s.sub}</span>
        <span style={{ textAlign: 'right', minHeight: 16 }}>{s.change != null && <DeltaBadge delta={s.change} lowerIsBetter={!!s.inverse} size={12} />}</span>
      </div>
      <div style={{ height: 8, borderRadius: 4, background: M.soft, marginTop: 4, overflow: 'hidden' }}>
        <i style={{ display: 'block', height: '100%', width: `${Math.max(1, Math.min(100, Math.abs(s.value) / top * 100))}%`, background: (s.kind === 'total' && s.value < 0) ? M.down : s.kind === 'cost' ? M.g3 : s.minor ? M.g2 : M.green, borderRadius: 4 }} />
      </div>
    </div>
  ))
}

// Room for ads (desktop RoomBox): how far ROAS can fall before CM2 turns negative.
function RoomCard({ view }) {
  const col = view.tone === 'bad' ? M.down : view.tone === 'warn' ? M.amber : M.up
  return (
    <Card title="Room for ads" right={<b style={{ fontSize: 14, color: col, fontVariantNumeric: 'tabular-nums' }}>{view.head}</b>}>
      {view.fill != null && (
        <div role="img" aria-label={`${view.left} against ${view.right}`} style={{ position: 'relative', height: 8, borderRadius: 4, background: M.soft, overflow: 'hidden' }}>
          <i style={{ display: 'block', height: '100%', width: `${view.fill}%`, background: col, borderRadius: 4 }} />
          <u aria-hidden="true" style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 2, background: M.ink, opacity: 0.55, textDecoration: 'none' }} />
        </div>
      )}
      {view.left && <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12, color: M.muted, marginTop: 6, fontVariantNumeric: 'tabular-nums' }}><span>{view.left}</span><span>{view.right}</span></div>}
      <div style={{ fontSize: 12, color: M.muted, marginTop: 6, lineHeight: 1.4 }}>{view.note}</div>
    </Card>
  )
}

// EBO stores: list + the wide store table full-screen.
function StoresCard({ rows, renderTable }) {
  const [full, setFull] = useState(false)
  useEffect(() => {
    if (!full) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [full])
  const sorted = [...rows].sort((a, b) => b.gross - a.gross)
  const max = sorted[0]?.gross || 1
  const p = (n, d) => (d > 100 && n != null ? `${(n / d * 100).toFixed(1)}%` : '—')
  return (
    <Card title="Stores" sub="By gross · CM2* is before store costs">
      {sorted.slice(0, 8).map((s, i) => (
        <div key={s.storeName} style={{ position: 'relative', padding: '8px 0 12px', borderBottom: `1px solid ${M.line}` }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', columnGap: 10 }}>
            <span style={{ fontSize: M.type.listValue, fontWeight: 600, overflowWrap: 'anywhere' }}>{i + 1}. {s.storeName}</span>
            <span style={{ fontSize: M.type.listValue, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{fmt(s.gross)}</span>
          </div>
          <div style={{ fontSize: 12, color: M.muted, fontVariantNumeric: 'tabular-nums' }}>CM1 {p(s.cm1, s.netRev)} · CM2* {p(s.cm2, s.netRev)}</div>
          <span aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, bottom: 4, height: 3, background: M.line, borderRadius: 2 }}>
            <i style={{ display: 'block', height: '100%', width: `${Math.max(1, s.gross / max * 100)}%`, background: BAR_ONE, borderRadius: 2 }} />
          </span>
        </div>
      ))}
      <ShowAllButton onClick={() => setFull(true)}>Full store table (all {rows.length} rows, all columns) →</ShowAllButton>
      {full && (
        <div role="dialog" aria-label="Store P&L" style={{ position: 'fixed', inset: 0, zIndex: C.z.modal, background: M.bg, display: 'flex', flexDirection: 'column', paddingTop: 'var(--safe-top)' }}>
          <MobilePageHeader onBack={() => setFull(false)} title="Store P&L" sub={`${rows.length} stores`} />
          <div className="pnl-store-full" style={{ flex: 1, overflow: 'auto', WebkitOverflowScrolling: 'touch', padding: 8 }}>{renderTable()}</div>
        </div>
      )}
    </Card>
  )
}

const PY_PCT = v => v == null ? <span style={{ color: C.t3 }}>—</span> : `${v.toFixed(1)}%`

export default function PnLMobileView({
  tab, amzView, title, period, start, end, gross, net, units, orders, returnRev, prevGross, daily, dailyPnL, kpiSummary, prevSummary,
  showMarketing, spendAllocated, returnsNotCaptured, inProgress, actualNet, margin, fvRows, adSpendReal,
  onSimulate, simulateLabel, tools = [], onTool, storeRows, renderStoreTable, notAvailableNote,
  creditNotesStep = false, estimatedDays = 0, overall = null, cogsFailed = false,
  offlinePnl = null, offlineSubRows = null, mobNotListed = null,
}) {
  const bp = useBreakpoint()
  const layout = bp.isPhoneLandscape ? 'landscape' : bp.width >= 768 ? 'tablet' : 'phone'
  const ks = kpiSummary || {}
  const prevStatus = prevSummary?.status || 'off'
  const prevReady = prevStatus === 'ready'
  const prevLoading = prevStatus === 'loading'
  const ps = prevReady ? prevSummary : {}
  const asp = units > 0 ? gross / units : null
  const onNet = actualNet != null ? ' of actual net' : ' of net'
  // Parity with the desktop channel tabs (MOBILE_PARITY M17-M21): Return % = returned revenue ÷ gross with the change in points,
  // the Overall tab's own totals, the credit-note tile, Room for ads and the "Where each rupee goes" steps.
  const rv = returnView({ tab, gross, returnRev, prevGross, prevReturnRev: prevReady ? ps.returnRev : null, returnsNotCaptured, overallReturnPct: overall?.returnPct ?? null })
  const ov = overall ? overallSummary(overall.entries) : null
  const loadingCogs = !!overall?.cogsLoading
  const heroCtx = `${fmtN(units)} units${orders > 0 ? ` · ${fmtN(orders)} orders` : ''}${rv.pct != null ? ` · return ${rv.pct.toFixed(1)}%` : ''}`

  // ── Daily rows: gross / ex-GST / units from `daily` (one row per date), the day's net and margin
  // %s from `dailyPnL`; each % carries its numerator and weight so weekly / monthly grouping stays a
  // weighted average. The previous period is laid on by day index (day 1 ↔ day 1).
  const rawRows = useMemo(() => {
    const byDate = {}
    ;(daily || []).forEach(d => {
      const x = byDate[d.date] || (byDate[d.date] = { date: d.date, rev: 0, excRev: 0, units: 0 })
      x.rev += d.rev || 0; x.excRev += d.excRev || 0; x.units += d.units || 0
    })
    ;(dailyPnL || []).forEach(d => {
      const x = byDate[d.date]
      if (!x) return
      if (d.dayNet != null) x.dayNet = d.dayNet
      const w = d.dayNet ?? x.excRev
      PCT_KEYS.forEach(k => { if (d[k] != null && w > 0) { x[`${k}N`] = d[k] * w; x[`${k}W`] = w } })
    })
    const cur = Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date))
    const prev = prevReady ? [...(prevSummary.daily || [])].sort((a, b) => a.date.localeCompare(b.date)) : []
    return cur.map((r, i) => {
      const p = prev[i]
      if (!p) return r
      const out = { ...r, pRev: p.rev ?? null, pUnits: p.units ?? null, pExcRev: p.excRev ?? null }
      if (p.dayNet != null) out.pDayNet = p.dayNet
      const w = p.dayNet ?? p.excRev
      PCT_KEYS.forEach(k => { if (p[k] != null && w > 0) { out[`p${k}N`] = p[k] * w; out[`p${k}W`] = w } })
      return out
    })
  }, [daily, dailyPnL, prevReady, prevSummary])
  const hasDayNet = rawRows.some(r => r.dayNet != null)
  const hasPct = k => rawRows.some(r => r[`${k}W`] > 0)
  const ratio = (n, d) => r => (r[d] > 0 ? r[n] / r[d] : null)
  const pctSeries = k => (hasPct(k) ? { point: ratio(`${k}N`, `${k}W`), prevPoint: ratio(`p${k}N`, `p${k}W`), fmtPoint: v => `${v.toFixed(1)}%` } : {})
  const money = v => fmt(v)

  const all = {
    gross: { label: 'Gross revenue', tileLabel: 'Gross', def: 'Gross revenue including GST.', value: fmt(gross), delta: chg(gross, prevGross),
      sub: heroCtx,
      point: r => r.rev, prevPoint: r => r.pRev ?? null, fmtPoint: money },
    net: { label: 'Net revenue', tileLabel: 'Net rev', def: returnsNotCaptured ? 'Gross ex GST: returns are not captured for this channel.' : 'Ex GST, after cancellations, RTO and returns.', value: fmt(net),
      delta: chg(net, ps.net), deltaLoading: prevLoading, sub: gross > 0 ? `${(net / gross * 100).toFixed(1)}% of gross` : undefined,
      ...(hasDayNet ? { point: r => r.dayNet ?? null, prevPoint: r => r.pDayNet ?? null, fmtPoint: money }
        : returnsNotCaptured ? { point: r => r.excRev, prevPoint: r => r.pExcRev ?? null, fmtPoint: money } : {}) },
    // Desktop: "Expected return %" (booked "Return %" for Offline), points change, limit line; "Not available" where the desktop says so
    returns: returnsNotCaptured && !overall ? null : {
      label: creditNotesStep ? 'Return %' : 'Expected return %', tileLabel: creditNotesStep ? 'Return %' : 'Exp. return',
      def: creditNotesStep ? 'Credit notes (incl. GST) as % of gross. Offline has no cancellations or RTO: credit notes are its returns.'
        : overall ? 'Cancellations + RTO + customer returns as % of gross, all channels. Same as Expected return % on the Sales Overview. Last 15 days use each SKU\'s own 30-day rate, because returns take about 2 weeks to post.'
        : 'Cancellations + RTO + customer returns as % of gross. The last 15 days use each SKU\'s own 30-day rate, because returns take about 2 weeks to post. Same basis as Expected return % on Sales.',
      value: rv.pct != null ? pctTxt(rv.pct) : '—', delta: rv.change, deltaPts: true, deltaLoading: prevLoading && rv.pct != null && !overall, deltasHidden: !!overall || rv.pct == null, lowerIsBetter: true,
      sub: rv.pct == null ? (overall ? '' : `Not available for ${title}`) : overall ? '' : `${fmt(returnRev)} ${creditNotesStep ? 'credit notes incl. GST' : 'returned'}${rv.limit != null ? ` · limit ${rv.limit}%` : ''}`,
      ...(overall ? {} : pctSeries('returnPct')) },
    units: { label: 'Units', def: 'Units sold.', value: fmtN(units), delta: chg(units, ps.units), deltaLoading: prevLoading, point: r => r.units, prevPoint: r => r.pUnits ?? null, fmtPoint: v => fmtN(Math.round(v)) },
    asp: { label: 'ASP', def: 'Gross revenue ÷ units.', value: asp != null ? `₹${Math.round(asp).toLocaleString('en-IN')}` : '—',
      delta: prevReady && ps.units > 0 && asp != null ? chg(asp, ps.gross / ps.units) : null, deltaLoading: prevLoading,
      point: r => (r.units > 0 ? r.rev / r.units : null), prevPoint: r => (r.pUnits > 0 ? r.pRev / r.pUnits : null), fmtPoint: v => `₹${Math.round(v).toLocaleString('en-IN')}` },
    cogs: ks.cogs == null ? null : { label: 'COGS', def: `Cost of goods sold (% ${onNet.trim()}).`, value: fmt(ks.cogs), tileValue: <>{fmt(ks.cogs)}<Pct v={ks.cogsPct} /></>, delta: chg(ks.cogs, ps.cogs), deltaLoading: prevLoading, lowerIsBetter: true, sub: `${pctTxt(ks.cogsPct)}${onNet}${hasPct('cogsPct') ? ' · chart: daily %' : ''}`, ...pctSeries('cogsPct') },
    gm: ks.gm == null ? null : { label: 'Gross margin', tileLabel: 'GM', def: `Net revenue − COGS (% ${onNet.trim()}).`, value: fmt(ks.gm), tileValue: <>{fmt(ks.gm)}<Pct v={ks.gmPct} /></>, delta: chg(ks.gm, ps.gm), deltaLoading: prevLoading, sub: `${pctTxt(ks.gmPct)}${onNet}${hasPct('gmPct') ? ' · chart: daily %' : ''}`, ...pctSeries('gmPct') },
    snd: ks.snd == null ? null : { label: 'SnD cost', tileLabel: 'SnD', def: 'Selling & distribution cost.', value: fmt(ks.snd), tileValue: <>{fmt(ks.snd)}<Pct v={ks.sndPct} /></>, delta: chg(ks.snd, ps.snd), deltaLoading: prevLoading, lowerIsBetter: true, sub: `${pctTxt(ks.sndPct)}${onNet}${hasPct('sndPct') ? ' · chart: daily %' : ''}`, ...pctSeries('sndPct') },
    cm1: ks.cm1 == null ? null : { label: 'CM1', def: 'Gross margin − SnD.', value: fmt(ks.cm1), tileValue: <>{fmt(ks.cm1)}<Pct v={ks.cm1Pct} /></>, valueColor: ks.cm1 < 0 ? M.down : undefined, delta: chg(ks.cm1, ps.cm1), deltaLoading: prevLoading, sub: `${pctTxt(ks.cm1Pct)}${onNet}${hasPct('cm1Pct') ? ' · chart: daily %' : ''}`, ...pctSeries('cm1Pct') },
    mktg: ks.spend == null ? null : { label: 'Marketing spend', tileLabel: 'Mktg', def: 'Ad spend attributed to this channel.', value: fmt(ks.spend), tileValue: <>{fmt(ks.spend)}<Pct v={ks.spendPct} /></>, delta: chg(ks.spend, ps.spend), deltaLoading: prevLoading, lowerIsBetter: true, sub: `${pctTxt(ks.spendPct)} of net` },
    roas: ks.roas == null ? null : { label: 'ROAS', def: 'Gross revenue (ex GST) ÷ ad spend.', value: `${ks.roas.toFixed(2)}x`, delta: chg(ks.roas, ps.roas), deltaLoading: prevLoading, sub: 'Gross ex GST ÷ spend' },
    cm2: ks.cm2 == null ? null : { label: 'CM2', def: 'CM1 − marketing spend.', value: fmt(ks.cm2), tileValue: <>{fmt(ks.cm2)}<Pct v={ks.cm2Pct} /></>, valueColor: ks.cm2 < 0 ? M.down : undefined, delta: chg(ks.cm2, ps.cm2), deltaLoading: prevLoading, sub: `${pctTxt(ks.cm2Pct)}${onNet}${hasPct('cm2Pct') ? ' · chart: daily %' : ''}`, ...pctSeries('cm2Pct') },
    // Offline extended levels — shown whenever offlinePnl is loaded (even if values are null = no cost data yet, shows —)
    offCm2: offlinePnl == null ? null : { label: 'CM2', def: 'CM1 minus performance marketing. Applied to the whole sub-channel.', value: offlinePnl.cm2 != null ? fmt(offlinePnl.cm2) : '—', tileValue: offlinePnl.cm2 != null ? <>{fmt(offlinePnl.cm2)}<Pct v={offlinePnl.cm2Pct} /></> : '—', valueColor: offlinePnl.cm2 != null && offlinePnl.cm2 < 0 ? M.down : undefined, sub: offlinePnl.cm2 != null ? pctTxt(offlinePnl.cm2Pct) + ' of net' : 'No cost data for this period' },
    offCm3: offlinePnl == null ? null : { label: 'CM3', def: 'CM2 minus brand marketing and expo costs.', value: offlinePnl.cm3 != null ? fmt(offlinePnl.cm3) : '—', tileValue: offlinePnl.cm3 != null ? <>{fmt(offlinePnl.cm3)}<Pct v={offlinePnl.cm3Pct} /></> : '—', valueColor: offlinePnl.cm3 != null && offlinePnl.cm3 < 0 ? M.down : undefined, sub: offlinePnl.cm3 != null ? pctTxt(offlinePnl.cm3Pct) + ' of net' : 'No cost data for this period' },
    offEbitda: offlinePnl == null ? null : { label: 'EBITDA', def: 'CM3 minus fixed overhead: employee cost, rent, software, utilities and reimbursements.', value: offlinePnl.ebitda != null ? fmt(offlinePnl.ebitda) : '—', tileValue: offlinePnl.ebitda != null ? <>{fmt(offlinePnl.ebitda)}<Pct v={offlinePnl.ebitdaPct} /></> : '—', valueColor: offlinePnl.ebitda != null && offlinePnl.ebitda < 0 ? M.down : undefined, sub: offlinePnl.ebitda != null ? pctTxt(offlinePnl.ebitdaPct) + ' of net' : 'No cost data for this period' },
  }
  if (ov) {
    // Overall (desktop PnLOverallV2): totals over the channels that have each figure; no change shown (the desktop shows none)
    const { tot, room: oRoom } = ov
    const wait = v => (loadingCogs ? '…' : v)
    const money2 = (x, pct) => ({ value: wait(x != null ? fmt(x) : '—'), tileValue: loadingCogs ? '…' : x != null ? <>{fmt(x)}<Pct v={pct} /></> : '—', deltasHidden: true })
    all.gm = { label: 'Gross margin', tileLabel: 'GM', def: `Over the ${tot.gm.n} channels that have COGS.`, ...money2(tot.gm.value, tot.gm.pct), sub: `${pctTxt(tot.gm.pct)} of net · ${tot.gm.n} channels` }
    all.cm1 = { label: 'CM1', def: `Over the ${tot.cm1.n} channels that have CM1.`, ...money2(tot.cm1.value, tot.cm1.pct), sub: `${pctTxt(tot.cm1.pct)} of net · ${tot.cm1.n} channels` }
    all.mktg = { label: 'Ad spend', tileLabel: 'Ad spend', def: 'Real ad spend on the channels with ad data and a CM1. Myntra is not included here (Myntra has no CM1), so the Ads page total, which includes Myntra, is a little higher. EBO’s allocated marketing is shown separately.',
      value: tot.spend.value != null ? fmt(tot.spend.value) : '—', deltasHidden: true, sub: `${tot.spend.n} channels, excl. Myntra` }
    all.roas = { label: 'ROAS', def: 'Gross revenue ex GST ÷ ad spend over the channels with real ad spend.', value: wait(oRoom.mode === 'ads' ? `${oRoom.roas.toFixed(2)}x` : '—'), deltasHidden: true, sub: oRoom.mode === 'ads' ? 'Gross ex GST ÷ spend' : '' }
    all.cm2 = { label: 'CM2', def: `Over the ${tot.cm2.n} channels that have CM2 (incl. EBO’s allocated marketing).`, ...money2(tot.cm2.value, tot.cm2.pct), sub: `${pctTxt(tot.cm2.pct)} of net · ${tot.cm2.n} channels` }
  }
  const wanted = tileKeys({ tab, amzView, showMarketing, spendAllocated, returnsNotCaptured, inProgress, overall: !!overall })
  // the tile shows the ₹ and the % (KpiTile drops the % to its own line when the tile is narrow, never cuts either)
  const OFFLINE_EXT = new Set(['offCm2', 'offCm3', 'offEbitda'])
  let tiles = wanted.filter(k => all[k] && !OFFLINE_EXT.has(k)).map(k => ({ key: k, ...all[k] }))
  // Offline CM2/CM3/EBITDA sit in the same grid, after CM1. Added after the even-grid trim so none is ever
  // dropped; fillLast stretches an odd last tile over its row. No previous-period figures, so no change shown.
  const extTiles = wanted.filter(k => OFFLINE_EXT.has(k) && all[k]).map(k => ({ key: k, ...all[k], deltasHidden: true }))
  // Even grid: drop the last tile if a missing value left an odd count (the strip names what's missing).
  // Skip when offline extTiles are present — CM1 must stay as the anchor for the extended P&L tiles.
  if (!extTiles.length && tiles.length % 2 && tiles.length > 1) tiles = tiles.slice(0, -1)
  tiles = [...tiles, ...extTiles]
  // The laptop cards that say "Not available" on this tab are left out here; one strip names them.
  const laptopCards = ['cogs', 'gm', 'snd', 'cm1', ...(showMarketing ? ['mktg', ...(spendAllocated ? [] : ['roas']), 'cm2'] : [])]
  const missing = inProgress ? [] : [...laptopCards.filter(k => !all[k]), ...(returnsNotCaptured ? ['returns'] : [])].map(k => ({ cogs: 'COGS', gm: 'gross margin', snd: 'SnD', cm1: 'CM1', mktg: 'ad spend', roas: 'ROAS', cm2: 'CM2', returns: 'returns' }[k]))

  // ── Margin watchlist sheets / lists
  const [ruleList, setRuleList] = useState(null) // rule id
  const [quad, setQuad] = useState(null) // { id, pts }
  const [fixesOpen, setFixesOpen] = useState(false)
  const [sheetKey, setSheetKey] = useState(null)
  const [grp, setGrp] = useState('prod')
  const [catOpen, setCatOpen] = useState(null)
  // Metrics this channel has (the chips, the product sheet): In-progress tabs only revenue, net and returns
  const cols = inProgress ? { ret: !returnsNotCaptured, cogs: false, snd: false, cm1: false, spend: false }
    : { ret: !returnsNotCaptured, cogs: ks.cogs != null, snd: ks.snd != null, cm1: ks.cm1 != null, spend: !!adSpendReal }
  const rowByKey = useMemo(() => Object.fromEntries((fvRows || []).map(r => [`${r.cat}::${r.sc}`, r])), [fvRows])
  const flagsOf = key => margin?.flagsByKey?.[key] || []
  const openProduct = key => { setSheetKey(key) }
  const actions = useMemo(() => rankActions(buildPnlActions({ tab, title, margin, fvRows: fvRows || [], kpi: kpiSummary, cogsFailed, startDate: start, endDate: end, inProgress: !!inProgress, returnsNotCaptured, canSimulate: !!onSimulate, simulateLabel: simulateLabel || 'Simulate', mobNotListed: mobNotListed?.items?.length || 0, spendAllocated: !!spendAllocated })),
    [tab, title, margin, fvRows, kpiSummary, cogsFailed, start, end, inProgress, returnsNotCaptured, onSimulate, simulateLabel, mobNotListed, spendAllocated])
  usePublishActions(`pnl:${tab}`, actions, period || '')
  const simulate = onSimulate ? key => { setSheetKey(null); setRuleList(null); setQuad(null); setFixesOpen(false); setCatOpen(null); onSimulate(key) } : null
  const rule = (ruleList === 'needs' && margin?.needsAction ? { id: 'needs', name: 'Needs action', items: margin.needsAction, red: false } : margin?.rules.find(r => r.id === ruleList)) || null
  const cm1Rule = margin?.rules.find(r => r.id === 'cm1') || null
  const derivedOf = key => margin?.derived?.[key]

  // Value shown for a product in a rule's list (the number that breaks the rule)
  const ruleValue = (id, x) => {
    const r = x.row, d = derivedOf(x.key) || {}
    if (id === 'loss' || id === 'thin') {
      const x = v => (v != null ? `${v.toFixed(2)}x` : '—')
      return { v: `${pctTxt(r.cm2Pct)} CM2`, s: `ROAS ${x(r.roas)} vs ${id === 'loss' ? 'breakeven' : 'needed'} ${x(id === 'loss' ? d.beRoas : d.roasNeeded)}` }
    }
    if (id === 'cm1') return { v: `${pctTxt(r.cm1Pct)} CM1`, s: `GM ${pctTxt(r.gmPct)} · SnD ${pctTxt(r.sndPct)}` }
    if (id === 'cogs') return { v: `${pctTxt(r.cogsPct)} COGS`, s: `ASP ${r.asp > 0 ? '₹' + Math.round(r.asp).toLocaleString('en-IN') : '—'}` }
    if (id === 'gm') return { v: `${pctTxt(r.gmPct)} GM`, s: `COGS ${pctTxt(r.cogsPct)}` }
    if (id === 'ret') return { v: `${pctTxt(r.returnPct)} returns`, s: `Prev ${pctTxt(d.prevRetPct)}` }
    if (id === 'retup') return { v: `+${(r.returnPct - d.prevRetPct).toFixed(1)} pts`, s: `${pctTxt(d.prevRetPct)} → ${pctTxt(r.returnPct)}` }
    if (id === 'asp') return { v: `${((d.asp - d.prevAsp) / d.prevAsp * 100).toFixed(1)}% ASP`, s: `₹${Math.round(d.prevAsp).toLocaleString('en-IN')} → ₹${Math.round(d.asp).toLocaleString('en-IN')}` }
    if (id === 'needs') return { v: fmt(x.impact), s: (flagsOf(x.key)).map(f => margin.ruleName[f]).join(' · ') }
    return { v: '', s: '' }
  }

  // ── Financial view: product rows, or category rows (the same sums the table's Total row uses)
  const catRows = useMemo(() => {
    const m = {}
    ;(fvRows || []).forEach(r => {
      const c = m[r.cat] || (m[r.cat] = { cat: r.cat, sc: r.cat, isCat: true, n: 0, gross: 0, excRev: 0, net: 0, units: 0, totalReturnRev: 0, spend: 0, cogs: 0, netCovered: 0, anyCosted: false, snd: 0, sndNetCovered: 0, anySnd: false, cm1: 0, cm1NetCovered: 0, anyCm1: false })
      c.n++; c.gross += r.gross; c.excRev += r.excRev; c.net += r.net; c.units += r.units; c.totalReturnRev += r.totalReturnRev; c.spend += r.spend || 0
      if (r.anyCosted) { c.cogs += r.cogs; c.netCovered += r.netCovered; c.anyCosted = true }
      if (r.anySnd) { c.snd += r.snd; c.sndNetCovered += r.sndNetCovered; c.anySnd = true }
      if (r.cm1Covered) { c.cm1 += r.cm1; c.cm1NetCovered += r.netCovered; c.anyCm1 = true }
    })
    return Object.values(m).map(c => {
      const p = (n, d) => (d > 0 ? n / d * 100 : null)
      const cm2 = c.anyCm1 && cols.spend ? c.cm1 - c.spend : null
      return { ...c, returnPct: p(c.totalReturnRev, c.gross), asp: c.units > 0 ? c.gross / c.units : 0, roas: cols.spend && c.spend > 0 ? c.excRev / c.spend : null, cogsPct: c.anyCosted ? p(c.cogs, c.netCovered) : null, gmPct: c.anyCosted ? p(c.netCovered - c.cogs, c.netCovered) : null,
        sndPct: c.anySnd ? p(c.snd, c.sndNetCovered) : null, cm1Pct: c.anyCm1 ? p(c.cm1, c.cm1NetCovered) : null, cm2Pct: cm2 != null ? p(cm2, c.cm1NetCovered) : null }
    })
  }, [fvRows, cols.spend])
  // PNL_REVIEW_FIXES.md §1a/b: chips in P&L order, only the metrics this channel has; every chip
  // starts highest first (Returns / COGS / SnD: worst first), tapping it again flips the order.
  const sorts = [
    { key: 'gross', label: 'Revenue', value: r => r.gross, format: r => fmt(r.gross) },
    { key: 'net', label: 'Net revenue', value: r => r.net, format: r => fmt(r.net) },
    cols.ret && { key: 'ret', label: 'Returns %', value: r => r.returnPct, format: r => pctTxt(r.returnPct), bar: 'bad' },
    cols.cogs && { key: 'cogs', label: 'COGS %', value: r => r.cogsPct, format: r => pctTxt(r.cogsPct), bar: 'bad' },
    cols.cogs && { key: 'gm', label: 'GM %', value: r => r.gmPct, format: r => pctTxt(r.gmPct) },
    cols.snd && { key: 'snd', label: 'SnD %', value: r => r.sndPct, format: r => pctTxt(r.sndPct), bar: 'bad' },
    cols.cm1 && { key: 'cm1', label: 'CM1 %', value: r => r.cm1Pct, format: r => pctTxt(r.cm1Pct) },
    cols.spend && { key: 'roas', label: 'ROAS', value: r => r.roas, format: r => (r.roas != null ? `${r.roas.toFixed(2)}x` : '—') },
    cols.spend && { key: 'cm2', label: 'CM2 %', value: r => r.cm2Pct, format: r => pctTxt(r.cm2Pct) },
  ].filter(Boolean)
  const breaksFor = { cm2: 'loss', roas: 'loss', cm1: 'cm1', ret: 'ret', gm: 'gm', cogs: 'cogs' }
  const rowKey = r => (r.isCat ? `cat:${r.cat}` : `${r.cat}::${r.sc}`)
  // §1d: % / ratio sorts rank only material products (the watchlist's materiality rule); Revenue /
  // Net revenue keep every product. Categories are never filtered.
  const tabGross = (fvRows || []).reduce((s, r) => s + (r.gross || 0), 0)
  const material = r => (r.gross || 0) >= tabGross * PNL_MATERIALITY.minShareOfGross || (r.units || 0) >= PNL_MATERIALITY.minUnits
  const scopeFor = k => (grp === 'prod' && k !== 'gross' && k !== 'net'
    ? { keep: r => r.isCat || material(r), label: `products ≥ ${PNL_MATERIALITY.minShareOfGross * 100}% of gross or ≥ ${PNL_MATERIALITY.minUnits} units` } : null)
  // §1c: every row shows Units · Revenue · ASP; with Revenue selected, Units · ASP · the last margin
  const lastMargin = r => (cols.spend ? `CM2 ${pctTxt(r.cm2Pct)}` : cols.cm1 ? `CM1 ${pctTxt(r.cm1Pct)}` : cols.cogs ? `GM ${pctTxt(r.gmPct)}` : null)
  const subLine = (r, k) => {
    const lead = r.isCat ? `${r.n} product${r.n === 1 ? '' : 's'}` : PNL_WATCHLIST_EXCLUDE.has(r.sc) ? `${r.cat} (not a product)` : r.cat
    const units = `${fmtN(r.units)} unit${r.units === 1 ? '' : 's'}`
    const asp = r.units > 0 ? `ASP ₹${Math.round(r.gross / r.units).toLocaleString('en-IN')}` : 'ASP —'
    return [lead, units, ...(k === 'gross' ? [asp, lastMargin(r)] : [fmt(r.gross), asp])].filter(Boolean).join(' · ')
  }
  const listProps = {
    itemKey: rowKey, sorts, name: r => r.sc, sub: subLine, flipOnRetap: true, scopeFor, rowLayout: 'line',
    searchText: r => `${r.sc} ${r.cat}`, groupOf: r => r.cat,
    badge: r => (r.isCat ? null : <FlagChips ids={flagsOf(rowKey(r))} names={margin?.ruleName} variant="mobile" />),
    valueColor: (r, k) => (!r.isCat && breaksFor[k] && flagsOf(rowKey(r)).includes(breaksFor[k]) ? M.down : undefined),
  }

  // Export (header "⋯"): the Financial view's product rows, same values as the list
  useEffect(() => {
    const onExport = () => exportCSV((fvRows || []).map(r => ({
      Category: r.cat, Product: r.sc, 'Gross Rev (Inc GST)': Math.round(r.gross), Units: r.units, 'Net Revenue': Math.round(r.net),
      'Return %': r.returnPct != null ? +r.returnPct.toFixed(2) : '', 'COGS %': r.cogsPct != null ? +r.cogsPct.toFixed(2) : '', 'GM %': r.gmPct != null ? +r.gmPct.toFixed(2) : '',
      'SnD %': r.sndPct != null ? +r.sndPct.toFixed(2) : '', 'CM1 %': r.cm1Pct != null ? +r.cm1Pct.toFixed(2) : '', ...(cols.spend ? { 'Spend %': r.spend > 0 ? +r.spendPct.toFixed(2) : '', RoAS: r.roas != null ? +r.roas.toFixed(2) : '', 'CM2 %': r.cm2Pct != null ? +r.cm2Pct.toFixed(2) : '' } : {}),
      Flags: (margin?.flagsByKey?.[`${r.cat}::${r.sc}`] || []).map(id => margin.ruleName[id]).join(' · '),
    })), `pnl_${tab}_financial_view.csv`)
    window.addEventListener('pnl:export', onExport)
    return () => window.removeEventListener('pnl:export', onExport)
  }, [fvRows, margin, tab, cols.spend])

  const steps = bridgeRows({ gross, returnRev, net, kpi: ks, prevSummary, prevGross, estimatedDays,
    flags: { returnsNotCaptured, inProgress: !!inProgress, creditNotes: creditNotesStep, showMarketing, spendAllocated }, overall: ov, offlinePnl })
  const room = ov ? (loadingCogs ? null : ov.room) : inProgress ? null : roomForAds({ roas: ks.roas, spend: ks.spend, cm1: ks.cm1, cm1ExcRev: ks.cm1ExcRev, cm1Pct: ks.cm1Pct, cm1Bar: margin?.bars?.cm1, allocated: !!spendAllocated })
  const roomCard = roomView(room)
  const roomNote = ov && ov.room.mode === 'ads' && ov.room.channels?.length ? `ROAS and breakeven are over ${ov.room.channels.join(', ')} (the channels with real ad spend).` : null

  const sheetRow = sheetKey ? rowByKey[sheetKey] : null
  const productListProps = {
    name: x => x.row.sc, searchText: x => `${x.row.sc} ${x.row.cat}`, groupOf: x => x.row.cat,
    badge: x => <FlagChips ids={flagsOf(x.key)} names={margin?.ruleName} variant="mobile" />,
    onSelect: x => openProduct(x.key),
  }

  return (
    <div className="pnl-mobile ov-mobile" style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 24, color: M.ink }}>
      {tab !== 'all' && (inProgress || PROGRESS_NOTE[tab]) && <InfoStrip icon="◔" text={`In progress. ${inProgress || PROGRESS_NOTE[tab]}`} />}
      {!inProgress && !PROGRESS_NOTE[tab] && missing.length > 0 && <InfoStrip text={notAvailableNote || `${listJoin(missing)} ${missing.length === 1 ? "isn't" : "aren't"} available for ${title} yet.`} />}
      {cogsFailed && <InfoStrip text="Cost sheet couldn’t be loaded: COGS and margins are estimates from ASP. Refresh to retry." />}
      <MasterTrendCard key={`${tab}:${amzView}:${title}`} metrics={tiles} rawRows={rawRows} groupTrend={groupSumTrend} start={start} end={end} layout={layout} fillLast={extTiles.length > 0} />
      {offlineSubRows && (() => {
        const { totalsBySub = [], prevBySub = [], offlineSub, cm1BySub, offlineCosts } = offlineSubRows
        const isB2B = sc => sc === 'Shopify B2B' || sc?.startsWith('Offline_B2B')
        const isStk = sc => sc?.startsWith('Stockist')
        const dName = sc => sc === 'Shopify B2B' ? 'Savio' : sc.replace(/^(Offline_B2B_|Stockist_)/, '')
        const costs = offlineCosts && !offlineCosts.noData ? offlineCosts : null
        const buckets = {}
        totalsBySub
          .filter(r => offlineSub === 'b2b' ? isB2B(r.subChannel) : offlineSub === 'Stockist' ? isStk(r.subChannel) : offlineSub === 'misc' ? !isB2B(r.subChannel) && !isStk(r.subChannel) : true)
          .forEach(r => {
            const sc = r.subChannel
            const name = dName(sc)
            const type = isB2B(sc) ? 'B2B' : isStk(sc) ? 'Stockist' : 'Other'
            if (!buckets[name]) buckets[name] = { name, type, gross: 0, netRev: 0, units: 0, cogsTotal: 0, sndTotal: 0 }
            const g = buckets[name]
            g.gross += +(r.revSales || 0)
            g.netRev += +(r.excRevSales || 0) - Math.abs(+(r.cnExcRev || 0))
            g.units += +(r.units || 0)
            const sc2 = cm1BySub?.[sc]
            if (sc2) { g.cogsTotal += sc2.cogs; g.sndTotal += sc2.snd }
          })
        const NAME_TO_TEAM = { Savio: 'savio', Sayball: 'sayball', 'Ravi Shetty': 'ravi' }
        const LEVEL_LABEL = { cm2: 'CM2', cm3: 'CM3', ebitda: 'EBITDA' }
        const costDetail = costs?.detail || null
        const stockistNet = Object.values(buckets).filter(g => g.type === 'Stockist').reduce((s, g) => s + g.netRev, 0)
        const rows = Object.values(buckets).map(g => {
          const hasCosts = g.cogsTotal > 0 || g.sndTotal > 0
          const gm = hasCosts ? g.netRev - g.cogsTotal : null
          const cm1 = hasCosts ? gm - g.sndTotal : null
          const gmPct = gm != null && g.netRev > 0 ? gm / g.netRev * 100 : null
          const cm1Pct = cm1 != null && g.netRev > 0 ? cm1 / g.netRev * 100 : null
          let cm2Pct = null, cm3Pct = null, ebitdaPct = null
          if (costs && cm1 != null) {
            let lc = null
            if (g.type === 'B2B') lc = costs.b2b
            else if (g.type === 'Stockist' && stockistNet > 0) {
              const sh = g.netRev / stockistNet
              lc = { cm2: (costs.Stockist?.cm2 || 0) * sh, cm3: (costs.Stockist?.cm3 || 0) * sh, ebitda: (costs.Stockist?.ebitda || 0) * sh }
            }
            if (lc && g.netRev > 0) {
              const cm2 = cm1 - lc.cm2; const cm3 = cm2 - lc.cm3; const ebitda = cm3 - lc.ebitda
              cm2Pct = cm2 / g.netRev * 100; cm3Pct = cm3 / g.netRev * 100; ebitdaPct = ebitda / g.netRev * 100
            }
          }
          return { ...g, gmPct, cm1Pct, cm2Pct, cm3Pct, ebitdaPct }
        }).filter(r => r.gross > 0).sort((a, b) => b.gross - a.gross)
        if (!rows.length) return null
        const TYPE_DOT = { B2B: '#1f5a3d', Stockist: '#2563eb', Other: '#64748b' }
        const fmtP = v => v != null ? `${v.toFixed(1)}%` : '—'
        const fmtRs = v => { const a = Math.abs(v); const s = v < 0 ? '−' : ''; return a >= 1e7 ? `${s}₹${(a/1e7).toFixed(2)}Cr` : a >= 1e5 ? `${s}₹${(a/1e5).toFixed(1)}L` : `${s}₹${Math.round(a).toLocaleString('en-IN')}` }
        const scSorts = [
          { key: 'gross', label: 'Revenue', value: r => r.gross, format: r => fmtRs(r.gross) },
          { key: 'net', label: 'Net rev', value: r => r.netRev, format: r => fmtRs(r.netRev) },
          { key: 'units', label: 'Units', value: r => r.units, format: r => r.units > 0 ? fmtN(r.units) : '—' },
          { key: 'gm', label: 'GM%', value: r => r.gmPct, format: r => fmtP(r.gmPct) },
          { key: 'cm1', label: 'CM1%', value: r => r.cm1Pct, format: r => fmtP(r.cm1Pct) },
          { key: 'cm2', label: 'CM2%', value: r => r.cm2Pct, format: r => fmtP(r.cm2Pct) },
          { key: 'cm3', label: 'CM3%', value: r => r.cm3Pct, format: r => fmtP(r.cm3Pct) },
          { key: 'ebitda', label: 'EBITDA%', value: r => r.ebitdaPct, format: r => fmtP(r.ebitdaPct) },
        ]
        return (
          <Card title={`Sub-channels · ${rows.length} rows`}>
            <MobileRankedList key={offlineSub} noun="sub-channels" items={rows} itemKey={r => r.name} sorts={scSorts} flipOnRetap compact={false} rowLayout="line" keepEmptySorts
              name={r => r.name}
              sub={(r, k) => [r.type, `${fmtN(r.units)} unit${r.units === 1 ? '' : 's'}`, k === 'gross' ? `CM1 ${fmtP(r.cm1Pct)}` : fmtRs(r.gross)].join(' · ')}
              badge={r => <span aria-hidden="true" style={{ display: 'inline-block', width: 7, height: 7, borderRadius: '50%', background: TYPE_DOT[r.type] || M.muted, marginRight: 6 }} />}
              valueColor={(r, k) => { const s = scSorts.find(x => x.key === k); return s && s.value(r) != null && s.value(r) < 0 ? M.down : undefined }}
              details={(() => {
                const base = scSorts.map(x => ({ label: x.label, value: x.format }))
                // MobileRankedList's `details` is a fixed list of { label, value: item => string }
                // slots, not per-item — build one slot per cost-type row (the max across all
                // sub-channels), each slot resolving against whichever sub-channel's sheet is open.
                const maxRows = Math.max(0, ...rows.map(r => costDetail?.[NAME_TO_TEAM[r.name]]?.length || 0))
                const costSlots = Array.from({ length: maxRows }, (_, i) => ({
                  label: `Cost item ${i + 1}`,
                  value: r => {
                    const d = costDetail?.[NAME_TO_TEAM[r.name]]?.[i]
                    return d ? `${d.cost_type || '—'} (${LEVEL_LABEL[d.level] || d.level}) — ${fmtRs(d.cost)}` : '—'
                  },
                }))
                return [...base, ...costSlots]
              })()} />
          </Card>
        )
      })()}

      {roomCard && <RoomCard view={{ ...roomCard, note: roomNote ? `${roomCard.note} ${roomNote}` : roomCard.note }} />}

      {margin && (
        <WatchlistCard result={margin} channel={title} variant="mobile" onOpenRule={setRuleList}
          pendingPrev={prevLoading ? [`ASP down > ${margin.bars.aspDrop}%`, ...(margin.bars.retUp != null && !returnsNotCaptured ? [`Returns up > ${margin.bars.retUp} pts`] : [])] : []} />
      )}

      {margin && cm1Rule && (
        <Card title="Margin matrix" right={<span style={{ fontSize: 12, color: M.muted }}>Revenue → · CM1 % ↑</span>}>
          <MarginMatrix rows={(fvRows || []).filter(r => margin.derived[`${r.cat}::${r.sc}`]?.material)} bar={margin.bars.cm1} variant="mobile" onQuadrant={(id, pts) => setQuad({ id, pts })} />
        </Card>
      )}
      {margin && cm1Rule && (
        <Card title="Biggest fixes" right={<span style={{ fontSize: 12, color: M.muted }}>CM1 below {margin.bars.cm1}%</span>}>
          <BiggestFixes items={cm1Rule.items} bar={margin.bars.cm1} variant="mobile" onSimulate={simulate} onAll={() => setFixesOpen(true)} />
        </Card>
      )}

      {steps.length > 2 && (
        <Card title="Where each rupee goes" sub={`gross to ${inProgress && !overall ? 'net' : 'profit after ads'} · ▲/▼ vs previous period`}>
          <Ladder steps={steps} />
        </Card>
      )}

      {(fvRows || []).length > 0 && (
        <Card title="Financial view" right={<span style={{ fontSize: 12, color: M.muted }}>{grp === 'prod' ? `${fvRows.length} products` : `${catRows.length} categories`}</span>}>
          <SegmentToggle options={[{ id: 'cat', label: 'Category' }, { id: 'prod', label: 'Product' }]} value={grp} onChange={setGrp} label="Group by" full />
          <div style={{ height: 6 }} />
          <MobileRankedList key={grp} noun={grp === 'prod' ? 'products' : 'categories'} items={grp === 'prod' ? fvRows : catRows} topN={8} compact={false}
            {...listProps} onSelect={r => (r.isCat ? setCatOpen(r.cat) : openProduct(rowKey(r)))} />
        </Card>
      )}

      {storeRows?.length > 0 && <StoresCard rows={storeRows} renderTable={renderStoreTable} />}

      {offlineSubRows && (() => {
        const { partySkuRows = [], offSndBySku, cogsMonthlyMap, offlineSub, categoryFilter = [], subCategoryFilter = [], categoryFinanceFilter = [] } = offlineSubRows
        const { rows, total } = computeOfflinePartyRows({ partySkuRows, offSndBySku, cogsMonthlyMap, startDate: start, endDate: end, offlineSub, categoryFilter, subCategoryFilter, categoryFinanceFilter })
        if (!rows.length) return null
        const titleCase = s => (s || '').toLowerCase().replace(/(^|[\s\-/.()])([a-z])/g, (_, sep, ch) => sep + ch.toUpperCase())
        const pySorts = [
          { key: 'rev', label: 'Revenue', value: r => r.rev, format: r => fmt(r.rev) },
          { key: 'units', label: 'Net units', value: r => r.units, format: r => r.units > 0 ? fmtN(r.units) : '—' },
          { key: 'cogs', label: 'COGS%', value: r => r.cogsPct, format: r => PY_PCT(r.cogsPct) },
          { key: 'gm', label: 'GM%', value: r => r.gmPct, format: r => PY_PCT(r.gmPct) },
          { key: 'snd', label: 'S&D%', value: r => r.sndPct, format: r => PY_PCT(r.sndPct) },
          { key: 'cm1', label: 'CM1%', value: r => r.cm1Pct, format: r => PY_PCT(r.cm1Pct) },
        ]
        return (
          <Card title={`Party-wise · ${rows.length} parties`} right={<span style={{ fontSize: 12, color: M.muted }}>Total {fmt(total.rev)} · CM1 {PY_PCT(total.cm1Pct)}</span>}>
            <MobileRankedList key={`${offlineSub}:${categoryFilter.join()}:${subCategoryFilter.join()}:${categoryFinanceFilter.join()}`} noun="parties" items={rows} itemKey={r => r.party} sorts={pySorts} flipOnRetap compact={false} rowLayout="line"
              name={r => titleCase(r.party)}
              sub={(r, k) => [r.subChannel, `${fmtN(r.units)} unit${r.units === 1 ? '' : 's'}`, k === 'rev' ? `CM1 ${PY_PCT(r.cm1Pct)}` : fmt(r.rev)].join(' · ')}
              valueColor={(r, k) => { const s = pySorts.find(x => x.key === k); return s && s.value(r) != null && s.value(r) < 0 ? M.down : undefined }}
              details={[
                { label: 'Sub-channel', value: r => r.subChannel || '—' },
                { label: 'Sold units', value: r => r.grossUnits > 0 ? fmtN(r.grossUnits) : '—' },
                { label: 'Net units', value: r => r.units > 0 ? fmtN(r.units) : '—' },
                { label: 'Revenue', value: r => fmt(r.rev) },
                { label: 'Credit notes', value: r => r.cnRev > 0 ? fmt(r.cnRev) : '—' },
                { label: 'CN %', value: r => r.cnRev > 0 ? PY_PCT(r.cnPct) : '—' },
                ...pySorts.slice(2).map(s => ({ label: s.label, value: s.format })),
              ]} />
          </Card>
        )
      })()}

      {tools.length > 0 && (
        <Card title="Tools" right={<span style={{ fontSize: 12, color: M.muted }}>{title}</span>}>
          {tools.map((t, i) => (
            <button key={t.id} type="button" onClick={() => onTool(t.id)}
              style={{ display: 'grid', gridTemplateColumns: '32px minmax(0,1fr) 14px', alignItems: 'center', gap: 10, width: '100%', minHeight: 56, padding: '6px 0', border: 'none', borderBottom: i < tools.length - 1 ? `1px solid ${M.line}` : 'none', background: 'transparent', textAlign: 'left', fontFamily: 'var(--font)', color: M.ink, cursor: 'pointer' }}>
              <span aria-hidden="true" style={{ width: 32, height: 32, borderRadius: 10, background: M.soft, display: 'grid', placeItems: 'center', color: M.green, fontSize: 15 }}>{t.icon}</span>
              <span style={{ minWidth: 0 }}><b style={{ display: 'block', fontSize: 13.5 }}>{t.label}</b><span style={{ display: 'block', fontSize: 12, color: M.muted }}>{t.desc}</span></span>
              <span aria-hidden="true" style={{ color: M.muted, fontSize: 16 }}>›</span>
            </button>
          ))}
        </Card>
      )}

      {/* Rule → its products */}
      <FullScreenList open={!!rule} onClose={() => setRuleList(null)} title={rule?.name || ''} noun="products" items={rule?.items || []}
        sorts={[{ key: 'impact', label: '₹ impact', value: x => -x.impact, format: x => ruleValue(rule?.id, x).v, bar: 'bad' }]}
        sub={x => ruleValue(rule?.id, x).s} secondary={x => (rule?.id === 'needs' ? null : fmt(x.impact))} valueColor={() => (rule?.red ? M.down : undefined)} {...productListProps} />
      {/* Quadrant → its products */}
      <FullScreenList open={!!quad} onClose={() => setQuad(null)} title={QUADRANTS.find(q => q.id === quad?.id)?.label || ''} noun="products" items={quad?.pts || []}
        sorts={[{ key: 'gross', label: 'Revenue', value: p => p.x, format: p => `${pctTxt(p.y)} CM1` }]}
        sub={() => QUADRANTS.find(q => q.id === quad?.id)?.hint || ''} secondary={p => `${fmt(p.x)} · CM2 ${pctTxt(p.row.cm2Pct)}`}
        valueColor={p => (p.y < (margin?.bars.cm1 ?? 0) ? M.down : undefined)} {...productListProps} />
      {/* All biggest fixes */}
      <FullScreenList open={fixesOpen} onClose={() => setFixesOpen(false)} title="Biggest fixes" noun="products" items={cm1Rule?.items || []}
        sorts={[{ key: 'impact', label: `₹ short of ${margin?.bars.cm1 ?? ''}% CM1`, value: x => -x.impact, format: x => fmt(x.row.cm1), bar: 'warn' }]}
        sub={x => `${fmt(Math.abs(x.impact))} short of ${margin?.bars.cm1 ?? ''}% · CM1 ${pctTxt(x.row.cm1Pct)} · COGS ${pctTxt(x.row.cogsPct)}`}
        valueColor={x => (x.row.cm1 < 0 ? M.down : undefined)} {...productListProps} />
      {/* Category → its products */}
      <FullScreenList open={!!catOpen} onClose={() => setCatOpen(null)} title={catOpen || ''} noun="products" items={(fvRows || []).filter(r => r.cat === catOpen)}
        sorts={sorts} initialSort="gross" {...listProps} onSelect={r => openProduct(rowKey(r))} />

      <BottomSheet open={!!sheetRow} onClose={() => setSheetKey(null)} title={sheetRow?.sc || ''}>
        {sheetRow && <ProductSheet row={sheetRow} flags={flagsOf(sheetKey)} ruleName={margin?.ruleName || {}} derived={derivedOf(sheetKey)} tabLabel={title} period={period}
          cols={cols} onSimulate={simulate ? () => simulate(sheetKey) : null} simulateLabel={simulateLabel} />}
      </BottomSheet>
    </div>
  )
}

function Pct({ v }) {
  if (v == null || !isFinite(v)) return null
  return <small style={{ whiteSpace: 'nowrap', fontSize: 12, fontWeight: 600, color: M.muted }}>{v.toFixed(1)}%</small>
}
function listJoin(a) {
  const s = [...new Set(a)]
  if (s.length <= 1) return cap(s[0] || '')
  return cap(`${s.slice(0, -1).join(', ')} and ${s[s.length - 1]}`)
}
function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s }
