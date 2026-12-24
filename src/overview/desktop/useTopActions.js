import { useMemo } from 'react'
import { buildAttention } from './attentionRules.js'
import { attentionToActions } from './overviewActionRules.js'
import { attentionLogistics } from './logisticsData.js'
import { channelReturnPcts } from './overviewDesktopData.js'
import { topActions } from '../../actions/actionModel.js'
import { summaryActions, useActionsSummary } from '../../actions/summaryActions.js'
import { ACTION_RULES } from '../../config/metricTargets.js'
import { salesActionsFor } from '../../sales/salesActionsFor.js'
import { buildHealthActions } from '../../inventory/inventoryActionRules.js'

// Overview "Top actions", the same list on desktop and phone: this page's own cards (computed live from the data the Overview holds: sales, stock,
// "Needs attention") plus the cross-page cards of public/actions-summary.json (built hourly from the cache, so no page has to be opened first).
// Access-filtered by `can`; best ACTION_RULES.topActions by severity, then ₹ impact, at most ACTION_RULES.topPerOwner per owner team.
export function useTopActions(args) {
  const summary = useActionsSummary()
  const { data, filters, invSnapshotData, fwd, sec, can, prevState } = args
  return useMemo(() => topActionsFor({ data, filters, invSnapshotData, fwd, sec, can, prevState, summary }), [data, filters, invSnapshotData, fwd, sec, can, prevState, summary])
}

// Pure: what the hook returns. Desktop and phone both go through the hook, so the same inputs give the same ids in the same order.
// A card id found live AND in the summary: the live one wins. With no usable summary (missing / too old / failed) the live cards stand alone.
export function topActionsFor({ data, filters, invSnapshotData, fwd, sec, can, prevState, summary = null, now = Date.now() }) {
  const days = filters?.start && filters?.end ? Math.round((Date.parse(filters.end) - Date.parse(filters.start)) / 86400000) + 1 : 1
  const today = new Date(); const t = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  const cards = buildAttention({
    chMap: data?.chMap, prevChMap: data?.prevChMap, chReturn: channelReturnPcts(data),
    logistics: sec?.logistics ? attentionLogistics(fwd) : null,
    inv: sec?.inventory && invSnapshotData ? { loaded: true, criticalLowCount: invSnapshotData.summary?.criticalLowCount || 0, skus: invSnapshotData.skus } : null,
    skuRows: data?.skuRows, days, partial: !!filters?.end && filters.end >= t,
  })
  // The page rules run on the data the Overview already holds (sales + stock snapshot), so the top 5 does not wait for a page to be opened.
  // Their cards replace the generic "Needs attention" ones that say the same thing (channel down, returns, stock risk); growth and delivery cards stay.
  const own = []
  const safe = f => { try { return f() || [] } catch { return [] } }
  const sales = sec?.sales ? safe(() => salesActionsFor({ data, filters, prevState, id: 'all', inv: invSnapshotData, allowedTabs: null })) : []
  const stock = sec?.inventory && invSnapshotData?.skus ? safe(() => buildHealthActions({ skus: invSnapshotData.skus })).filter(a => a.id !== 'inv-oos-reorder') : []
  const replaced = c => (sales.length && (c.id.startsWith('drop-') || c.id === 'returns')) || (stock.length && c.id === 'stock')
  own.push(...attentionToActions(cards.filter(c => !replaced(c)), { chMap: data?.chMap, prevChMap: data?.prevChMap, inv: invSnapshotData, skuRows: data?.skuRows, days }), ...sales, ...stock)
  const seen = new Set(own.map(a => a.id))
  const ref = Date.parse(data?.asOf)
  const cached = summaryActions(summary, { refTime: Number.isFinite(ref) ? ref : now, skipFrom: sec?.sales && data ? ['sales'] : [] })
  return topActions([...own, ...cached.filter(a => !seen.has(a.id))], ACTION_RULES.topActions, can, ACTION_RULES.topPerOwner)
}
