// Sale events whose days are EXCLUDED from the Now / Normal / Best demand rates of Inventory > Demand planning
// (they feed seasonality only). PROPOSED, 30 Dec 2026: dates are the usual marketplace / festive windows, rounded to whole days.
// Suraj / the category team: correct or extend this list, nothing else needs to change (scripts/generate-demand-plan.mjs reads it).
export const SALE_WINDOWS_PROPOSED = true
export const SALE_WINDOWS = [
  { name: 'Republic Day sale 2025', start: '2025-01-13', end: '2025-01-19' },
  { name: 'Prime Day 2025', start: '2025-07-12', end: '2025-07-14' },
  { name: 'Independence Day sale 2025', start: '2025-08-06', end: '2025-08-15' },
  { name: 'Festive sale (GIF / Big Billion) 2025', start: '2025-09-23', end: '2025-10-05' },
  { name: 'Diwali 2025', start: '2025-10-15', end: '2025-10-23' },
  { name: 'Black Friday / Cyber Monday 2025', start: '2025-11-24', end: '2025-12-01' },
  { name: 'Republic Day sale 2026', start: '2026-01-13', end: '2026-01-19' },
  { name: 'Prime Day 2026', start: '2026-07-11', end: '2026-07-13' },
  { name: 'Independence Day sale 2026', start: '2026-08-06', end: '2026-08-15' },
  { name: 'Festive sale (GIF / Big Billion) 2026', start: '2026-09-25', end: '2026-10-04' },
  { name: 'Diwali 2026', start: '2026-11-01', end: '2026-11-10' },
  { name: 'Black Friday / Cyber Monday 2026', start: '2026-11-23', end: '2026-11-30' },
  { name: 'Year-end sale 2026', start: '2026-12-24', end: '2026-12-31' },
  // 2024 (inside the stock history, which starts 3 May 2024)
  { name: 'Prime Day 2024', start: '2024-07-20', end: '2024-07-21' },
  { name: 'Independence Day sale 2024', start: '2024-08-04', end: '2024-08-15' },
  { name: 'Festive sale (GIF / Big Billion) 2024', start: '2024-09-27', end: '2024-10-06' },
  { name: 'Diwali 2024', start: '2024-10-28', end: '2024-11-03' },
  { name: 'Black Friday / Cyber Monday 2024', start: '2024-11-25', end: '2024-12-02' },
]
export const saleDaySet = (extra = []) => {
  const s = new Set()
  for (const w of [...SALE_WINDOWS, ...extra]) {
    for (let t = Date.parse(w.start + 'T00:00:00Z'); t <= Date.parse(w.end + 'T00:00:00Z'); t += 86400000) s.add(new Date(t).toISOString().slice(0, 10))
  }
  return s
}
