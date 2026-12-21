// Ordering shared by MobileRankedList and FullScreenList. dir 'desc' = highest first (the default
// everywhere); 'asc' = lowest first. Rows without a value always go last. Bars use |value| so a
// negative margin still gets a bar of its size.
export function rankItems(items, value, dir = 'desc') {
  const sign = dir === 'asc' ? -1 : 1
  return [...items].sort((a, b) => {
    const va = value(a), vb = value(b)
    if (va == null && vb == null) return 0
    if (va == null) return 1
    if (vb == null) return -1
    return sign * (vb - va)
  })
}
export const barMax = (rows, value) => Math.max(...rows.map(it => Math.abs(value(it) || 0)), 0) || 1
export const barPctOf = (it, value, max) => (Math.abs(value(it) || 0) / max) * 100

// N2 (parity round): a sort chip whose value is "—" on every row is hidden (desktop hides an all-dash column). The active
// sort always stays. `isDash` is the display text check; the chip stays when at least one row has a real value.
export const isDashText = t => t == null || /^[\s—–-]*$/.test(String(t))
export const liveSorts = (items, sorts, keepKey) => (items?.length ? sorts.filter(s => s.key === keepKey || items.some(it => !isDashText(s.format ? s.format(it) : s.value(it)))) : sorts)
