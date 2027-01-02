import { useState, useEffect, useRef, Fragment } from 'react'
import { createPortal } from 'react-dom'
import { useViewAll } from '../../shell/useViewAll.js'
import { C, fmtN, exportCSV } from '../../utils.js'
import { fmtSigned as fmt, getCogsForRange, netRevenueOf } from '../pnlUtils.js'
import { MIN_REV_FOR_RATIOS } from '../financialRows.js'
import { useSortableTable } from '../../components.jsx'
import InfoPopover from '../../responsive/InfoPopover.jsx'
import FlagChips from '../../responsive/FlagChips.jsx'
import { sndPillThreshold, sndOverRows } from './sndPill.js'
import { PNL_OTHERS_INFO, PNL_WATCHLIST_EXCLUDE } from '../../config/metricTargets.js'
import { mobilityNotListedMap, mobilityNotListedPill, MOBILITY_NOT_LISTED_LABEL, MOBILITY_NOT_LISTED_TIP } from '../../../api/_d2cNet.js'

// Product P&L card (P&L desktop revamp, P1). Same numbers as PnLFinancialTable.jsx — every cell reads the
// row fields built by buildFinancialRows, the Total row / CSV / SKU sub-rows are copied from that file
// (comments there explain the bases). Only layout, quick filters, column chooser and the ₹100 strip are new.
//
// Column set = an explicit visible-set keyed by id (no mount-time ordering state), so Flags and BE ROAS
// are present on the very first render (fixes the first-load defect of useReorderableColumns).

const OPTIONAL_DEFAULT_OFF = ['units', 'asp', 'excRev']
const MARGIN_IDS = new Set(['cogsPct', 'gmPct', 'sndPct', 'cm1Pct', 'spendPct', 'roas', 'cm2Pct', 'flags'])
const RULE_PILLS = ['loss', 'thin', 'cm1', 'ret', 'cogs', 'gm']
const RED = '#B91C1C'
const AMBER = '#9a5b00'

