import { SERIES as P } from '../../shell/seriesPalette.js'
import { useEffect, useRef, useState } from 'react'

// Colours, money format and day labels shared by the new Ads desktop layout (Frido palette only, ADS_INTERACTIONS.md "Theme").
// Channel / platform colours: the shared series palette, in order (src/shell/seriesPalette.js). A channel keeps one colour on this page
// (chart, legend, table dots); the order is the order channels usually stack, so neighbours always differ. CRED = 8th, Other = 7th (slate tints, never light grey).
export const CH_COLORS = { D2C: P[0], Meta: P[0], Google: P[1], Amazon: P[1], Flipkart: P[2], Myntra: P[3], Blinkit: P[4], Zepto: P[5], Instamart: P[6], CRED: P[7], SP: P[0], SB: P[1], SD: P[2], Other: P[6], Additional: P[3] }
// One series on screen (a single channel tab): it is the single-series colour, dark green, in chart, legend and table alike.
let solo = false
export const setAdsSolo = v => { solo = !!v }
export const chColor = k => (solo ? P[0] : CH_COLORS[k] || P[0])

export const money = v => {
  if (v == null || !Number.isFinite(+v)) return '—'
  const a = Math.abs(v), s = v < 0 ? '−' : ''
  if (a >= 1e7) return `${s}₹${(a / 1e7).toFixed(2)} Cr`
  if (a >= 1e5) return `${s}₹${(a / 1e5).toFixed(2)} L`
  return `${s}₹${Math.round(a).toLocaleString('en-IN')}`
}
export const moneyAx = v => (v === 0 ? '₹0' : money(v))
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const dayLabel = k => (k.length === 7 ? `${MON[+k.slice(5) - 1]} ${k.slice(2, 4)}` : `${+k.slice(8)} ${MON[+k.slice(5, 7) - 1]}`)

export function useWidth() {
  const ref = useRef(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(e => setW(Math.round(e[0].contentRect.width)))
    ro.observe(el)
    setW(Math.round(el.getBoundingClientRect().width))
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

