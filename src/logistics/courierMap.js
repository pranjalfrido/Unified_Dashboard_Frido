// Courier map: ClickPost account (or courier group) -> brand, display label, service type (Standard or SDD/NDD) and the rule that decided it.
// Owner rules (Dec 2026):
//   SDD/NDD when ANY applies: the account name contains Air, Express, SDD, NDD, Same day, Next day or Hyperlocal;
//   or the courier is ElasticRun, Urban Bolt (UrbanBolt / Urbane Bolt), Skye Air or Blitz. Everything else is Standard.
// "Contains" is read as a whole word (or a SDD/NDD token), so brand names that merely include the letters (Safexpress) stay Standard
// and are flagged as doubtful rather than silently matched. Both the raw account code and its display name are checked.
// Owner decisions (22 Dec 2026): Safexpress (all four accounts) = Standard, it is a brand name, not a service type; account `test` = Standard, shown as
// "Shadowfax (forward · test)" (brand Shadowfax); Shadofax_NDD_Large and Delhivery_HLD = SDD/NDD. Everything else as the rules above.
// Pure functions, no imports: used by the Performance page (desktop + phone), Courier allocation and the unit tests.

export const SDD_NDD = 'sdd_ndd'
export const STANDARD = 'standard'
export const SERVICE_LABEL = { [STANDARD]: 'Standard', [SDD_NDD]: 'SDD/NDD' }
export const SDD_COURIER_BRANDS = ['ElasticRun', 'Urban Bolt', 'Skye Air', 'Blitz']

// brand = one name per courier company; spelling variants merge here
const BRAND_RULES = [
  [/blu?e?\s*dart/, 'Bluedart'],
  [/d[el]*hivery|dlehivery/, 'Delhivery'],
  [/shado?w?\s*fax/, 'Shadowfax'],
  [/sk(y|ye)\s*air|skye/, 'Skye Air'],
  [/elastic\s*run|elasticrun/, 'ElasticRun'],
  [/urban\s*e?\s*bolt/, 'Urban Bolt'],
  [/blitz|grow\s*simplee/, 'Blitz'],  // ClickPost names it "Blitz (Formerly Grow Simplee)"
  [/safe?\s*express/, 'Safexpress'],
  [/shipyaari/, 'Shipyaari'],
  [/ekart/, 'Ekart'],
  [/swift|goswift/, 'Swift'],
  [/shipro?c?ket/, 'Shiprocket'],
  [/wareiq/, 'WareIQ'],
  [/zippee/, 'Zippee'],
  [/self\s*reverse/, 'Self Reverse'],
]
// accounts whose code does not carry the courier name
const BRAND_BY_CODE = { test: 'Shadowfax', 'mobility bd': 'Bluedart' }

const norm = s => String(s == null ? '' : s).toLowerCase().trim()
export function brandOf(name) {
  const n = norm(name)
  if (!n) return 'Unknown'
  if (BRAND_BY_CODE[n]) return BRAND_BY_CODE[n]
  for (const [re, b] of BRAND_RULES) if (re.test(n)) return b
  const raw = String(name).replace(/[_-]+/g, ' ').trim()
  return raw.charAt(0).toUpperCase() + raw.slice(1)
}

// known accounts: code -> display label (same names Courier allocation shows)
export const KNOWN_ACCOUNTS = {
  Bluedart_b2c: 'Bluedart B2C', Bludart_Air: 'Bluedart Air', Bludart__Air_Etail_COD: 'Bluedart Air (COD)', Bluedart_RVP: 'Bluedart Reverse',
  Bluedart: 'Bluedart (old)', Bluedart_b2b_MPS: 'Bluedart B2B MPS', 'mobility bd': 'Bluedart B2B MPS (mobility)', 'Bluedart Heavy RVP': 'Bluedart Heavy Reverse',
  'Delhivery NDD': 'Delhivery NDD (express)', 'DELHIVERY SURFACE TIER 2': 'Delhivery Surface T2', Delhivery: 'Delhivery (heavy, misc)', Delhivery_heavy: 'Delhivery Heavy',
  Delhivery_HLD: 'Delhivery Hyperlocal', 'DELHIVERY EXPRESS TIER 2': 'Delhivery Express T2', 'Delhivery-Reverse': 'Delhivery Reverse',
  'Delhivery Large- Reverse': 'Delhivery Reverse (large)', 'Delhivery Large mOBILITY - Reverse': 'Delhivery Reverse (large mobility)', Delhivery_RVP_Mobility: 'Delhivery Reverse (mobility)',
  test: 'Shadowfax (forward · test)', Shadofax_NDD_Large: 'Shadowfax Large', 'Shadofax Reverse Prime Small': 'Shadowfax Reverse (small)', 'Shadofax Reverse Prime large': 'Shadowfax Reverse (large)',
  'SKYE Air': 'Skye Air', Urbanbolt: 'Urban Bolt', 'Elasticrun_sdd&ndd': 'ElasticRun SDD/NDD', Elasticrun: 'ElasticRun (15 Jun bulk)',
  'Ekart - b2c': 'Ekart B2C', Ekart_SPS: 'Ekart Large', 'Ekart larg SPS': 'Ekart Large (MPS)', Ekart_larg_RVP: 'Ekart Reverse (large)',
  'GoSwift Forward': 'Swift (forward)', Swift_NDD: 'Swift NDD (express)', 'Swift Mobility': 'Swift Mobility', 'GoSwift-Reverse': 'Swift Reverse', swift_revers: 'Swift Reverse (old)',
  'Safexpress Sudhavadi': 'Safexpress Sudhavadi', Safeexpress_heavy: 'Safexpress Heavy', Safeexpress_mobility: 'Safexpress Mobility', Safeexpress_talawade: 'Safexpress Talawade',
  'Shiprocket-Shopify': 'Shiprocket', shiproket_RVP: 'Shiprocket Reverse', Wareiq: 'WareIQ', Zippee: 'Zippee', 'Self Reverse': 'Self-ship return',
  // seen in the 2-year listing (Dec 2026), not in the 12-month list
  'Shipyaari SDD-NDD': 'Shipyaari SDD/NDD', 'DELHIVERY EXPRESS TIER 1': 'Delhivery Express T1', 'MPS Bluedart One box': 'Bluedart MPS (one box)', 'Blitz SDD/NDD': 'Blitz SDD/NDD',
}
export const accountLabel = code => (code == null || code === '' ? '' : (KNOWN_ACCOUNTS[code] || String(code).replace(/[_]+/g, ' ').trim()))

