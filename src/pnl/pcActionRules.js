// Product Cost action cards (audit B section 2). Built from the raw `facts` that useCostSummary / useImportSummary return beside the
// "Needs attention" lines: no new data, no new query. Data problems (pending duty bills, charges not linked, names not mapped,
// zero duty, missing packaging BOM, gap vs P&L COGS) go into ONE grey Data check card, never a business action.
// ₹ units: over-50% = per month (60-day revenue x excess COGS share, halved); cost-up = per month (units sold in 60 days / 2 x rise);
// vendor savings = what the page shows for the picked range; FX = the month's impact as the page shows it.
// NOT evaluable on the cached server (api/product-cost answers 503): covered by tests with fixtures only.
import { ACTION_PRODUCT_COST, ACTION_RULES } from '../config/metricTargets.js'
import { makeAction, dataCheck, exportButton, linkButton, inrShort, nameList, skuLabel } from '../actions/actionModel.js'

const C = ACTION_PRODUCT_COST
const lbl = r => skuLabel(r.k, r.name)
const pc = v => (v == null || !Number.isFinite(v) ? '—' : `${v.toFixed(0)}%`)

export function buildProductCostActions(facts) {
  if (!facts) return []
  const out = []
  const source = facts.source || 'overall'
  const perm = `pnl:product-cost:${source}`
  const nav = { page: 'pnl', sub: 'product-cost', sub2: source }
  const drill = (label, att) => linkButton(label, nav, { att })
  const push = a => { const m = makeAction({ page: 'pnl-product-cost', perm, nav, impactKind: 'loss', impactPer: 'month', ...a }); if (m && (m.severity === 'data' || m.impactInr == null || m.impactInr >= ACTION_RULES.minImpactInr)) out.push(m) }

  const weak = facts.weak || []
  if (weak.length) {
    const top = weak.slice(0, C.maxNames)
    const impact = weak.reduce((s, r) => s + (r.pct > C.over50Pct ? r.rev60 * (r.pct - C.over50Pct) / 100 : 0), 0) / 2
    push({ id: `pc-${source}-over50`, severity: 'bad', problem: `${weak.length} SKU${weak.length > 1 ? 's have' : ' has'} COGS above ${C.over50Pct}% of price (${facts.endM})`,
      why: `Highest sellers first: ${top.map(r => `${lbl(r)} at ${pc(r.pct)}`).join(', ')}.`, action: `Renegotiate the rate or raise the price of ${nameList(top.map(lbl), C.maxNames)}; use the price simulator for the new price.`,
      owner: 'Category', impactInr: impact || null,
      button: exportButton('Export these SKUs', () => weak.map(r => ({ Product: r.name || '', SKU: r.k, 'COGS % of price': r.pct != null ? +r.pct.toFixed(1) : '', 'Sales 60d (Rs)': Math.round(r.rev60) })), `product_cost_${source}_over50.csv`) })
  }
  const up = facts.up
  if (up && up.dPct >= C.costUpPct) {
    push({ id: `pc-${source}-cost-up`, severity: 'warn', problem: `Cost of ${lbl(up)} rose ${up.dPct.toFixed(1)}% vs last month (${facts.endM})`, why: `Main cause: ${String(up.cause || '').toLowerCase()} change.`,
      action: `Ask the vendor for the old ${String(up.cause || 'rate').toLowerCase()} or check the last purchase order for ${lbl(up)}.`, owner: 'Supply', impactInr: up.qty60 ? up.d * up.qty60 / 2 : null, button: drill('Open SKU', 'up') })
  }
  const vend = facts.vend
  if (vend && vend.saving > 0) {
    const top = [...vend.list].sort((a, b) => b.saving - a.saving).slice(0, C.maxNames)
    push({ id: `pc-${source}-vendor`, severity: 'good', problem: `Buying at the best vendor rate would save ${inrShort(vend.saving)} (${facts.rangeL})`, why: `${vend.list.length} SKUs have more than one vendor; biggest: ${top.map(x => `${lbl(x)} (${x.vendors} vendors)`).join(', ')}.`,
      action: `Move the next order of ${nameList(top.map(lbl), C.maxNames)} to the cheapest vendor.`, owner: 'Supply', impactInr: vend.saving,
      button: exportButton('Export SKU and vendors', () => vend.list.map(x => ({ Product: x.name || '', SKU: x.k, Vendors: x.vendors, 'Saving (Rs)': Math.round(x.saving) })), `product_cost_${source}_vendor_savings.csv`) })
  }
  const fx = facts.fx
  if (fx && fx.impact > 0 && fx.impact >= C.fxMinInr) {
    push({ id: `pc-${source}-fx`, severity: 'warn', problem: `Exchange rate ${fx.roe?.toFixed(2)} vs ${fx.prevRoe?.toFixed(2)} the month before added ${inrShort(fx.impact)} to import cost (${facts.endM})`,
      why: `On $${Math.round(fx.usd || 0).toLocaleString('en-IN')} of goods.`, action: 'Review hedging and the timing of the next import purchase orders.', owner: 'Finance', impactInr: fx.impact })
  }

  // One grey Data check for every data problem on the page.
  const lines = []
  const cards = facts.cards || []
  const card = k => cards.find(c => c.key === k)
  if (facts.pend) lines.push(`${facts.pend.count} import shipment${facts.pend.count > 1 ? 's' : ''} without duty bills (${inrShort(facts.pend.goods)} of goods): link the vouchers`)
  if (facts.flag) lines.push(`${facts.flag.count} shipment${facts.flag.count > 1 ? 's' : ''} with a charge over ${facts.flag.pct}% of goods: check the vouchers`)
  const un = card('unallocated'); if (un) lines.push(`${un.count} charge lines not linked to a shipment (${inrShort(un.value)})`)
  const um = card('unmappedImport'); if (um) lines.push(`${um.count} import names not mapped to a SKU (left out of COGS)`)
  const zd = card('zeroDuty'); if (zd) lines.push(`${zd.count} SKUs carry no duty: confirm the exemption`)
  if (facts.noBom) lines.push(`top sellers without a packaging BOM, ${facts.noBom.sub} first (${inrShort(facts.noBom.revenue60)} sales in 60 days)`)
  if (facts.gap) lines.push(`${lbl(facts.gap)} differs ${Math.abs(facts.gap.varPct).toFixed(0)}% from the P&L COGS: confirm which is right`)
  if (lines.length) {
    out.push(dataCheck({ id: `pc-${source}-data`, page: 'pnl-product-cost', perm, nav, problem: `${lines.length} data problem${lines.length > 1 ? 's' : ''} in the cost data (${facts.endM})`, why: `${lines.join('; ')}.`,
      action: 'Fix these in the cost data; the costs of the SKUs involved are provisional until then.',
      button: exportButton('Export the list', () => lines.map((t, i) => ({ '#': i + 1, Issue: t })), `product_cost_${source}_data_check.csv`) }))
  }
  return out
}
