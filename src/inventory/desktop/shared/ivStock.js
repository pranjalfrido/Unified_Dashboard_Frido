// Per-SKU × location stock from the Health feed (the page's own `inv.data`, already loaded: no new call). Used by Sales & allocation
// ("had stock at the nearest warehouse"). Returns Map<sku, Map<location, { rtd, raw, blocked, total }>>, Regular + Live stock as the feed has it.
export function buildSkuLocationStock(invData) {
  const m = new Map()
  for (const s of invData?.skus || []) {
    const per = new Map()
    for (const l of s.locations || []) {
      per.set(l.location, { rtd: l.rtdInvt || 0, raw: l.rawInvt || 0, blocked: l.rawBlockedInvt || 0, total: l.totalInvt || 0 })
    }
    m.set(s.sku, per)
  }
  return m
}
