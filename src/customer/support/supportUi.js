import { useEffect, useRef, useState } from 'react'
import { changeOf, periodLabel } from '../supportModel.js'
import { SERIES } from '../../shell/seriesPalette.js'
import { niceTicks } from '../../logistics/costV2/costTicks.js'

// Colours, change chip and popover hook shared by the Customer Support desktop components (kept apart from the components for fast refresh).
export const GREENS = ['#1f5a3d', '#2f7a55', '#5e9a78', '#8fb8a0', '#c4dccd']
export const BAD = '#b5483b', WATCH = '#c9826f'
// Channel colours: shared series palette, in order (legend order Chat, Inbound, Social, Email).
export const CH_COL = { Chat: SERIES[0], Inbound: SERIES[1], 'Social media': SERIES[2], Email: SERIES[3] }
export const CH_ORDER = ['Chat', 'Inbound', 'Social media', 'Email']
export const CH_SHORT = { Chat: 'Chat', Inbound: 'Inbound', 'Social media': 'Social', Email: 'Email' }

// Change chip: tone follows whether up is good for that metric; rates change in points, volumes in %.
export function chipOf(cur, prev, good, isRate, neutral) {
  const c = changeOf(cur, prev, isRate)
  if (!c) return null
  const better = c.flat || !good || neutral ? null : good === 'up' ? c.v > 0 : c.v < 0
  return { text: `${c.v > 0 ? '▲' : c.v < 0 ? '▼' : ''} ${c.text}`.trim(), tone: better == null ? 'nu' : better ? 'good' : 'bad' }
}

// Click-outside popover button (Export menu, "Rules" popover).
export function usePopover() {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const on = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const key = e => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', on); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', on); document.removeEventListener('keydown', key) }
  }, [open])
  return { open, setOpen, ref }
}

export const kfmt = v => (Math.abs(v) >= 1e5 ? `${+(v / 1e5).toFixed(1)}L` : Math.abs(v) >= 1000 ? `${+(v / 1000).toFixed(1)}k` : v)

// Round axis steps from 0 to the first step at or above the largest value; the axis ends on that step.
export const yAxisOf = (max, n = 5) => { const ticks = niceTicks(Math.max(max, 1), n); return { ticks, domain: [0, ticks.at(-1)] } }
// Chart x labels: days read "5 Dec" (no weekday, no ISO dates); weeks and months keep the page's period labels.
export const axisLabel = (grain, key) => (grain === 'day' ? new Date(`${key}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : periodLabel(grain, key))
// Round 5 item 6: x-axis name of today's partial day in a Day-grain trend (or null), for partialRef().
export const partialAxisName = (trendModel, grain) => { const k = trendModel?.at(-1)?.key; return grain === 'day' && k && k === new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()) ? axisLabel(grain, k) : null }
