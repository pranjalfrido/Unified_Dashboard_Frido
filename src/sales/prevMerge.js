// The previous period as the action rules need it: the fast summary (headline totals) plus the detail phase (each channel's own rows, region / tier / SKU revenue).
// One place for the merge so the Sales page (laptop and phone) and the Overview build the same prevState, and so the same action ids.
export function mergePrevDetail(prevFast, prevDet) {
  if (!(prevFast?.prev && prevDet?.prev)) return prevFast
  const d = prevDet.prev
  return { ...prevFast, prev: { ...prevFast.prev, regionRows: d.regionRows, tierRows: d.tierRows, skuRev: d.skuRev,
    ch: Object.fromEntries(Object.entries(prevFast.prev.ch || {}).map(([k, v]) => { const dv = d.ch?.[k]; return [k, v && dv ? { ...v, regionRows: dv.regionRows, tierRows: dv.tierRows, skuRev: dv.skuRev, ...(dv.off ? { off: { ...(v.off || {}), ...dv.off } } : {}) } : v] })) } }
}
