// Pages publish the actions they computed from the data they already loaded; the Overview "Top actions" reads them, so a page that
// the Overview itself does not load (P&L, Ads, ...) can still reach the top-5 once it has been opened in this session.
// Memory only (lost on reload): nothing is stored, nothing is fetched. Each entry carries the page's date range so the card can say what it was computed on.
const store = new Map()
const subs = new Set()
let version = 0

export function publishActions(pageKey, actions, meta = {}) {
  store.set(pageKey, { actions: actions || [], at: Date.now(), ...meta })
  version++
  subs.forEach(f => f())
}
export function clearActions(pageKey) { if (store.delete(pageKey)) { version++; subs.forEach(f => f()) } }
export const publishedActions = () => [...store.entries()].flatMap(([key, v]) => (v.actions || []).map(a => ({ ...a, _from: key, _range: v.range || '' })))
export const subscribeActions = f => { subs.add(f); return () => subs.delete(f) }
export const actionsVersion = () => version
