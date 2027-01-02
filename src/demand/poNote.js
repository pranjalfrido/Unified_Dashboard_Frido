// r25: product-level PO notes for the product drawer / page. One line per kind, listing the variants that have them:
//   "PO lines left out on 2 variants: FR-X-B1 (2), FR-X-G1 (1) - see buyer export"   (any variant with a left-out line, chip or not)
//   "PO qty converted from cartons: 3 lines (FR-X-B1 2, FR-X-G1 1)"
// rows = the product's plan rows. label(row) gives the short variant name (default: the SKU code).
export function poNotes(rows, label = r => r.sku) {
  const list = (rows || []).filter(r => !r.notForSale || (rows || []).length === 1)
  const left = list.filter(r => r.poLeftOut && (r.poLeftOutN || 0) > 0).map(r => ({ sku: r.sku, name: label(r), n: r.poLeftOutN }))
  const conv = list.filter(r => (r.poConverted || 0) > 0).map(r => ({ sku: r.sku, name: label(r), n: r.poConverted }))
  const sum = a => a.reduce((x, y) => x + y.n, 0)
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`
  return {
    left, conv,
    leftN: sum(left), convN: sum(conv),
    leftText: left.length ? `PO lines left out on ${plural(left.length, 'variant')}: ${left.map(x => `${x.name} (${x.n})`).join(', ')} — see buyer export` : '',
    convText: conv.length ? `PO qty converted from cartons: ${plural(sum(conv), 'line')}${conv.length > 1 ? ` (${conv.map(x => `${x.name} ${x.n}`).join(', ')})` : ''}` : '',
  }
}

// r26: one short line per PO line in "Why order": "PO …031 · 3,250 cartons × 120 — left out (implausible)". full = the long reading (for the tooltip).
export function poLineShort(l, reasonWord = 'implausible') {
  const n = v => Number(v).toLocaleString('en-IN')
  const code = String(l.po || '').slice(-3)
  const qty = l.cartons ? `${n(l.cartons)} cartons × ${l.pack || '?'}` : (l.pieces != null ? `${n(l.pieces)} pcs` : (l.typed != null ? `${n(l.typed)} typed` : ''))
  return `PO …${code}${qty ? ` · ${qty}` : ''} — ${l.counted ? 'counted' : `left out (${reasonWord})`}`
}
