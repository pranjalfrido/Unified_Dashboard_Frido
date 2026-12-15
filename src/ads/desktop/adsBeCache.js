// Overall breakeven (hidden P&L pass) result, kept per date range for the session: in memory and in sessionStorage
// (same pattern as cogs-monthly), so tab switches, range round-trips and repeat visits show the breakeven at once.
const SS = 'ads-be-v1:'
const mem = new Map()
export function readAdsBe(key) {
  if (!key) return null
  if (mem.has(key)) return mem.get(key)
  try {
    const v = sessionStorage.getItem(SS + key)
    if (v) { const o = JSON.parse(v); mem.set(key, o); return o }
  } catch { /* private mode / bad JSON */ }
  return null
}
export function writeAdsBe(key, value) {
  if (!key || !value) return
  mem.set(key, value)
  try { sessionStorage.setItem(SS + key, JSON.stringify(value)) } catch { /* quota */ }
}
