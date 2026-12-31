import { createContext, useContext, useEffect, useState } from 'react'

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

// Positions a dropdown flyout (fixed, below its trigger button) clear of the viewport's right edge;
// re-tracks the trigger on ancestor scroll (e.g. inside the Filters drawer's own scrolling body).
export function useFlyoutPosition(open, triggerRef, flyoutWidth) {
  const [pos, setPos] = useState(null)
  useEffect(() => {
    if (!open || !triggerRef.current) { setPos(null); return }
    const EDGE_MARGIN = 12
    const update = () => {
      const r = triggerRef.current.getBoundingClientRect()
      const w = flyoutWidth || r.width
      const left = Math.min(r.left, window.innerWidth - w - EDGE_MARGIN)
      setPos({ top: r.bottom + 4, left: Math.max(EDGE_MARGIN, left), width: r.width })
    }
    update()
    window.addEventListener('scroll', update, true)
    window.addEventListener('resize', update)
    return () => { window.removeEventListener('scroll', update, true); window.removeEventListener('resize', update) }
  }, [open, triggerRef, flyoutWidth])
  return pos
}
