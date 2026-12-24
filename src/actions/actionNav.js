// Deep link from an action card: open the page (via App's goTo) and leave the filters for the page to pick up.
// App registers its router once; a page that supports filters from a card calls takeActionFilters(pageKey) when it mounts or when
// `useActionFilters` fires. A page that does not read them still opens on the right tab.
let go = null
let pending = null
const subs = new Set()
export const registerActionRouter = fn => { go = fn }
export function navigateAction(nav, filters) {
  if (!nav?.page || !go) return false
  pending = filters && Object.keys(filters).length ? { page: nav.page, sub: nav.sub || null, filters, at: Date.now() } : null
  go(nav.page, nav.sub, nav.sub2, true)
  subs.forEach(f => f())
  return true
}
// Filters waiting for `page` (and optionally `sub`); read once, then cleared.
export function takeActionFilters(page, sub) {
  if (!pending || pending.page !== page || (sub && pending.sub && pending.sub !== sub)) return null
  const f = pending.filters
  pending = null
  return f
}
export const peekActionFilters = page => (pending && pending.page === page ? pending.filters : null)
export const subscribeActionNav = f => { subs.add(f); return () => subs.delete(f) }
