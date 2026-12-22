// One series palette for every multi-series chart in the new (desktop) layout.
// Order matters: series 1 gets SERIES[0], series 2 gets SERIES[1], and so on.
// ONE green theme (preview round A4): greens in this order, slate only past 5 series. Never brown / sand / yellow / light grey for DATA.
// Single-series bars and lines are SERIES[0]. Red / amber are reserved for bad / warning values (status, TAT buckets, RTO) and are NOT part of this list.
// A "rest / other" series is NOT grey either: it takes the next palette colour.
export const SERIES = ['#1f5a3d', '#2f7a55', '#5e9a78', '#8fb8a0', '#c4dccd', '#6b7c86', '#95a3ab', '#3f4d55']
// Total bars (a total behind the series lines) use the bars-under-lines colour of the chart theme (see BAR_UNDER below).
export const TOTAL_NEUTRAL = '#5e9a78'
export const seriesColor = i => SERIES[((i % SERIES.length) + SERIES.length) % SERIES.length]

// Bars in the new layout: at most 34 px wide, at least 12 px between bars (see LAPTOP_POLISH_PLAN G6).
export const BAR_MAX = 34
export const BAR_GAP = 12

// New-layout-only components (kits that never render on phone) use kGap directly.
// w = chart width in px when known: a 12 px gap while every slot is at least 16 px wide, else a percentage (dense daily charts).
export const kGap = (n, w) => (w > 0 ? ((w - 70) / Math.max(n, 1) >= BAR_GAP + 4 ? BAR_GAP : '25%') : n > 24 ? '25%' : BAR_GAP)

// The new layout is desktop only. App sets this on every render (before children render);
// phone / tablet never turn it on, so every helper below returns the legacy value there.
let desktopNL = false
export function setDesktopNL(on) { desktopNL = !!on }
export const isDesktopNL = () => desktopNL

// Phone / tablet shell (< 1024 px, or a phone turned sideways). App sets this on every render, like desktopNL; the loading
// states of the shared skeleton kit read it so the phone-shaped placeholders never appear on a laptop (old or new layout).
let phoneShell = false
export function setPhoneShell(on) { phoneShell = !!on }
export const isPhoneShell = () => phoneShell

// maxBarSize for legacy charts shared with phone: capped at 34 on desktop NL, unchanged elsewhere.
export const dBar = legacy => (desktopNL ? Math.min(legacy ?? BAR_MAX, BAR_MAX) : legacy)
// barCategoryGap: 12 px gap on desktop NL while the chart has up to 40 categories, else a percentage that never goes negative.
export const dGap = (n, legacy) => (desktopNL ? (n > 40 ? '28%' : BAR_GAP) : legacy)

// Palette colour i on the new layout, the page's own legacy colour everywhere else (shared desktop pages that also serve the old layout).
export const sc = (i, legacy) => (desktopNL ? SERIES[i] : legacy)

// Bar width inside a slot `band` px wide (hand-drawn SVG charts): at most 34 px, at least 12 px between neighbours.
// A slot narrower than 16 px (a very dense daily chart) takes half the slot so the bars stay visible.
export const barWidth = band => (band >= BAR_GAP + 4 ? Math.min(BAR_MAX, band - BAR_GAP) : Math.max(2, band * 0.5))

// ── Chart theme (one rule for every bar / combo chart in the new layout) ──────────────────────────────────────────────
// Single-series bars: BAR_ONE (hover BAR_ONE_HOVER, class "bar-hv" + the rule in index.css).
// Bars with lines on top: BAR_UNDER = bars, LINE_ONE = first line, LINE_TWO = second line, then LINE_MORE.
// Stacked bars keep the 5-shade green ramp (SERIES order). The pale tints (#c4dccd / #e3e8e5) are only for "previous period" / background.
export const BAR_ONE = '#2f7a55'
export const BAR_ONE_HOVER = '#1f5a3d'
export const BAR_UNDER = '#5e9a78'
export const LINE_ONE = '#1f5a3d'
export const LINE_TWO = '#6b7c86'
export const LINE_MORE = ['#95a3ab', '#3f4d55', '#2f7a55']
export const lineColor = i => (i === 0 ? LINE_ONE : i === 1 ? LINE_TWO : LINE_MORE[(i - 2) % LINE_MORE.length])
// The colour a plain (not stacked) bar series should have: BAR_UNDER when lines sit on it, BAR_ONE when it is the only series, else the caller's colour.
export const barColorFor = ({ nBars = 1, nLines = 0, stacked = false, own }) => (stacked ? own : nLines > 0 ? BAR_UNDER : nBars === 1 ? BAR_ONE : own)
// Applies the rule to the {bars, lines} descriptors the XChart kits take (key / name / color); returns new arrays.
// A series in a status colour (red / amber / watch / anything outside the green + slate palette) keeps it.
const THEME = new Set([...SERIES, '#e3e8e5', '#b9d0c1', '#6f9f84', '#8fb8a0'])
export function themeSeries(bars = [], lines = [], stacked = false) {
  const hasLines = lines.length > 0
  let li = 0
  const nb = bars.map(b => (b.color && !THEME.has(b.color) ? b : { ...b, color: barColorFor({ nBars: bars.length, nLines: lines.length, stacked, own: b.color }), cls: !hasLines && !stacked && bars.length === 1 && !b.colors ? 'bar-hv' : undefined }))
  const nl = lines.map(l => (l.color && !THEME.has(l.color) ? l : { ...l, color: lineColor(li++) }))
  return { bars: nb, lines: nl }
}
// Same rule for a legend's items ({ name, color, type: 'line' | 'dash' | undefined = bar }), so the legend always matches the chart.
export function themeLegend(items = []) {
  const bars = items.filter(i => i.type !== 'line' && i.type !== 'dash'), lines = items.length - bars.length
  let li = 0
  return items.map(i => {
    if (i.color && !THEME.has(i.color)) return i
    if (i.type === 'line' || i.type === 'dash') return { ...i, color: lineColor(li++) }
    return { ...i, color: barColorFor({ nBars: bars.length, nLines: lines, stacked: bars.length > 1, own: i.color }) }
  })
}
