import { ADS_RULES, ACTION_ADS, ACTION_RULES } from '../config/metricTargets.js'
import { makeAction, dataCheck, exportButton, inrShort, nameList } from '../actions/actionModel.js'

// Ads "what to do" cards (ACTIONABLE_INSIGHTS_PLAN.md, Ads table). Pure: reads only what the Ads page already loads, builds action cards.
// Every ₹ impact is PER WEEK (range total ÷ days × 7): money lost above breakeven, spend that returns nothing, spend to take back, or (good card) profit on more spend.
// Meta and Google report no revenue, so campaign-level "below breakeven" and "no sales" never look at them.
//
// m (the same names the desktop page's model uses):
//   tab (null = Overall | 'D2C' | 'Amazon' ...), tabLabel, start, end
//   watch            computeAdsRules() result (rules[].items), productRows [{category, subCategory, spend, revenue, roas}], beByProd {sub: BE ROAS}, prevByProd {sub: {spend, revenue}}
//   campaigns        [{platform, adType, campaign, spend, revenue, products, categories, prevSpend}] (desktop only) + campaignsReady
//   adTypes          ads.byAdType rows [{platform, adType, spend, revenue}] (used when campaigns are not loaded, e.g. phone)
//   channelRows      [{id, label, spend, prevSpend, rev, roas, be}] (channelTableRows rows)
//   channelBE        {channelId: BE ROAS}   tabBE  the open platform tab's BE ROAS
//   unattributed, totalSpend
const A = ACTION_ADS
const NO_REVENUE = ['Meta', 'Google']

const dayCount = (s, e) => (s && e ? Math.max(1, Math.round((Date.parse(`${e}T00:00:00Z`) - Date.parse(`${s}T00:00:00Z`)) / 86400000) + 1) : 0)
export const prevWindow = (start, end) => {
  const n = dayCount(start, end)
  if (!n) return null
  const pe = new Date(Date.parse(`${start}T00:00:00Z`) - 86400000), ps = new Date(pe.getTime() - (n - 1) * 86400000)
  return { start: ps.toISOString().slice(0, 10), end: pe.toISOString().slice(0, 10) }
}
// The sale window the previous period overlaps (null = a normal week).
export const saleOverlap = (start, end, windows = A.saleWindows) => {
  const p = prevWindow(start, end)
  return p ? (windows || []).find(w => w.start <= p.end && w.end >= p.start) || null : null
}
const dd = d => { const [, m, day] = String(d).split('-'); return `${+day} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m - 1]}` }
const wk = (v, days) => (days > 0 ? v / days * ACTION_RULES.daysPerWeek : 0)
const x2 = v => `${v.toFixed(2)}x`
const BE = { Amazon: 'Amazon', Flipkart: 'Flipkart', Blinkit: 'Blinkit', Zepto: 'Zepto', Instamart: 'Instamart' }
const permFor = tab => (tab ? `ads:${String(tab).toLowerCase()}` : 'ads:all')
const nav = tab => ({ page: 'ads', sub: tab || undefined })
const base = m => ({ page: 'ads', perm: permFor(m.tab), nav: nav(m.tab), owner: 'Marketing' })
const lbl = (m, pre) => `${pre}${m.tab ? ` on ${m.tabLabel || m.tab}` : ''}`
const pl = (n, one, many) => (n === 1 ? one : many)
const keep = (list, floor = ACTION_RULES.minImpactInr) => list.filter(x => x.weekly >= floor)

// Campaign (or ad-type) rows the platform reports revenue for.
function adUnits(m) {
  const camps = (m.campaigns || []).filter(c => c.spend > 0 && !NO_REVENUE.includes(c.platform))
  if (m.campaignsReady && (m.campaigns || []).length) return camps.map(c => ({ name: withProduct(c.campaign, c.products), platform: c.platform, kind: c.adType, spend: c.spend, revenue: c.revenue || 0 }))
  return (m.adTypes || []).filter(r => r.spend > 0 && !NO_REVENUE.includes(r.platform))
    .map(r => ({ name: `${r.platform} ${r.adType}`, platform: r.platform, kind: r.adType, spend: r.spend, revenue: r.revenue || 0, adType: true }))
}
// Campaign name with the product it advertises (first product of the campaign master's list), e.g. "SP-Heel-Auto (Heel Protector)".
const withProduct = (name, products) => {
  const p = String(products || '').split(',')[0].trim()
  return p && !String(name).toLowerCase().includes(p.toLowerCase()) ? `${name} (${p})` : name
}
const beOf = (m, platform) => {
  const id = BE[platform]
  if (!id) return null
  const v = m.tab ? (m.tab === platform ? m.tabBE : null) : m.channelBE?.[id]
  return v > 0 && Number.isFinite(v) ? v : null
}

