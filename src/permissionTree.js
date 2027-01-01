// Central permission tree — add new subtabs here, UI picks them up automatically.
// Entries with isGroup:true act as group headers — only their children keys are stored in user_permissions.
// Entries with children[] that are themselves groups allow nesting (e.g. logistics:cost sub-tabs).
export const PERMISSION_TREE = [
  {
    // The Overview page and its sections (defaults in api/_overviewSections.js: with the page, Sales and Logistics show;
    // Ad spend and Customers need their own chip; the Inventory snapshot shows for anyone with an Inventory page, or with its chip).
    key: 'overview', label: 'Overview', isGroup: true, children: [
      { key: 'overview',           label: 'Overview page' },
      { key: 'overview:sales',     label: 'Overview: Sales' },
      { key: 'overview:ads',       label: 'Overview: Ad spend' },
      { key: 'overview:customers', label: 'Overview: Customers' },
      { key: 'overview:inventory', label: 'Overview: Inventory snapshot' },
      { key: 'overview:logistics', label: 'Overview: Logistics' },
      // Net revenue target card, Target plan page, target alerts (src/targets/targetAccess.js). Works together with the Sales section.
      // Never granted by "Select all" (BULK_EXCLUDED_KEYS): it is ticked on purpose. Admins always have it.
      { key: 'overview:targets',   label: 'Targets', isNew: true, hint: 'Net revenue target card, Target plan page, target alerts' },
    ],
  },
  {
    key: 'sales', label: 'Sales & Ads', isGroup: true, children: [
      {
        key: 'sales', label: 'Sales', isGroup: true, children: [
          { key: 'sales:all',           label: 'Overall' },
          { key: 'sales:shopify',       label: 'D2C' },
          { key: 'sales:ebo',           label: 'EBO' },
          { key: 'sales:amazon',        label: 'Amazon' },
          { key: 'sales:flipkart',      label: 'Flipkart' },
          { key: 'sales:blinkit',       label: 'Blinkit' },
          { key: 'sales:cred',          label: 'CRED' },
          { key: 'sales:firstcry',      label: 'Firstcry' },
          { key: 'sales:nykaa',         label: 'Nykaa' },
          { key: 'sales:scapia',        label: 'Scapia' },
          { key: 'sales:instamart',     label: 'Instamart' },
          { key: 'sales:zepto',         label: 'Zepto' },
          { key: 'sales:myntra',        label: 'Myntra' },
          { key: 'sales:international', label: 'International' },
          { key: 'sales:offline',       label: 'Offline Sales' },
        ],
      },
      {
        key: 'ads', label: 'Ads', isGroup: true, children: [
          { key: 'ads:all',       label: 'Overall' },
          { key: 'ads:d2c',       label: 'D2C' },
          { key: 'ads:amazon',    label: 'Amazon' },
          { key: 'ads:blinkit',   label: 'Blinkit' },
          { key: 'ads:zepto',     label: 'Zepto' },
          { key: 'ads:instamart', label: 'Instamart' },
          { key: 'ads:flipkart',  label: 'Flipkart' },
          { key: 'ads:myntra',    label: 'Myntra' },
          { key: 'ads:cred',      label: 'CRED' },
        ],
      },
    ],
  },
  {
    // P&L Analytics: its own card with two sub-sections, like Logistics. Group keys are never stored (only leaves).
    // Channel keys are unchanged. Product Cost has one key per source (it replaced the single 'pnl:product-cost').
    key: 'pnl', label: 'P&L Analytics', isGroup: true, oneSection: true, children: [
      {
        key: 'pnl#channel', label: 'Channel-wise P&L', isGroup: true, children: [
          { key: 'pnl:all',           label: 'Overall' },
          { key: 'pnl:shopify',       label: 'D2C' },
          { key: 'pnl:ebo',           label: 'EBO' },
          { key: 'pnl:amazon',        label: 'Amazon' },
          { key: 'pnl:flipkart',      label: 'Flipkart' },
          { key: 'pnl:blinkit',       label: 'Blinkit' },
          { key: 'pnl:cred',          label: 'CRED' },
          { key: 'pnl:firstcry',      label: 'Firstcry' },
          { key: 'pnl:instamart',     label: 'Instamart' },
          { key: 'pnl:zepto',         label: 'Zepto' },
          { key: 'pnl:myntra',        label: 'Myntra' },
          { key: 'pnl:international', label: 'International' },
          { key: 'pnl:offline',       label: 'Offline Sales' },
        ],
      },
      {
        key: 'pnl#product-cost', label: 'Product Cost Analysis', isGroup: true, children: [
          { key: 'pnl:product-cost:overall',  label: 'Overall' },
          { key: 'pnl:product-cost:domestic', label: 'Domestic' },
          { key: 'pnl:product-cost:import',   label: 'Import' },
          { key: 'pnl:product-cost:inhouse',  label: 'In-house' },
          { key: 'pnl:product-cost:packaging', label: 'Packaging' },
        ],
      },
      // Not a source: lets a non-admin see Data health and review / adjust / sign off Product Cost months (2026-12-06).
      // Its own group, so "Select all" on Product Cost Analysis never grants review by accident.
      {
        key: 'pnl#product-cost-review', label: 'Product Cost review', isGroup: true, children: [
          { key: 'pnl:product-cost:review',   label: 'Review & sign-off' },
        ],
      },
    ],
  },
  {
    key: 'logistics', label: 'Logistics', isGroup: true, children: [
      { key: 'logistics', label: 'Performance Analytics' },
      {
        key: 'logistics:cost', label: 'Cost Analytics', isGroup: true, children: [
          { key: 'logistics:cost:all', label: 'Overview' },
          { key: 'logistics:cost:b2c', label: 'B2C' },
          { key: 'logistics:cost:b2b', label: 'FTL/PTL' },
          { key: 'logistics:cost:tpl', label: '3PL' },
        ],
      },
      { key: 'logistics:courier-alloc', label: 'Courier Allocation' },
    ],
  },
  {
    key: 'inventory', label: 'Inventory', isGroup: true, children: [
      {
        key: 'inventory', label: 'Health & Overview', isGroup: true, children: [
          { key: 'inventory',        label: 'Health & Overview' },
          { key: 'inventory:detail', label: 'Inventory Detail' },
          { key: 'inventory:cost',   label: 'Inventory Cost Detail (COGS)' },
        ],
      },
      { key: 'inventory:sales', label: 'Sales & Allocation' },
      { key: 'inventory:inward', label: 'Inward' },
      { key: 'inventory:demand', label: 'Demand planning' },
      { key: 'inventory:demand:marketing', label: 'Demand planning – Marketing plan' },
    ],
  },
  {
    key: 'customer', label: 'Customer', isGroup: true, children: [
      { key: 'customer',                label: 'Customer Intelligence' },
      { key: 'customer:support',        label: 'Customer Support' },
      { key: 'customer:agent-activity', label: 'Agent Activity' },
    ],
  },
  {
    key: 'documents', label: 'Documents', isGroup: true, children: [
      { key: 'documents',                    label: 'All ledgers & uploads (full access)' },
      { key: 'documents:cogs',               label: 'COGS Ledger' },
      { key: 'documents:logistics-ledger',   label: 'Logistics Bill Ledger' },
      { key: 'documents:logistics-cn',       label: 'Logistics Credit Notes' },
      { key: 'documents:cn-manage',          label: 'Credit notes: manage (masters, edits, rollback)' },
      { key: 'documents:purchase-ledger',    label: 'Purchase Ledger' },
      { key: 'documents:import-orders',      label: 'Import Orders' },
      { key: 'documents:packaging-bom',      label: 'Packaging BOM' },
    ],
  },
  {
    key: 'ask', label: 'NavAI', isGroup: true, children: [
      { key: 'ask',     label: 'NavAI' },
      // Only meaningful together with 'ask': lets NavAI run custom queries (SQL) beyond the pages the person can open.
      { key: 'ask:sql', label: 'NavAI: custom analysis' },
      // Only meaningful together with 'ask': lets the person attach files (images, PDF, Excel/CSV, Word) to a question.
      { key: 'ask:files', label: 'NavAI: file upload' },
      // Only meaningful together with 'ask': NavAI's escalation finder — find a D2C customer's order from a pasted complaint /
      // social post by name (frido-data-connector lib/escalation, switch NAVAI_ESCALATION). Admins have it without the key.
      { key: 'cs:escalation', label: 'NavAI: find a customer from a complaint' },
    ],
  },
  // Admins always have this. Grant it to a non-admin to let them see the Usage Analytics tab
  // (who used which tab/button/filter/export — src/UsageAnalyticsPage.jsx) without making them admin.
  { key: 'usage-analytics', label: 'Usage Analytics' },
]

