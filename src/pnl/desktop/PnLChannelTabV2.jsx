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
import ActionList from '../../actions/ActionCard.jsx'
import { usePublishActions } from '../../actions/useActions.js'
import { buildPnlActions } from '../pnlActionRules.js'
import { rankActions } from '../../actions/actionModel.js'
import { SV2_CSS } from '../../sales/desktop/ui.jsx'
import { returnPctByChannel } from '../../config/metricTargets.js'
import { bridgeSteps, bridgeBars, roomForAds, pctChange, chartRowsOf } from './pnlV2Data.js'

const ptChange = (cur, prev) => (typeof cur === 'number' && typeof prev === 'number' ? cur - prev : null)
const f1 = v => (v == null ? null : `${v.toFixed(1)}%`)

const PNL_RET_KEY = { shopify: 'Shopify', amazon: 'Amazon', flipkart: 'Flipkart', myntra: 'Myntra', ebo: 'EBO', cred: 'CRED', firstcry: 'Firstcry', blinkit: 'Blinkit', instamart: 'Instamart', zepto: 'Zepto', offline: 'offline_sales' }
const NOTE_CSS = `.pv2-note{display:flex;gap:10px;align-items:center;padding:10px 14px;border-radius:12px;background:#fff;border:1px solid #e3e9e5;font-size:13px;color:#4a5750}.pv2-note b{font-size:11px;color:#b45309;border:1px solid #b45309;border-radius:999px;padding:1px 8px}.pv2-warn{border-color:#c0392b;color:#7a1a1a}`

const isB2BSub = sc => sc === 'Shopify B2B' || sc?.startsWith('Offline_B2B')
const isStockistSub = sc => sc?.startsWith('Stockist')
const num = v => (typeof v === 'number' ? v : parseFloat(v) || 0)
const fmtRs = v => { const a = Math.abs(v); const s = v < 0 ? '−' : ''; if (a >= 1e7) return `${s}₹${(a / 1e7).toFixed(2)}Cr`; if (a >= 1e5) return `${s}₹${(a / 1e5).toFixed(1)}L`; return `${s}₹${Math.round(a).toLocaleString('en-IN')}` }
const fmtPct = v => (v == null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`)
const pctChg = (cur, prev) => (cur > 0 && prev > 0 ? (cur - prev) / prev * 100 : null)

// Shopify B2B is Savio's online B2B channel — merge it into the Savio row for display.
const MERGE_INTO_SAVIO = sc => sc === 'Shopify B2B'
const displayName = sc => MERGE_INTO_SAVIO(sc) ? 'Savio' : sc.replace(/^(Offline_B2B_|Stockist_)/, '')

const pctColor = v => v == null ? '#76807b' : v >= 20 ? '#1f5a3d' : v >= 0 ? '#b45309' : '#c0392b'
const fmtPctVal = v => v != null ? `${v.toFixed(1)}%` : '—'

function OfflineSubTable({ totalsBySub, prevBySub, offlineSub, cm1BySub, offlineCosts }) {
  const prev = Object.fromEntries((prevBySub || []).map(r => [r.subChannel, r]))
  const costs = offlineCosts && !offlineCosts.noData ? offlineCosts : null

  // Accumulate per display-name bucket so Shopify B2B folds into Savio
  const buckets = {}
  ;(totalsBySub || [])
    .filter(r => {
      if (offlineSub === 'b2b') return isB2BSub(r.subChannel)
      if (offlineSub === 'Stockist') return isStockistSub(r.subChannel)
      if (offlineSub === 'misc') return !isB2BSub(r.subChannel) && !isStockistSub(r.subChannel)
      return true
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
  return (
    <div className="kpi-card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ padding: '12px 16px 10px', fontWeight: 700, fontSize: 14, color: '#1a2820', borderBottom: '1px solid #eef2f0' }}>Sub-channels · {rows.length} rows</div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr>
              <th style={{ ...th, textAlign: 'left' }}>Sub-channel</th>
              <th style={th}>Units</th>
              <th style={th}>Net Rev</th>
              <th style={th}>Revenue</th>
              <th style={th}>GM%</th>
              <th style={th}>CM1%</th>
              <th style={th}>CM2%</th>
              <th style={th}>CM3%</th>
              <th style={th}>EBITDA%</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.name}>
                <td style={{ ...td, textAlign: 'left', fontWeight: 600 }}><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: TYPE_COLOR[r.type] || '#64748b', marginRight: 8 }} />{r.name}</td>
                <td style={td}>{r.units > 0 ? r.units.toLocaleString('en-IN') : '—'}</td>
                <td style={td}>{fmtRs(r.netRev)}</td>
                <td style={{ ...td, fontWeight: 600 }}>{fmtRs(r.gross)}</td>
                <td style={{ ...td, color: pctColor(r.gmPct), fontWeight: 600 }}>{fmtPctVal(r.gmPct)}</td>
                <td style={{ ...td, color: pctColor(r.cm1Pct), fontWeight: 600 }}>{fmtPctVal(r.cm1Pct)}</td>
                <td style={{ ...td, color: pctColor(r.cm2Pct), fontWeight: 600 }}>{fmtPctVal(r.cm2Pct)}</td>
                <td style={{ ...td, color: pctColor(r.cm3Pct), fontWeight: 600 }}>{fmtPctVal(r.cm3Pct)}</td>
                <td style={{ ...td, color: pctColor(r.ebitdaPct), fontWeight: 600 }}>{fmtPctVal(r.ebitdaPct)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr style={{ background: '#f5f7f6' }}>
              <td style={{ ...tdf, textAlign: 'left' }}>Total</td>
              <td style={tdf}>{total.units > 0 ? total.units.toLocaleString('en-IN') : '—'}</td>
              <td style={tdf}>{fmtRs(total.netRev)}</td>
              <td style={tdf}>{fmtRs(total.gross)}</td>
              <td style={tdf} /><td style={tdf} /><td style={tdf} /><td style={tdf} /><td style={tdf} />
            </tr>
          </tfoot>
        </table>
      </div>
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

  const fvRows = useMemo(() => buildFinancialRows({ subCatData, skuData, adSpendMap: adSpendMap || {}, sndBySku, mobilityNetBySubCat, netScale, cogsMonthlyMap, startDate, endDate }).allRows,
    [subCatData, skuData, adSpendMap, sndBySku, mobilityNetBySubCat, netScale, cogsMonthlyMap, startDate, endDate])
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
      {margin && !inProgress && <ActionList actions={actions} handlers={{ onSimulate: onSimulate ? (k => onSimulate(k)) : undefined }} title="What to do" sub={`${title} · ₹ impact is per month`} />}
      {margin && !inProgress && <WatchlistV2 m={{ ...m, flags: { returnsNotCaptured } }} />}
      {margin && !inProgress && <MatrixFixesV2 m={m} />}
      <ProductTableV2 key={tab} m={m} rowsRef={productRowsRef} />
    </div>
  )
}
