import { createContext, useContext } from 'react'

// Shared bits of the Filters drawer (src/shell/FilterDrawer.jsx): where the chips go, whether dropdowns expand inline, and the chip builder.
export const ChipSlotCtx = createContext(null)
export const InlineFlyoutCtx = createContext(false)
export const useInlineFlyout = () => useContext(InlineFlyoutCtx)

// One chip per value up to 3, then a single "Label: n selected" chip. values: array of strings; onSet(next) writes the remaining values.
export function chipsFor(label, values, onSet, key = label) {
  const v = (values || []).filter(x => x !== '' && x != null)
  if (!v.length) return []
  if (v.length <= 3) return v.map(x => ({ key: `${key}:${x}`, label: `${label}: ${x}`, onRemove: () => onSet(v.filter(y => y !== x)) }))
  return [{ key: `${key}:*`, label: `${label}: ${v.length} selected`, onRemove: () => onSet([]) }]
}