export function buildAdsActions(m) {
  if (!m || m.tab === 'CRED') return []
  const out = []
  const days = dayCount(m.start, m.end)
  const b = base(m)
  const rangeTxt = m.start && m.end ? `${dd(m.start)} to ${dd(m.end)}` : 'this range'
  const sale = saleOverlap(m.start, m.end)
  const prevTxt = prevWindow(m.start, m.end)
  const prevLab = prevTxt ? `${dd(prevTxt.start)} to ${dd(prevTxt.end)}` : 'the previous period'
  const N = A.namesShown
  const rules = Object.fromEntries((m.watch?.rules || []).map(r => [r.id, r]))
  const scopeTag = m.tab || 'all'

  // 1. Products whose ads cost more than their margin (the watchlist "Spending at a loss" row): name them and say what to do.
  const lossItems = (rules.loss?.items || []).filter(x => x.impact < 0)
  if (lossItems.length) {
    const sorted = [...lossItems].sort((p, q) => p.impact - q.impact)
    const total = -sorted.reduce((s, x) => s + x.impact, 0), spend = sorted.reduce((s, x) => s + (x.row.spend || 0), 0)
    const weekly = wk(total, days)
    const top = sorted[0], be = m.beByProd?.[top.row.subCategory]
    const cut3 = sorted.slice(0, 3).reduce((s, x) => s - x.impact, 0)
    if (weekly >= ACTION_RULES.minImpactInr) {
      out.push(makeAction({
        ...b, id: `ads-loss-products-${scopeTag}`, severity: 'bad',
        problem: `${lbl(m, `${sorted.length} product${sorted.length === 1 ? '' : 's'} spend more on ads than they earn`)}: ${inrShort(total)} lost after ads on ${inrShort(spend)} spend (${rangeTxt})`,
        why: `${top.row.subCategory} is the biggest: ${x2(top.row.roas)} against a ${be != null && Number.isFinite(be) ? x2(be) : 'CM1 ≤ 0'} breakeven on ${inrShort(top.row.spend)} spend; the top 3 hold ${Math.round(cut3 / total * 100)}% of the loss.`,
        action: `Lower bids or pause ads on ${nameList(sorted.map(x => x.row.subCategory), N)} until ROAS clears breakeven.`,
        impactInr: weekly, impactKind: 'loss', impactPer: 'week',
        button: exportButton('Export loss products', () => sorted.map(x => ({ Category: x.row.category, Product: x.row.subCategory, Spend: Math.round(x.row.spend), Revenue: Math.round(x.row.revenue), ROAS: +(x.row.roas || 0).toFixed(2), 'Breakeven ROAS': Number.isFinite(m.beByProd?.[x.row.subCategory]) ? +m.beByProd[x.row.subCategory].toFixed(2) : 'CM1 <= 0', 'Loss after ads': Math.round(-x.impact), 'Loss per week': Math.round(wk(-x.impact, days)) })), `${A.exportName}_loss_products_${scopeTag}.csv`),
      }))
    }
  }

  // 2. Spend with no sales: products (watchlist) and campaigns / ad types the platform reports no revenue for.
  {
    const prodItems = (rules.nosales?.items || []).map(x => ({ name: x.row.subCategory, spend: x.row.spend, what: 'product', row: x.row }))
    const units = adUnits(m).filter(u => u.revenue <= 0 && u.spend >= A.campaignNoSalesMinSpend).map(u => ({ name: u.name, spend: u.spend, what: u.adType ? 'ad type' : 'campaign', platform: u.platform }))
    const all = [...prodItems, ...units].map(x => ({ ...x, weekly: wk(x.spend, days) })).sort((p, q) => q.spend - p.spend)
    const kept = keep(all)
    if (kept.length) {
      const total = kept.reduce((s, x) => s + x.spend, 0), weekly = kept.reduce((s, x) => s + x.weekly, 0)
      out.push(makeAction({
        ...b, id: `ads-no-sales-${scopeTag}`, severity: 'bad',
        problem: `${lbl(m, `${kept.length} ${pl(kept.length, 'line', 'lines')} ${pl(kept.length, 'spent', 'spent')} ${inrShort(total)} and returned no sales`)} (${rangeTxt})`,
        why: `${kept[0].name} is the biggest: ${inrShort(kept[0].spend)} spent for zero revenue${kept[0].platform ? ` on ${kept[0].platform}` : ''}. Meta and Google are not checked (they report no revenue).`,
        action: `Pause ${nameList(kept.map(x => x.name), N)}; turn ${pl(kept.length, 'it', 'them')} back on only with a fixed test budget.`,
        impactInr: weekly, impactKind: 'loss', impactPer: 'week',
        button: exportButton('Export no-sales list', () => kept.map(x => ({ Type: x.what, Platform: x.platform || '', Name: x.name, Spend: Math.round(x.spend), 'Spend per week': Math.round(x.weekly) })), `${A.exportName}_no_sales_${scopeTag}.csv`),
      }))
    }
  }

  // 3. Campaigns (ad types where campaigns are not loaded) below the platform's breakeven ROAS, with revenue reported.
  {
    const below = adUnits(m).filter(u => u.revenue > 0 && u.spend >= A.campaignMinSpend).map(u => {
      const be = beOf(m, u.platform), roas = u.revenue / u.spend
      return be != null && roas < be ? { ...u, be, roas, loss: u.spend - u.revenue / be, weekly: wk(u.spend - u.revenue / be, days) } : null
    }).filter(Boolean).sort((p, q) => q.loss - p.loss)
    const kept = keep(below)
    if (kept.length) {
      const loss = kept.reduce((s, x) => s + x.loss, 0), weekly = kept.reduce((s, x) => s + x.weekly, 0), top = kept[0]
      const unit = top.adType ? 'ad type' : 'campaign'
      out.push(makeAction({
        ...b, id: `ads-campaigns-below-be-${scopeTag}`, severity: 'warn',
        problem: `${lbl(m, `${kept.length} ${unit}${kept.length === 1 ? '' : 's'} ${pl(kept.length, 'runs', 'run')} below breakeven ROAS`)}: ${inrShort(loss)} spent above what the margin covers (${rangeTxt})`,
        why: `${top.name} returns ${x2(top.roas)} against a ${x2(top.be)} breakeven on ${inrShort(top.spend)} spend. ROAS is the platform's own attributed revenue ÷ spend, so it reads low next to the page's total-sales ROAS.`,
        action: `Cut budget or pause ${nameList(kept.map(x => x.name), N)}, and keep ${pl(kept.length, 'it', 'the ones')} only if ${pl(kept.length, 'it sells', 'they sell')} at the margin.`,
        impactInr: weekly, impactKind: 'loss', impactPer: 'week',
        button: exportButton('Export cut / pause list', () => kept.map(x => ({ Platform: x.platform, 'Ad type': x.kind, Name: x.name, Spend: Math.round(x.spend), Revenue: Math.round(x.revenue), ROAS: +x.roas.toFixed(2), 'Breakeven ROAS': +x.be.toFixed(2), 'Below breakeven': Math.round(x.loss), 'Below breakeven per week': Math.round(x.weekly) })), `${A.exportName}_below_breakeven_${scopeTag}.csv`),
      }))
    }
  }

  // 4. Spend up and ROAS down together (the watchlist "ROAS down" row, narrowed to the products where spend also rose).
  if (m.prevByProd && rules.roasdown?.items?.length) {
    const rows = rules.roasdown.items.map(x => {
      const p = m.prevByProd[x.row.subCategory]
      if (!p || !(p.spend > 0)) return null
      const spendUp = (x.row.spend - p.spend) / p.spend * 100, roasNow = x.row.roas, roasPrev = p.revenue / p.spend
      return spendUp >= A.spendUpPct ? { row: x.row, spendUp, roasNow, roasPrev, roasDown: (roasNow - roasPrev) / roasPrev * 100, extra: x.row.spend - p.spend, weekly: wk(x.row.spend - p.spend, days) } : null
    }).filter(Boolean).sort((p, q) => q.extra - p.extra)
    const kept = keep(rows)
    if (kept.length) {
      const extra = kept.reduce((s, x) => s + x.extra, 0), weekly = kept.reduce((s, x) => s + x.weekly, 0), top = kept[0]
      out.push(makeAction({
        ...b, id: `ads-spend-up-roas-down-${scopeTag}`, severity: sale ? 'warn' : 'bad',
        problem: `${lbl(m, `${kept.length} product${kept.length === 1 ? '' : 's'} got more ad spend and a lower ROAS`)}: ${inrShort(extra)} more than ${prevLab}`,
        why: `${top.row.subCategory}: spend ▲${Math.round(top.spendUp)}%, ROAS ${x2(top.roasPrev)} → ${x2(top.roasNow)} (▼${Math.abs(Math.round(top.roasDown))}%).${sale ? ` ${prevLab} was ${sale.name}, so part of the ROAS drop is the sale, not the ads.` : ''}`,
        action: sale ? `Hold ${nameList(kept.map(x => x.row.subCategory), N)} at today's budget and re-check after a normal week before adding more.` : `Return budget on ${nameList(kept.map(x => x.row.subCategory), N)} to last period's level.`,
        impactInr: weekly, impactKind: 'atRisk', impactPer: 'week',
        button: exportButton('Export products', () => kept.map(x => ({ Category: x.row.category, Product: x.row.subCategory, Spend: Math.round(x.row.spend), 'Spend change %': Math.round(x.spendUp), 'ROAS now': +x.roasNow.toFixed(2), 'ROAS before': +x.roasPrev.toFixed(2), 'Extra spend': Math.round(x.extra), 'Extra spend per week': Math.round(x.weekly) })), `${A.exportName}_spend_up_roas_down_${scopeTag}.csv`),
      }))
    }
  }

  // 5. Channel below its breakeven (marginal gaps inside the tolerance are not flagged).
  if (!m.tab) {
    const rows = (m.channelRows || []).filter(r => r.be > 0 && r.spend >= A.scaleMinSpend && r.roas > 0 && r.roas < r.be * (1 - A.channelBeTolerancePct / 100))
      .map(r => ({ ...r, loss: r.spend - r.rev / r.be, weekly: wk(r.spend - r.rev / r.be, days) })).sort((p, q) => q.loss - p.loss)
    const kept = keep(rows)
    if (kept.length) {
      const top = kept[0]
      out.push(makeAction({
        ...b, id: 'ads-channels-below-be', severity: 'warn',
        problem: `${kept.length} channel${kept.length === 1 ? '' : 's'} run below breakeven ROAS: ${nameList(kept.map(r => `${r.label} ${x2(r.roas)} vs ${x2(r.be)}`), N)}`,
        why: `${top.label} spent ${inrShort(top.spend)} and was ${inrShort(top.loss)} above what its margin covers.`,
        action: `Move budget from ${nameList(kept.map(r => r.label), N)} to channels that sit well above breakeven.`,
        impactInr: kept.reduce((s, x) => s + x.weekly, 0), impactKind: 'loss', impactPer: 'week',
        button: exportButton('Export channels', () => kept.map(r => ({ Channel: r.label, Spend: Math.round(r.spend), Revenue: Math.round(r.rev), ROAS: +r.roas.toFixed(2), 'Breakeven ROAS': +r.be.toFixed(2), 'Above what margin covers': Math.round(r.loss) })), `${A.exportName}_channels_${scopeTag}.csv`),
      }))
    }
  }

  // 6. Scale up (good): ROAS well above breakeven and spend flat or down.
  {
    const lim = 1 + A.scaleRoasAboveBePct / 100, flat = 1 + A.scaleSpendMaxUpPct / 100
    const upside = (spend, roas, be) => wk(spend * A.scaleExtraSpendPct / 100 * (roas / be - 1), days)
    if (!m.tab) {
      const rows = (m.channelRows || []).filter(r => r.be > 0 && r.spend >= A.scaleMinSpend && r.roas >= r.be * lim && !(r.prevSpend > 0 && r.spend > r.prevSpend * flat))
        .map(r => ({ ...r, weekly: upside(r.spend, r.roas, r.be) })).sort((p, q) => q.weekly - p.weekly)
      const kept = keep(rows)
      if (kept.length) {
        const top = kept[0]
        out.push(makeAction({
          ...b, id: 'ads-scale-channels', severity: 'good',
          problem: `${nameList(kept.map(r => r.label), N)} ${kept.length === 1 ? 'returns' : 'return'} well above breakeven: ${nameList(kept.map(r => `${x2(r.roas)} vs ${x2(r.be)}`), N)}`,
          why: `${top.label} spent ${inrShort(top.spend)}${top.prevSpend > 0 ? ` (${top.spend >= top.prevSpend ? '▲' : '▼'}${Math.abs(Math.round((top.spend / top.prevSpend - 1) * 100))}% vs ${prevLab})` : ''}, so there is room before returns fall to breakeven.`,
          action: `Raise ${nameList(kept.map(r => r.label), N)} budgets by ${A.scaleExtraSpendPct}% and watch ROAS for a week.`,
          impactInr: kept.reduce((s, x) => s + x.weekly, 0), impactKind: 'atRisk', impactPer: 'week',
          button: exportButton('Export channels', () => kept.map(r => ({ Channel: r.label, Spend: Math.round(r.spend), ROAS: +r.roas.toFixed(2), 'Breakeven ROAS': +r.be.toFixed(2), 'Profit upside per week': Math.round(r.weekly) })), `${A.exportName}_scale_channels.csv`),
        }))
      }
    }
    const prods = (m.productRows || []).map(r => {
      const be = m.beByProd?.[r.subCategory], p = m.prevByProd?.[r.subCategory]
      if (!(be > 0) || !Number.isFinite(be) || !(r.spend >= A.scaleMinSpend) || !(r.roas >= be * lim)) return null
      if (p && p.spend > 0 && r.spend > p.spend * flat) return null
      return { row: r, be, spendChg: p && p.spend > 0 ? (r.spend / p.spend - 1) * 100 : null, weekly: upside(r.spend, r.roas, be) }
    }).filter(Boolean).sort((p, q) => q.weekly - p.weekly)
    const kept = keep(prods)
    if (kept.length) {
      const top = kept[0]
      out.push(makeAction({
        ...b, id: `ads-scale-products-${scopeTag}`, severity: 'good',
        problem: `${lbl(m, `${kept.length} product${kept.length === 1 ? '' : 's'} ${pl(kept.length, 'returns', 'return')} well above breakeven with flat or lower spend`)}: ${nameList(kept.map(x => x.row.subCategory), N)}`,
        why: `${top.row.subCategory} returns ${x2(top.row.roas)} against a ${x2(top.be)} breakeven${top.spendChg != null ? `, spend ${top.spendChg >= 0 ? '▲' : '▼'}${Math.abs(Math.round(top.spendChg))}% vs ${prevLab}` : ''}. Upside assumes today's ROAS holds, which it rarely does at higher spend.`,
        action: `Raise bids or budget on ${nameList(kept.map(x => x.row.subCategory), N)} by ${A.scaleExtraSpendPct}% and keep stock behind them.`,
        impactInr: kept.reduce((s, x) => s + x.weekly, 0), impactKind: 'atRisk', impactPer: 'week',
        button: exportButton('Export products', () => kept.map(x => ({ Category: x.row.category, Product: x.row.subCategory, Spend: Math.round(x.row.spend), ROAS: +x.row.roas.toFixed(2), 'Breakeven ROAS': +x.be.toFixed(2), 'Spend change %': x.spendChg == null ? '' : Math.round(x.spendChg), 'Profit upside per week': Math.round(x.weekly) })), `${A.exportName}_scale_products_${scopeTag}.csv`),
      }))
    }
  }

  // 7. Data check: spend not linked to a product (grey card, never a business action).
  if (m.totalSpend > 0 && m.unattributed / m.totalSpend > ADS_RULES.unattributedShare) {
    const un = (m.campaigns || []).filter(c => !(c.products && String(c.products).trim()) && c.spend > 0).sort((p, q) => q.spend - p.spend)
    const share = m.unattributed / m.totalSpend
    out.push(dataCheck({
      ...b, id: `ads-unattributed-${scopeTag}`,
      problem: `${(share * 100).toFixed(1)}% of ad spend (${inrShort(m.unattributed)}) is not linked to a product, above the ${Math.round(ADS_RULES.unattributedShare * 100)}% bar`,
      why: un.length ? `Largest unlinked campaigns: ${nameList(un.slice(0, N).map(c => `${c.campaign} (${inrShort(c.spend)})`), N)}. No ₹ a week: it is unmapped spend, not a loss. Category and product ROAS ignore this spend.` : 'Category and product ROAS ignore this spend; the unlinked campaigns are in the Campaigns table.',
      action: 'Map these campaigns to products in the campaign master.',
      button: un.length ? exportButton('Export unlinked campaigns', () => un.map(c => ({ Platform: c.platform, 'Ad type': c.adType, Campaign: c.campaign, Spend: Math.round(c.spend) })), `${A.exportName}_unlinked_campaigns_${scopeTag}.csv`) : null,
    }))
  }
  return out.filter(Boolean)
}

// The model the card rules read, assembled from the desktop page's model (same field names) or the phone's variables.
export const adsActionInput = o => ({
  tab: o.tab || null, tabLabel: o.tabLabel, start: o.start, end: o.end, watch: o.watch, productRows: o.productRows || [], beByProd: o.beByProd, prevByProd: o.prevByProd,
  campaigns: o.campaigns || [], campaignsReady: o.campaignsStatus === 'ready', adTypes: o.adTypes || [], channelRows: o.channelRows || [], channelBE: o.channelBE || {}, tabBE: o.tabBE,
  unattributed: o.unattributed || 0, totalSpend: o.totalSpend || 0,
})
