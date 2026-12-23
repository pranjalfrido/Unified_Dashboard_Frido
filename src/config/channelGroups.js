// Channel groups: the one place that says which group each sales channel belongs to. Keyed by the channel's internal key
// (chMap keys: 'Shopify', 'offline_sales', ...), never by its display name. Order here is the default display order;
// tables sort groups by value. A channel not listed falls into a visible "Other" group with a console warning, never dropped.
export const CHANNEL_GROUPS = [
  { id: 'd2c', label: 'D2C', members: ['Shopify'] },
  { id: 'ebo', label: 'EBO', members: ['EBO'] },
  { id: 'offline', label: 'Offline Sales', members: ['offline_sales'] },
  { id: 'marketplace', label: 'Marketplace', members: ['Amazon', 'Myntra', 'Blinkit', 'Flipkart', 'Zepto', 'Instamart', 'Firstcry', 'CRED', 'Nykaa', 'Scapia'] },
  { id: 'international', label: 'International', members: ['International'] },
]

export const OTHER_GROUP = { id: 'other', label: 'Other', members: [] }

const warned = new Set()
// The group object for a channel key; unknown keys get OTHER_GROUP and one console warning per key.
export function getChannelGroup(channelKey) {
  const g = CHANNEL_GROUPS.find(x => x.members.includes(channelKey))
  if (g) return g
  if (!warned.has(channelKey)) {
    warned.add(channelKey)
    console.warn(`[channelGroups] channel "${channelKey}" is not in src/config/channelGroups.js; showing it under "Other".`)
  }
  return OTHER_GROUP
}
