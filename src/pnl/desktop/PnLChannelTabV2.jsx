// New desktop layout for one P&L channel tab: headline (Room for ads + KPIs + chart), "where each rupee goes" bridge, margin
// watchlist, matrix + biggest fixes and the Product P&L table. Takes the same props as the old PnLChannelTab so PnLPage can swap
// one for the other; every number comes from the same sources (kpiSummary, prevSummary, buildFinancialRows, useMarginRules).
import { useEffect, useMemo, useRef, useState } from 'react'
import { exportCSV } from '../../utils.js'
import { fmt, fmtN } from '../../overview/desktop/money.js'
import { fmtDateRangeHuman } from '../../responsive/format.js'
import { prevRange } from '../../overview/usePrevPeriod.js'
import { buildFinancialRows } from '../financialRows.js'
import { useMarginRules } from '../../responsive/useMarginRules.js'
import PnLHeadlineV2, { PnLBridgeV2 } from './PnLHeadlineV2.jsx'
import { WatchlistV2, MatrixFixesV2 } from './PnLWatchV2.jsx'
import ProductTableV2 from './PnLProductTableV2.jsx'
import { usePublishActions } from '../../actions/useActions.js'
import { buildPnlActions } from '../pnlActionRules.js'
import { rankActions } from '../../actions/actionModel.js'
import { SV2_CSS } from '../../sales/desktop/ui.jsx'
import { returnPctByChannel } from '../../config/metricTargets.js'
import { bridgeSteps, bridgeBars, roomForAds, pctChange, chartRowsOf } from './pnlV2Data.js'
import { getCogsForRange } from '../pnlUtils.js'

const ptChange = (cur, prev) => (typeof cur === 'number' && typeof prev === 'number' ? cur - prev : null)
const f1 = v => (v == null ? null : `${v.toFixed(1)}%`)

const PNL_RET_KEY = { shopify: 'Shopify', amazon: 'Amazon', flipkart: 'Flipkart', myntra: 'Myntra', ebo: 'EBO', cred: 'CRED', firstcry: 'Firstcry', blinkit: 'Blinkit', instamart: 'Instamart', zepto: 'Zepto', offline: 'offline_sales' }
const NOTE_CSS = `.pv2-note{display:flex;gap:10px;align-items:center;padding:10px 14px;border-radius:12px;background:#fff;border:1px solid #e3e9e5;font-size:13px;color:#4a5750}.pv2-note b{font-size:11px;color:#b45309;border:1px solid #b45309;border-radius:999px;padding:1px 8px}.pv2-warn{border-color:#c0392b;color:#7a1a1a}`

