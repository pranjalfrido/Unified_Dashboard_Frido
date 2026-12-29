// Sales > International, "By state and city": where orders were shipped (Dec 2026). Used by api/_intlSales.js.
//
// Address columns: Shopify shipping_city / shipping_state (filled on almost every order); Amazon City / State (City is
// filled, State almost never). Clean-up, in SQL so every total adds up:
//   key      = lower case, '-', '_', '.' and ',' turned into spaces, spaces collapsed ("Abu-Dhabi" = "abu dhabi").
//   aliases  = (UAE addresses only) spelling variants, short forms and Arabic names → one English name (CITY_ALIAS). A city that is only
//              digits, or just "UAE", counts as not given.
//   region   = the state: US state, UK nation (England, Scotland, Wales, Northern Ireland), UAE emirate. Amazon UAE has no
//              state, so its emirate comes from the city (Al Ain → Abu Dhabi, Kalba → Sharjah …, EMIRATE_OF). Amazon UAE
//              also ships to Oman, Bahrain and Saudi Arabia: a city that is not in the UAE list is 'outside' (Outside UAE).
//              Amazon UK gives counties, not nations, so its region is not given.
// Shopify UAE cities are typed by the buyer and are often a neighbourhood (Deira, Al Nahda): they are kept as typed.

export const CITY_ALIAS = {
  // Abu Dhabi emirate
  abudhabi: 'abu dhabi', 'abu dhabi city': 'abu dhabi', 'abu dabi': 'abu dhabi', 'abu dhabhi': 'abu dhabi', 'abu zabi': 'abu dhabi',
  'أبوظبي': 'abu dhabi', 'ابوظبي': 'abu dhabi', 'أبو ظبي': 'abu dhabi', 'ابو ظبي': 'abu dhabi', 'إمارة أبوظبي': 'abu dhabi',
  alain: 'al ain', 'العين': 'al ain', mussafah: 'musaffah', 'mussafah industrial': 'musaffah',
  // Dubai
  'دبي': 'dubai', 'إمارة دبيّ': 'dubai', 'إمارة دبي': 'dubai', dxb: 'dubai', dubau: 'dubai', dubia: 'dubai', 'dubai city': 'dubai', 'dubai uae': 'dubai', 'dubai / دبي': 'dubai', 'دبى': 'dubai',
  diera: 'deira', burdubai: 'bur dubai', mirdiff: 'mirdif', 'jabal ali': 'jebel ali', jlt: 'jumeirah lake towers', jvc: 'jumeirah village circle',
  'al nadha': 'al nahda', karama: 'al karama', satwa: 'al satwa', 'qusais 1': 'al qusais 1', qusais: 'al qusais', 'al barsha1': 'al barsha 1',
  // Sharjah
  shj: 'sharjah', 'ash shariqah': 'sharjah', shariqah: 'sharjah', sharjha: 'sharjah', 'الشارقة': 'sharjah', 'الشارقه': 'sharjah',
  khorfakkan: 'khor fakkan', 'خورفكان': 'khor fakkan', 'كلباء': 'kalba',
  // Northern emirates
  rak: 'ras al khaimah', 'ras al khaima': 'ras al khaimah', 'ras alkhaimah': 'ras al khaimah', 'رأس الخيمة': 'ras al khaimah', 'راس الخيمة': 'ras al khaimah',
  'عجمان': 'ajman', 'الفجيرة': 'fujairah', 'الفجيره': 'fujairah', 'الفجبرة': 'fujairah', 'الذيد': 'al dhaid', fujeirah: 'fujairah', 'دبا الفجيرة': 'dibba', 'dibba al fujairah': 'dibba',
  uaq: 'umm al quwain', 'umm al qaiwain': 'umm al quwain', 'umm al quwain city': 'umm al quwain', 'أم القيوين': 'umm al quwain', 'ام القيوين': 'umm al quwain',
}
// Not a city.
export const CITY_JUNK = ['uae', 'u a e', 'united arab emirates', 'emirates', 'na', 'n a', 'none']
export const EMIRATES = ['abu dhabi', 'dubai', 'sharjah', 'ajman', 'umm al quwain', 'ras al khaimah', 'fujairah']
// Cities (after aliases) that name their emirate when the order has no state.
export const EMIRATE_OF = {
  ...Object.fromEntries(EMIRATES.map(e => [e, e])),
  'al ain': 'abu dhabi', musaffah: 'abu dhabi', 'al ruwais': 'abu dhabi', ruwais: 'abu dhabi', 'madinat zayed': 'abu dhabi', 'mohammed bin zayed city': 'abu dhabi', 'khalifa city': 'abu dhabi', 'khalifa city a': 'abu dhabi',
  deira: 'dubai', 'bur dubai': 'dubai', 'jebel ali': 'dubai',
  kalba: 'sharjah', 'khor fakkan': 'sharjah', 'al dhaid': 'sharjah',
  dibba: 'fujairah',
}
export const UK_NATIONS = ['england', 'scotland', 'wales', 'northern ireland']

