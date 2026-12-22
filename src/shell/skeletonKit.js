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


// Phone / tablet heights (px). Tiles = one KpiTile, chart = a chart card, hero = the gradient trend card, list = 5 rows of a ranked list.
// hero = the trend card (value, chart, 6 tiles inside): 556 px on a phone, 419 px on a tablet (measured on the loaded pages).
export const SK_M = { tile: 60, tileGap: 8, chart: 200, hero: 556, heroTablet: 419, row: 52, rows: 5, pills: 32 }
export const skMHeight = (shape, n = SK_M.rows, tablet = false) => (shape === 'tiles' ? SK_M.tile : shape === 'hero' ? (tablet ? SK_M.heroTablet : SK_M.hero) : shape === 'pills' ? SK_M.pills : shape === 'list' || shape === 'table' ? 40 + n * SK_M.row : SK_M.chart)

// Which phone shape a DetailGate-style label / height asks for (same rule as desktop: short = tiles, "matrix / states / ..." = list, else chart).
export function mShapeFor(label = '', height = 140, compact = false) {
  if (compact || height <= 120) return 'tiles'
  return /matrix|states|cities|reasons|campaign|watch|table|list|rank|top |categor|sku|product/i.test(label) ? 'list' : 'chart'
}

// Desktop page skeleton shapes (tile count, chart height, table rows) per page, so the loaded page lands without a jump: the headline card of the real pages is 460-500 px (tile row 96 + chart ~340).
export const PAGE_LAYOUTS = {
  default: { tiles: 4, chartH: 340, rows: 5 },
  pnl: { tiles: 5, chartH: 340, rows: 5 },
  sales: { tiles: 4, chartH: 340, rows: 5 },
  overview: { tiles: 4, chartH: 340, rows: 5 },
  ads: { tiles: 5, chartH: 340, rows: 5 },
  inventory: { tiles: 5, chartH: 300, rows: 5 },
  logistics: { tiles: 6, chartH: 320, rows: 5 },
  customer: { tiles: 5, chartH: 320, rows: 5 },
  support: { tiles: 4, chartH: 300, rows: 5 },
  cost: { tiles: 4, chartH: 320, rows: 5 },
  alloc: { tiles: 4, chartH: 280, rows: 5 },
}