// ── P&L access (one place for the app, the profile pages and the tests; api/_permissionMap.js and api/product-cost.js
// keep their own copy because they import nothing from src, and a test checks the copies match) ──
export const PNL_CHANNEL_KEYS = ['pnl:all', 'pnl:shopify', 'pnl:ebo', 'pnl:amazon', 'pnl:flipkart', 'pnl:blinkit', 'pnl:cred', 'pnl:firstcry', 'pnl:instamart', 'pnl:zepto', 'pnl:myntra', 'pnl:international', 'pnl:offline']
export const PC_SOURCES = ['overall', 'domestic', 'import', 'inhouse', 'packaging']
export const PC_KEYS = PC_SOURCES.map(s => `pnl:product-cost:${s}`)
// The old single key stands for the four sources that existed when it was replaced — never Packaging (added 2026-12-11),
// so no one holding it gains the new tab.
export const PC_LEGACY_SOURCES = ['overall', 'domestic', 'import', 'inhouse']
export const PC_LEGACY_KEYS = PC_LEGACY_SOURCES.map(s => `pnl:product-cost:${s}`)
// The single key used before the per-source keys. Nobody held it in production (read 4 Dec 2026); if anyone still
// does, it stands for all four sources.
export const PC_LEGACY_KEY = 'pnl:product-cost'
// Review & sign-off on Product Cost (Data health + review actions); same value as api/_permissionMap.js PC_REVIEW_KEY.
export const PC_REVIEW_KEY = 'pnl:product-cost:review'
// Stored keys as the app reads them: the old Product Cost key becomes the four source keys. Nothing else changes; a
// group key such as 'pnl' grants nothing here. null stays null.
export function normalizeTabs(tabs) {
  if (!Array.isArray(tabs) || !tabs.includes(PC_LEGACY_KEY)) return tabs
  return [...new Set([...tabs.filter(k => k !== PC_LEGACY_KEY), ...PC_LEGACY_KEYS])]
}
// Channel-wise P&L: any channel key (null = everything, as for every other page).
export const hasPnlChannelAccess = tabs => !tabs || PNL_CHANNEL_KEYS.some(k => tabs.includes(k))
// Product Cost sources this person may open: admins all of them; anyone else only the sources granted explicitly
// (null tabs and group keys grant none).
export function productCostSources({ isAdmin = false, tabs } = {}) {
  if (isAdmin) return [...PC_SOURCES]
  const t = normalizeTabs(tabs) || []
  return PC_SOURCES.filter(s => t.includes(`pnl:product-cost:${s}`))
}

export function hasPermission(allowedTabs, key) {
  if (!allowedTabs) return true
  return allowedTabs.includes(key)
}

// Returns all leaf permission keys under a node (including the node itself if it's a leaf)
export function getAllLeafKeys(node) {
  if (!node.isGroup) return [node.key]
  return node.children.flatMap(getAllLeafKeys)
}

// Keys that open the Inventory Health tab (App.jsx hasHealth: 'inventory' or 'inventory:detail'). An alert whose nav is Inventory Health
// is keyed to this list (any one grants it), so anyone who can open that page gets it — not to the bare leaf 'inventory'.
export const INVENTORY_HEALTH_KEYS = ['inventory', 'inventory:detail']

// Keys that the group "Select all" / "Remove all" buttons leave alone: they are ticked (or unticked) one by one.
export const BULK_EXCLUDED_KEYS = ['overview:targets']
