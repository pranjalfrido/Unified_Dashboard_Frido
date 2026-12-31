import { useSyncExternalStore } from 'react'
// The Target plan page publishes its month list / selection / export here so the app's standard desktop header (DesktopHeaderV2) can show
// them in the normal date-picker slot. One value at a time; null when the page is not open.
let state = null
const subs = new Set()
export const setPlanHeader = s => { state = s; subs.forEach(f => f()) }
export const usePlanHeader = () => useSyncExternalStore(cb => { subs.add(cb); return () => subs.delete(cb) }, () => state)