const isB2BSub = sc => sc === 'Shopify B2B' || sc?.startsWith('Offline_B2B')
const isStockistSub = sc => sc?.startsWith('Stockist')
const offSubTabOf = sc => (isB2BSub(sc) ? 'b2b' : isStockistSub(sc) ? 'Stockist' : 'misc')
const num = v => (typeof v === 'number' ? v : parseFloat(v) || 0)
const fmtRs = v => { const a = Math.abs(v); const s = v < 0 ? '−' : ''; if (a >= 1e7) return `${s}₹${(a / 1e7).toFixed(2)}Cr`; if (a >= 1e5) return `${s}₹${(a / 1e5).toFixed(1)}L`; return `${s}₹${Math.round(a).toLocaleString('en-IN')}` }
const fmtPct = v => (v == null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`)
const pctChg = (cur, prev) => (cur > 0 && prev > 0 ? (cur - prev) / prev * 100 : null)

// Shopify B2B is Savio's online B2B channel — merge it into the Savio row for display.
const MERGE_INTO_SAVIO = sc => sc === 'Shopify B2B'
const displayName = sc => MERGE_INTO_SAVIO(sc) ? 'Savio' : sc.replace(/^(Offline_B2B_|Stockist_)/, '')

// Sub-channel display name → offline_sales_cost_mapping `team` key, for the cost-type breakdown.
const NAME_TO_TEAM = { Savio: 'savio', Sayball: 'sayball', 'Ravi Shetty': 'ravi' }
const LEVEL_LABEL = { cm2: 'CM2', cm3: 'CM3', ebitda: 'EBITDA' }

const pctColor = v => v == null ? '#76807b' : v >= 20 ? '#1f5a3d' : v >= 0 ? '#b45309' : '#c0392b'
const fmtPctVal = v => v != null ? `${v.toFixed(1)}%` : '—'

const SC_COLS_CSS = `.sc-cols{position:relative}.sc-cols button.btn{font:600 12px var(--font),system-ui,sans-serif;color:#1a2820!important;background:#fff!important;border:1px solid #e3e9e5;border-radius:8px;padding:5px 10px;cursor:pointer;white-space:nowrap}.sc-cols button.btn:hover{background:#f6f8f7!important;color:#1a2820!important}.sc-cols .pop{position:absolute;top:100%;right:0;margin-top:4px;background:#fff;border:1px solid #e3e9e5;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.12);padding:8px;z-index:1000;min-width:200px;max-height:520px;overflow:auto;text-align:left}.sc-cols .pop label{display:flex;gap:8px;align-items:center;font-size:12px;color:#1a2820;padding:4px 6px;border-radius:6px;cursor:pointer;white-space:nowrap}.sc-cols .pop label:hover{background:#f0f3f1}`

// Short column headers for the cost-type columns (the dropdown / checkbox list still shows the
// full name) — keeps every header the same rough length as Units/Net Rev/GM%/… so the table's
// columns stay evenly spaced (width:100%, divided equally) whichever ones are toggled on, instead
// of a handful of very long names (e.g. "Performance Marketing") forcing those columns much wider
// than the rest and making the row look unevenly gapped.
const COST_TYPE_SHORT = { 'Performance Marketing': 'Perf. Mktg.', 'Brand Marketing': 'Brand Mktg.', 'Employee Cost': 'Employee', 'Software Cost': 'Software' }
const shortCostType = name => COST_TYPE_SHORT[name] || name

// Base metric columns, always shown by default, toggleable in the same "Cost columns" dropdown as the cost types
const BASE_METRIC_COLS = [
  { key: 'units', label: 'Units' },
  { key: 'netRev', label: 'Net Rev' },
  { key: 'revenue', label: 'Revenue' },
  { key: 'gm', label: 'GM%' },
  { key: 'cm1', label: 'CM1%' },
  { key: 'cm2', label: 'CM2%' },
  { key: 'cm3', label: 'CM3%' },
  { key: 'ebitda', label: 'EBITDA%' },
]

function OfflineSubTable({ totalsBySub, prevBySub, offlineSub, cm1BySub, offlineCosts }) {
  const [colsOpen, setColsOpen] = useState(false)
  const [selectedCostTypes, setSelectedCostTypes] = useState(new Set())
  const [hiddenMetrics, setHiddenMetrics] = useState(new Set())
  const popRef = useRef(null)
  useEffect(() => {
    if (!colsOpen) return
    const onDown = e => { if (popRef.current && !popRef.current.contains(e.target)) setColsOpen(false) }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [colsOpen])
  const prev = Object.fromEntries((prevBySub || []).map(r => [r.subChannel, r]))
  const costs = offlineCosts && !offlineCosts.noData ? offlineCosts : null
  const costDetail = costs?.detail || null

  // All distinct cost types across every team, for the Columns dropdown (level kept for grouping/labelling)
  const allCostTypes = useMemo(() => {
    if (!costDetail) return []
    const byType = new Map()
    for (const team of Object.keys(costDetail)) {
      for (const d of costDetail[team] || []) {
        const key = d.cost_type || '—'
        if (!byType.has(key)) byType.set(key, d.level)
      }
    }
    return [...byType.entries()].map(([costType, level]) => ({ costType, level }))
      .sort((a, b) => (a.level === b.level ? a.costType.localeCompare(b.costType) : ['cm2', 'cm3', 'ebitda'].indexOf(a.level) - ['cm2', 'cm3', 'ebitda'].indexOf(b.level)))
  }, [costDetail])
  const toggleCostType = ct => setSelectedCostTypes(prev => { const n = new Set(prev); n.has(ct) ? n.delete(ct) : n.add(ct); return n })
  const costTypeCols = allCostTypes.filter(c => selectedCostTypes.has(c.costType))
  // A cost type's level (cm2/cm3/ebitda) says which CM column it feeds into — show it right before
  // that column (e.g. Brand Marketing is a CM3-level cost, so it sits just before CM3%), not appended
  // after every base metric.
  const costTypeColsForLevel = level => costTypeCols.filter(c => c.level === level)
  const toggleMetric = key => setHiddenMetrics(prev => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n })
  const metricOn = key => !hiddenMetrics.has(key)
  // Column count behind the Sub-channel column (every other column always has the same width —
  // see the <colgroup> below — so turning cost columns on/off never changes the Units/Net Rev/…
  // columns' own width, only how many equal-width columns the table has in total).
  const visibleColCount = 1 + BASE_METRIC_COLS.filter(c => metricOn(c.key)).length + costTypeCols.length

  // Accumulate per display-name bucket so Shopify B2B folds into Savio
  const buckets = {}
  ;(totalsBySub || [])
    .filter(r => {
      if (offlineSub === 'b2b') return isB2BSub(r.subChannel)
      if (offlineSub === 'Stockist') return isStockistSub(r.subChannel)
      if (offlineSub === 'misc') return !isB2BSub(r.subChannel) && !isStockistSub(r.subChannel)
      if (offlineSub === 'all') return true
      return r.subChannel === offlineSub
    })
    .forEach(r => {
      const sc = r.subChannel
      const name = displayName(sc)
      const type = isB2BSub(sc) ? 'B2B' : isStockistSub(sc) ? 'Stockist' : 'Other'
      if (!buckets[name]) buckets[name] = { name, type, gross: 0, netRev: 0, units: 0, cogsTotal: 0, sndTotal: 0 }
      const g = buckets[name]
      g.gross += num(r.revSales)
      g.netRev += num(r.excRevSales) - Math.abs(num(r.cnExcRev))
      g.units += num(r.units)
      const skuCosts = cm1BySub?.[sc]
      if (skuCosts) { g.cogsTotal += skuCosts.cogs; g.sndTotal += skuCosts.snd }
    })

  // Total Stockist netRev — used to split Stockist-level costs proportionally across Sayball/Ravi
  const stockistTotalNet = Object.values(buckets).filter(g => g.type === 'Stockist').reduce((s, g) => s + g.netRev, 0)

  const rows = Object.values(buckets)
    .map(g => {
      const hasCm1Costs = g.cogsTotal > 0 || g.sndTotal > 0
      const cm1 = hasCm1Costs ? g.netRev - g.cogsTotal - g.sndTotal : null
      const cm1Pct = cm1 != null && g.netRev > 0 ? cm1 / g.netRev * 100 : null
      const gmVal = hasCm1Costs ? g.netRev - g.cogsTotal : null
      const gmPct = gmVal != null && g.netRev > 0 ? gmVal / g.netRev * 100 : null

      // CM2/CM3/EBITDA: B2B gets b2b costs, Stockist rows split by net rev share, Misc gets none
      let cm2 = null, cm3 = null, ebitda = null
      if (costs && cm1 != null) {
        let levelCosts = null
        if (g.type === 'B2B') levelCosts = costs.b2b
        else if (g.type === 'Stockist' && stockistTotalNet > 0) {
          const share = g.netRev / stockistTotalNet
          levelCosts = { cm2: (costs.Stockist?.cm2 || 0) * share, cm3: (costs.Stockist?.cm3 || 0) * share, ebitda: (costs.Stockist?.ebitda || 0) * share }
        }
        if (levelCosts) {
          cm2 = cm1 - levelCosts.cm2
          cm3 = cm2 - levelCosts.cm3
          ebitda = cm3 - levelCosts.ebitda
        }
      }
      const cm2Pct = cm2 != null && g.netRev > 0 ? cm2 / g.netRev * 100 : null
      const cm3Pct = cm3 != null && g.netRev > 0 ? cm3 / g.netRev * 100 : null
      const ebitdaPct = ebitda != null && g.netRev > 0 ? ebitda / g.netRev * 100 : null
      return { ...g, gmPct, cm1Pct, cm2Pct, cm3Pct, ebitdaPct }
    })
    .filter(r => r.gross > 0)
    .sort((a, b) => b.gross - a.gross)

  if (!rows.length) return null
  const total = rows.reduce((s, r) => ({ gross: s.gross + r.gross, netRev: s.netRev + r.netRev, units: s.units + r.units }), { gross: 0, netRev: 0, units: 0 })
  const TYPE_COLOR = { B2B: '#1f5a3d', Stockist: '#2563eb', Other: '#64748b' }
  const th = { fontSize: 11, fontWeight: 600, color: '#76807b', textTransform: 'uppercase', letterSpacing: '.04em', padding: '8px 12px', textAlign: 'right', borderBottom: '1px solid #eef2f0', whiteSpace: 'nowrap' }
  const td = { padding: '10px 12px', fontSize: 13, color: '#1a2820', textAlign: 'right', borderBottom: '1px solid #f5f7f6' }
  const tdf = { ...td, fontWeight: 700 }

  // Cost of one cost type for one row's team(s): Stockist rows split the Stockist-level team total by net-rev share,
  // same basis as the CM2/CM3/EBITDA split above, so the extra columns reconcile with those percentages.
  const costTypeValueFor = (row, costType) => {
    if (!costDetail) return null
    const sumFor = team => (costDetail[team] || []).filter(d => (d.cost_type || '—') === costType).reduce((s, d) => s + (d.cost || 0), 0)
    if (row.type === 'B2B') return sumFor('savio')
    if (row.type === 'Stockist') {
      const team = NAME_TO_TEAM[row.name] === 'sayball' ? 'sayball' : NAME_TO_TEAM[row.name] === 'ravi' ? 'ravi' : null
      return team ? sumFor(team) : null
    }
    return null
  }

  return (
    <div className="kpi-card" style={{ padding: 0, overflow: 'visible', borderRadius: 16, position: 'relative', zIndex: colsOpen ? 50 : 'auto' }}>
      <style>{SC_COLS_CSS}</style>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px 10px', borderBottom: '1px solid #eef2f0', borderRadius: '16px 16px 0 0' }}>
        <div style={{ fontWeight: 700, fontSize: 14, color: '#1a2820' }}>Sub-channels · {rows.length} rows</div>
        <div className="sc-cols" ref={popRef}>
          <button type="button" className="btn" onClick={() => setColsOpen(o => !o)}>Cost columns{selectedCostTypes.size > 0 ? ` (${selectedCostTypes.size})` : ''} ▾</button>
          {colsOpen && (
            <div className="pop" role="menu">
              {BASE_METRIC_COLS.map(m => (
                <label key={m.key}>
                  <input type="checkbox" checked={metricOn(m.key)} onChange={() => toggleMetric(m.key)} />{m.label}
                </label>
              ))}
              {allCostTypes.length === 0 && <div className="it off">No cost data for this period</div>}
              {allCostTypes.map(c => (
                <label key={c.costType}>
                  <input type="checkbox" checked={selectedCostTypes.has(c.costType)} onChange={() => toggleCostType(c.costType)} />{c.costType}
                </label>
              ))}
            </div>
          )}
        </div>
      </div>
      <div style={{ overflowX: 'auto', borderRadius: '0 0 16px 16px' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, tableLayout: 'fixed' }}>
          <colgroup>
            <col style={{ width: '16%' }} />
            {Array.from({ length: visibleColCount - 1 }, (_, i) => <col key={i} style={{ width: `${84 / (visibleColCount - 1)}%` }} />)}
          </colgroup>
          <thead>
            <tr>
              <th style={{ ...th, textAlign: 'left' }}>Sub-channel</th>
              {metricOn('units') && <th style={th}>Units</th>}
              {metricOn('netRev') && <th style={th}>Net Rev</th>}
              {metricOn('revenue') && <th style={th}>Revenue</th>}
              {metricOn('gm') && <th style={th}>GM%</th>}
              {metricOn('cm1') && <th style={th}>CM1%</th>}
              {costTypeColsForLevel('cm2').map(c => <th key={c.costType} style={th} title={c.costType}>{shortCostType(c.costType)}</th>)}
              {metricOn('cm2') && <th style={th}>CM2%</th>}
              {costTypeColsForLevel('cm3').map(c => <th key={c.costType} style={th} title={c.costType}>{shortCostType(c.costType)}</th>)}
              {metricOn('cm3') && <th style={th}>CM3%</th>}
              {costTypeColsForLevel('ebitda').map(c => <th key={c.costType} style={th} title={c.costType}>{shortCostType(c.costType)}</th>)}
              {metricOn('ebitda') && <th style={th}>EBITDA%</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.name}>
                <td style={{ ...td, textAlign: 'left', fontWeight: 600 }}>
                  <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: TYPE_COLOR[r.type] || '#64748b', marginRight: 8 }} />{r.name}
                </td>
                {metricOn('units') && <td style={td}>{r.units > 0 ? r.units.toLocaleString('en-IN') : '—'}</td>}
                {metricOn('netRev') && <td style={td}>{fmtRs(r.netRev)}</td>}
                {metricOn('revenue') && <td style={{ ...td, fontWeight: 600 }}>{fmtRs(r.gross)}</td>}
                {metricOn('gm') && <td style={{ ...td, color: pctColor(r.gmPct), fontWeight: 600 }}>{fmtPctVal(r.gmPct)}</td>}
                {metricOn('cm1') && <td style={{ ...td, color: pctColor(r.cm1Pct), fontWeight: 600 }}>{fmtPctVal(r.cm1Pct)}</td>}
                {costTypeColsForLevel('cm2').map(c => {
                  const v = costTypeValueFor(r, c.costType)
                  return <td key={c.costType} style={td}>{v != null && v !== 0 ? fmtRs(v) : '—'}</td>
                })}
                {metricOn('cm2') && <td style={{ ...td, color: pctColor(r.cm2Pct), fontWeight: 600 }}>{fmtPctVal(r.cm2Pct)}</td>}
                {costTypeColsForLevel('cm3').map(c => {
                  const v = costTypeValueFor(r, c.costType)
                  return <td key={c.costType} style={td}>{v != null && v !== 0 ? fmtRs(v) : '—'}</td>
                })}
                {metricOn('cm3') && <td style={{ ...td, color: pctColor(r.cm3Pct), fontWeight: 600 }}>{fmtPctVal(r.cm3Pct)}</td>}
                {costTypeColsForLevel('ebitda').map(c => {
                  const v = costTypeValueFor(r, c.costType)
                  return <td key={c.costType} style={td}>{v != null && v !== 0 ? fmtRs(v) : '—'}</td>
                })}
                {metricOn('ebitda') && <td style={{ ...td, color: pctColor(r.ebitdaPct), fontWeight: 600 }}>{fmtPctVal(r.ebitdaPct)}</td>}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr style={{ background: '#f5f7f6' }}>
              <td style={{ ...tdf, textAlign: 'left' }}>Total</td>
              {metricOn('units') && <td style={tdf}>{total.units > 0 ? total.units.toLocaleString('en-IN') : '—'}</td>}
              {metricOn('netRev') && <td style={tdf}>{fmtRs(total.netRev)}</td>}
              {metricOn('revenue') && <td style={tdf}>{fmtRs(total.gross)}</td>}
              {metricOn('gm') && <td style={tdf} />}
              {metricOn('cm1') && <td style={tdf} />}
              {costTypeColsForLevel('cm2').map(c => {
                const sum = rows.reduce((s, r) => s + (costTypeValueFor(r, c.costType) || 0), 0)
                return <td key={c.costType} style={tdf}>{fmtRs(sum)}</td>
              })}
              {metricOn('cm2') && <td style={tdf} />}
              {costTypeColsForLevel('cm3').map(c => {
                const sum = rows.reduce((s, r) => s + (costTypeValueFor(r, c.costType) || 0), 0)
                return <td key={c.costType} style={tdf}>{fmtRs(sum)}</td>
              })}
              {metricOn('cm3') && <td style={tdf} />}
              {costTypeColsForLevel('ebitda').map(c => {
                const sum = rows.reduce((s, r) => s + (costTypeValueFor(r, c.costType) || 0), 0)
                return <td key={c.costType} style={tdf}>{fmtRs(sum)}</td>
              })}
              {metricOn('ebitda') && <td style={tdf} />}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  )
}

