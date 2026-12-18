// One series palette for every multi-series chart in the new (desktop) layout.
// Order matters: series 1 gets SERIES[0], series 2 gets SERIES[1], and so on.
// ONE green theme (preview round A4): greens in this order, slate only past 5 series. Never brown / sand / yellow / light grey for DATA.
// Single-series bars and lines are SERIES[0]. Red / amber are reserved for bad / warning values (status, TAT buckets, RTO) and are NOT part of this list.
// A "rest / other" series is NOT grey either: it takes the next palette colour.
export const SERIES = ['#1f5a3d', '#2f7a55', '#5e9a78', '#8fb8a0', '#c4dccd', '#6b7c86', '#95a3ab', '#3f4d55']
// Total bars (a total behind the series lines) are a lightest green of the family, not grey.
export const TOTAL_NEUTRAL = '#c4dccd'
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

// maxBarSize for legacy charts shared with phone: capped at 34 on desktop NL, unchanged elsewhere.
export const dBar = legacy => (desktopNL ? Math.min(legacy ?? BAR_MAX, BAR_MAX) : legacy)
// barCategoryGap: 12 px gap on desktop NL while the chart has up to 40 categories, else a percentage that never goes negative.
export const dGap = (n, legacy) => (desktopNL ? (n > 40 ? '28%' : BAR_GAP) : legacy)

// Palette colour i on the new layout, the page's own legacy colour everywhere else (shared desktop pages that also serve the old layout).
export const sc = (i, legacy) => (desktopNL ? SERIES[i] : legacy)

// Bar width inside a slot `band` px wide (hand-drawn SVG charts): at most 34 px, at least 12 px between neighbours.
// A slot narrower than 16 px (a very dense daily chart) takes half the slot so the bars stay visible.
export const barWidth = band => (band >= BAR_GAP + 4 ? Math.min(BAR_MAX, band - BAR_GAP) : Math.max(2, band * 0.5))
