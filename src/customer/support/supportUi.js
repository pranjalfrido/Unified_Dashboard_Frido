import { useEffect, useRef, useState } from 'react'
import { changeOf } from '../supportModel.js'

// Colours, change chip and popover hook shared by the Customer Support desktop components (kept apart from the components for fast refresh).
export const GREENS = ['#1f5a3d', '#2f7a55', '#5e9a78', '#a8c9b3', '#c4dccd']
export const BAD = '#b5483b', WATCH = '#c9826f'
// Channel colours: shades of green only (mockup legend order Chat, Inbound, Social, Email).
export const CH_COL = { Chat: GREENS[0], Inbound: GREENS[1], 'Social media': GREENS[2], Email: GREENS[3] }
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