const CAT_W = 88, PROD_MIN = 170, PROD_MAX = 420
const PT_CSS = `
.ptv2{--g:#1f5a3d;--gl:#e6f0ea;--ln:#e6ebe8;--ln2:#f0f3f1;--tx:#18221d;--mu:#76807b;--dn:#c0392b;--am:#b7791f;background:#fff;border:1px solid var(--ln);border-radius:14px;padding:16px 18px;color:var(--tx);font-family:var(--font),system-ui,sans-serif;min-width:0}
.ptv2 .hd{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
.ptv2 .ttl{font-size:15px;font-weight:700}.ptv2 .sub{font-size:12px;color:var(--mu);margin-top:2px}
.ptv2 .ctl{display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:flex-end;position:relative}
.ptv2 .btn{font:600 12px var(--font),system-ui,sans-serif;color:var(--tx);background:#fff;border:1px solid var(--ln);border-radius:8px;padding:5px 10px;cursor:pointer;white-space:nowrap}
.ptv2 .btn:hover{background:#f6f8f7}
.ptv2 .srch{font:12px var(--font),system-ui,sans-serif;padding:5px 10px;border-radius:8px;border:1px solid var(--ln);width:190px;outline:none;color:var(--tx)}
.ptv2 .pop{position:absolute;top:100%;right:0;margin-top:4px;background:#fff;border:1px solid var(--ln);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.12);padding:8px;z-index:30;min-width:190px;max-height:300px;overflow:auto;text-align:left}
.ptv2 .pop label{display:flex;gap:8px;align-items:center;font-size:12px;padding:4px 6px;border-radius:6px;cursor:pointer;white-space:nowrap}
.ptv2 .pop label:hover,.ptv2 .pop .it:hover{background:var(--ln2)}
.ptv2 .pop .it{display:flex;justify-content:space-between;gap:14px;font-size:12px;padding:5px 8px;border-radius:6px;cursor:pointer;white-space:nowrap}
.ptv2 .pop .it.off{opacity:.45;cursor:default}
.ptv2 .pills{display:flex;gap:6px;flex-wrap:wrap;margin:12px 0 10px;position:relative}
.ptv2 .pl{font:600 12px var(--font),system-ui,sans-serif;border:1px solid var(--ln);background:#fff;color:var(--tx);border-radius:999px;padding:4px 11px;cursor:pointer;white-space:nowrap;display:inline-flex;gap:6px;align-items:center}
.ptv2 .pl b{font-weight:600;color:var(--mu)}
.ptv2 .pl:hover{background:#f6f8f7}
.ptv2 .pl.on{background:var(--g);border-color:var(--g);color:#fff}.ptv2 .pl.on b{color:#d6e6dc}
.ptv2 .pl[disabled]{opacity:.5;cursor:not-allowed}
.ptv2 .nsc{max-height:none;overflow-y:visible}
.ptv2 .nsc th{position:static!important}
.ptm-ov{position:fixed;inset:0;z-index:1000;background:rgba(24,34,29,.42)!important;border:none!important;border-radius:0!important;display:flex;align-items:center;justify-content:center;padding:24px!important}
.ptm{background:#fff;border-radius:16px;box-shadow:0 18px 60px rgba(24,34,29,.28);width:min(1400px,96vw);height:min(86vh,820px);display:flex;flex-direction:column;overflow:hidden;padding:16px 18px}
.ptm-h{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;margin-bottom:10px}
.ptm-ov .ptm .sc{--rh:38px;flex:1;min-height:0;max-height:none}
.ptv2 .sc{--rh:38px;overflow:auto;max-height:calc(var(--rh)*11 + 40px);border:1px solid var(--ln);border-radius:10px}
@media (min-width:1024px) and (max-width:1439px){.ptv2 .sc{--rh:34px}}
.ptv2 table{width:100%;border-collapse:separate;border-spacing:0;table-layout:fixed}
.ptv2 th{position:sticky!important;top:0;z-index:3;background:#f1f5f2;font-size:12px;font-weight:600;padding:0 6px;height:38px;text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-bottom:1px solid var(--ln);border-top:0}
.ptv2 th.l,.ptv2 td.l{text-align:left}
.ptv2 td{font-size:12px;padding:0 6px;height:38px;text-align:right;border-bottom:1px solid var(--ln2);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:#fff}
.ptv2 table th:first-child,.ptv2 table td:first-child{position:sticky!important;left:0;z-index:2;background:#fff;box-shadow:1px 0 0 var(--ln)}
.ptv2 table thead th:first-child{z-index:5;background:#f1f5f2}.ptv2 table tfoot td:first-child{z-index:4;background:#eef4f0}
.ptv2 table.hcat th:nth-child(2),.ptv2 table.hcat td:nth-child(2){position:sticky!important;left:var(--cw);z-index:2;background:#fff;box-shadow:1px 0 0 var(--ln)}
.ptv2 table.hcat thead th:nth-child(2){z-index:5;background:#f1f5f2}.ptv2 table.hcat tfoot td:nth-child(2){z-index:4;background:#eef4f0}
.ptv2 tr.pr:hover td:first-child,.ptv2 table.hcat tr.pr:hover td:nth-child(2){background:#f6f9f7}
.ptv2 tr.hl td:first-child,.ptv2 table.hcat tr.hl td:nth-child(2){background:#f7ecd7!important}
.ptv2 tr.pr{cursor:pointer}.ptv2 tr.pr:hover td{background:#f6f9f7}
.ptv2 tr.hl td{background:rgba(200,134,10,.14)!important}.ptv2 tr.hl td:first-child{box-shadow:inset 3px 0 0 #c8860a}
.ptv2 tr.sk td{background:#f8faf9;font-size:11px;color:#46514b}
.ptv2 tfoot td{position:sticky;bottom:0;z-index:3;background:#eef4f0;font-weight:700;border-top:1px solid var(--ln);border-bottom:0;padding:0 6px;height:38px}
.ptv2 .nm{display:flex;align-items:center;gap:6px;min-width:0;font-weight:600}
.ptv2 .nm span.t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ptv2 .car{font-size:9px;color:var(--mu);transition:transform .15s;flex-shrink:0}
.ptv2 .sim{position:absolute;right:6px;top:50%;transform:translateY(-50%);font:600 11px var(--font),system-ui,sans-serif;border:1px solid var(--ln);background:#fff;color:var(--tx);border-radius:6px;padding:1px 7px;cursor:pointer;display:none;box-shadow:-8px 0 8px #f6f9f7}
.ptv2 tr.pr:hover .sim,.ptv2 tr.pr:focus-within .sim{display:block}
.ptv2 .strip{position:relative;height:5px;border-radius:3px;background:#eef1ef;margin-top:4px;display:flex;overflow:visible}
.ptv2 .strip i{display:block;height:100%}
.ptv2 .strip i:first-child{border-radius:3px 0 0 3px}
.ptv2 .strip .over{background:repeating-linear-gradient(45deg,#c0392b 0 3px,#f3c6c1 3px 6px)}
.ptv2 .strip .mark{position:absolute;top:-2px;bottom:-2px;width:1px;background:#18221d;opacity:.6}
.ptv2 .be{display:block;font-size:10.5px;color:var(--mu);font-weight:500;line-height:1.15}
.ptv2 .dim{opacity:.35}
.ptv2 .ft{display:flex;gap:14px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-top:10px;font-size:11.5px;color:var(--mu)}
.ptv2 .lg{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.ptv2 .lg i{display:inline-block;width:10px;height:8px;border-radius:2px;margin-right:4px;vertical-align:middle}
.ptv2 .pl.am{background:#fdf3dc;border-color:#ecc77a;color:#8a5a00;cursor:default}.ptv2 .pl.am:hover{background:#fdf3dc}
.ptv2 tr.pr.nl td{color:var(--mu)}.ptv2 tr.pr.nl td .t{font-weight:500}
.ptv2 .nlr{display:flex;align-items:center;gap:4px;margin:-4px 0 0 0;line-height:1}.ptv2 .nlt{flex-shrink:0;font-size:10.5px;font-weight:600;color:#8a5a00;background:#fdf3dc;border-radius:999px;padding:0 7px;line-height:15px;white-space:nowrap}
.ptv2 .empty{padding:26px;text-align:center;color:var(--mu);font-size:12.5px}
`

const pctOf = (n, d) => d > 0 ? (n / d * 100) : 0

function readCols(tab) {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(`pnl.v2.cols.${tab}`) : null
    const arr = raw ? JSON.parse(raw) : null
    return Array.isArray(arr) ? new Set(arr) : null
  } catch { return null }
}

