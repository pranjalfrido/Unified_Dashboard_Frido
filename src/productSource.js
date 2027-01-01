// ONE Product source mapping for the whole app (Inventory tabs, Demand planning, the sales-allocation API and its cache script).
// Source = the SKU master's Product_Source (sharepoint_to_gcp.Frido_Item_Master__frido_item_sku_master): Import / Domestic / In-house.
// A SKU whose Product_Source is blank or anything else is "Not mapped": it is only ever visible under All (never under Import / Domestic / In-house).
export const SOURCES = ['All', 'Import', 'Domestic', 'In-house']      // the filter's choices (All first)
export const SOURCE_VALUES = ['Import', 'Domestic', 'In-house']         // the real sources
export const NOT_MAPPED = 'Not mapped'
export const SOURCE_PARAM = 'src'                                       // URL: ?src=import | domestic | in-house (All = no param)
export const SOURCE_KEY = 'productSource'                               // filter key inside the Inventory filter objects (array of 0 or 1 value)

const SLUG = { all: 'All', import: 'Import', domestic: 'Domestic', 'in-house': 'In-house', inhouse: 'In-house' }
export const parseSource = v => SLUG[String(v ?? '').trim().toLowerCase()] || 'All'

// Raw Product_Source text -> 'Import' | 'Domestic' | 'In-house' | null (null = Not mapped). Case and the hyphen do not matter; anything else is Not mapped.
export function normalizeSource(raw) {
  const s = SLUG[String(raw ?? '').trim().toLowerCase()]
  return s && s !== 'All' ? s : null
}
export const sourceLabelOf = raw => normalizeSource(raw) || NOT_MAPPED

// Does a SKU with this raw Product_Source belong to the selected source? Not mapped SKUs match only 'All'.
export const matchesSource = (raw, selected) => !selected || selected === 'All' || normalizeSource(raw) === selected

// Filter-object helpers: the Inventory filter objects hold { productSource: ['Import'] } (or nothing for All).
export const sourceOfFilters = f => parseSource(f?.[SOURCE_KEY]?.[0])
export const withSource = (f, source) => {
  const n = { ...(f || {}) }
  if (!source || source === 'All') delete n[SOURCE_KEY]; else n[SOURCE_KEY] = [source]
  return n
}

// { All, Import, Domestic, 'In-house', 'Not mapped' } counts for any list; All = Import + Domestic + In-house + Not mapped always holds.
export function countBySource(rows, rawOf = r => r?.productSource) {
  const c = { All: 0, Import: 0, Domestic: 0, 'In-house': 0, [NOT_MAPPED]: 0 }
  for (const r of rows || []) { c.All++; c[sourceLabelOf(rawOf(r))]++ }
  return c
}

export const readSourceFromUrl = (search = typeof window !== 'undefined' ? window.location.search : '') => parseSource(new URLSearchParams(search).get(SOURCE_PARAM))
export function writeSourceToUrl(source) {
  if (typeof window === 'undefined') return
  try {
    const u = new URL(window.location.href)
    if (!source || source === 'All') u.searchParams.delete(SOURCE_PARAM); else u.searchParams.set(SOURCE_PARAM, source.toLowerCase())
    window.history.replaceState(window.history.state, '', u)
  } catch { /* no history API */ }
}