const tokens = s => norm(s).replace(/([a-z])([A-Z])/g, '$1 $2').split(/[^a-z0-9]+/).filter(Boolean)
const NAME_RULES = [
  ['air', 'name has "Air"'], ['express', 'name has "Express"'], ['sdd', 'name has "SDD"'], ['ndd', 'name has "NDD"'], ['hyperlocal', 'name has "Hyperlocal"'],
]
function nameRule(name) {
  const n = norm(name), t = tokens(name), sq = n.replace(/[^a-z]/g, '')
  for (const [w, r] of NAME_RULES) if (t.includes(w)) return r
  if (/same\s*day|sameday/.test(n) || sq.includes('sameday')) return 'name has "Same day"'
  if (/next\s*day|nextday/.test(n) || sq.includes('nextday')) return 'name has "Next day"'
  return null
}
// substring-only hits ("Safexpress" contains "express"): not a rule match, but worth a flag
const substringOnly = name => { const sq = norm(name).replace(/[^a-z]/g, ''); return ['air', 'express', 'ndd', 'sdd'].find(w => sq.includes(w) && !tokens(name).includes(w)) || null }

// owner decisions that win over the name rules (account code, lower case -> [service type, rule text])
const OWNER_DECISIONS = {
  test: [STANDARD, 'owner decision (22 Dec): Standard, Shadowfax forward account'],
  shadofax_ndd_large: [SDD_NDD, 'owner decision (22 Dec): SDD/NDD'],
  delhivery_hld: [SDD_NDD, 'owner decision (22 Dec): SDD/NDD (Delhivery Hyperlocal)'],
}
// full verdict for one account. `alt` = the other spelling (display name for a code, or the courier group) so a hit on either counts.
export function classify(name, alt) {
  const names = [name, alt].filter(x => x != null && x !== '')
  const brand = brandOf(names[0])
  const dec = OWNER_DECISIONS[norm(names[0])]
  if (dec) return { brand, serviceType: dec[0], rule: dec[1], doubtful: false }
  if (brand === 'Safexpress') return { brand, serviceType: STANDARD, rule: 'owner decision (22 Dec): Safexpress is a brand name, not a service type: Standard', doubtful: false }
  if (SDD_COURIER_BRANDS.includes(brand)) return { brand, serviceType: SDD_NDD, rule: `courier is ${brand}`, doubtful: false }
  for (const nm of names) { const r = nameRule(nm); if (r) return { brand, serviceType: SDD_NDD, rule: r, doubtful: false } }
  const sub = names.map(substringOnly).find(Boolean)
  if (sub) return { brand, serviceType: STANDARD, rule: `no rule matched (letters "${sub}" appear only inside a longer word)`, doubtful: true }
  return { brand, serviceType: STANDARD, rule: 'no SDD/NDD rule matched: Standard', doubtful: false }
}
export const serviceTypeOf = (name, alt) => classify(name, KNOWN_ACCOUNTS[name] ? (alt || KNOWN_ACCOUNTS[name]) : alt).serviceType
// accounts the owner has not yet confirmed (the 22 Dec decisions removed test, Safexpress, Shadofax_NDD_Large, Delhivery_HLD)
const DOUBTFUL_CODES = new Set(['Zippee', 'Shiprocket-Shopify', 'Delhivery', 'Self Reverse'])  // left as mapped; not part of the 22 Dec decisions
export function accountInfo(code, alt) {
  const c = classify(code, alt || KNOWN_ACCOUNTS[code])
  return { code, brand: c.brand, label: accountLabel(code), serviceType: c.serviceType, rule: c.rule, doubtful: c.doubtful || DOUBTFUL_CODES.has(code) }
}
export const isSddNdd = (name, alt) => serviceTypeOf(name, alt) === SDD_NDD
export const serviceLabelOf = (name, alt) => SERVICE_LABEL[serviceTypeOf(name, alt)]
// toggle value ('all' | 'Standard' | 'SDD/NDD', old 'Regular' = Standard) -> predicate on an account / courier-group name
export function serviceMatcher(toggle, alt) {
  if (!toggle || toggle === 'all') return () => true
  const want = toggle === 'SDD/NDD' ? SDD_NDD : STANDARD
  return name => serviceTypeOf(name, typeof alt === 'function' ? alt(name) : alt) === want
}
