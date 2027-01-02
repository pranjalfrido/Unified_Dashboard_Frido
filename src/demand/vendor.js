// r26: the vendor shown in the drawer / product page is the last REAL vendor: never a return, internal or own-facility name (VADGAON_RETURN, Vadgaon_Mobility, Frido_Sudhawadi, ...).
const INTERNAL = /RETURN|INTERNAL|^FRIDO[_\s-]|^MYFRIDO|VADGAON|SUDHAWADI|_DS$|^WAREIQ|HEXALOG|ZIPPEE|LOSUNG|^AMAZON_FBA|FINISHED_GOODS|^BLR_STORE|^GGN_STORE|STORE_EBO|^CHAKAN$|^TALAWADE$|ARCATRON|^BEYOND|^AAJ/i
export const isInternalVendor = v => { const s = String(v ?? '').trim(); return !s || INTERNAL.test(s) }
// skus = plan rows / payload SKUs of one product (primary first). Looks at each SKU's own vendor, then its PO lines newest first.
export function lastRealVendor(skus) {
  for (const s of skus || []) if (s && !isInternalVendor(s.vendor)) return String(s.vendor).trim()
  const lines = []
  for (const s of skus || []) for (const l of s?.poAssumedLines || []) lines.push(l)
  for (const s of skus || []) for (const l of s?.openPoLines || []) lines.push(l)
  lines.sort((a, b) => String(b.created || b.eta || '').localeCompare(String(a.created || a.eta || '')))
  const hit = lines.find(l => !isInternalVendor(l.vendor))
  return hit ? String(hit.vendor).trim() : null
}
