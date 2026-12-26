// One channel list for the whole connector (24 Dec 2026). Before this, seven files each kept their own list, so a channel
// the Sales page added (Nykaa, Scapia, Dec 2026) was missing from the fast lane's totals: "15th dec sales" said ₹1.85 Cr in
// the fast lane and ₹1.86 Cr elsewhere. Every total ("all channels") also counts any channel the data has that is not listed
// here (scopeOfDataKey gives it its own id), so a new channel can never silently drop out of a total again.
//   id      = the scope id used everywhere (fast lane, intent, grid, P&L words)
//   data    = the Channel value in the sales data / the key in the dashboard files (chMap, dailyArr)
//   words   = how people name it in a question
//   orders  = the page shows real customer orders (false: units count as orders there, e.g. Amazon VC, quick commerce)
export const CHANNEL_DEFS = [
  { id: 'd2c', label: 'D2C', data: ['Shopify'], words: /\bd2c\b|\bwebsite\b|\bshopify\b|\bmyfrido\b|\bown site\b/, orders: true },
  { id: 'amazon', label: 'Amazon', data: ['Amazon'], words: /\bamazon\b|\bamz\b/, orders: false },
  { id: 'flipkart', label: 'Flipkart', data: ['Flipkart'], words: /\bflipkart\b|\bfk\b/, orders: true },
  { id: 'myntra', label: 'Myntra', data: ['Myntra'], words: /\bmyntra\b/, orders: true },
  { id: 'blinkit', label: 'Blinkit', data: ['Blinkit'], words: /\bblinkit\b/, orders: false },
  { id: 'zepto', label: 'Zepto', data: ['Zepto'], words: /\bzepto\b/, orders: false },
  { id: 'instamart', label: 'Instamart', data: ['Instamart'], words: /\binstamart\b/, orders: false },
  { id: 'ebo', label: 'EBO', data: ['EBO', 'Retail'], words: /\bebo\b|\bexperience stores?\b|\bretail\b/, orders: true },
  { id: 'cred', label: 'CRED', data: ['CRED'], words: /\bcred\b/, orders: true },
  { id: 'firstcry', label: 'Firstcry', data: ['Firstcry'], words: /\bfirstcry\b/, orders: true },
  { id: 'nykaa', label: 'Nykaa', data: ['Nykaa'], words: /\bnykaa\b/, orders: true },
  { id: 'scapia', label: 'Scapia', data: ['Scapia'], words: /\bscapia\b/, orders: true },
  { id: 'offline', label: 'Offline', data: ['offline_sales'], words: /\boffline\b/, orders: true },
  { id: 'international', label: 'International', data: ['International'], words: /\binternational\b/, orders: true },
];
export const CHANNEL_IDS = CHANNEL_DEFS.map(c => c.id);
export const CHANNEL_LABEL = { all: 'all channels', ...Object.fromEntries(CHANNEL_DEFS.map(c => [c.id, c.label])) };
export const CHANNEL_WORDS = CHANNEL_DEFS.map(c => [c.id, c.words]);
export const ORDER_SCOPES = new Set(CHANNEL_DEFS.filter(c => c.orders).map(c => c.id));
const BY_DATA = new Map(CHANNEL_DEFS.flatMap(c => c.data.map(d => [d, c.id])));
// a data key / Channel value → scope id; an unknown channel gets its own id (lower-case), so it still counts in "all"
export const scopeOfDataKey = k => BY_DATA.get(k) || String(k || 'other').toLowerCase().replace(/[^a-z0-9]+/g, '_');
export const channelLabel = id => CHANNEL_LABEL[id] || String(id || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
// the channel keys of a dailyArr row ({ date, Shopify, Shopify_net, Shopify_o, Shopify_u, Nykaa, … })
export const dailyChannelKeys = row => Object.keys(row || {}).filter(k => k !== 'date' && !/_(?:net|o|u)$/.test(k) && typeof row[k] !== 'object');
// a regex of every channel word, for "did the person name a channel?"
export const CHANNEL_SAID = new RegExp(`${CHANNEL_DEFS.map(c => c.words.source).join('|')}|\\b(?:mobility|all channels|overall|quick commerce|qc)\\b`, 'i');
