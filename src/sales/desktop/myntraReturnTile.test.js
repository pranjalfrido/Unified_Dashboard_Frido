// Main 2b3698cb: on Myntra the old tab's "Returns %" is the resolved engine's cancelled + RTO + returned + CIR revenue over the resolved gross,
// and "Cancellation %" is the resolved cancel part of that same engine. The new layout's Return % tile must show the same number, and
// Cancel % is a part of it (no double counting: Return % already includes the cancelled revenue).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { splitLegacyIntl } from '../../intlSplit.js'
import { resolvedAggOf } from '../../../api/_resolvedAgg.js'
import { channelReturn } from './channelView.js'

const d = splitLegacyIntl(JSON.parse(readFileSync('public/sales-data.json', 'utf8')))

describe('Myntra Return % tile = the Myntra tab (main 2b3698cb)', () => {
  const mn = d.myntra, agg = mn ? resolvedAggOf(mn) : null
  it.skipIf(!agg || !(agg.gross > 0))('new-layout tile value equals the tab formula: total return revenue / resolved gross', () => {
    const tab = agg.totalReturnRev / agg.gross * 100       // MyntraTab: mnReturnPct
    expect(channelReturn(d, 'myntra').value).toBeCloseTo(tab, 6)
  })
  it.skipIf(!agg || !(agg.gross > 0))('Cancellation % (resolved cancel / resolved gross) is part of Return %, never more', () => {
    const cancel = agg.cancel / agg.gross * 100              // MyntraTab: cancelPct (main 2b3698cb)
    expect(cancel).toBeGreaterThanOrEqual(0)
    expect(cancel).toBeLessThanOrEqual(agg.totalReturnRev / agg.gross * 100 + 1e-9)
  })
})