// "Maal kisko gaya" — who the stock actually went to. CustomerId for Offline Sales rows holds the
// real distributor/stockist/company name (confirmed live, 100% populated, e.g. "Nitin Distributor
// SuperStockist", "Corona Remedies Limited") — not used anywhere else on this page before. Filters
// by the same offlineSub scoping (all/b2b/Stockist/misc/person) as every other Offline card.
// "Nitin Distributor SuperStockist" style ALLCAPS/mixed-case party names → Title Case for display
// (data itself is untouched — only how it's shown here).
const titleCase = s => (s || '').toLowerCase().replace(/(^|[\s\-/.()])([a-z])/g, (_, sep, ch) => sep + ch.toUpperCase())

function OfflinePartyTable({ partySkuRows, offSndBySku, cogsMonthlyMap, startDate, endDate, offlineSub, categoryFilter = [], subCategoryFilter = [], categoryFinanceFilter = [] }) {
  const [sortDesc, setSortDesc] = useState(true)
  const [scFilter, setScFilter] = useState(new Set())
  const [scOpen, setScOpen] = useState(false)
  const scPopRef = useRef(null)
  useEffect(() => {
    if (!scOpen) return
    const onDown = e => { if (scPopRef.current && !scPopRef.current.contains(e.target)) setScOpen(false) }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [scOpen])
  // Party totals are always derived from partySkuRows (party × SKU grain, which carries
  // category/subCategory/categoryFinance per row) rather than the server's separate party-only
  // partyRows — so the Category/Sub-category/Super Category filters can actually narrow this
  // table's totals, same as every other Offline P&L number on the page.
  const filtered = (partySkuRows || []).filter(r => {
    if (offlineSub === 'all') { /* no sub-channel filter */ }
    else if (offlineSub === 'b2b') { if (!isB2BSub(r.subChannel)) return false }
    else if (offlineSub === 'Stockist') { if (!isStockistSub(r.subChannel)) return false }
    else if (offlineSub === 'misc') { if (isB2BSub(r.subChannel) || isStockistSub(r.subChannel)) return false }
    else if (r.subChannel !== offlineSub) return false
    if (categoryFilter.length > 0 && !categoryFilter.includes(r.category)) return false
    if (subCategoryFilter.length > 0 && !subCategoryFilter.includes(r.subCategory)) return false
    if (categoryFinanceFilter.length > 0 && !categoryFinanceFilter.includes(r.categoryFinance)) return false
    return true
  })
  const byParty = new Map()
  filtered.forEach(r => {
    const key = r.party || '(Unknown)'
    if (!byParty.has(key)) byParty.set(key, { party: key, rev: 0, excRev: 0, units: 0, grossUnits: 0, cnRev: 0, orders: 0, subChannels: new Set() })
    const g = byParty.get(key)
    g.rev += num(r.rev); g.excRev += num(r.excRev); g.units += num(r.units); g.grossUnits += num(r.grossUnits); g.cnRev += Math.abs(num(r.cnRev)); g.orders += num(r.orders)
    g.subChannels.add(displayName(r.subChannel))
  })

  // COGS/SnD per party: sum each party's own SKUs' real units × that SKU's month-aware COGS rate
  // (same model buildFinancialRows uses for the Product P&L table), plus that SKU's per-unit SnD
  // rate — no new BQ costing logic, just the same client-side model applied here.
  //
  // offSndBySku[sku] is a TOTAL ₹ figure for that SKU across the whole filtered offline dataset
  // (transport scales with total weight, fulfilment with total units — see PnLPage.jsx's
  // offSndBySku), the same convention buildFinancialRows/financialRows.js uses: add it once per
  // SKU, never multiply by units again. An earlier version of this table treated it as an
  // already-per-unit rate and multiplied it by each party's own units, double-counting it and
  // inflating S&D%/CM1% by orders of magnitude for every party. Fixed by first dividing each SKU's
  // total by that SKU's total units (summed across partySkuRows) to get a true per-unit rate.
  const partySet = new Set(byParty.keys())
  const sndPerUnitBySku = useMemo(() => {
    // Divide by the sum of each PARTY's own POSITIVE units (not the net pooled total) — dividing by
    // the net total instead over-allocates whenever some parties net the SKU down with a standalone
    // return while other parties bought positively (same root cause as the COGS pooled-allocation
    // fix below).
    const posUnitsBySku = {}
    filtered.forEach(r => { if (num(r.units) > 0) posUnitsBySku[r.sku] = (posUnitsBySku[r.sku] || 0) + num(r.units) })
    const out = {}
    Object.entries(offSndBySku || {}).forEach(([sku, total]) => {
      const units = posUnitsBySku[sku]
      if (units > 0) out[sku] = total / units
    })
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps -- filtered is derived fresh from partySkuRows/filters every render, same identity concern as the other per-render Maps in this file
  }, [partySkuRows, offlineSub, categoryFilter, subCategoryFilter, categoryFinanceFilter, offSndBySku])
  // COGS is priced the same way Product P&L prices it — once per SKU, on that SKU's TOTAL net units
  // pooled across every party (see PnLPage.jsx's offSkuAgg + kpiSummary.js's getCogsForRange call) —
  // then that one pooled ₹ figure is allocated back down to parties by each party's own share of the
  // SKU's POSITIVE units. A party whose own units for a SKU are ≤0 (a standalone return with no sale
  // that period) gets 0 of that SKU's COGS — there's no positive share to allocate it a piece of.
  const cogsBySku = useMemo(() => {
    const bySku = new Map()
    filtered.forEach(r => {
      if (!bySku.has(r.sku)) bySku.set(r.sku, { units: 0, rev: 0, posUnits: 0 })
      const s = bySku.get(r.sku)
      s.units += num(r.units); s.rev += num(r.rev)
      // posUnits: sum of only each PARTY's own positive units for this SKU — the allocation base.
      // Using the net pooled units here instead would make the per-party shares sum to MORE than
      // the pooled COGS whenever some parties net the SKU down with a standalone return (negative
      // units) while other parties bought positively.
      if (num(r.units) > 0) s.posUnits += num(r.units)
    })
    const m = new Map()
    bySku.forEach((s, sku) => {
      const asp = s.units > 0 ? s.rev / s.units : 0
      const { totalCogs } = getCogsForRange({ sku, units: s.units, startDate, endDate, cogsMonthlyMap, asp, offlineOverride: true })
      m.set(sku, { totalCogs, poolPosUnits: s.posUnits, poolUnits: s.units })
    })
    return m
    // eslint-disable-next-line react-hooks/exhaustive-deps -- filtered is derived fresh from partySkuRows/filters every render, same identity concern as the other per-render Maps in this file
  }, [partySkuRows, offlineSub, categoryFilter, subCategoryFilter, categoryFinanceFilter, cogsMonthlyMap, startDate, endDate])

  // Product P&L's own credit-note spreading (PnLPage.jsx offSkuAgg/offCnByGroup/offCnPool, same
  // "tab" grouping as there: b2b / Stockist / misc) — pools each sub-category group's credit notes
  // and spreads them over that group's SKUs by Sales-revenue share, falling back to a whole-tab pool
  // for CNs with no sub-category or whose group sold nothing. This is what netRevenueOf's
  // totalReturnRev (and therefore Product P&L's net-revenue denominator) is actually built from —
  // this table's ratios must use the same denominator to agree with Product P&L's Total. Also
  // excludes a SKU's net revenue entirely when its pooled units are ≤0 (uncosted) — the same gate
  // getCogsForRange and kpiSummary.js's netCovered use — confirmed live for Nov 2026: 279 such SKUs
  // together net to −340,549 ₹, and including them dragged this denominator below Product P&L's.
  const netRevByParty = useMemo(() => {
    const revByGroup = {}, revByTab = {}
    filtered.forEach(r => {
      const tab = offSubTabOf(r.subChannel)
      const g = `${tab}|${r.category}|${r.subCategory}`
      revByGroup[g] = (revByGroup[g] || 0) + num(r.rev)
      revByTab[tab] = (revByTab[tab] || 0) + num(r.rev)
    })
    const cnByGroup = {}, cnPool = {}
    filtered.forEach(r => {
      const cn = Math.abs(num(r.cnRev))
      if (!cn) return
      const tab = offSubTabOf(r.subChannel)
      const g = `${tab}|${r.category}|${r.subCategory}`
      const noSubCategory = !r.subCategory || r.subCategory === 'Others'
      if (!noSubCategory && revByGroup[g] > 0) cnByGroup[g] = (cnByGroup[g] || 0) + cn
      else cnPool[tab] = (cnPool[tab] || 0) + cn
    })
    const spreadReturnRevFor = r => {
      const tab = offSubTabOf(r.subChannel)
      const g = `${tab}|${r.category}|${r.subCategory}`
      let rr = 0
      if (cnByGroup[g] && revByGroup[g] > 0) rr += cnByGroup[g] * (num(r.rev) / revByGroup[g])
      if (cnPool[tab] && revByTab[tab] > 0) rr += cnPool[tab] * (num(r.rev) / revByTab[tab])
      return rr
    }
    const m = new Map()
    filtered.forEach(r => {
      const party = r.party || '(Unknown)'
      if (!partySet.has(party)) return
      const pool = cogsBySku.get(r.sku)
      if (!pool || !(pool.poolUnits > 0)) return
      const gross = num(r.rev)
      const excRev = num(r.excRev)
      const gstRatio = gross > 0 ? (gross - excRev) / gross : 0
      const returnRev = spreadReturnRevFor(r)
      const net = (gross - returnRev) * (1 - gstRatio)
      m.set(party, (m.get(party) || 0) + net)
    })
    return m
    // eslint-disable-next-line react-hooks/exhaustive-deps -- partySet/filtered are derived fresh from partySkuRows/filters every render, same identity concern as the other per-render Maps in this file
  }, [partySkuRows, offlineSub, categoryFilter, subCategoryFilter, categoryFinanceFilter, cogsBySku])

  const costByParty = useMemo(() => {
    const m = new Map()
    filtered.forEach(r => {
      const party = r.party || '(Unknown)'
      if (!partySet.has(party)) return
      const units = num(r.units)
      const sndPerUnit = sndPerUnitBySku[r.sku]
      const snd = sndPerUnit != null && units > 0 ? sndPerUnit * units : 0
      // "S&D covered" is a per-SKU fact (does this SKU have S&D data at all — matches
      // kpiSummary.js's activeSndBySku[sku] != null gate), not gated on this row's own units sign —
      // a party's return-only row for an S&D-covered SKU still counts as covered, same as Product
      // P&L's rowSndNetCovered (which adds the SKU's full net regardless of sign).
      const hasSnd = sndPerUnit != null
      if (!m.has(party)) m.set(party, { cogs: 0, snd: 0, hasSnd: false })
      const c = m.get(party)
      // This party's share of the SKU's pooled COGS, by its own positive-units share of the SKU's
      // pooled positive units — a party with units<=0 for this SKU gets none of the pooled COGS.
      if (units > 0) {
        const pool = cogsBySku.get(r.sku)
        if (pool && pool.poolPosUnits > 0) c.cogs += pool.totalCogs * (units / pool.poolPosUnits)
      }
      c.snd += snd; c.hasSnd = c.hasSnd || hasSnd
    })
    return m
    // eslint-disable-next-line react-hooks/exhaustive-deps -- partySet/filtered are derived fresh from partySkuRows/filters every render, same identity concern as the other per-render Maps in this file
  }, [partySkuRows, offlineSub, categoryFilter, subCategoryFilter, categoryFinanceFilter, sndPerUnitBySku, cogsBySku])

  const allScNames = [...new Set([...byParty.values()].flatMap(g => [...g.subChannels]))].sort()
  const toggleSc = name => setScFilter(prev => { const n = new Set(prev); n.has(name) ? n.delete(name) : n.add(name); return n })
  let rows = [...byParty.values()]
    .filter(g => scFilter.size === 0 || [...g.subChannels].some(n => scFilter.has(n)))
    .map(g => {
      const c = costByParty.get(g.party)
      const cogs = c?.cogs || 0
      const snd = c?.hasSnd ? c.snd : null
      const netRev = netRevByParty.get(g.party) || 0
      const gm = netRev > 0 ? netRev - cogs : null
      const gmPct = gm != null && netRev > 0 ? gm / netRev * 100 : null
      const sndPct = snd != null && netRev > 0 ? snd / netRev * 100 : null
      const cogsPct = netRev > 0 ? cogs / netRev * 100 : null
      const cm1 = gm != null && snd != null ? gm - snd : null
      const cm1Pct = cm1 != null && netRev > 0 ? cm1 / netRev * 100 : null
      return { ...g, netRev, cnPct: g.rev > 0 ? g.cnRev / g.rev * 100 : 0, subChannel: [...g.subChannels].join(', '), cogsPct, gmPct, sndPct, cm1Pct }
    })
  rows.sort((a, b) => sortDesc ? b.rev - a.rev : a.rev - b.rev)
  if (!rows.length) return null
  const total = rows.reduce((s, r) => {
    const c = costByParty.get(r.party)
    return {
      rev: s.rev + r.rev, units: s.units + r.units, grossUnits: s.grossUnits + r.grossUnits, cnRev: s.cnRev + r.cnRev,
      excRev: s.excRev + r.excRev, netRev: s.netRev + r.netRev, cogs: s.cogs + (c?.cogs || 0), snd: s.snd + (c?.hasSnd ? c.snd : 0), sndCoveredNetRev: s.sndCoveredNetRev + (c?.hasSnd ? r.netRev : 0),
    }
  }, { rev: 0, units: 0, grossUnits: 0, cnRev: 0, excRev: 0, netRev: 0, cogs: 0, snd: 0, sndCoveredNetRev: 0 })
  const totalGm = total.netRev > 0 ? total.netRev - total.cogs : null
  const totalCogsPct = total.netRev > 0 ? total.cogs / total.netRev * 100 : null
  const totalGmPct = totalGm != null && total.netRev > 0 ? totalGm / total.netRev * 100 : null
  const totalSndPct = total.sndCoveredNetRev > 0 ? total.snd / total.sndCoveredNetRev * 100 : null
  const totalCm1 = totalGm != null && total.sndCoveredNetRev > 0 ? totalGm - total.snd : null
  // CM1%'s denominator must match S&D%'s (sndCoveredNetRev, only S&D-covered parties) — using the
  // full netRev here (uncovered parties included) understated CM1% vs Product P&L's Total row,
  // which uses the same "covered" denominator for both (financialRows.js/PnLProductTableV2.jsx).
  const totalCm1Pct = totalCm1 != null && total.sndCoveredNetRev > 0 ? totalCm1 / total.sndCoveredNetRev * 100 : null
  const th = { fontSize: 11, fontWeight: 600, color: '#76807b', textTransform: 'uppercase', letterSpacing: '.04em', padding: '8px 12px', textAlign: 'right', borderBottom: '1px solid #eef2f0', whiteSpace: 'nowrap' }
  const td = { padding: '10px 12px', fontSize: 13, color: '#1a2820', textAlign: 'right', borderBottom: '1px solid #f5f7f6' }
  const tdf = { ...td, fontWeight: 700 }
  const shown = rows
  const pctCell = v => v == null ? <span style={{ color: '#76807b' }}>—</span> : <span style={{ color: pctColor(v), fontWeight: 600 }}>{v.toFixed(1)}%</span>
  return (
    <div className="kpi-card sc-cols" style={{ padding: 0, overflow: 'visible', borderRadius: 16, position: 'relative', zIndex: scOpen ? 50 : 'auto' }}>
      <style>{SC_COLS_CSS}</style>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px 10px', borderBottom: '1px solid #eef2f0', borderRadius: '16px 16px 0 0' }}>
        <div style={{ fontWeight: 700, fontSize: 14, color: '#1a2820' }}>Party-wise · {rows.length} parties</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <div ref={scPopRef} style={{ position: 'relative' }}>
            <button type="button" className="btn" onClick={() => setScOpen(o => !o)}>Sub-channel{scFilter.size > 0 ? ` (${scFilter.size})` : ''} ▾</button>
            {scOpen && (
              <div className="pop" role="menu">
                {allScNames.map(name => (
                  <label key={name}>
                    <input type="checkbox" checked={scFilter.has(name)} onChange={() => toggleSc(name)} />{name}
                  </label>
                ))}
              </div>
            )}
          </div>
          <button type="button" className="btn" style={{ font: '600 12px var(--font),system-ui,sans-serif', color: '#1a2820', background: '#fff', border: '1px solid #e3e9e5', borderRadius: 8, padding: '5px 10px', cursor: 'pointer' }} onClick={() => setSortDesc(s => !s)}>Sort: Revenue {sortDesc ? '↓' : '↑'}</button>
        </div>
      </div>
      <div style={{ overflow: 'auto', maxHeight: 480, borderRadius: '0 0 16px 16px' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead style={{ position: 'sticky', top: 0, background: '#fff', zIndex: 1 }}>
            <tr>
              <th style={{ ...th, textAlign: 'left' }}>Party</th>
              <th style={{ ...th, textAlign: 'left' }}>Sub-channel</th>
              <th style={th}>Sold Units</th>
              <th style={th}>Net Units</th>
              <th style={th}>Revenue</th>
              <th style={th}>Credit notes</th>
              <th style={th}>CN %</th>
              <th style={th}>COGS%</th>
              <th style={th}>GM%</th>
              <th style={th}>S&D%</th>
              <th style={th}>CM1%</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(r => (
              <tr key={r.party}>
                <td style={{ ...td, textAlign: 'left', fontWeight: 600 }}>{titleCase(r.party)}</td>
                <td style={{ ...td, textAlign: 'left', color: '#76807b' }}>{r.subChannel}</td>
                <td style={td}>{r.grossUnits > 0 ? r.grossUnits.toLocaleString('en-IN') : '—'}</td>
                <td style={td}>{r.units > 0 ? r.units.toLocaleString('en-IN') : '—'}</td>
                <td style={{ ...td, fontWeight: 600 }}>{fmtRs(r.rev)}</td>
                <td style={td}>{r.cnRev > 0 ? fmtRs(r.cnRev) : '—'}</td>
                <td style={{ ...td, color: r.cnPct > 15 ? '#c0392b' : r.cnPct > 5 ? '#b45309' : '#76807b' }}>{r.cnRev > 0 ? `${r.cnPct.toFixed(1)}%` : '—'}</td>
                <td style={td}>{pctCell(r.cogsPct)}</td>
                <td style={td}>{pctCell(r.gmPct)}</td>
                <td style={td}>{pctCell(r.sndPct)}</td>
                <td style={td}>{pctCell(r.cm1Pct)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr style={{ background: '#f5f7f6' }}>
              <td style={{ ...tdf, textAlign: 'left' }}>Total ({rows.length} parties)</td>
              <td style={tdf} />
              <td style={tdf}>{total.grossUnits > 0 ? total.grossUnits.toLocaleString('en-IN') : '—'}</td>
              <td style={tdf}>{total.units > 0 ? total.units.toLocaleString('en-IN') : '—'}</td>
              <td style={tdf}>{fmtRs(total.rev)}</td>
              <td style={tdf}>{total.cnRev > 0 ? fmtRs(total.cnRev) : '—'}</td>
              <td style={tdf}>{total.rev > 0 ? `${(total.cnRev / total.rev * 100).toFixed(1)}%` : '—'}</td>
              <td style={tdf}>{pctCell(totalCogsPct)}</td>
              <td style={tdf}>{pctCell(totalGmPct)}</td>
              <td style={tdf}>{pctCell(totalSndPct)}</td>
              <td style={tdf}>{pctCell(totalCm1Pct)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  )
}

const TEAM_LABEL = { savio: 'Savio', ravi: 'Ravi Shetty', sayball: 'Sayball' }

const TEAMS_ORDER = ['savio', 'sayball', 'ravi']

// Raw offline_sales_cost_mapping, pivoted: rows = cost_type, columns = team, summed across the
// selected date range's months (the page's own date picker already sets the range — no month column
// here). A Level dropdown (CM2 / CM3 / EBITDA) filters which cost types show, same control pattern
// as the Product P&L table's "Columns" dropdown.
// Which cost-mapping teams apply to the selected sub-channel tab (Overall / B2B / Stockist / Misc) —
// same split as Sub-channels: Savio = b2b, Sayball + Ravi = Stockist, Misc has no team costs at all.
const TEAMS_FOR_SUB = { b2b: ['savio'], Stockist: ['sayball', 'ravi'], misc: [], Stockist_Sayball: ['sayball'], 'Stockist_Ravi Shetty': ['ravi'] }

function OfflineCostRawTable({ offlineCosts, offlineSub }) {
  const teamsOrder = TEAMS_FOR_SUB[offlineSub] || TEAMS_ORDER
  const costDetail = offlineCosts && !offlineCosts.noData ? offlineCosts.detail : null
  const { byCostType, allTypes } = useMemo(() => {
    const byCostType = new Map()
    if (costDetail) {
      for (const team of teamsOrder) {
        for (const d of costDetail[team] || []) {
          const ct = d.cost_type || '—'
          if (!byCostType.has(ct)) byCostType.set(ct, { costType: ct, level: d.level, byTeam: {} })
          const r = byCostType.get(ct)
          r.byTeam[team] = (r.byTeam[team] || 0) + (d.cost || 0)
        }
      }
    }
    const levelOrder = ['cm2', 'cm3', 'ebitda']
    const allTypes = [...byCostType.values()].sort((a, b) =>
      levelOrder.indexOf(a.level) - levelOrder.indexOf(b.level) || a.costType.localeCompare(b.costType))
    return { byCostType, allTypes }
  }, [costDetail, teamsOrder])

  const rows = allTypes

  const th = { fontSize: 11, fontWeight: 600, color: '#76807b', textTransform: 'uppercase', letterSpacing: '.04em', padding: '8px 12px', textAlign: 'center', borderBottom: '1px solid #eef2f0', whiteSpace: 'nowrap' }
  const td = { padding: '8px 12px', fontSize: 13, color: '#1a2820', textAlign: 'center', borderBottom: '1px solid #f5f7f6' }
  const tdf = { ...td, fontWeight: 700 }
  const grandTotal = rows.reduce((s, r) => s + teamsOrder.reduce((s2, t) => s2 + (r.byTeam[t] || 0), 0), 0)

  return (
    <div className="kpi-card" style={{ padding: 0, overflow: 'visible', borderRadius: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px 10px', borderBottom: '1px solid #eef2f0', borderRadius: '16px 16px 0 0' }}>
        <div style={{ fontWeight: 700, fontSize: 14, color: '#1a2820' }}>Cost mapping · {rows.length} cost types</div>
      </div>
      {rows.length === 0 ? (
        <div style={{ padding: '16px', fontSize: 13, color: '#76807b' }}>No cost data for this period.</div>
      ) : (
      <div style={{ overflowX: 'auto', borderRadius: '0 0 16px 16px' }}>
        {/* Transposed: one row per team, one column per cost type — with only 3 teams and up to 8
            cost types, this fills the card width naturally instead of 8 rows x 3 narrow columns. */}
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr>
              <th style={{ ...th, textAlign: 'left' }}>Team</th>
              {rows.map(r => <th key={r.costType} style={th}>{r.costType}</th>)}
              <th style={th}>Total</th>
            </tr>
          </thead>
          <tbody>
            {teamsOrder.map(t => {
              const rowTotal = rows.reduce((s, r) => s + (r.byTeam[t] || 0), 0)
              return (
                <tr key={t}>
                  <td style={{ ...td, textAlign: 'left', fontWeight: 600 }}>{TEAM_LABEL[t]}</td>
                  {rows.map(r => <td key={r.costType} style={td}>{r.byTeam[t] ? fmtRs(r.byTeam[t]) : '—'}</td>)}
                  <td style={tdf}>{fmtRs(rowTotal)}</td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr style={{ background: '#f5f7f6' }}>
              <td style={{ ...tdf, textAlign: 'left' }}>Total</td>
              {rows.map(r => {
                const colTotal = teamsOrder.reduce((s, t) => s + (r.byTeam[t] || 0), 0)
                return <td key={r.costType} style={tdf}>{fmtRs(colTotal)}</td>
              })}
              <td style={tdf}>{fmtRs(grandTotal)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      )}
    </div>
  )
}

export default function PnLChannelTabV2(p) {
  const { title, note, gross, net, units, orders, returnRev, prevGross, subCatData, skuData, sndBySku, adSpendMap, showMarketing, daily, kpiSummary: kpi, prevSummary, inProgress,
    returnsNotCaptured, spendAllocated, creditNotesStep, marginInfo, estimatedDays = 0, startDate, endDate, tab, onSimulate, simulateLabel, includeUnmatched, mobilityNetBySubCat, mobNotListed, netScale, cogsMonthlyMap,
    hasReturnBreakdown, creditNote = null, cogs = { loading: false, failed: false }, offlinePnl = null, offlineSubRows = null } = p
  const tableRef = useRef(null)
  const productRowsRef = useRef(null)
  const [activeRule, setActiveRule] = useState(null)
  const [highlightKey, setHighlightKey] = useState(null)

  const fvRows = useMemo(() => buildFinancialRows({ subCatData, skuData, adSpendMap: adSpendMap || {}, sndBySku, mobilityNetBySubCat, netScale, cogsMonthlyMap, startDate, endDate, offlineOverride: tab === 'offline' }).allRows,
    [subCatData, skuData, adSpendMap, sndBySku, mobilityNetBySubCat, netScale, cogsMonthlyMap, startDate, endDate, tab])
  const prevStatus = prevSummary?.status || 'off'
  const prevReady = prevStatus === 'ready'
  const margin = useMarginRules({
    rows: fvRows, tab: inProgress ? null : tab,
    avail: { cm1: kpi?.cm1 != null, cogs: kpi?.cogs != null, ret: !returnsNotCaptured, spend: showMarketing && !spendAllocated && adSpendMap != null },
    prevRows: prevReady ? prevSummary.rows || null : null,
  })
  const cogsFailed = !!cogs?.failed
  const actions = useMemo(() => rankActions(buildPnlActions({ tab, title, margin, fvRows, kpi, cogsFailed, startDate, endDate, inProgress: !!inProgress, returnsNotCaptured, canSimulate: !!onSimulate, simulateLabel: simulateLabel || 'Simulate', mobNotListed: mobNotListed?.items?.length || 0, spendAllocated: !!spendAllocated })),
    [tab, title, margin, fvRows, kpi, cogsFailed, startDate, endDate, inProgress, returnsNotCaptured, onSimulate, simulateLabel, mobNotListed, spendAllocated])
  usePublishActions(`pnl:${tab}`, actions, fmtDateRangeHuman(startDate, endDate))
  const pendingPrev = margin && prevStatus === 'loading' ? [`ASP down > ${margin.bars.aspDrop}%`, ...(margin.bars.retUp != null && !returnsNotCaptured ? [`Returns up > ${margin.bars.retUp} pts`] : [])] : []

  const pr = prevRange(startDate, endDate)
  const prevLabel = pr ? fmtDateRangeHuman(pr.start, pr.end, { withYear: false }) : 'last period'
  const curLabel = fmtDateRangeHuman(startDate, endDate)
  const pv = key => (prevReady && typeof prevSummary[key] === 'number' ? prevSummary[key] : null)

  const actualNet = estimatedDays > 0 && kpi?.actualNet != null && kpi.actualNet < net ? kpi.actualNet : null
  const allocated = !!spendAllocated
  const est = !!cogs.failed

  // Return % = the same returned revenue as the "Expected returns" / "Credit notes" step of Where each rupee goes, ÷ gross
  const retPct = !returnsNotCaptured && tab !== 'international' && gross > 0 ? returnRev / gross * 100 : null
  const prevRetPct = prevReady && pv('returnRev') != null && prevGross > 0 ? pv('returnRev') / prevGross * 100 : null
  const retLimit = returnPctByChannel[PNL_RET_KEY[tab]]?.red ?? null
  const kpis = [
    { key: 'net', neutral: estimatedDays > 0, label: 'Net revenue', tip: 'Gross revenue minus returns and GST. The same Net revenue as the Sales page.', value: fmt(net), change: prevReady ? pctChange(net, pv('net')) : null, unit: '%', inverse: false, sub: gross > 0 ? `${(net / gross * 100).toFixed(1)}% of gross` : '', chartable: true },
    { key: 'returns', label: creditNotesStep ? 'Return %' : 'Expected return %', tip: creditNotesStep ? 'Credit notes (incl. GST) as % of gross. Offline has no cancellations or RTO: credit notes are its returns.' : 'Cancellations + RTO + customer returns as % of gross. The last 15 days use each SKU\'s own 30-day rate, because returns take about 2 weeks to post. Same basis as Expected return % on Sales.', value: retPct != null ? `${retPct.toFixed(1)}%` : null, na: retPct == null, naText: `Not available for ${title}`, change: prevReady && retPct != null && prevRetPct != null ? retPct - prevRetPct : null, unit: 'pt', inverse: true, sub: retLimit != null && retPct != null ? `limit ${retLimit}%` : '' },
    ...(creditNote ? [{ key: 'cn', label: 'Credit notes', tip: 'Offline credit notes ex GST, booked on the credit-note date. Net revenue is ex-GST sales minus these. The line under it is credit notes (incl. GST) as % of gross.', value: fmt(creditNote.cnExc), change: prevReady && creditNote.prevCnExc > 0 ? pctChange(creditNote.cnExc, creditNote.prevCnExc) : null, unit: '%', inverse: true, sub: gross > 0 ? `${(creditNote.cnRev / gross * 100).toFixed(1)}% of gross` : '' }] : []),
    { key: 'gm', label: 'Gross margin', tip: 'Net revenue minus COGS, as % of net revenue that has a cost.', value: f1(kpi?.gmPct), na: kpi?.gm == null, change: prevReady ? ptChange(kpi?.gmPct, pv('gmPct')) : null, unit: 'pt', inverse: false, sub: kpi?.gm != null ? fmt(kpi.gm) : '', est },
    { key: 'cm1', label: 'CM1', tip: 'Gross margin minus shipping, fulfilment, payment gateway and software costs (S&D).', value: f1(kpi?.cm1Pct), na: kpi?.cm1 == null, change: prevReady ? ptChange(kpi?.cm1Pct, pv('cm1Pct')) : null, unit: 'pt', inverse: false, sub: kpi?.cm1 != null ? fmt(kpi.cm1) : '', est },
    ...(showMarketing ? [
      { key: 'spend', label: allocated ? 'Marketing (allocated)' : 'Ad spend', tip: allocated ? 'A flat 1.5% of net revenue is allocated to EBO. It is not real ad spend.' : 'Ad spend matched to this tab, as % of net revenue.', value: kpi?.spend != null ? fmt(kpi.spend) : null, na: kpi?.spend == null, change: prevReady ? pctChange(kpi?.spend, pv('spend')) : null, unit: '%', inverse: true, sub: kpi?.spendPct != null ? `${kpi.spendPct.toFixed(1)}% of net` : '' },
      ...(allocated ? [] : [{ key: 'roas', neutral: estimatedDays > 0, label: 'ROAS', tip: 'Gross revenue ex GST ÷ ad spend.', value: kpi?.roas != null ? `${kpi.roas.toFixed(2)}x` : null, na: kpi?.roas == null, change: prevReady ? pctChange(kpi?.roas, pv('roas')) : null, unit: '%', inverse: false, sub: '' }]),
      { key: 'cm2', label: 'CM2', tip: 'CM1 minus ad spend, as % of net revenue.', value: f1(kpi?.cm2Pct), na: kpi?.cm2 == null, change: prevReady ? ptChange(kpi?.cm2Pct, pv('cm2Pct')) : null, unit: 'pt', inverse: false, sub: kpi?.cm2 != null ? fmt(kpi.cm2) : '', est },
    ] : []),
    // Offline extra levels (CM2 / CM3 / EBITDA) — only shown on the offline tab
    ...(offlinePnl ? [
      { key: 'offCm2', label: 'CM2', tip: 'CM1 minus performance marketing. Applied to the whole sub-channel, not per product.', value: f1(offlinePnl.cm2Pct), na: offlinePnl.cm2 == null, change: null, unit: 'pt', inverse: false, sub: offlinePnl.cm2 != null ? fmt(offlinePnl.cm2) : '' },
      { key: 'offCm3', label: 'CM3', tip: 'CM2 minus brand marketing and expo costs.', value: f1(offlinePnl.cm3Pct), na: offlinePnl.cm3 == null, change: null, unit: 'pt', inverse: false, sub: offlinePnl.cm3 != null ? fmt(offlinePnl.cm3) : '' },
      { key: 'offEbitda', label: 'EBITDA', tip: 'CM3 minus fixed overhead: employee cost, rent, software, utilities and reimbursements.', value: f1(offlinePnl.ebitdaPct), na: offlinePnl.ebitda == null, change: null, unit: 'pt', inverse: false, sub: offlinePnl.ebitda != null ? fmt(offlinePnl.ebitda) : '' },
    ] : []),
  ]

  const room = inProgress ? null : roomForAds({ roas: kpi?.roas, spend: kpi?.spend, cm1: kpi?.cm1, cm1ExcRev: kpi?.cm1ExcRev, cm1Pct: kpi?.cm1Pct, cm1Bar: margin?.bars?.cm1, allocated })

  // chart rows: the previous period's daily series is matched by day index, as on Sales
  const prevDaily = prevReady ? prevSummary.daily : null
  const chartRows = useMemo(() => {
    const rows = chartRowsOf({ daily, prevDaily, net })
    const pn = pv('net'), sumP = (prevDaily || []).reduce((s, d) => s + (d.excRev || 0), 0)
    const sc = pn != null && sumP > 0 ? pn / sumP : 0
    return rows.map(r => ({ date: r.date, gross: r.gross, net: r.net, prevGross: r.prevGross, prevNet: r.prevExc != null ? r.prevExc * sc : null }))
  }, [daily, prevDaily, net]) // eslint-disable-line react-hooks/exhaustive-deps -- pv() reads prevSummary which prevDaily comes from

  const steps = useMemo(() => bridgeBars(bridgeSteps({ gross, returnRev, net, kpi: estimatedDays > 0 ? kpi : { ...kpi, actualNet: null }, prev: prevSummary, prevGross, flags: { returnsNotCaptured, inProgress: !!inProgress, creditNotes: creditNotesStep, showMarketing, spendAllocated }, offlinePnl })),
    [gross, returnRev, net, kpi, estimatedDays, prevSummary, prevGross, returnsNotCaptured, inProgress, creditNotesStep, showMarketing, spendAllocated, offlinePnl])

  const selectProduct = key => { setActiveRule(null); setHighlightKey(key); tableRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }
  const pickRule = id => { setHighlightKey(null); setActiveRule(id); tableRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }

  const showBanner = !!cogs?.failed
  const h = {
    label: 'Gross revenue · incl. GST', tip: `Total sales value including GST, before returns.${marginInfo && !inProgress ? ` ${marginInfo}` : ''}`, gross, grossChange: pctChange(gross, prevGross), grossNeutral: false, estDays: estimatedDays, estTip: `The last ${estimatedDays} day${estimatedDays === 1 ? ' is' : 's are'} 7-day rolling estimates (the report has not arrived yet), so the change vs the previous period is not like-for-like. It is shown in grey, not as ▲/▼.${actualNet != null ? ` Net revenue includes ${fmt(net - actualNet)} estimated (no product detail); margins are on actual net.` : ''}`,
    ctx: `${fmtN(units)} units${orders > 0 ? ` · ${fmtN(orders)} orders` : ''}${retPct != null ? ` · return ${retPct.toFixed(1)}%` : ''} · ${curLabel}${note ? ` · ${note}` : ''}`,
    room, roomNote: null, kpis,
    chart: { rows: chartRows, curLabel, prevLabel }, banner: showBanner ? 'Cost sheet couldn’t be loaded: COGS and margins are estimates from ASP. Refresh to retry.' : null,
  }
  const m = {
    tab, title, note, fvRows, margin, activeRule, setActiveRule: id => { setHighlightKey(null); setActiveRule(id) }, onPickRule: pickRule, highlightKey, tableRef, pendingPrev, prevLabel, prevReady,
    selectProduct, onSimulate, simulateLabel, cogs,
    flags: { showMarketing, spendAllocated, returnsNotCaptured, creditNotes: creditNotesStep, hasReturnBreakdown },
    src: { subCatData, skuData, adSpendMap, sndBySku, mobilityNetBySubCat, mobNotListed, netScale, cogsMonthlyMap, startDate, endDate, includeUnmatched, headerInfo: marginInfo },
    // Offline-only: the "Biggest fixes" popup's invoice-level export (manager's ask — drill a
    // product's period-aggregate CM1%/S&D%/COGS% down to its individual orders). Carries what the
    // lazy fetch/cost-join needs; null on every other tab so MatrixFixesV2 (shared across all
    // channels) only offers the extra export button here.
    invoiceExport: tab === 'offline' ? { startDate, endDate, sndBySku, cogsMonthlyMap } : null,
  }
  const slug = String(title).toLowerCase().replace(/[^a-z0-9]+/g, '_')
  const watchRows = () => {
    const rows = []
    margin?.rules.forEach(r => r.items.forEach(it => rows.push({ Rule: r.name, Product: it.row?.sc || '', Category: it.row?.cat || '', 'Impact (Rs)': Math.round(it.impact ?? 0), Tab: title })))
    return rows
  }
  // Channel summary: the "Where each rupee goes" steps plus the headline KPIs, as the page shows them (Rs, share, change vs previous period)
  const summaryRows = () => {
    const out = steps.map(s => ({ Line: s.label, 'Amount (Rs)': Math.round(s.value ?? 0), Share: s.sub || '', [`Change vs ${prevLabel} (%)`]: s.change != null ? +s.change.toFixed(1) : '' }))
    kpis.forEach(q => { if (!q.na && q.value != null) out.push({ Line: q.label, 'Amount (Rs)': '', Share: String(q.value), [`Change vs ${prevLabel} (%)`]: q.change != null ? +q.change.toFixed(1) : '' }) })
    return [{ Line: `${title} · ${curLabel}`, 'Amount (Rs)': '', Share: estimatedDays > 0 ? `incl. ${estimatedDays} estimated days` : '', [`Change vs ${prevLabel} (%)`]: '' }, ...out]
  }
  // Export menu (strip, top right): the product table's own CSV, and the watchlist as a CSV
  const { exportsRef } = p
  useEffect(() => {
    if (!exportsRef) return
    exportsRef.current = {
      product: () => tableRef.current?.querySelector('[data-pv2-export="product"]')?.click(),
      watchlist: () => {
        const rows = watchRows()
        if (rows.length) exportCSV(rows, `watchlist_${slug}.csv`)
      },
      // Full P&L: three sheets built from what is already on the page (no new data, no new query)
      full: async () => {
        const XLSX = await import('xlsx')
        const sheet = (rows, empty) => XLSX.utils.json_to_sheet(rows.length ? rows : [{ Note: empty }])
        const wb = XLSX.utils.book_new()
        XLSX.utils.book_append_sheet(wb, sheet(productRowsRef.current ? productRowsRef.current() : [], 'No products in this view'), 'Product P&L')
        XLSX.utils.book_append_sheet(wb, sheet(watchRows(), 'No margin watchlist for this tab'), 'Watchlist')
        XLSX.utils.book_append_sheet(wb, sheet(summaryRows(), 'No summary'), 'Channel summary')
        XLSX.writeFile(wb, `pnl_full_${slug}_${startDate}_to_${endDate}.xlsx`)
      },
    }
    return () => { exportsRef.current = {} }
  })
  return (
    <div className="sv2 pv2" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <style>{SV2_CSS}{NOTE_CSS}</style>
      {inProgress && <div role="note" className="pv2-note"><b>In progress</b> {inProgress}</div>}
      <PnLHeadlineV2 h={h} />
      <PnLBridgeV2 steps={steps} prevLabel={prevLabel} estDays={estimatedDays} />
      {offlineSubRows && <OfflineSubTable {...offlineSubRows} />}
      {offlineSubRows && <OfflineCostRawTable offlineCosts={offlineSubRows.offlineCosts} offlineSub={offlineSubRows.offlineSub} />}
      {margin && !inProgress && <WatchlistV2 m={{ ...m, flags: { returnsNotCaptured } }} />}
      {margin && !inProgress && <MatrixFixesV2 m={m} />}
      <ProductTableV2 key={tab} m={m} rowsRef={productRowsRef} />
      {offlineSubRows && (
        <OfflinePartyTable
          partySkuRows={offlineSubRows.partySkuRows}
          offSndBySku={offlineSubRows.offSndBySku}
          cogsMonthlyMap={offlineSubRows.cogsMonthlyMap}
          startDate={offlineSubRows.startDate}
          endDate={offlineSubRows.endDate}
          offlineSub={offlineSubRows.offlineSub}
          categoryFilter={offlineSubRows.categoryFilter}
          subCategoryFilter={offlineSubRows.subCategoryFilter}
          categoryFinanceFilter={offlineSubRows.categoryFinanceFilter}
        />
      )}
    </div>
  )
}