const lit = s => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
const pairs = obj => Object.entries(obj).map(([k, v]) => `STRUCT(${lit(k)} AS k, ${lit(v)} AS v)`).join(', ')
const KEY = col => `NULLIF(TRIM(REGEXP_REPLACE(REGEXP_REPLACE(LOWER(IFNULL(${col}, '')), r'[-_.,]', ' '), r'\\s+', ' ')), '')`

// Appended to intlBaseSQL() (it continues its WITH list). One row per country × region × city, both periods.
export function placesSQL() {
  return `, alias AS (SELECT * FROM UNNEST([${pairs(CITY_ALIAS)}])),
  emir AS (SELECT * FROM UNNEST([${pairs(EMIRATE_OF)}])),
  pk AS (SELECT p, platform, country, store, oid, ex_inr, ${KEY('city_raw')} AS ck, ${KEY('state_raw')} AS sk FROM l WHERE p IS NOT NULL AND NOT cxl),
  pa AS (
    SELECT pk.* EXCEPT (ck, sk),
      CASE WHEN COALESCE(a.v, pk.ck) IN (${CITY_JUNK.map(lit).join(', ')}) OR REGEXP_CONTAINS(COALESCE(a.v, pk.ck), r'^[0-9 ]+$') THEN NULL ELSE COALESCE(a.v, pk.ck) END AS city,
      COALESCE(b.v, pk.sk) AS st
    FROM pk LEFT JOIN alias a ON pk.country = 'UAE' AND a.k = pk.ck LEFT JOIN alias b ON pk.country = 'UAE' AND b.k = pk.sk
  ),
  pr AS (
    SELECT pa.*, CASE country
        WHEN 'UAE' THEN COALESCE(IF(st IN (${EMIRATES.map(lit).join(', ')}), st, NULL), e.v, IF(platform = 'Amazon' AND city IS NOT NULL, 'outside', NULL))
        WHEN 'UK' THEN IF(st IN (${UK_NATIONS.map(lit).join(', ')}), st, NULL)
        ELSE st END AS region
    FROM pa LEFT JOIN emir e ON pa.country = 'UAE' AND e.k = pa.city
  )
  SELECT country, region, city,
    SUM(IF(p = 'cur', ex_inr, 0)) AS ex, COUNT(DISTINCT IF(p = 'cur', CONCAT(store, oid), NULL)) AS orders,
    SUM(IF(p = 'prev', ex_inr, 0)) AS prev_ex, COUNT(DISTINCT IF(p = 'prev', CONCAT(store, oid), NULL)) AS prev_orders
  FROM pr GROUP BY 1, 2, 3 HAVING orders > 0 OR prev_orders > 0 ORDER BY ex DESC, prev_ex DESC LIMIT 5000`
}

// "ras al khaimah" → "Ras Al Khaimah"; Arabic and other scripts are left as they are.
export const titleCase = s => String(s || '').replace(/(^|[\s(/])([a-z])/g, (_, a, b) => a + b.toUpperCase())
const nf = v => (v == null ? 0 : typeof v === 'object' && 'value' in v ? Number(v.value) : Number(v)) || 0
export function shapePlaces(rows) {
  return (rows || []).map(x => ({
    country: x.country, region: x.region || null, city: x.city || null,
    ex: nf(x.ex), orders: nf(x.orders), prevEx: nf(x.prev_ex), prevOrders: nf(x.prev_orders),
  }))
}
