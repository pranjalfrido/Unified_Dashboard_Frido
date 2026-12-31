// Inventory → POs: state for the "PO date" filter (date a PO was raised), shared by the desktop, phone and old layouts.
import { useMemo, useState } from 'react'
import { poDateRange } from './incomingModel.js'
import { fmtDay } from './inwardUtils.js'

// initialPreset: the desktop POs page opens on 'mtd'; the phone and old layouts keep 'all'.
export function usePoDate(today, initialPreset = 'all') {
  const [preset, setPreset] = useState(initialPreset)
  const [custom, setCustom] = useState({ from: '', to: '' })
  const range = useMemo(() => poDateRange(preset, today, custom), [preset, today, custom])
  // Charts that end "today" (booking trend) end at the range's last day instead when it lies in the past (e.g. Last FY).
  const trendEnd = range?.to && today && range.to < today ? range.to : today
  return { preset, setPreset, custom, setCustom, range, trendEnd }
}

export const poRangeText = range => (!range ? 'all dates' : `${range.from ? fmtDay(range.from) : 'start'} – ${range.to ? fmtDay(range.to) : 'today'}`)
