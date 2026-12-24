// What App's phone header normally adds for a page that draws its own header (Courier allocation): Notifications and, for admins,
// "Live users". App publishes them while such a page is open; the page reads them and puts them in its own ⋯ menu.
import { useSyncExternalStore } from 'react'

let current = null
const subs = new Set()
export const publishPhoneHeaderExtras = v => { current = v; subs.forEach(f => f()) }
export const usePhoneHeaderExtras = () => useSyncExternalStore(cb => { subs.add(cb); return () => { subs.delete(cb) } }, () => current)
