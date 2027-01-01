// Who may see net-revenue targets, and which parts. One source for the app, /api/targets, the actions panel, the bell, push and NavAI.
// Pure JS, no imports from the app (api/targets.js imports it too). `tabs` = stored permission keys (array; anything else grants nothing).
import { overviewSections } from '../../api/_overviewSections.js'

// Retired key (1 Jan 2027): Targets now come with any P&L tab (or admin). Existing holders of this key keep Targets.
export const TARGETS_KEY = 'overview:targets'

// Channel groups of the Target plan page: same grouping as the mockup. `keys` = the Sales keys that open each member channel.
// A group is shown only to someone who may open EVERY member (or holds sales:all), so a merged row never leaks a channel.
export const TARGET_GROUPS = [
  { id: 'amazon', label: 'Amazon', members: ['Amazon'], keys: ['sales:amazon'] },
  { id: 'offline', label: 'Offline', members: ['offline_sales'], keys: ['sales:offline'] },
  { id: 'd2c', label: 'D2C', members: ['Shopify'], keys: ['sales:shopify'] },
  { id: 'marketplace', label: 'Flipkart · Myntra · others', members: ['Flipkart', 'Myntra', 'Firstcry', 'CRED', 'Nykaa', 'Scapia', 'International'], keys: ['sales:flipkart', 'sales:myntra', 'sales:firstcry', 'sales:cred', 'sales:nykaa', 'sales:scapia', 'sales:international'] },
  { id: 'quick', label: 'Quick commerce', members: ['Blinkit', 'Zepto', 'Instamart'], keys: ['sales:blinkit', 'sales:zepto', 'sales:instamart'] },
  { id: 'ebo', label: 'EBO', members: ['EBO'], keys: ['sales:ebo'] },
]
export const groupOfChannel = ch => TARGET_GROUPS.find(g => g.members.includes(ch))?.id || 'marketplace'

const INV_PAGE = ['inventory', 'inventory:sales', 'inventory:detail', 'inventory:inward']
const has = (tabs, k) => Array.isArray(tabs) && tabs.includes(k)

export function targetAccess({ isAdmin = false, tabs = null } = {}) {
  const admin = !!isAdmin
  const t = Array.isArray(tabs) ? tabs : []
  const pnlTab = t.some(k => k === 'pnl' || (k.startsWith('pnl:') && !k.startsWith('pnl:product-cost')))
  const targets = admin || pnlTab || has(t, TARGETS_KEY)
  // The Sales section of the Overview (api/_overviewSections.js: on with the Overview page, admins always)
  const salesSection = overviewSections({ admin, tabs: t }).sales === true
  const card = targets && salesSection
  const page = targets && salesSection
  const all = admin || has(t, 'sales:all')
  const groups = TARGET_GROUPS.filter(g => all || g.keys.every(k => has(t, k))).map(g => g.id)
  const anySales = all || t.some(k => k.startsWith('sales:'))
  return {
    targets, card, page, groups, groupSet: new Set(groups),
    inventory: admin || INV_PAGE.some(k => has(t, k)),
    // May read the stock snapshot file (middleware: overview:inventory or an Inventory page). Without it the stock-based levers cannot be valued.
    stockData: admin || INV_PAGE.some(k => has(t, k)) || has(t, 'overview:inventory'),
    ads: admin || t.some(k => k === 'ads' || k.startsWith('ads:')),
    returns: anySales, // refined per channel group with `groups`
    pnl: admin || t.some(k => k === 'pnl' || (k.startsWith('pnl:') && !k.startsWith('pnl:product-cost'))),
  }
}

// Alerts, actions, push and NavAI: a target figure is shown only when the person may see targets (a P&L tab, the old Targets key,
// or admin) AND has the Overview Sales section.
export const canSeeTargets = a => !!(a && a.targets && a.card)
