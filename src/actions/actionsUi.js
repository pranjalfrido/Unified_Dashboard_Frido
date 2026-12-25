import { useSyncExternalStore } from 'react'

// Open / closed state of the Actions panel (laptop side panel, phone bottom sheet) and what the header button shows.
// The button / chip and the panel are rendered in different places (the bell slot, the phone header strip, the app shell), so they share this tiny store.
// `n` / `serious` are written by ActionsPanelHost (it owns the list); `focus` = an action id the panel scrolls to and opens when it appears.
let st = { open: false, n: 0, serious: false, focus: null }
const subs = new Set()
export const getActionsUi = () => st
export function setActionsUi(patch) {
  const next = { ...st, ...patch }
  if (Object.keys(patch).every(k => next[k] === st[k])) return
  st = next
  subs.forEach(f => f())
}
export const openActions = focus => setActionsUi({ open: true, focus: focus || null })
export const closeActions = () => setActionsUi({ open: false, focus: null })
export const toggleActions = () => setActionsUi({ open: !st.open, focus: null })
export const subscribeActionsUi = f => { subs.add(f); return () => subs.delete(f) }
export const useActionsUi = () => useSyncExternalStore(subscribeActionsUi, getActionsUi)
