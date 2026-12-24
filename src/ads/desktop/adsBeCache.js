// Overall breakeven (hidden P&L pass) result, kept per date range + filter: in memory, in sessionStorage (first lookup after
// memory) and in localStorage for 6 hours, so tab switches, range round-trips and repeat visits show the breakeven at once.
const SS = 'ads-be-v1:'
const LS = 'ads-be-ls-v1:'
const TTL_MS = 6 * 3600 * 1000
const mem = new Map()
export function readAdsBe(key) {
  if (!key) return null
  if (mem.has(key)) return mem.get(key)
  try {
    const v = sessionStorage.getItem(SS + key)
    if (v) { const o = JSON.parse(v); mem.set(key, o); return o }
  } catch { /* private mode / bad JSON */ }
  try {
    const v = localStorage.getItem(LS + key)
    if (v) {
      const e = JSON.parse(v)
      if (e && e.value && Date.now() - e.t < TTL_MS) { mem.set(key, e.value); return e.value }
      localStorage.removeItem(LS + key)
    }
  } catch { /* private mode / bad JSON */ }
  return null
}
export function writeAdsBe(key, value) {
  if (!key || !value) return
  mem.set(key, value)
  try { sessionStorage.setItem(SS + key, JSON.stringify(value)) } catch { /* quota */ }
  try { localStorage.setItem(LS + key, JSON.stringify({ t: Date.now(), value })) } catch { /* quota */ }
}
