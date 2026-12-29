// Sales › International store tab on phones ('' = Overall, 'Shopify', 'Amazon'). The phone header (App.jsx Topnav) shows the
// tabs and the page (IntlMobile) reads them, so the choice lives here, outside both.
import { useSyncExternalStore } from 'react'

let platform = ''
const subs = new Set()
export const INTL_SUB_TABS = [{ id: 'overall', label: 'Overall', pf: '' }, { id: 'shopify', label: 'Shopify', pf: 'Shopify' }, { id: 'amazon', label: 'Amazon', pf: 'Amazon' }]
export const getIntlPlatform = () => platform
export function setIntlPlatform(pf) {
  const v = pf === 'Shopify' || pf === 'Amazon' ? pf : ''
  if (v === platform) return
  platform = v
  subs.forEach(f => f())
}
export const intlSubId = pf => INTL_SUB_TABS.find(t => t.pf === pf)?.id || 'overall'
export const setIntlSub = id => setIntlPlatform(INTL_SUB_TABS.find(t => t.id === id)?.pf || '')
const subscribe = cb => { subs.add(cb); return () => subs.delete(cb) }
export function useIntlPlatform() {
  return useSyncExternalStore(subscribe, getIntlPlatform, getIntlPlatform)
}