export default function ProductTableV2({ m: model, rowsRef }) {
  const { tableRef: outerRef, ...m } = model
  const { fvRows: allRows = [], margin = null, flags = {}, cogs = {}, src = {}, tab } = m
  const { subCatData, skuData, adSpendMap, sndBySku, mobilityNetBySubCat = {}, netScale = 1, cogsMonthlyMap, startDate, endDate, includeUnmatched = false, headerInfo = null, mobNotListed = null } = src
  // Mobility whitelist guard: products with Mobility gross but not on the whitelist stay in the table (net 0), labelled and muted
  const nlMap = mobNotListed?.count > 0 ? mobilityNotListedMap(mobNotListed) : null
  const nlMuted = r => { const g = nlOf(r); return g != null && r.gross <= g + 1 }
  const nlOf = r => (nlMap && nlMap[`${r.cat}::${r.sc}`] != null ? nlMap[`${r.cat}::${r.sc}`] : null)
  const showMarketing = !!flags.showMarketing, spendAllocated = !!flags.spendAllocated
  const loading = !!cogs.loading, failed = !!cogs.failed
  const bars = margin?.bars || {}

  const [open, setOpen] = useState(null)
  const [search, setSearch] = useState('')
  const [cats, setCats] = useState(() => new Set())
  const [estOnly, setEstOnly] = useState(false)
  const [sndOnly, setSndOnly] = useState(false)
  const [expanded, setExpanded] = useState({})
  const [visible, setVisible] = useState(() => readCols(tab))
  const table = useSortableTable('gross')
  const { Th } = table
  const rootRef = useRef(null)
  const scrollRef = useRef(null)
  const [availW, setAvailW] = useState(0)
  useEffect(() => {
    const el = scrollRef.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(() => setAvailW(el.clientWidth))
    ro.observe(el); setAvailW(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  const q = search.trim().toLowerCase()
  const setRoot = el => { rootRef.current = el; if (outerRef) outerRef.current = el }

  useEffect(() => {
    if (!open) return undefined
    const h = e => { if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(null) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])

  useEffect(() => {
    if (!m.highlightKey || !scrollRef.current) return
    const el = scrollRef.current.querySelector(`tr[data-key="${CSS.escape(m.highlightKey)}"]`)
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [m.highlightKey])

  const mapRow = (d, scName, catName) => netRevenueOf(d, scName, mobilityNetBySubCat, catName, netScale)
  const flagsOf = r => margin?.flagsByKey?.[`${r.cat}::${r.sc}`] || []
  const breaks = (r, id) => flagsOf(r).includes(id)
  const beOf = r => margin?.derived?.[`${r.cat}::${r.sc}`]?.beRoas ?? null
  // BE ROAS only where a real ROAS exists (real ad spend, not an allocation)
  const showBe = showMarketing && !spendAllocated && adSpendMap != null && !!margin

  // ---- filters -----------------------------------------------------------------------------------
  const activeRule = m.activeRule || null
  const ruleKeyOf = () => {
    if (!margin || !activeRule) return null
    if (activeRule === 'needs') return new Set((margin.needsAction || []).map(x => x.key))
    const rule = margin.rules.find(r => r.id === activeRule)
    return rule ? new Set(rule.items.map(x => x.key)) : null
  }
  const ruleKeys = ruleKeyOf()
  const estActive = estOnly && !activeRule
  // D1: "S&D > X%": X comes from this channel's own total S&D % (all products, not the filtered view)
  const sndAgg = allRows.reduce((a, r) => r.anySnd ? { snd: a.snd + r.snd, net: a.net + r.sndNetCovered } : a, { snd: 0, net: 0 })
  const sndX = sndPillThreshold(sndAgg.net > 0 ? sndAgg.snd / sndAgg.net * 100 : 0)
  const sndCount = sndOverRows(allRows, sndX).length
  const sndActive = sndOnly && !activeRule && !estOnly
  const catList = [...new Set(allRows.map(r => r.cat))].sort()
  const estCount = allRows.filter(r => r.cogsEstimated).length

  const filteredRows = allRows.filter(r => {
    if (cats.size && !cats.has(r.cat)) return false
    if (q && !(r.cat.toLowerCase().includes(q) || r.sc.toLowerCase().includes(q) || Object.keys(skuData?.[r.cat]?.[r.sc] || {}).some(sku => sku.toLowerCase().includes(q)))) return false
    if (ruleKeys && !ruleKeys.has(`${r.cat}::${r.sc}`)) return false
    if (estActive && !r.cogsEstimated) return false
    if (sndActive && !(r.sndPct != null && r.sndPct > sndX)) return false
    return true
  })

  const getters = {
    cat: r => r.cat, sc: r => r.sc, gross: r => r.gross, excRev: r => r.excRev, units: r => r.units, grossUnits: r => r.grossUnits || r.units, asp: r => r.asp,
    returnPct: r => r.returnPct, net: r => r.net, spendPct: r => r.spendPct, roas: r => r.roas ?? -Infinity,
    cogsPct: r => r.cogsPct ?? -Infinity, gmPct: r => r.gmPct ?? -Infinity,
    sndPct: r => r.sndPct ?? -Infinity, cm1Pct: r => r.cm1Pct ?? -Infinity, cm2Pct: r => r.cm2Pct ?? -Infinity,
    flags: r => flagsOf(r).length,
  }
  const rows = table.sortRows(filteredRows, getters)
  const TOP = 10
  const hiIdx = m.highlightKey ? rows.findIndex(r => `${r.cat}::${r.sc}` === m.highlightKey) : -1
  const shownRows = hiIdx >= TOP ? [...rows.slice(0, TOP), rows[hiIdx]] : rows.slice(0, TOP) // a product opened from "Biggest fixes" always shows
  const va = useViewAll()

  // ---- Total row: copied from PnLFinancialTable.jsx (same sums over the visible products) -----------
  const tot = filteredRows.reduce((s, r) => ({
    gross: s.gross + r.gross, excRev: s.excRev + r.excRev, net: s.net + r.net, units: s.units + r.units, grossUnits: s.grossUnits + (r.grossUnits || r.units),
    totalReturnRev: s.totalReturnRev + r.totalReturnRev, spend: s.spend + (r.spend || 0),
    cogs: s.cogs + (r.anyCosted ? r.cogs : 0), netCovered: s.netCovered + (r.anyCosted ? r.netCovered : 0), anyCosted: s.anyCosted || r.anyCosted,
    snd: s.snd + (r.anySnd ? r.snd : 0), sndNetCovered: s.sndNetCovered + (r.anySnd ? r.sndNetCovered : 0), anySnd: s.anySnd || r.anySnd,
    cm1: s.cm1 + (r.cm1Covered ? r.cm1 : 0), cm1NetCovered: s.cm1NetCovered + (r.cm1Covered ? r.netCovered : 0), anyCm1: s.anyCm1 || r.cm1Covered,
    cm2: s.cm2 + (r.cm2Covered ? r.cm2 : 0), cm2NetCovered: s.cm2NetCovered + (r.cm2Covered ? r.netCovered : 0), anyCm2: s.anyCm2 || r.cm2Covered,
  }), { gross: 0, excRev: 0, net: 0, units: 0, grossUnits: 0, totalReturnRev: 0, spend: 0, cogs: 0, netCovered: 0, anyCosted: false, snd: 0, sndNetCovered: 0, anySnd: false, cm1: 0, cm1NetCovered: 0, anyCm1: false, cm2: 0, cm2NetCovered: 0, anyCm2: false })
  const totReturnPct = pctOf(tot.totalReturnRev, tot.gross)
  const totAsp = tot.grossUnits > 0 ? tot.gross / tot.grossUnits : 0
  const visibleScSet = new Set(filteredRows.map(r => r.sc))
  const allSubCatKeys = new Set(Object.values(subCatData || {}).flatMap(scMap => Object.keys(scMap)))
  let unmatchedSpend = 0
  const totSpend = adSpendMap != null ? Object.entries(adSpendMap).reduce((s, [k, v]) => {
    if (visibleScSet.has(k)) return s + v
    if (includeUnmatched && !allSubCatKeys.has(k)) { unmatchedSpend += v; return s + v }
    return s
  }, 0) : tot.spend
  const totSpendPct = tot.net > 0 ? (totSpend / tot.net * 100) : 0
  const totRoas = totSpend > 0 ? tot.excRev / totSpend : null
  const totGm = tot.anyCosted ? tot.netCovered - tot.cogs : null
  const totCogsPct = tot.netCovered > 0 ? (tot.cogs / tot.netCovered * 100) : 0
  const totGmPct = tot.netCovered > 0 && totGm != null ? (totGm / tot.netCovered * 100) : 0
  const totSndPct = tot.sndNetCovered > 0 ? (tot.snd / tot.sndNetCovered * 100) : 0
  const totCm1Pct = tot.anyCm1 && tot.cm1NetCovered > 0 ? (tot.cm1 / tot.cm1NetCovered * 100) : 0
  const totCm1ForCm2 = tot.anyCm1 ? tot.cm1 : null
  const totCm2 = totCm1ForCm2 != null ? totCm1ForCm2 - totSpend : null
  const totCm2Pct = totCm2 != null && tot.cm1NetCovered > 0 ? pctOf(totCm2, tot.cm1NetCovered) : 0
  void totCogsPct; void totGmPct; void totSndPct

  // ---- cells ---------------------------------------------------------------------------------------
  const dash = <span style={{ color: C.t3 }}>—</span>
  const noCost = <span style={{ color: C.t3 }} title="No cost entry for this SKU/product yet">—</span>
  const pctCellOf = (val, base) => base > 0 ? `${pctOf(val, base).toFixed(1)}%` : noCost
  const tone = (kind, text) => kind === 'red' ? <span style={{ color: RED, fontWeight: 700 }}>{text}</span> : kind === 'amber' ? <span style={{ color: AMBER, fontWeight: 600 }}>{text}</span> : text
  const dimTd = (id, node) => (loading && MARGIN_IDS.has(id)) ? <span className="dim" title="Cost sheet is loading">…</span> : node
  const hdr = (short, full) => <span title={full}>{short}</span>
  const estMark = r => r.cogs != null && (failed || r.cogsEstimated) ? <span title="COGS estimated from ASP" style={{ color: AMBER }}>~</span> : null

  // Offline only: `units` is already Sales − Credit Note (net), while `grossUnits` is Sales-only —
  // every other channel's grossUnits falls back to units (pnlUtils.js's netRevenueOf), so this adds
  // no column there. Sold Units (gross) replaces the old single "Units" column on Offline; Net Units
  // sits next to it so the Credit Note qty is visible, same pairing as Gross/Net Revenue.
  const isOffline = tab === 'offline'
  const ALL = [
    ...(isOffline ? [{ id: 'grossUnits', w: 68, label: hdr('Sold Units', 'Units sold (Sales orders only, before Credit Notes)'), sortKey: 'grossUnits',
      row: r => fmtN(r.grossUnits || r.units), sku: sk => fmtN(sk.grossUnits || sk.units), total: () => fmtN(tot.grossUnits) }] : []),
    { id: 'units', w: 62, label: isOffline ? hdr('Net Units', 'Units after Credit Notes (Sold Units − Credit Note qty)') : hdr('Units', 'Units sold'), sortKey: 'units',
      row: r => fmtN(r.units), sku: sk => fmtN(sk.units), total: () => fmtN(tot.units) },
    { id: 'asp', w: 70, label: hdr('ASP', 'Average selling price (gross ÷ sold units)'), sortKey: 'asp',
      row: r => r.asp > 0 ? `₹${Math.round(r.asp).toLocaleString('en-IN')}` : dash,
      sku: sk => (sk.grossUnits || sk.units) > 0 ? `₹${Math.round(sk.gross / (sk.grossUnits || sk.units)).toLocaleString('en-IN')}` : dash,
      total: () => totAsp > 0 ? `₹${Math.round(totAsp).toLocaleString('en-IN')}` : '—' },
    { id: 'gross', w: 88, label: hdr('Gross', 'Gross revenue (Inc GST)'), sortKey: 'gross',
      row: r => fmt(r.gross), sku: sk => fmt(sk.gross), total: () => fmt(tot.gross) },
    { id: 'excRev', w: 92, label: hdr('Ex GST', 'Gross revenue (Ex GST)'), sortKey: 'excRev',
      row: r => fmt(r.excRev), sku: sk => fmt(sk.excRev), total: () => fmt(tot.excRev) },
    { id: 'net', w: 76, label: hdr('Net', 'Net revenue'), sortKey: 'net',
      row: r => fmt(r.net), sku: sk => fmt(sk.net), total: () => fmt(tot.net) },
    ...(!flags.returnsNotCaptured ? [{ id: 'returnPct', w: 80, label: flags.creditNotes ? hdr('Credit notes', 'Credit notes % of gross') : hdr('Returns', 'Returns % of gross'), sortKey: 'returnPct',
      row: r => r.returnPct > 0 ? tone(breaks(r, 'ret') || breaks(r, 'retup') ? 'amber' : null, `${r.returnPct.toFixed(1)}%`) : dash,
      sku: sk => pctOf(sk.totalReturnRev, sk.gross) > 0 ? `${pctOf(sk.totalReturnRev, sk.gross).toFixed(1)}%` : dash,
      total: () => totReturnPct > 0 ? `${totReturnPct.toFixed(1)}%` : '—' }] : []),
    { id: 'cogsPct', w: 64, label: hdr('COGS', 'COGS % of net revenue'), sortKey: 'cogsPct',
      row: r => r.cogsPct != null ? <>{estMark(r)}{tone(breaks(r, 'cogs') ? 'amber' : null, `${r.cogsPct.toFixed(1)}%`)}</> : noCost,
      sku: sk => sk._costed && sk.net > MIN_REV_FOR_RATIOS ? `${pctOf(sk._cogs, sk.net).toFixed(1)}%` : noCost,
      total: () => <>{failed && tot.cogs > 0 && <span title="COGS estimated from ASP" style={{ color: AMBER }}>~</span>}{pctCellOf(tot.cogs, tot.netCovered)}</> },
    { id: 'gmPct', w: 52, label: hdr('GM', 'Gross margin % of net revenue'), sortKey: 'gmPct',
      row: r => r.gmPct != null ? tone(breaks(r, 'gm') ? 'amber' : null, `${r.gmPct.toFixed(1)}%`) : noCost,
      sku: sk => sk._gm != null && sk.net > MIN_REV_FOR_RATIOS ? `${pctOf(sk._gm, sk.net).toFixed(1)}%` : noCost,
      total: () => totGm != null ? pctCellOf(totGm, tot.netCovered) : noCost },
    { id: 'sndPct', w: 52, label: hdr('S&D', 'Selling & distribution cost % of net revenue'), sortKey: 'sndPct',
      row: r => r.sndPct != null ? `${r.sndPct.toFixed(1)}%` : noCost,
      sku: sk => sk._snd != null && sk.net > MIN_REV_FOR_RATIOS ? `${pctOf(sk._snd, sk.net).toFixed(1)}%` : noCost,
      total: () => pctCellOf(tot.snd, tot.sndNetCovered) },
    { id: 'cm1Pct', w: 52, label: hdr('CM1', 'Contribution margin 1 % of net revenue'), sortKey: 'cm1Pct',
      row: r => r.cm1Pct != null ? tone(breaks(r, 'cm1') ? 'amber' : null, `${r.cm1Pct.toFixed(1)}%`) : noCost,
      sku: sk => sk._cm1 != null && sk.net > MIN_REV_FOR_RATIOS ? `${pctOf(sk._cm1, sk.net).toFixed(1)}%` : noCost,
      total: () => tot.anyCm1 ? `${totCm1Pct.toFixed(1)}%` : noCost },
    ...(showMarketing ? [
      { id: 'spendPct', w: 52, label: spendAllocated ? hdr('Mktg', 'Marketing % of net (allocated 1.5% of Net)') : hdr('Ads', 'Ad spend % of net revenue'), sortKey: 'spendPct',
        row: r => r.spend > 0 ? `${r.spendPct.toFixed(1)}%` : dash,
        sku: () => dash,
        total: () => <span title={unmatchedSpend > 0 ? `includes ₹${Math.round(unmatchedSpend).toLocaleString('en-IN')} ad spend not matched to a product` : undefined}>{totSpend > 0 ? `${totSpendPct.toFixed(1)}%` : '—'}</span> },
      ...(!spendAllocated ? [{ id: 'roas', w: 64, label: hdr('ROAS', 'Return on ad spend (gross ex GST ÷ spend)'), sortKey: 'roas',
        row: r => r.roas != null
          ? <>{tone(breaks(r, 'loss') ? 'red' : breaks(r, 'thin') ? 'amber' : null, `${r.roas.toFixed(2)}x`)}{showBe && <span className="be">{beOf(r) != null ? `BE ${beOf(r).toFixed(2)}` : 'BE —'}</span>}</>
          : <>{dash}{showBe && beOf(r) != null && <span className="be">{`BE ${beOf(r).toFixed(2)}`}</span>}</>,
        sku: () => dash,
        total: () => totRoas != null ? `${totRoas.toFixed(2)}x` : '—' }] : []),
      { id: 'cm2Pct', w: 60, label: hdr('CM2', 'Contribution margin 2 (after ad spend) % of net revenue'), sortKey: 'cm2Pct',
        row: r => r.cm2Pct != null ? tone(breaks(r, 'loss') ? 'red' : breaks(r, 'thin') ? 'amber' : null, `${r.cm2Pct.toFixed(1)}%`) : noCost,
        sku: () => <span style={{ color: C.t3 }} title="Pending data — see PNL_TAB_ROADMAP.md">—</span>,
        total: () => totCm2 != null ? `${totCm2Pct.toFixed(1)}%` : noCost },
    ] : []),
    ...(margin ? [{ id: 'flags', w: 84, left: true, label: hdr('Flags', 'Margin watchlist rules this product breaks'), sortKey: 'flags',
      row: r => <FlagChips ids={flagsOf(r)} names={margin.ruleName} max={1} />,
      sku: () => null,
      total: () => margin.flaggedProducts ? `${margin.flaggedProducts} flagged` : '' }] : []),
  ]
  const vis = visible || new Set(['cat', ...ALL.filter(c => !OPTIONAL_DEFAULT_OFF.includes(c.id)).map(c => c.id)])
  const showCat = vis.has('cat')
  const cols = ALL.filter(c => vis.has(c.id))
  const chooserList = [{ id: 'cat', label: 'Category' }, ...ALL.map(c => ({ id: c.id, label: { units: 'Units', asp: 'ASP', gross: 'Gross', excRev: 'Ex GST', net: 'Net', returnPct: flags.creditNotes ? 'Credit notes' : 'Returns', cogsPct: 'COGS', gmPct: 'GM', sndPct: 'S&D', cm1Pct: 'CM1', spendPct: spendAllocated ? 'Mktg' : 'Ads', roas: 'ROAS (with BE)', cm2Pct: 'CM2', flags: 'Flags' }[c.id] }))]
  const toggleCol = id => {
    const next = new Set(vis)
    if (next.has(id)) next.delete(id); else next.add(id)
    setVisible(next)
    try { localStorage.setItem(`pnl.v2.cols.${tab}`, JSON.stringify([...next])) } catch { /* ignore */ }
  }

  // ---- pills ---------------------------------------------------------------------------------------
  const ruleLabel = id => {
    const b = bars
    return { loss: 'Loss after ads', thin: `CM2 below ${b.cm2Target}%`, cm1: `CM1 below ${b.cm1}%`, ret: `Returns > ${b.ret}%`, cogs: `COGS > ${b.cogs}%`, gm: `GM below ${b.gm}%` }[id]
  }
  const rulePills = (margin?.rules || []).filter(r => RULE_PILLS.includes(r.id))
  const vsRules = (margin?.rules || []).filter(r => r.id === 'asp' || r.id === 'retup')
  const vsActive = vsRules.find(r => r.id === activeRule)
  const hasVs = !!margin && bars.aspDrop != null
  const pickRule = id => { setEstOnly(false); setSndOnly(false); m.setActiveRule?.(id); setOpen(null) }
  const pickEst = () => { setEstOnly(v => !v); setSndOnly(false); m.setActiveRule?.(null) }
  const pickSnd = () => { setSndOnly(v => !v); setEstOnly(false); m.setActiveRule?.(null) }
  const clearAll = () => { setEstOnly(false); setSndOnly(false); m.setActiveRule?.(null) }
  const noFilter = !activeRule && !estActive && !sndActive
  const activeLabel = sndActive ? `S&D > ${sndX}%` : estActive ? 'COGS estimated' : activeRule === 'needs' ? 'Needs action' : activeRule ? (ruleLabel(activeRule) || margin?.rules.find(r => r.id === activeRule)?.name) : null

  const csvTitle = `Product P&L ${m.title || ''}`
  const buildCsvOut = () => {
    const p2 = v => v != null ? +v.toFixed(2) : ''
    const ri = v => v != null ? Math.round(v) : ''
    const hasReturnBreakdown = flags.hasReturnBreakdown !== false
    const buildRow = (category, product, sk, rawD, skCogs, skGm, skSnd, skCm1, skSpend, skCm2, costed) => {
      const cancelRev = rawD?.cancelRev || 0
      const rtoRev = rawD?.rtoRev || 0
      const cirRev = rawD?.cirRev || 0
      const exchRev = rawD?.exchRev || 0
      const gross = sk.gross
      return {
        Category: category,
        Product: product,
        ...(nlMap && nlMap[`${category}::${product}`] != null ? { Note: MOBILITY_NOT_LISTED_LABEL } : {}),
        'Gross Rev (Inc GST)': ri(gross),
        'Gross Rev (Ex GST)': ri(sk.excRev),
        Units: sk.units,
        'Net Units': ri(sk.netUnits),
        ASP: sk.units > 0 ? ri(gross / sk.units) : '',
        ...(hasReturnBreakdown ? {
          'Cancel Rev': ri(cancelRev), 'Cancel %': p2(pctOf(cancelRev, gross)),
          'RTO Rev': ri(rtoRev), 'RTO %': p2(pctOf(rtoRev, gross)),
          'CIR Rev': ri(cirRev), 'CIR %': p2(pctOf(cirRev, gross)),
          'Exch Rev': ri(exchRev), 'Exch %': p2(pctOf(exchRev, gross)),
          'Total Returns Rev': ri(sk.totalReturnRev), 'Total Returns %': p2(pctOf(sk.totalReturnRev, gross)),
        } : {
          'Return Rev': ri(sk.totalReturnRev), 'Return %': p2(pctOf(sk.totalReturnRev, gross)),
        }),
        'Net Revenue': ri(sk.net),
        'COGS': costed ? ri(skCogs) : '',
        'COGS %': costed && sk.net > MIN_REV_FOR_RATIOS ? p2(pctOf(skCogs, sk.net)) : '',
        'Gross Margin': skGm != null ? ri(skGm) : '',
        'GM %': skGm != null && sk.net > MIN_REV_FOR_RATIOS ? p2(pctOf(skGm, sk.net)) : '',
        'SnD Cost': skSnd != null ? ri(skSnd) : '',
        'SnD %': skSnd != null && sk.net > MIN_REV_FOR_RATIOS ? p2(pctOf(skSnd, sk.net)) : '',
        'CM1': skCm1 != null ? ri(skCm1) : '',
        'CM1 %': skCm1 != null && sk.net > MIN_REV_FOR_RATIOS ? p2(pctOf(skCm1, sk.net)) : '',
        ...(showMarketing ? {
          'Marketing Spend': skSpend > 0 ? ri(skSpend) : '',
          'Spend %': skSpend > 0 && sk.net > MIN_REV_FOR_RATIOS ? p2(pctOf(skSpend, sk.net)) : '',
          'RoAS': skSpend > 0 ? p2(sk.excRev / skSpend) : '',
          'Net RoAS': skSpend > 0 ? p2(sk.net / skSpend) : '',
          'CM2': skCm2 != null ? ri(skCm2) : '',
          'CM2 %': skCm2 != null && sk.net > MIN_REV_FOR_RATIOS ? p2(pctOf(skCm2, sk.net)) : '',
        } : {}),
      }
    }
    const csvRows = rows.map(r => {
      const rawD = subCatData?.[r.cat]?.[r.sc] || {}
      const rFull = mapRow(rawD, r.sc, r.cat)
      return buildRow(r.cat, r.sc,
        { gross: r.gross, excRev: r.excRev, units: r.units, netUnits: rFull.netUnits, totalReturnRev: r.totalReturnRev, net: r.net },
        rawD,
        r.anyCosted ? r.cogs : null, r.gm, r.anySnd ? r.snd : null, r.cm1, r.spend, r.cm2, r.anyCosted)
    })
    const csvOut = !spendAllocated ? csvRows : csvRows.map(row => {
      const out = {}
      Object.entries(row).forEach(([k, v]) => {
        if (k === 'RoAS' || k === 'Net RoAS') return
        out[k === 'Marketing Spend' ? 'Mktg (allocated 1.5% of Net)' : k === 'Spend %' ? 'Mktg % (allocated)' : k] = v
      })
      return out
    })
    return csvOut
  }
  const handleExport = () => exportCSV(buildCsvOut(), `${csvTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.csv`)
  useEffect(() => { if (rowsRef) rowsRef.current = buildCsvOut }) // the strip's full export reads the table's own rows (same figures as the CSV)

  const n = filteredRows.length
  const subtitle = activeLabel ? `${n} products · ${activeLabel}` : `${n} products · by gross · ${flags.creditNotes ? 'Credit notes' : 'Returns'} % of gross, other % of net`
  const title = `Product P&L · ${m.title || ''}${m.note ? ` · ${m.note}` : ''}`
  // Balanced widths: Product stays a readable 170-236 px (ellipsis + full name on hover), every spare pixel goes to the number columns (never narrower than their base width)
  const catW = showCat ? CAT_W : 0
  const baseSum = cols.reduce((s, c) => s + c.w, 0)
  // Product takes all the spare width (up to PROD_MAX), so a name is cut only when it really does not fit; the number columns keep their base width (never narrower)
  const spare = availW - catW - baseSum
  const prodW = availW > 0 ? Math.min(PROD_MAX, Math.max(PROD_MIN, Math.floor(spare))) : PROD_MIN
  const scale = availW > 0 ? Math.max(1, (availW - catW - prodW) / baseSum) : 1
  const colW = c => Math.floor(c.w * scale)
  const tableMin = catW + PROD_MIN + baseSum

  const scBlock = (limit, ref) => (
        <div className={limit ? 'sc nsc' : 'sc'} ref={ref}>
          <table className={showCat ? 'hcat' : undefined} style={{ minWidth: tableMin, '--cw': `${CAT_W}px` }}>
            <colgroup>
              {showCat && <col style={{ width: CAT_W }} />}
              <col style={{ width: prodW }} />
              {cols.map(c => <col key={c.id} style={{ width: colW(c) }} />)}
            </colgroup>
            <thead>
              <tr>
                {showCat && <Th label="Category" sortKey="cat" style={{ textAlign: 'left', paddingLeft: 12 }} align="left" />}
                <Th label="Product" sortKey="sc" style={{ textAlign: 'left', paddingLeft: showCat ? 6 : 12 }} align="left" />
                {cols.map(c => <Th key={c.id} label={c.label} sortKey={c.sortKey} style={{ textAlign: c.left ? 'left' : 'right' }} align={c.left ? 'left' : 'right'} />)}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={cols.length + 1 + (showCat ? 1 : 0)} className="empty" style={{ textAlign: 'center' }}>No products match these filters.</td></tr>}
              {(limit ? shownRows : rows).map(r => {
                const key = `${r.cat}::${r.sc}`
                const isOpen = !!expanded[key]
                const allSkus = Object.entries(skuData?.[r.cat]?.[r.sc] || {}).map(([sku, d]) => ({ sku, ...mapRow(d) })).sort((a, b) => b.gross - a.gross)
                const skus = q ? allSkus.filter(sk => r.cat.toLowerCase().includes(q) || r.sc.toLowerCase().includes(q) || sk.sku.toLowerCase().includes(q)) : allSkus
                const hasSkus = allSkus.length > 0
                return (
                  <Fragment key={key}>
                    <tr className={`pr${m.highlightKey === key ? ' hl' : ''}${nlMuted(r) ? ' nl' : ''}`} data-key={key} onClick={() => hasSkus && setExpanded(p => ({ ...p, [key]: !p[key] }))}>
                      {showCat && <td className="l" style={{ paddingLeft: 12 }} title={r.cat}>{r.cat}</td>}
                      <td className="l" style={{ paddingLeft: showCat ? 6 : 12 }} title={`${r.sc} · ${fmtN(r.units)} units · ASP ${r.asp > 0 ? '₹' + Math.round(r.asp).toLocaleString('en-IN') : '—'}`}>
                        <div className="nm">
                          {hasSkus && <span className="car" style={{ transform: isOpen ? 'rotate(90deg)' : 'none' }}>▶</span>}
                          <span className="t">{r.sc}</span>
                          {PNL_WATCHLIST_EXCLUDE.has(r.sc) && <InfoPopover title={r.sc} text={PNL_OTHERS_INFO} style={{ width: 20, height: 20, margin: '-4px 0', flexShrink: 0 }} />}
                          {m.onSimulate && <button type="button" className="sim" onClick={e => { e.stopPropagation(); m.onSimulate(key) }} title={`${m.simulateLabel || 'Simulate'}: ${r.sc}`}>Simulate ›</button>}
                        </div>
                        {nlOf(r) != null && <div className="nlr" style={{ marginLeft: hasSkus ? 15 : 0 }}><span className="nlt">{MOBILITY_NOT_LISTED_LABEL}</span><InfoPopover title={`${r.sc} · ${MOBILITY_NOT_LISTED_LABEL}`} text={`${MOBILITY_NOT_LISTED_TIP}. Mobility gross: ${fmt(nlOf(r))}.`} style={{ width: 16, height: 16, margin: 0, flexShrink: 0 }} /></div>}
                      </td>
                      {cols.map(c => <td key={c.id} className={c.left ? 'l' : undefined}>{dimTd(c.id, c.row(r))}</td>)}
                    </tr>
                    {isOpen && skus.map(sk_ => {
                      const skAsp = sk_.units > 0 ? sk_.gross / sk_.units : 0
                      const skPerUnitCogs = getCogsForRange({ sku: sk_.sku, units: sk_.units, startDate, endDate, cogsMonthlyMap, asp: skAsp, offlineOverride: tab === 'offline' }).perUnitBlended
                      const costed = skPerUnitCogs > 0 || sk_.netUnits > 0
                      const skCogs = costed ? skPerUnitCogs * sk_.netUnits : 0
                      const skGm = costed ? sk_.net - skCogs : null
                      const skSnd = sndBySku?.[sk_.sku]
                      const skCm1 = costed && skSnd != null ? skGm - skSnd : null
                      const sk = { ...sk_, _costed: costed, _cogs: skCogs, _gm: skGm, _snd: skSnd, _cm1: skCm1 }
                      return (
                        <tr key={sk.sku} className="sk">
                          {showCat && <td />}
                          <td className="l" style={{ paddingLeft: 26, fontFamily: 'var(--font)' }} title={sk.sku}>└ {sk.sku}</td>
                          {cols.map(c => <td key={c.id} className={c.left ? 'l' : undefined}>{dimTd(c.id, c.sku(sk))}</td>)}
                        </tr>
                      )
                    })}
                  </Fragment>
                )
              })}
            </tbody>
            <tfoot>
              <tr>
                {showCat && <td className="l" style={{ paddingLeft: 12 }}>Total</td>}
                <td className="l" style={{ paddingLeft: showCat ? 6 : 12 }}>{showCat ? '' : 'Total'}</td>
                {cols.map(c => <td key={c.id} className={c.left ? 'l' : undefined}>{dimTd(c.id, c.total())}</td>)}
              </tr>
            </tfoot>
          </table>
        </div>
  )

  return (
    <div className="ptv2" ref={setRoot} data-testid="product-table-v2">
      <style>{PT_CSS}</style>
      <div className="hd">
        <div>
          <div className="ttl" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>{title}{headerInfo && <InfoPopover title="GM % / CM1 % and credit notes" text={headerInfo} style={{ width: 20, height: 20, margin: '-4px 0' }} />}</div>
          <div className="sub">{subtitle}</div>
        </div>
        <div className="ctl">
          <button type="button" className="btn" onClick={() => setOpen(open === 'cat' ? null : 'cat')}>Category: {cats.size === 0 ? 'All' : cats.size === 1 ? [...cats][0] : `${cats.size} selected`} ▾</button>
          <input className="srch" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search product or SKU…" aria-label="Search products" />
          <button type="button" className="btn" onClick={() => setOpen(open === 'cols' ? null : 'cols')}>Columns ▾</button>
          {open === 'cat' && (
            <div className="pop" role="menu">
              <div className="it" onClick={() => setCats(new Set())}><span>All categories</span>{cats.size === 0 && <span>✓</span>}</div>
              {catList.map(c => (
                <label key={c}><input type="checkbox" checked={cats.has(c)} onChange={() => setCats(prev => { const nx = new Set(prev); if (nx.has(c)) nx.delete(c); else nx.add(c); return nx })} />{c}</label>
              ))}
            </div>
          )}
          {open === 'cols' && (
            <div className="pop" role="menu">
              {chooserList.map(c => (
                <label key={c.id}><input type="checkbox" checked={vis.has(c.id)} onChange={() => toggleCol(c.id)} />{c.label}</label>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="pills">
        <button type="button" className={`pl${noFilter ? ' on' : ''}`} onClick={clearAll}>All <b>{allRows.length}</b></button>
        {rulePills.map(r => (
          <button type="button" key={r.id} className={`pl${activeRule === r.id && !estActive ? ' on' : ''}`} onClick={() => pickRule(activeRule === r.id ? null : r.id)}>{ruleLabel(r.id)} <b>{r.count}</b></button>
        ))}
        <button type="button" className={`pl${estActive ? ' on' : ''}`} onClick={pickEst} title="Products where more than half of the COGS is estimated from ASP">COGS estimated <b>{estCount}</b></button>
        <button type="button" className={`pl${sndActive ? ' on' : ''}`} onClick={pickSnd} title={`Products whose S&D % of net revenue is above ${sndX}% (this tab's total S&D rounded up to the next 5, plus 5)`}>S&D &gt; {sndX}% <b>{sndCount}</b></button>
        {activeRule === 'needs' && <button type="button" className="pl on" onClick={clearAll}>Needs action <b>{margin?.needsAction?.length ?? 0}</b></button>}
        {nlMap && <span className="pl am" role="note" title={MOBILITY_NOT_LISTED_TIP} data-testid="mob-not-listed-pill">{mobilityNotListedPill(mobNotListed.count)}</span>}
        {hasVs && (
          <button type="button" className={`pl${vsActive ? ' on' : ''}`} disabled={!m.prevReady} title={m.prevReady ? `Compared with ${m.prevLabel || 'the previous period'}` : 'waiting for the previous period'}
            onClick={() => setOpen(open === 'vs' ? null : 'vs')}>{vsActive ? `${vsActive.name} ` : 'vs last period '}<b>{vsActive ? vsActive.count : '▾'}</b></button>
        )}
        {open === 'vs' && m.prevReady && (
          <div className="pop" style={{ left: 0, right: 'auto', top: '100%' }} role="menu">
            {vsRules.length === 0 && <div className="it off">No comparison rules on this tab</div>}
            {vsRules.map(r => <div key={r.id} className="it" onClick={() => pickRule(activeRule === r.id ? null : r.id)}><span>{r.name}</span><b>{r.count}</b></div>)}
          </div>
        )}
      </div>

      {scBlock(TOP, scrollRef)}
      {rows.length > TOP && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, fontSize: 12, color: 'var(--mu)' }}>
          <span>Top {TOP} of {rows.length.toLocaleString('en-IN')} products, in the order above · the Total row covers all of them</span>
          <button type="button" className="btn" onClick={va.show} style={{ color: 'var(--g)', border: 'none', background: 'none', fontWeight: 700, fontSize: 12.5, padding: '2px 0' }}>View all {rows.length.toLocaleString('en-IN')} →</button>
        </div>
      )}
      {va.open && createPortal(
        <div className="ptv2 ptm-ov" onMouseDown={e => { if (e.target === e.currentTarget) va.close() }}>
          <div className="ptm" role="dialog" aria-modal="true" aria-label="All products">
            <div className="ptm-h"><div><div className="ttl">{title}</div><div className="sub">All {rows.length.toLocaleString('en-IN')} products · same filters and order as the card · click a product to open its SKUs</div></div>
              <div style={{ display: 'flex', gap: 8 }}><button type="button" className="btn" onClick={handleExport}>Export CSV ↓</button><button type="button" className="btn" onClick={va.close} aria-label="Close">✕</button></div></div>
            {scBlock(0, null)}
          </div>
        </div>, document.body)}

      <div className="ft">
        <div className="lg">
          <span>~ = COGS estimated from ASP</span>
        </div>
        <button type="button" className="btn" data-pv2-export="product" onClick={handleExport}>Export CSV ↓</button>
      </div>
    </div>
  )
}
