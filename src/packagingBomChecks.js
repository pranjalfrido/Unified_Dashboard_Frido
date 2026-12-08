// Packaging BOM safety checks (2026-12-08, Suraj): plain functions shared by src/PackagingBomPage.jsx and its tests.

const STOP = new Set(['the', 'of', 'for', 'and', 'a', 'an', 'pkg', 'frido', 'with', 'x'])
// Words and numbers apart ("5x10" → 5, 10; "10.5×28.5" → 10.5, 28.5), so sizes can be compared.
const tokens = s => new Set((String(s || '').toLowerCase().match(/[a-z]+|\d+(?:\.\d+)?/g) || []).filter(w => !STOP.has(w)))
const numbers = set => [...set].filter(w => /^\d/.test(w)).sort().join(' ')
const flat = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '')
const skuKey = s => String(s || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '')

// Master SKUs whose name looks like the one being created: the same name ignoring spaces / case / symbols, or at least
// 60% of the words shared (a same type adds a little). Stops a second code being made for a box that already exists.
// Two names that both carry sizes are only similar when the sizes are the same (Polybag 5x10 is not Polybag 10.5x28.5).
export function similarPackaging(master, type, name, limit = 5) {
  const t = tokens(name), f = flat(name), tn = numbers(t)
  if (!t.size) return []
  const ty = String(type || '').trim().toLowerCase()
  return master
    .map(s => {
      const u = tokens(s.packaging_name)
      if (f && flat(s.packaging_name) === f) return { s, score: 1 }
      const un = numbers(u)
      if (tn && un && tn !== un) return { s, score: 0 }
      let both = 0
      t.forEach(w => { if (u.has(w)) both++ })
      const jac = both / (t.size + u.size - both || 1)
      const sameType = ty && String(s.packaging_type || '').trim().toLowerCase() === ty
      return { s, score: jac + (sameType ? 0.1 : 0) }
    })
    .filter(x => x.score >= 0.6)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(x => x.s)
}

// BOM codes that are not in the master: `missing` = in neither the SharePoint master nor the page-added list (a code
// changed or removed in the sheet); `pageOnly` = added on this page, not in the SharePoint master yet (₹0 in Product
// Cost). Each with the products (sub-categories) and number of product codes using it. Matched by SKU key, the way
// Product Cost matches.
export function bomMasterGaps(bom, sheetSkus, pageSkus, subOfCode) {
  const sheet = new Set(sheetSkus.map(s => skuKey(s.packaging_sku)))
  const page = new Map(pageSkus.map(s => [skuKey(s.packaging_sku), s]))
  const by = new Map()
  for (const r of bom) {
    const k = skuKey(r.packaging_sku)
    if (sheet.has(k)) continue
    const e = by.get(k) || { packaging_sku: r.packaging_sku, kind: page.has(k) ? 'pageOnly' : 'missing', added: page.get(k) || null, codes: new Set(), products: new Set() }
    e.codes.add(r.product_code)
    const sub = subOfCode.get(r.product_code) || r.sub_category_at_save
    if (sub) e.products.add(sub)
    by.set(k, e)
  }
  // Page-added SKUs not used in any BOM yet still need to reach the master (or be ignored), so list them too.
  for (const [k, s] of page) if (!sheet.has(k) && !by.has(k)) by.set(k, { packaging_sku: s.packaging_sku, kind: 'pageOnly', added: s, codes: new Set(), products: new Set() })
  const out = [...by.values()].map(e => ({ ...e, codes: e.codes.size, products: [...e.products].sort() }))
  return { missing: out.filter(e => e.kind === 'missing'), pageOnly: out.filter(e => e.kind === 'pageOnly') }
}
