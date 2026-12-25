import { monthlyImpact, visibleActions, isDataCheck, SEVERITY_RANK, inrShort } from './actionModel.js'
import { summaryActions } from './summaryActions.js'

// What the Actions panel shows. Pure (tested in panelModel.test.js).
//  - Overview: every action the person can see = the Overview's own live cards (published as 'overview-live') + the hourly cache (/api/actions-summary,
//    which holds the pages nobody has opened) + whatever other pages are mounted; one card per id, the live one wins.
//  - Any other page: only what that page (and its current tab) has published; a page that is not mounted publishes nothing (usePublishActions clears on unmount).
// "Good" cards (a channel growing) are not actions and never show here.

// ₹ and its label, always on the monthly basis the list is sorted by. One ₹ per card.
export const PANEL_LABEL = { loss: 'lost a month', atRisk: 'at risk a month', value: 'at risk a month', held: 'likely returns', discount: 'given as discount a month' }
export function impactParts(a) {
  const v = monthlyImpact(a)
  if (!(v > 0)) return null
  return { amount: inrShort(v), label: PANEL_LABEL[a.impactKind || 'atRisk'] || PANEL_LABEL.atRisk, value: v }
}

export function panelList({ page, published = [], summary = null, can, refTime = Date.now() }) {
  const own = (published || []).filter(a => a && a.id)
  let list = own
  if (page === 'overview') {
    const seen = new Set(own.map(a => a.id))
    const cached = summaryActions(summary, { refTime }) // every cached card too: a live card with the same id wins, the rest fill in (nothing the cache has is dropped because the live list is still loading)
    list = [...own, ...cached.filter(a => !seen.has(a.id))]
  }
  const byId = new Map()
  for (const a of list) if (a.severity !== 'good' && !byId.has(a.id)) byId.set(a.id, a)
  return visibleActions([...byId.values()], can)
}

// Rows grouped by owner team (biggest team total first), rows by ₹ a month; data checks are their own group at the bottom.
export function groupActions(list) {
  const biz = list.filter(a => !isDataCheck(a)), checks = list.filter(isDataCheck)
  const order = (a, b) => monthlyImpact(b) - monthlyImpact(a) || SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || (a.id < b.id ? -1 : 1)
  const by = new Map()
  for (const a of biz) { const o = a.owner || 'Other'; by.set(o, [...(by.get(o) || []), a]) }
  const teams = [...by.entries()].map(([owner, rows]) => ({ owner, rows: rows.sort(order), total: rows.reduce((s, r) => s + monthlyImpact(r), 0) }))
    .sort((a, b) => b.total - a.total || (a.owner < b.owner ? -1 : 1))
  return { teams, checks: checks.sort(order) }
}

export const isSerious = list => list.some(a => !isDataCheck(a) && a.severity === 'bad')

// Overview "Needs attention" card -> the action it matches (id), or null (the card then keeps its own link).
const normCh = k => String(k).toLowerCase().replace('offline_sales', 'offline').replace(/^d2c$/, 'shopify')
export function actionForAttention(card, list) {
  if (!card || !list?.length) return null
  const has = id => list.find(a => a.id === id)
  const best = re => [...list].filter(a => re.test(a.id)).sort((a, b) => monthlyImpact(b) - monthlyImpact(a))[0]
  const id = String(card.id || '')
  let hit = null
  if (id.startsWith('drop-')) hit = has(`sales-${normCh(id.slice(5))}-drop`)
  else if (id === 'returns') hit = best(/^sales-.+-return$/)
  else if (id === 'stock') hit = has('ov-stock') || has('inv-reorder') || has('inv-oos-reorder')
  else if (id === 'sla') hit = best(/^logi-(stuck|edd-zone|ndr-open)$/)
  return hit ? hit.id : null
}
