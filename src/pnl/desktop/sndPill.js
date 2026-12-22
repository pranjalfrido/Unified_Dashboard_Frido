// "S&D > X%" quick-filter threshold (preview round 3, D1).
// X = the channel's own total S&D % rounded UP to the next multiple of 5, then + 5.
//   19% -> 20 -> 25 ; 21% -> 25 -> 30 ; exactly 20% -> 20 -> 25 ; 0% -> 0 -> 5.
// The total is taken at the precision the table shows (1 decimal), so a total that reads "20.0%" is exactly 20.
export function sndPillThreshold(totalSndPct) {
  const v = Number(totalSndPct)
  if (!Number.isFinite(v) || v < 0) return 5
  const shown = Math.round(v * 10) / 10
  return Math.ceil(shown / 5 - 1e-9) * 5 + 5
}

// Products whose own S&D % is above the threshold (rows without an S&D % are never counted).
export const sndOverRows = (rows, x) => rows.filter(r => r.sndPct != null && r.sndPct > x)
