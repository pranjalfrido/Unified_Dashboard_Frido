import { useMemo } from 'react'
import { buildAttention } from './attentionRules.js'
import { attentionToActions } from './overviewActionRules.js'
import { attentionLogistics } from './logisticsData.js'
import { channelReturnPcts } from './overviewDesktopData.js'
import { salesActionsFor } from '../../sales/salesActionsFor.js'
import { buildHealthActions } from '../../inventory/inventoryActionRules.js'
import { usePublishActions } from '../../actions/useActions.js'
import { useSalesPrevFull } from '../../sales/useSalesPrevFull.js'

// The Overview's own live action cards, computed from the data the Overview already holds (sales, stock snapshot, delivery numbers, "Needs attention").
// They are published as 'overview-live' for the Actions panel, which adds the hourly cache (/api/actions-summary) for the pages nobody has opened.
// Pure: same inputs, same list. Page rules replace the generic "Needs attention" cards that say the same thing (channel down, returns, stock risk).
export function overviewOwnActions({ data, filters, invSnapshotData, fwd, sec, prevState }) {
  const days = filters?.start && filters?.end ? Math.round((Date.parse(filters.end) - Date.parse(filters.start)) / 86400000) + 1 : 1
  const today = new Date(); const t = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  const cards = buildAttention({
    chMap: data?.chMap, prevChMap: data?.prevChMap, chReturn: channelReturnPcts(data),
    logistics: sec?.logistics ? attentionLogistics(fwd) : null,
    inv: sec?.inventory && invSnapshotData ? { loaded: true, criticalLowCount: invSnapshotData.summary?.criticalLowCount || 0, skus: invSnapshotData.skus } : null,
    skuRows: data?.skuRows, days, partial: !!filters?.end && filters.end >= t,
  })
  const safe = f => { try { return f() || [] } catch { return [] } }
  const sales = sec?.sales ? safe(() => salesActionsFor({ data, filters, prevState, id: 'all', inv: invSnapshotData, allowedTabs: null })) : []
  const stock = sec?.inventory && invSnapshotData?.skus ? safe(() => buildHealthActions({ skus: invSnapshotData.skus })).filter(a => a.id !== 'inv-oos-reorder') : []
  const replaced = c => (sales.length && (c.id.startsWith('drop-') || c.id === 'returns')) || (stock.length && c.id === 'stock')
  return [...attentionToActions(cards.filter(c => !replaced(c)), { chMap: data?.chMap, prevChMap: data?.prevChMap, inv: invSnapshotData, skuRows: data?.skuRows, days }), ...sales, ...stock]
}

// The Sales rules compare with the previous period's channel and SKU rows (the detail phase), so the hook loads them itself (idle, shared with the Sales page's request).
export function usePublishOverviewActions({ data, filters, invSnapshotData, fwd, sec, prevLoaders, enabled = true }) {
  const prevState = useSalesPrevFull({ data, filters, prevLoaders, enabled: enabled && !!sec?.sales })
  const own = useMemo(() => (enabled ? overviewOwnActions({ data, filters, invSnapshotData, fwd, sec, prevState }) : EMPTY), [enabled, data, filters, invSnapshotData, fwd, sec, prevState])
  usePublishActions('overview-live', own, filters?.start && filters?.end ? `${filters.start} to ${filters.end}` : '')
  return own
}
const EMPTY = []
