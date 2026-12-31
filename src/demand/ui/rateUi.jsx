/* eslint-disable react-refresh/only-export-components */
// r15: shared bits of the rate cards (phone product page + laptop panel): Best window line, "7d 520 · 15d 455 · 30d 391", custom rate input with reset.
import { dateShort, n1, BestWindowSwitch } from './kit.jsx'
import { bestAll, bestWindowOf } from '../rateChoice.js'

const rng = w => (w?.start && w?.end ? `${dateShort(w.start)}–${dateShort(w.end)}` : null)
const nr = v => Math.round(Number(v) || 0).toLocaleString('en-IN')
// "Best 30-day: 391/day · 11 Aug–9 Sep"
export function bestHeadline(entry, choice) {
  const w = bestWindowOf(entry, choice.window, choice.excludeSale)
  if (!w) return null
  return `Best ${choice.window}-day: ${nr(w.rate)}/day${rng(w) ? ` · ${rng(w)}` : ''}`
}
// "7d 520 · 15d 455 · 30d 391"
export const bestAllText = (entry, excludeSale) => bestAll(entry, excludeSale).map(w => `${w.window}d ${w.rate == null ? '–' : nr(w.rate)}`).join(' · ')

// Small text under the Best value: window dates, est. label, all three windows. `entry` = SKU or product payload entry.
export function BestSub({ entry, choice, est = false, testid = 'best-sub' }) {
  const w = bestWindowOf(entry, choice.window, choice.excludeSale)
  return (
    <div data-testid={testid}>
      {w ? <div data-testid="best-window">{`${choice.window}-day · ${rng(w) || '–'}`}{choice.excludeSale ? ' · no sale days' : ''}</div> : <div>window not in data</div>}
      {est && <div data-testid="best-est">est. from product</div>}
      <div className="dp-mut" data-testid="best-all" style={{ fontSize: 10.5 }}>{bestAllText(entry, choice.excludeSale)}</div>
    </div>
  )
}
export function BestHead({ d, label = 'Best' }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', margin: '6px 0' }}>
      <span style={{ fontSize: 12, fontWeight: 600 }}>{label} window</span><BestWindowSwitch d={d} />
    </div>
  )
}

// Custom (your rate) input. scope 'product' (spread over the SKUs by their sales share) or 'sku' (that SKU only). Updates the whole plan on every keystroke.
export function CustomRate({ d, scope, id, shown, testid = 'custom-rate' }) {
  const cur = d.rateChoice?.custom?.[scope]?.[id]
  const active = cur != null
  const set = v => d.setRateChoice && d.setRateChoice(p => {
    const custom = { product: { ...p.custom.product }, sku: { ...p.custom.sku } }
    if (v === '' || v == null || !Number.isFinite(Number(v))) delete custom[scope][id]; else custom[scope][id] = Math.max(0, Number(v))
    return { ...p, custom }
  })
  return (
    <div data-testid={testid} style={{ display: 'grid', gap: 3 }}>
      <input className="dp-in" type="number" min="0" step="0.1" inputMode="decimal" aria-label={scope === 'product' ? 'Custom average sale per day, product' : 'Custom average sale per day, SKU'} placeholder={n1(shown)}
        value={active ? cur : ''} onChange={e => set(e.target.value)} onClick={e => e.stopPropagation()} style={{ width: '100%', minHeight: 32 }} />
      {active ? <span style={{ fontSize: 10.5 }}><b>Custom (your rate)</b> · <button type="button" className="dp-link" data-testid="custom-reset" onClick={e => { e.stopPropagation(); set(null) }}>reset</button></span>
        : <span className="dp-mut" style={{ fontSize: 10.5 }}>type units/day{scope === 'product' ? ', spread by sales share' : ''}</span>}
    </div>
  )
}
