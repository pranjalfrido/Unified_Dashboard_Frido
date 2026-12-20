// Constants and the 8 s hook of the shared loading kit (components in Skeleton.jsx).
import { useEffect, useState } from 'react'

export const STILL_LOADING_MS = 8000
export const STILL_LOADING_TEXT = 'Still loading. Large range'
export const ERROR_TEXT = "Couldn't load this card"
// Default heights per shape. A card keeps this height after its data arrives (min-height), so the page never jumps.
export const SK_HEIGHT = { tiles: 96, chart: 260, table: 262 }

export function useStillLoading(active, ms = STILL_LOADING_MS) {
  const [still, setStill] = useState(false)
  useEffect(() => {
    if (!active) { setStill(false); return undefined }   // eslint-disable-line react-hooks/set-state-in-effect
    const t = setTimeout(() => setStill(true), ms)
    return () => clearTimeout(t)
  }, [active, ms])
  return active && still
}

